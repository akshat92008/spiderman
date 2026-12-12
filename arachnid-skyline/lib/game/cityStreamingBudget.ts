// Horizontal distance to a tile's actual bounds rather than its centre.
export function distanceToCityTile(key:string,x:number,z:number,size=256){
  const [tx,tz]=key.split('_').map(Number);
  const dx=Math.max(tx*size-x,0,x-(tx+1)*size);
  const dz=Math.max(tz*size-z,0,z-(tz+1)*size);
  return Math.hypot(dx,dz);
}

// Retain nearby already-built tiles through boundary crossings without requesting
// a larger map radius or letting the resident cache grow indefinitely.
export function retainedCityTiles(wanted:readonly string[],resident:Iterable<string>,x:number,z:number,extraLimit=8){
  const keep=new Set(wanted);
  const extras=[...resident].filter(k=>!keep.has(k))
    .map(k=>({k,d:distanceToCityTile(k,x,z)}))
    .filter(o=>o.d<=640)
    .sort((a,b)=>a.d-b.d||a.k.localeCompare(b.k));
  for(const {k} of extras.slice(0,Math.max(0,extraLimit)))keep.add(k);
  return keep;
}
export function cityDetailVisible(distance:number,wasVisible:boolean,high:boolean){
  const near=high?310:220;
  return distance<=(wasVisible?near+45:near);
}

// Collision-critical cells come before the outer visual ring and decorative work.
export function prioritizedCityTiles(core:readonly string[],outer:readonly string[],x:number,z:number){
  const near=new Set(core);
  const order=(keys:readonly string[])=>[...keys].sort((a,b)=>distanceToCityTile(a,x,z)-distanceToCityTile(b,x,z));
  return [...order(core),...order(outer.filter(k=>!near.has(k)))];
}
export function chooseCityBuild(coreMissing:boolean,coreAvailable:boolean,outerAvailable:boolean,detailAvailable:boolean,preferDetail:boolean):'core'|'outer'|'detail'|'none'{
  if(coreMissing)return coreAvailable?'core':'none';
  if(detailAvailable&&(preferDetail||!outerAvailable))return 'detail';
  if(outerAvailable)return 'outer';
  return 'none';
}

// 110 m exceeds the current 88 m web-anchor range and 72 m zip range.
export function collisionCriticalTiles(core:readonly string[],x:number,z:number,range=110){
  return core.filter(k=>distanceToCityTile(k,x,z)<=range);
}
