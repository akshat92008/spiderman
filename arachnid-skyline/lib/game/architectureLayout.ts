// The façade atlas repeats a fixed grid. Offset by complete window bays
// so adjacent buildings have different interiors without extra material batches.
export function architectureHash(id:string){
  let h=2166136261;
  for(let i=0;i<id.length;i++)h=Math.imul(h^id.charCodeAt(i),16777619);
  return h>>>0;
}
export function facadeVariant(style:string,id:string){
  return (style==='glass_tower'?0:style==='art_deco'?2:4)+architectureHash(id)%2;
}
export const FACADE_SPANS:readonly [number,number][]=[[19.2,25.6],[19.2,25.6],[19.2,25.6],[19.2,25.6],[16,25.6],[16,25.6]];
export function facadePhase(id:string,edge:number,shop=false){
  const h=architectureHash(id+':'+edge);
  return {u:(h% (shop?4:8))/(shop?4:8),v:shop?0:((h>>>8)%8)/8};
}

/** Integer bays over a surveyed frontage, with an upper bound on distortion. */
export function facadeRepeat(length:number,span:number,units:number){
  if(!Number.isFinite(length)||length<=0||!Number.isFinite(span)||span<=0)return 0;
  const count=Math.max(1,Math.round(length/(span/units)));
  return count/units;
}

export type FacadeFamily='curtain'|'ribbon'|'limestone'|'deco'|'brownstone'|'warehouse';
export function architecturalFace(style:string,id:string,height:number,width:number){
 const hash=architectureHash(id);const family:FacadeFamily=style==='glass_tower'?(hash%2?'curtain':'ribbon'):style==='art_deco'||style==='spire_landmark'?(hash%2?'deco':'limestone'):style==='warehouse'||(height<13&&width>=20)?'warehouse':height>32&&hash%3===0?'limestone':'brownstone';
 return {family,variant:family==='curtain'?0:family==='ribbon'?1:family==='deco'?2:family==='limestone'?3:family==='warehouse'?5:4,blank:family==='warehouse'};
}
