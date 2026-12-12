import test from 'node:test';
import assert from 'node:assert/strict';
import {lfsPointer,summarizeGltf,summarizeFbx,extractReferences} from './audit-asset-readiness.mjs';

test('LFS pointer detection distinguishes metadata from real bytes',()=>{
  assert.deepEqual(lfsPointer(Buffer.from('version https://git-lfs.github.com/spec/v1\noid sha256:'+'a'.repeat(64)+'\nsize 912345\n')),{sha256:'a'.repeat(64),bytes:912345});
  assert.equal(lfsPointer(Buffer.from('glTF')),null);
});
test('glTF reports clips, durations, triangles and malformed channels',()=>{
  const doc={nodes:[{name:'Hips'},{name:'Spine'}],skins:[{joints:[0,1,99]}],accessors:[{count:6,max:[2.5]},{count:6}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],animations:[{name:'Walk',samplers:[{input:0,output:1}],channels:[{sampler:0,target:{node:1}},{sampler:3,target:{node:0}}]}]};
  const s=summarizeGltf(doc);assert.equal(s.skinCount,1);assert.equal(s.badJoints,1);assert.equal(s.triangles,2);assert.equal(s.clips[0].durationSeconds,2.5);assert.equal(s.clips[0].badChannels,1);
});
test('ASCII FBX recognizes named animation stacks and bones',()=>{
  const s=summarizeFbx(Buffer.from('; FBX 7.4\nFBXHeaderExtension: {}\nAnimationStack: 42, "AnimStack::Walk", "" {}\nModel: 43, "Model::Hips", "LimbNode" {}\nGeometry: 44, "Geometry::Body", "Mesh" {}'));
  assert.deepEqual(s.clips,['AnimStack::Walk']);assert.deepEqual(s.bones,['Model::Hips']);assert.equal(s.meshCount,1);
  assert.throws(()=>summarizeFbx(Buffer.from('not a model')));
});
function binaryFixture(version){
  const wide=version>=7500,h=wide?25:13;
  const header=Buffer.alloc(27);Buffer.from('Kaydara FBX Binary  ').copy(header);header.writeUInt32LE(version,23);
  const name=Buffer.from('AnimationStack'),value=Buffer.from('Walk');
  const props=Buffer.concat([Buffer.from('L'),Buffer.alloc(8),Buffer.from('S'),Buffer.from([4,0,0,0]),value]);
  const node=Buffer.alloc(h);const end=27+h+name.length+props.length;
  if(wide){node.writeBigUInt64LE(BigInt(end),0);node.writeBigUInt64LE(2n,8);node.writeBigUInt64LE(BigInt(props.length),16);}
  else{node.writeUInt32LE(end,0);node.writeUInt32LE(2,4);node.writeUInt32LE(props.length,8);}
  node[h-1]=name.length;
  return Buffer.concat([header,node,name,props,Buffer.alloc(h)]);
}
test('binary FBX reads both 32-bit and 64-bit record offsets',()=>{
  for(const version of [7400,7500]){const s=summarizeFbx(binaryFixture(version));assert.equal(s.version,version);assert.deepEqual(s.clips,['Walk']);}
});
test('literal asset reference extraction deduplicates and ignores dynamic expressions',()=>{
  assert.deepEqual(extractReferences("const a='/models/a.glb'; const b='/models/a.glb'; const c=\"/audio/b.ogg\"; const d='/models/'+name+'.fbx';"),['/models/a.glb','/audio/b.ogg']);
});

import {canonicalBone,coreBones,compareSkeletons,imageDimensions,estimateRGBABytes,makeQualityReport} from './audit-asset-quality.mjs';
test('canonical names recognize common Mixamo and humanoid aliases without hiding ambiguity',()=>{
  assert.equal(canonicalBone('mixamorig:LeftForeArm'),'leftforearm');
  assert.equal(canonicalBone('upperarm_l'),'leftarm');
  assert.equal(canonicalBone('Model::Pelvis'),'hips');
  const same=compareSkeletons(coreBones,coreBones);
  assert.equal(same.missingCore.length,0);assert.equal(same.sourceCoverage,1);
  const duplicate=compareSkeletons([...coreBones,'pelvis'],coreBones);
  assert.deepEqual(duplicate.ambiguous,['hips']);assert.equal(duplicate.assessment,'requires mapping');
  assert.equal(compareSkeletons([],coreBones).assessment,'unknown');
});
test('texture metadata recognizes PNG, JPEG and WebP dimensions',()=>{
  const png=Buffer.alloc(24);Buffer.from([137,80,78,71,13,10,26,10]).copy(png);png.writeUInt32BE(2048,16);png.writeUInt32BE(1024,20);
  assert.deepEqual(imageDimensions(png),{format:'png',width:2048,height:1024});
  const jpeg=Buffer.from([255,216,255,192,0,11,8,0,128,1,0,1,1,17,0,255,217]);
  assert.deepEqual(imageDimensions(jpeg),{format:'jpeg',width:256,height:128});
  const webp=Buffer.alloc(30);webp.write('RIFF',0);webp.write('WEBP',8);webp.write('VP8X',12);webp.writeUIntLE(511,24,3);webp.writeUIntLE(255,27,3);
  assert.deepEqual(imageDimensions(webp),{format:'webp',width:512,height:256});
  assert.equal(imageDimensions(Buffer.from('broken')),null);
});
test('RGBA mip budget includes non-square levels and rejects invalid dimensions',()=>{
  assert.equal(estimateRGBABytes(4,2),44);assert.equal(estimateRGBABytes(4,2,false),32);assert.equal(estimateRGBABytes(0,2),null);
  const q=makeQualityReport([{file:'a.png',scope:'runtime',width:4,height:2},{file:'b.png',scope:'source',width:16,height:16}]);
  assert.equal(q.textureBudget.count,1);assert.equal(q.textureBudget.totalEstimatedBytes,44);
});

import {triangulatedPolygonIndices} from './audit-asset-readiness.mjs';
import {assetBudgets} from './audit-asset-quality.mjs';
test('FBX polygon counting handles triangles, quads and n-gons',()=>{
  assert.equal(triangulatedPolygonIndices([0,1,-3,0,1,2,-4,0,1,2,3,-5]),6);
  assert.throws(()=>triangulatedPolygonIndices([0,1,2]));
});
test('exact duplicate detection excludes source copies from runtime savings',()=>{
  const a={scope:'runtime',sha256:'x',bytes:10,width:4,height:2};
  const q=assetBudgets([{...a,file:'a.png'},{...a,file:'b.png'},{...a,file:'source.png',scope:'source'},{scope:'runtime',file:'public/models/vehicles/car.glb',triangles:40000}]);
  assert.equal(q.duplicateGroups,1);assert.equal(q.duplicateRuntimeGroups,1);assert.equal(q.redundantRuntimeBytes,10);assert.equal(q.potentialDecodedTextureSavings,44);
  assert.equal(q.modelsOverBudget,1);
});

test('imported Quaternius DEF rig maps to core humanoid and finger names',()=>{
  const def=['DEF-hips','DEF-spine.001','DEF-head',...['L','R'].flatMap(s=>['upper_arm','forearm','hand','thigh','shin','foot'].map(p=>'DEF-'+p+'.'+s))];
  const result=compareSkeletons(def,coreBones);
  assert.equal(result.matched,coreBones.length);assert.equal(result.missingCore.length,0);assert.equal(result.ambiguous.length,0);
  assert.equal(canonicalBone('DEF-spine.002'),'spine1');assert.equal(canonicalBone('DEF-f_index.01.L'),'lefthandindex1');
});
