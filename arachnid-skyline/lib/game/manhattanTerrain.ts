export interface TerrainGrid {v:number;originX:number;originZ:number;step:number;nx:number;nz:number;h:number[]}
export interface LandOutline {v:number;rings:number[][]}

export function createTerrainSampler(grid:TerrainGrid):(x:number,z:number)=>number{
  if(grid.v!==1||!Number.isFinite(grid.step)||grid.step<=0||!Number.isFinite(grid.originX)||!Number.isFinite(grid.originZ)||!Number.isInteger(grid.nx)||!Number.isInteger(grid.nz)||grid.nx<2||grid.nz<2||grid.h.length!==grid.nx*grid.nz||!grid.h.every(Number.isFinite))throw Error('Invalid source terrain grid');
  const heights=Int16Array.from(grid.h);
  return (x,z)=>{
    const fx=Math.max(0,Math.min(grid.nx-1,(x-grid.originX)/grid.step));
    const fz=Math.max(0,Math.min(grid.nz-1,(z-grid.originZ)/grid.step));
    const ix=Math.min(grid.nx-2,Math.floor(fx)),iz=Math.min(grid.nz-2,Math.floor(fz));
    const tx=fx-ix,tz=fz-iz,k=iz*grid.nx+ix;
    const a=heights[k]*(1-tx)+heights[k+1]*tx;
    const b=heights[k+grid.nx]*(1-tx)+heights[k+grid.nx+1]*tx;
    return (a*(1-tz)+b*tz)/10;
  };
}
export function createLandSampler(outline:LandOutline):(x:number,z:number)=>boolean{
  if(outline.v!==1||!outline.rings.length)throw Error('Invalid shoreline data');
  const step=64;
  type Edge={ax:number;az:number;bx:number;bz:number};
  const rings=outline.rings.filter(r=>r.length>=6&&r.length%2===0).map(r=>{
    let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity;
    for(let i=0;i<r.length;i+=2){minX=Math.min(minX,r[i]);maxX=Math.max(maxX,r[i]);minZ=Math.min(minZ,r[i+1]);maxZ=Math.max(maxZ,r[i+1]);}
    const rows=new Map<number,Edge[]>(),long:Edge[]=[];
    for(let i=0,j=r.length-2;i<r.length;j=i,i+=2){
      const ax=r[i],az=r[i+1],bx=r[j],bz=r[j+1];
      if(az===bz)continue;
      const edge={ax,az,bx,bz},lo=Math.floor(Math.min(az,bz)/step),hi=Math.floor(Math.max(az,bz)/step);
      if(hi-lo>128){long.push(edge);continue;}
      for(let row=lo;row<=hi;row++){const list=rows.get(row);if(list)list.push(edge);else rows.set(row,[edge]);}
    }
    return {minX,maxX,minZ,maxZ,rows,long};
  });
  const crosses=(x:number,z:number,e:Edge)=>(e.az>z)!==(e.bz>z)&&x<(e.bx-e.ax)*(z-e.az)/(e.bz-e.az)+e.ax;
  return (x,z)=>rings.some(({minX,maxX,minZ,maxZ,rows,long})=>{
    if(x<minX||x>maxX||z<minZ||z>maxZ)return false;
    let inside=false;
    for(const e of rows.get(Math.floor(z/step))??[])if(crosses(x,z,e))inside=!inside;
    for(const e of long)if(crosses(x,z,e))inside=!inside;
    return inside;
  });
}
