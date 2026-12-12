export function citySoundMix(height:number,rain:boolean,night:boolean){
  const h=Math.max(0,height);
  return {street:(night?.095:.14)/(1+h/28)*(rain?.78:1),rain:rain?.045:0};
}
export function pedestrianYield(distance:number,verticalDistance:number,closingSpeed:number){
  if(verticalDistance>2.5||closingSpeed<2.5)return 1;
  return Math.max(0,Math.min(1,(distance-2.5)/4));
}
export function mayRecycleTraffic(remaining:number,speed:number,distanceToPlayer:number){
  return remaining<.25&&speed<.3&&distanceToPlayer>95;
}
