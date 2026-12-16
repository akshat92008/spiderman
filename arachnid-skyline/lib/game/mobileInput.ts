export type TouchAction='jump'|'sprint'|'swing'|'attack'|'zip'|'web'|'finisher'|'dive'|'dodge'|'trick'|'power'|'scan';
export type TouchControlsMode='auto'|'on'|'off';
const TOUCH_STORAGE_KEY='skyline_touch_controls';
const TOUCH_CHANGE_EVENT='skyline-touch-change';

/** Read saved mobile touch overlay mode ('auto' | 'on' | 'off'). */
export function getTouchControlsMode():TouchControlsMode{
 if(typeof window==='undefined')return 'auto';
 try{
  const saved=window.localStorage.getItem(TOUCH_STORAGE_KEY);
  if(saved==='on'||saved==='off'||saved==='auto')return saved;
 }catch{}
 return 'auto';
}

/** Persist mobile touch overlay preference and notify live HUD/engine listeners. */
export function setTouchControlsMode(mode:TouchControlsMode):void{
 if(typeof window==='undefined')return;
 try{window.localStorage.setItem(TOUCH_STORAGE_KEY,mode);}catch{}
 window.dispatchEvent(new Event(TOUCH_CHANGE_EVENT));
}

/** Determine whether on-screen touch controls should currently be shown. */
export function shouldShowTouchControls():boolean{
 if(typeof window==='undefined')return false;
 if(new URLSearchParams(window.location.search).get('touch')==='1')return true;
 const mode=getTouchControlsMode();
 if(mode==='on')return true;
 if(mode==='off')return false;
 return window.matchMedia('(pointer:coarse)').matches||(typeof navigator!=='undefined'&&navigator.maxTouchPoints>0);
}

/** Subscribe to both hardware pointer changes and user Touch UI preference toggles. */
export function subscribeTouchControls(onChange:()=>void):()=>void{
 if(typeof window==='undefined')return()=>{};
 const query=window.matchMedia('(pointer:coarse)');
 query.addEventListener('change',onChange);
 window.addEventListener(TOUCH_CHANGE_EVENT,onChange);
 return()=>{
  query.removeEventListener('change',onChange);
  window.removeEventListener(TOUCH_CHANGE_EVENT,onChange);
 };
}

export class MobileInput {
 moveX=0;moveZ=0;
 private held=new Set<TouchAction>();private edges=new Set<TouchAction>();
 setMove(x:number,z:number){x=Number.isFinite(x)?x:0;z=Number.isFinite(z)?z:0;const length=Math.max(1,Math.hypot(x,z));this.moveX=x/length;this.moveZ=z/length;}
 set(action:TouchAction,down:boolean){if(down){if(!this.held.has(action))this.edges.add(action);this.held.add(action);}else this.held.delete(action);}
 down(action:TouchAction){return this.held.has(action);}
 pressed(action:TouchAction){return this.edges.has(action);}
 consume(){this.edges.clear();}
 reset(){this.setMove(0,0);this.held.clear();this.edges.clear();}
}
