import * as T from 'three';
import {importedBoneKey} from './uploadedTraversal';

const point=(b:T.Object3D)=>b.getWorldPosition(new T.Vector3());
const axisX=new T.Vector3(1,0,0), axisY=new T.Vector3(0,1,0);
const turn=(axis:T.Vector3,angle:number)=>new T.Quaternion().setFromAxisAngle(axis,angle);

// Street and escort actors travel along local +Z. Several supplied GLBs were
// exported sideways, and some have an additional axis conversion above hips.
export function civilianMotion(group:T.Group){
  const bones=new Map<string,T.Bone>();
  group.traverse(o=>{if(o instanceof T.Bone)bones.set(importedBoneKey(o.name),o);});
  const bone=(key:string)=>{
    const b=bones.get(key);
    if(!b)throw Error('Incomplete civilian skeleton: '+key);
    return b;
  };
  const across=point(bone('leftupleg')).sub(point(bone('rightupleg')));
  group.rotation.y=Math.atan2(across.z,across.x);
  group.updateMatrixWorld(true);
  const hips=bone('hips'),origin=hips.position.clone(),parent=hips.parent!;
  const localUp=parent.worldToLocal(new T.Vector3(0,1,0)).sub(parent.worldToLocal(new T.Vector3()));
  const sides=['left','right'];
  const keys=['hips','spine','head',...sides.flatMap(s=>['arm','forearm','upleg','leg','foot'].map(k=>s+k))];
  const rest=keys.map(k=>[bone(k),bone(k).quaternion.clone()] as const);
  const feet=sides.map(s=>bone(s+'foot').getWorldQuaternion(new T.Quaternion()));
  function reset(){
    hips.position.copy(origin);
    for(const [b,q] of rest)b.quaternion.copy(q);
    hips.updateWorldMatrix(true,true);
  }
  function aim(key:string,end:string,x:number,y:number,z:number){
    const joint=bone(key),inv=joint.parent!.getWorldQuaternion(new T.Quaternion()).invert();
    const from=point(bone(end)).sub(point(joint)).normalize().applyQuaternion(inv);
    const to=new T.Vector3(x,y,z).normalize().applyQuaternion(inv);
    joint.quaternion.premultiply(new T.Quaternion().setFromUnitVectors(from,to)).normalize();
    joint.updateMatrixWorld(true);
  }
  function worldTurn(b:T.Bone,q:T.Quaternion){
    const basis=b.parent!.getWorldQuaternion(new T.Quaternion());
    b.quaternion.premultiply(basis.clone().invert().multiply(q).multiply(basis));
    b.updateMatrixWorld(true);
  }
  // Bake once per template. Only ordinary mixer sampling runs per pedestrian.
  function bake(action:'walk'|'idle'|'run'|'social'|'hit',duration:number){
    const run=action==='run',moving=run||action==='walk';
    const times:number[]=[],positions:number[]=[],values=rest.map(()=>[] as number[]);
    const frames=moving?28:20;
    for(let i=0;i<=frames;i++){
      reset();
      const t=i/frames,phase=t*2*Math.PI,swing=Math.cos(phase),breath=Math.sin(phase);
      const flinch=action==='hit'?Math.sin(Math.PI*t)**2:0;
      const chat=action==='social'?.5-.5*swing:0;
      times.push(t*duration);
      const bob=moving?-(run?.069:.034)*swing*swing:.005*breath;
      hips.position.addScaledVector(localUp,bob-.035*flinch);
      worldTurn(hips,turn(axisY,moving?-.085*swing:.025*breath));
      worldTurn(bone('spine'),turn(axisY,moving?.18*swing:.09*chat).multiply(turn(axisX,(run?.24:.025)-.26*flinch)));
      worldTurn(bone('head'),turn(axisY,(moving?-.09*swing:.11*breath)).multiply(turn(axisX,run?-.16:.04*breath)));
      for(const [j,s] of sides.entries()){
        const sign=j===0?1:-1,angle=phase+Math.PI*j;
        const stride=moving?Math.cos(angle):0;
        const lift=moving?Math.max(0,-Math.sin(angle)):0;
        const thigh=(run?.55:.37)*stride+(run?.45:.23)*lift+.075+.18*flinch;
        const shin=thigh-.16-(run?1.32:.81)*lift;
        aim(s+'upleg',s+'leg',sign*.04,-Math.cos(thigh),Math.sin(thigh));
        aim(s+'leg',s+'foot',sign*.025,-Math.cos(shin),Math.sin(shin));
        const foot=bone(s+'foot');
        foot.quaternion.copy(foot.parent!.getWorldQuaternion(new T.Quaternion()).invert())
          .multiply(turn(axisX,(run?.86:.45)*lift-.1*stride)).multiply(feet[j]);
        const arm=-(run?.76:.34)*stride-(run?.39:.16)+.03*breath;
        const elbow=arm+(run?1.38:.39)+.13*stride+(j===1?chat*1.18:0)+flinch;
        aim(s+'arm',s+'forearm',sign*(.18+.14*flinch),-Math.cos(arm),Math.sin(arm));
        aim(s+'forearm',s+'hand',sign*.04,-Math.cos(elbow),Math.sin(elbow));
      }
      positions.push(...hips.position.toArray());
      rest.forEach(([b],j)=>values[j].push(...b.quaternion.toArray()));
    }
    reset();
    return new T.AnimationClip(action,duration,[
      new T.VectorKeyframeTrack(hips.name+'.position',times,positions),
      ...rest.map(([b],j)=>new T.QuaternionKeyframeTrack(b.name+'.quaternion',times,values[j]))
    ]);
  }
  return {walkClip:bake('walk',1.04),runClip:bake('run',.68),idleClip:bake('idle',3.6),
    socialClip:bake('social',2.5),hitClip:bake('hit',.56)};
}
