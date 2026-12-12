// Keep raw frame intervals (including stalls), not clamped simulation delta.
export function summarizeFrameTimes(ms:readonly number[]){
  const sorted=ms.filter(n=>Number.isFinite(n)&&n>0).sort((a,b)=>a-b);
  if(!sorted.length)return {fps:0,p95Ms:0,maxMs:0,stalls:0,frames:0};
  const total=sorted.reduce((a,b)=>a+b,0);
  const round=(n:number)=>Math.round(n*100)/100;
  return {fps:round(sorted.length*1000/total),p95Ms:round(sorted[Math.ceil(sorted.length*.95)-1]),maxMs:round(sorted[sorted.length-1]),stalls:sorted.filter(n=>n>100).length,frames:sorted.length};
}
