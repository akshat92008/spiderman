import type {LandOutline} from './manhattanTerrain';
export interface ShoreEdge {ax:number;az:number;bx:number;bz:number}
// Split the surveyed outline at tile boundaries and into short DEM-following sections.
export function indexShoreEdges(outline:LandOutline,size=256){
  const result=new Map<string,ShoreEdge[]>();
  for(const ring of outline.rings){
    for(let i=0;i+1<ring.length;i+=2){
      const j=(i+2)%ring.length,ax=ring[i],az=ring[i+1],bx=ring[j],bz=ring[j+1];
      const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);
      if(!Number.isFinite(len)||len<.01)continue;
      const cuts=[0,1];
      for(const [a,d] of [[ax,dx],[az,dz]]){
        if(Math.abs(d)<1e-8)continue;
        for(let k=Math.floor(Math.min(a,a+d)/size)+1;k*size<Math.max(a,a+d);k++)cuts.push((k*size-a)/d);
      }
      cuts.sort((a,b)=>a-b);
      for(let k=1;k<cuts.length;k++){
        const lo=cuts[k-1],hi=cuts[k],count=Math.ceil(len*(hi-lo)/8);
        for(let n=0;n<count;n++){
          const u=lo+(hi-lo)*n/count,v=lo+(hi-lo)*(n+1)/count,m=(u+v)/2;
          const key=Math.floor((ax+dx*m)/size)+'_'+Math.floor((az+dz*m)/size);
          const edge={ax:ax+dx*u,az:az+dz*u,bx:ax+dx*v,bz:az+dz*v};
          const list=result.get(key);if(list)list.push(edge);else result.set(key,[edge]);
        }
      }
    }
  }
  return result;
}
