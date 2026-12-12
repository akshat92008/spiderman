import type {TileJson} from './manhattanData';
export interface StreetSegment {id:string;ax:number;az:number;bx:number;bz:number;width:number;length:number;dx:number;dz:number}
const WIDTH:Record<string,number>={primary:14,secondary:11,tertiary:9,residential:7,unclassified:7};
export function streetSegments(tile:TileJson,minLength=14):StreetSegment[]{
  const result:StreetSegment[]=[];
  for(const [index,road] of (tile.roads??[]).entries()){
    if(road.b||!WIDTH[road.c])continue;
    const width=Math.max(5,Math.min(30,road.w?road.w/10:WIDTH[road.c]));
    for(let i=0;i+3<road.p.length;i+=2){
      const ax=tile.x*256+road.p[i]/10,az=tile.z*256+road.p[i+1]/10,bx=tile.x*256+road.p[i+2]/10,bz=tile.z*256+road.p[i+3]/10;
      const length=Math.hypot(bx-ax,bz-az);if(length<minLength||!Number.isFinite(length))continue;
      const dx=(bx-ax)/length,dz=(bz-az)/length;
      const count=Math.ceil(length/80);
      for(let n=0;n<count;n++){
        const a=length*n/count,b=length*(n+1)/count;
        result.push({id:tile.x+'_'+tile.z+'_'+index+'_'+i+'_'+n,ax:ax+dx*a,az:az+dz*a,bx:ax+dx*b,bz:az+dz*b,width,length:b-a,dx,dz});
      }
    }
  }
  return result;
}
export function streetPoint(s:StreetSegment,t:number,offset:number){
  return {x:s.ax+(s.bx-s.ax)*t-s.dz*offset,z:s.az+(s.bz-s.az)*t+s.dx*offset};
}
