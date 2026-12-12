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
  const rings=outline.rings.filter(r=>r.length>=6&&r.length%2===0).map(r=>{
    let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity;
    for(let i=0;i<r.length;i+=2){minX=Math.min(minX,r[i]);maxX=Math.max(maxX,r[i]);minZ=Math.min(minZ,r[i+1]);maxZ=Math.max(maxZ,r[i+1]);}
    return {r,minX,maxX,minZ,maxZ};
  });
  return (x,z)=>rings.some(({r,minX,maxX,minZ,maxZ})=>{
    if(x<minX||x>maxX||z<minZ||z>maxZ)return false;
    let inside=false;
    for(let i=0,j=r.length-2;i<r.length;j=i,i+=2)
      if((r[i+1]>z)!==(r[j+1]>z)&&x<(r[j]-r[i])*(z-r[i+1])/(r[j+1]-r[i+1])+r[i])inside=!inside;
    return inside;
  });
}
