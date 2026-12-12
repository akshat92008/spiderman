// Offline vehicle LOD generator. Writes separate review assets, never replaces source.
import path from 'node:path';
import {mkdir,stat,writeFile,readFile,realpath} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {simplify,weld,draco} from '@gltf-transform/functions';
import {MeshoptSimplifier,MeshoptDecoder,MeshoptEncoder} from 'meshoptimizer';
import draco3d from 'draco3dgltf';

const root=await realpath(process.argv[2]??'.');
const out=path.resolve(process.argv[3]??path.join(root,'vehicle-lod-review'));
if(out===root||out.startsWith(path.join(root,'arachnid-skyline','public')+path.sep)||out===path.join(root,'arachnid-skyline','public')||out.startsWith(path.join(root,'models')+path.sep)||out===path.join(root,'models'))throw Error('Output must not overwrite asset directories');
await mkdir(out,{recursive:true});
const actual=await realpath(out);
if(actual===root||['models','arachnid-skyline/public'].some(p=>actual===path.join(root,p)||actual.startsWith(path.join(root,p)+path.sep)))throw Error('Unsafe output symlink');
await Promise.all([MeshoptSimplifier.ready,MeshoptDecoder.ready,MeshoptEncoder.ready]);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder':await draco3d.createDecoderModule(),
  'draco3d.encoder':await draco3d.createEncoderModule(),
  'meshopt.decoder':MeshoptDecoder,'meshopt.encoder':MeshoptEncoder
});
const sources=[
  ...['nypd_taxi','retro_car','sport_sedan','muscle_coupe','luxury_suv'].map(n=>({id:n,file:'arachnid-skyline/public/models/vehicles/'+n+'.glb',runtime:true})),
  ...['boxy-off-roader','electric-fastback','executive-sedan','grand-tourer','hot-hatchback','luxury-limousine'].map(n=>({id:n,file:'models/vehicles/'+n+'.glb',runtime:false}))
];
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
function metrics(doc){
  const r=doc.getRoot(),nodes=r.listNodes(),meshes=r.listMeshes(),materials=r.listMaterials();
  const meshIndex=m=>meshes.indexOf(m),nodeIndex=n=>nodes.indexOf(n);
  const meshBounds=meshes.map(m=>{
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(const p of m.listPrimitives()){
      const a=p.getAttribute('POSITION')?.getArray();
      if(!a)continue;
      for(let i=0;i<a.length;i+=3)for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],a[i+j]);hi[j]=Math.max(hi[j],a[i+j]);}
    }
    return {lo,hi};
  });
  return {
    triangles:meshes.flatMap(m=>m.listPrimitives()).reduce((sum,p)=>sum+(p.getMode()===4?Math.floor((p.getIndices()?.getCount()??p.getAttribute('POSITION')?.getCount()??0)/3):0),0),
    nodes:nodes.map(n=>({name:n.getName(),parent:nodeIndex(n.getParentNode()),children:n.listChildren().map(nodeIndex),mesh:meshIndex(n.getMesh()),matrix:Array.from(n.getMatrix())})),
    scenes:r.listScenes().map(s=>s.listChildren().map(nodeIndex)),
    meshes:meshes.map(m=>({name:m.getName(),primitives:m.listPrimitives().map(p=>({material:materials.indexOf(p.getMaterial()),mode:p.getMode(),attributes:p.listSemantics().sort()}))})),
    materialNames:materials.map(m=>m.getName()),
    textureHashes:r.listTextures().map(t=>t.getImage()?hash(t.getImage()):null),
    skins:r.listSkins().length,animations:r.listAnimations().length,
    morphs:meshes.flatMap(m=>m.listPrimitives()).some(p=>p.listTargets().length>0),meshBounds
  };
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function validate(original,result){
  if(!result.triangles||result.triangles>original.triangles)throw Error('Invalid triangle count');
  for(const k of ['scenes','meshes','materialNames','textureHashes'])if(!same(original[k],result[k]))throw Error('Changed '+k);
  if(original.nodes.length!==result.nodes.length)throw Error('Changed node count');
  for(let i=0;i<original.nodes.length;i++){
    const a=original.nodes[i],b=result.nodes[i];
    for(const k of ['name','parent','children','mesh'])if(!same(a[k],b[k]))throw Error('Changed node '+i+' '+k);
    if(a.matrix.some((v,j)=>Math.abs(v-b.matrix[j])>1e-5))throw Error('Changed transform '+i);
  }
  for(let i=0;i<original.meshBounds.length;i++){
    const a=original.meshBounds[i],b=result.meshBounds[i];
    const extent=Math.max(...a.hi.map((v,j)=>v-a.lo[j]),1e-5);
    for(const k of ['lo','hi'])for(let j=0;j<3;j++){
      if(!Number.isFinite(b[k][j])||Math.abs(a[k][j]-b[k][j])>extent*.035)throw Error('Mesh bounds drift >3.5% at mesh '+i);
    }
  }
}
const report={schema:1,notes:['Review assets only; source hierarchy, materials, texture bytes and transforms checked after round trip.','Triangle targets are best effort, not guarantees. Static vehicle meshes only; no skeletal/morph assets. Distant variants use a higher error tolerance and require extra silhouette review.','Bounds checks do not establish visual quality or actual FPS.'],assets:[]};
for(const source of sources){
  const row={...source,variants:[]};report.assets.push(row);
  try{
    const file=path.join(root,source.file),bytes=await readFile(file);
    row.sourceBytes=bytes.length;row.sha256=hash(bytes);
    const original=metrics(await io.readBinary(bytes));row.sourceTriangles=original.triangles;row.sourceSkinCount=original.skins;row.sourceAnimationCount=original.animations;row.sourceMorphTargets=original.morphs;
    if(!original.triangles||original.skins||original.animations||original.morphs)throw Error('Not a static triangle vehicle; skipped');
    for(const [level,target,error] of [['near',35000,.003],['far',8000,.012],['distant',8000,.045]]){
      const v={level,target,error};row.variants.push(v);
      try{
        const doc=await io.readBinary(bytes);
        if(original.triangles>target)await doc.transform(weld(),simplify({simplifier:MeshoptSimplifier,ratio:Math.max(.015,target/original.triangles),error,cleanup:false}));
        // The existing game loader already supports Draco. Avoid introducing meshopt as a new required runtime dependency.
        for(const ext of doc.getRoot().listExtensionsUsed())if(ext.extensionName==='EXT_meshopt_compression'||ext.extensionName==='KHR_draco_mesh_compression')ext.dispose();
        await doc.transform(draco({method:'edgebreaker'}));
        const binary=await io.writeBinary(doc),after=metrics(await io.readBinary(binary));
        validate(original,after);
        const name=source.id+'-'+level+'.glb';await writeFile(path.join(out,name),binary);
        Object.assign(v,{status:'review-ready',file:name,triangles:after.triangles,bytes:binary.length,sha256:hash(binary),reduction:1-after.triangles/original.triangles,targetMet:after.triangles<=target});
      }catch(e){Object.assign(v,{status:'rejected',reason:String(e)});}
    }
  }catch(e){row.error=String(e);}
  console.log('VEHICLE LOD',JSON.stringify(row));
}
report.summary={sources:report.assets.length,accepted:report.assets.flatMap(a=>a.variants).filter(v=>v.status==='review-ready').length,rejected:report.assets.flatMap(a=>a.variants).filter(v=>v.status==='rejected').length,sourceErrors:report.assets.filter(a=>a.error).length};
await writeFile(path.join(out,'vehicle-lod-report.json'),JSON.stringify(report,null,2)+'\n');
console.log('LOD SUMMARY',JSON.stringify(report.summary));
if(!report.summary.accepted)process.exitCode=1;
