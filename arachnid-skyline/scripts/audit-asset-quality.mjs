// Metadata-only skeleton and texture audit; independent from runtime engine.
export function canonicalBone(name){
  const n=String(name).split(/::|:|\|/).pop().replace(/^mixamorig\d*/i,'').replace(/[^a-z0-9]/gi,'').toLowerCase();
  const aliases={pelvis:'hips',hip:'hips',rootpelvis:'hips',spine01:'spine',spine02:'spine1',spine03:'spine2',chest:'spine1',upperchest:'spine2',neck01:'neck',head01:'head'};
  if(aliases[n])return aliases[n];
  for(const [side,short] of [['left','l'],['right','r']]){
    const parts={shoulder:['shoulder','clavicle','collar'],arm:['arm','upperarm','uparm'],forearm:['forearm','lowerarm'],hand:['hand','wrist'],upleg:['upleg','upperleg','thigh'],leg:['leg','lowerleg','calf','shin'],foot:['foot','ankle'],toebase:['toebase','toe','ball']};
    for(const [part,names] of Object.entries(parts))for(const a of names)if([side+a,a+side,short+a,a+short].includes(n))return side+part;
  }
  return n;
}
export const coreBones=['hips','spine','head',...['left','right'].flatMap(s=>['arm','forearm','hand','upleg','leg','foot'].map(p=>s+p))];
export function compareSkeletons(source,target){
  const counts=names=>{const m=new Map();for(const name of names??[]){const key=canonicalBone(name);if(key)m.set(key,(m.get(key)??0)+1);}return m;};
  const a=counts(source),b=counts(target),matched=[...a.keys()].filter(k=>b.has(k)),missing=coreBones.filter(k=>!a.has(k)||!b.has(k));
  const ambiguous=matched.filter(k=>a.get(k)>1||b.get(k)>1);
  return {sourceBones:a.size,targetBones:b.size,matched:matched.length,sourceCoverage:a.size?matched.length/a.size:null,targetCoverage:b.size?matched.length/b.size:null,missingCore:missing,ambiguous,assessment:!a.size||!b.size?'unknown':missing.length||ambiguous.length?'requires mapping':'names compatible; bind pose unverified'};
}
export function imageDimensions(b){
  if(b.length>=24&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return {format:'png',width:b.readUInt32BE(16),height:b.readUInt32BE(20)};
  if(b.length>=4&&b[0]===255&&b[1]===216){
    let p=2;while(p+4<=b.length){
      if(b[p++]!==255)return null;while(p<b.length&&b[p]===255)p++;
      const m=b[p++];if(m===0xda||m===0xd9)break;if(m===0x01||(m>=0xd0&&m<=0xd7))continue;
      if(p+2>b.length)break;const length=b.readUInt16BE(p);if(length<2||p+length>b.length)break;
      if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(m)&&length>=7)return {format:'jpeg',height:b.readUInt16BE(p+3),width:b.readUInt16BE(p+5)};
      p+=length;
    }
  }
  if(b.length>=30&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'){
    const t=b.toString('ascii',12,16);
    if(t==='VP8X')return {format:'webp',width:1+b.readUIntLE(24,3),height:1+b.readUIntLE(27,3)};
    if(t==='VP8L'&&b[20]===0x2f){const bits=b.readUInt32LE(21);return {format:'webp',width:(bits&0x3fff)+1,height:((bits>>>14)&0x3fff)+1};}
    if(t==='VP8 '&&b[23]===0x9d&&b[24]===1&&b[25]===0x2a)return {format:'webp',width:b.readUInt16LE(26)&0x3fff,height:b.readUInt16LE(28)&0x3fff};
  }return null;
}
export function estimateRGBABytes(w,h,mips=true){
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>65536||h>65536)return null;
  let bytes=0;for(;;){bytes+=w*h*4;if(!mips||(w===1&&h===1))break;w=Math.max(1,Math.floor(w/2));h=Math.max(1,Math.floor(h/2));}return bytes;
}
export function makeQualityReport(assets){
  const models=assets.filter(a=>Array.isArray(a.bones)&&a.bones.length);
  const find=path=>models.find(a=>a.file.endsWith(path));
  const pairs=[];
  const pair=(source,target,role)=>{
    if(!source||!target)return;
    pairs.push({source:source.file,target:target.file,role,...compareSkeletons(source.bones,target.bones)});
  };
  const hero=find('/spiderman/animations/stand.fbx');
  for(const a of models.filter(a=>a.scope==='runtime'&&a.file.includes('/spiderman/')&&a!==hero))pair(a,hero,'hero clip to original rig');
  for(const suit of ['advanced_suit','iron_spider','symbiote_suit']){
    const target=find('/suits/'+suit+'.fbx');pair(hero,target,'hero rig to suit donor');
    for(const a of models.filter(a=>a.scope==='runtime'&&a.file.includes('/spiderman/')&&a!==hero))pair(a,target,'hero clip to suit donor');
  }
  const universal=find('/AnimationLibrary_Godot_Standard.gltf');
  for(const a of models.filter(a=>a.scope==='runtime'&&(/\/npcs\//.test(a.file)||a===hero)))pair(universal,a,'universal library to humanoid');
  for(const group of ['gangster','enemies/tactical','enemies/quilted']){
    const target=find('/'+group+'/'+(group==='gangster'?'gangster.fbx':'rig.fbx'));
    for(const a of models.filter(a=>a.scope==='runtime'&&a.file.includes('/'+group+'/animations/')))pair(a,target,'enemy clip to rig');
  }
  const textures=assets.filter(a=>a.scope==='runtime'&&a.width&&a.height).map(a=>({file:a.file,width:a.width,height:a.height,estimatedBytes:estimateRGBABytes(a.width,a.height)})).filter(a=>a.estimatedBytes!==null).sort((a,b)=>b.estimatedBytes-a.estimatedBytes);
  return {skeletonPairs:pairs,textureBudget:{count:textures.length,totalEstimatedBytes:textures.reduce((n,a)=>n+a.estimatedBytes,0),largest:textures.slice(0,30),notes:'Upper-bound RGBA8 mipmapped estimate for separately decoded files, not resident GPU usage; excludes embedded textures, compression, deduplication, and render targets.'}};
}
