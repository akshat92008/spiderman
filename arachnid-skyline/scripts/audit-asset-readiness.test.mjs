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
