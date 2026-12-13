export type NavigationPin={x:number;z:number;label:string};
export function navigationBearing(player:{x:number;z:number},yaw:number,target:{x:number;z:number}){
 const dx=target.x-player.x,dz=target.z-player.z;
 const absolute=Math.atan2(dx,-dz);
 const degrees=((absolute+yaw)*180/Math.PI+540)%360-180;
 const direction=['N','NE','E','SE','S','SW','W','NW'][Math.round((absolute*180/Math.PI+360)/45)%8];
 return {distance:Math.hypot(dx,dz),degrees,direction};
}
export function mapPoint(x:number,y:number,width:number,height:number,center:{x:number;z:number},span:number){
 const scale=span/Math.max(1,Math.min(width,height));
 return {x:center.x+(x-width/2)*scale,z:center.z+(y-height/2)*scale};
}
