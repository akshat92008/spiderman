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


/** Prioritize collision-critical tiles, then the direction of travel. */
export function traversalRequiredTiles(x:number,z:number,known:ReadonlySet<string>,clearance=92,size=256):string[]{
 const cx=Math.floor(x/size),cz=Math.floor(z/size),out:string[]=[];
 const radius=Math.ceil(clearance/size);
 for(let tx=cx-radius;tx<=cx+radius;tx++)for(let tz=cz-radius;tz<=cz+radius;tz++){
  const key=tx+'_'+tz;
  if(known.has(key)&&distanceToCityTile(key,x,z,size)<=clearance)out.push(key);
 }
 return out.sort((a,b)=>distanceToCityTile(a,x,z,size)-distanceToCityTile(b,x,z,size)||a.localeCompare(b));
}
export function traversalTilesReady(x:number,z:number,known:ReadonlySet<string>,resident:ReadonlySet<string>|ReadonlyMap<string,unknown>):boolean{
 return known.has(Math.floor(x/256)+'_'+Math.floor(z/256))&&traversalRequiredTiles(x,z,known).every(k=>resident.has(k));
}
export function prioritizedCityTiles(wanted:readonly string[],x:number,z:number,vx:number,vz:number):string[]{
 const speed=Math.hypot(vx,vz),lead=Math.min(145,speed*2.5),dx=speed>.1?vx/speed*lead:0,dz=speed>.1?vz/speed*lead:0;
 return [...wanted].sort((a,b)=>{
  const da=distanceToCityTile(a,x,z),db=distanceToCityTile(b,x,z);
  const criticalA=da<=92,criticalB=db<=92;
  if(criticalA!==criticalB)return criticalA?-1:1;
  const score=(k:string,d:number)=>criticalA?d:Math.min(d,distanceToCityTile(k,x+dx,z+dz))+.18*d;
  return score(a,da)-score(b,db)||a.localeCompare(b);
 });
}
export function streamingBuildBudget(criticalReady:boolean,highQuality:boolean):number{
 return criticalReady?1:highQuality?2:2;
}
