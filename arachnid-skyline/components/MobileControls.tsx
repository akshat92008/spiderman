'use client';
import {useEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from 'react';
import type {TouchAction} from '@/lib/game/mobileInput';
import type {PlayableHeroId} from '@/lib/game/types';
type Props={hero:PlayableHeroId;onMove:(x:number,z:number)=>void;onLook:(dx:number,dy:number)=>void;onAction:(action:TouchAction,down:boolean)=>void;onReset:()=>void;onGadget:()=>void};
const buttons:{action:TouchAction;label:string}[]=[{action:'swing',label:'Swing'},{action:'jump',label:'Jump'},{action:'attack',label:'Attack'},{action:'web',label:'Web'},{action:'dodge',label:'Dodge'},{action:'zip',label:'Zip'},{action:'finisher',label:'Finish'},{action:'scan',label:'Scan'},{action:'sprint',label:'Sprint'},{action:'dive',label:'Dive'},{action:'power',label:'Power'},{action:'trick',label:'Trick'}];
const primaryActions=new Set<TouchAction>(['attack','swing','jump','dodge','finisher']);
const pulseHaptic=(action:TouchAction)=>{
 try{
  const ms=action==='finisher'||action==='power'?16:primaryActions.has(action)?10:6;
  navigator.vibrate?.(ms);
 }catch{}
};
export default function MobileControls({hero,onMove,onLook,onAction,onReset,onGadget}:Props){
 const [visible,setVisible]=useState(false),[knob,setKnob]=useState({x:0,y:0}),[pressed,setPressed]=useState<TouchAction[]>([]);
 const movement=useRef<number|null>(null),look=useRef<{id:number;x:number;y:number}|null>(null),actions=useRef(new Map<number,TouchAction>());
 const callbacks=useRef({onMove,onLook,onAction,onReset});callbacks.current={onMove,onLook,onAction,onReset};
 const syncPressed=()=>setPressed([...new Set(actions.current.values())]);
 useEffect(()=>{const q=matchMedia('(pointer:coarse)'),refresh=()=>setVisible(q.matches||new URLSearchParams(location.search).get('touch')==='1');
 const reset=()=>{movement.current=null;look.current=null;actions.current.clear();setPressed([]);setKnob({x:0,y:0});callbacks.current.onReset();};
 refresh();q.addEventListener('change',refresh);window.addEventListener('blur',reset);document.addEventListener('visibilitychange',reset);
 return()=>{q.removeEventListener('change',refresh);window.removeEventListener('blur',reset);document.removeEventListener('visibilitychange',reset);callbacks.current.onReset();};
 },[]);
 if(!visible)return null;
 const move=(e:ReactPointerEvent<HTMLDivElement>)=>{const r=e.currentTarget.getBoundingClientRect(),radius=r.width*.38,dx=(e.clientX-r.left-r.width/2)/radius,dy=(e.clientY-r.top-r.height/2)/radius,length=Math.max(1,Math.hypot(dx,dy));setKnob({x:dx/length*radius,y:dy/length*radius});onMove(dx/length,-dy/length);};
 const releaseMove=(e:ReactPointerEvent<HTMLDivElement>)=>{if(movement.current!==e.pointerId)return;movement.current=null;setKnob({x:0,y:0});onMove(0,0);};
 const releaseLook=(e:ReactPointerEvent<HTMLDivElement>)=>{if(look.current?.id===e.pointerId)look.current=null;};
 const releaseAction=(e:ReactPointerEvent<HTMLButtonElement>)=>{const action=actions.current.get(e.pointerId);if(!action)return;actions.current.delete(e.pointerId);syncPressed();if(![...actions.current.values()].includes(action))onAction(action,false);};
 return <div data-testid="mobile-controls" className="absolute inset-0 z-[35] pointer-events-none select-none" style={{touchAction:'none'}}>
 <div data-testid="touch-look" aria-label="Drag to rotate camera" className="absolute left-[34%] right-0 top-[20%] bottom-[22%] pointer-events-auto" style={{touchAction:'none'}}
 onPointerDown={e=>{if(look.current)return;e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);look.current={id:e.pointerId,x:e.clientX,y:e.clientY};}}
 onPointerMove={e=>{const l=look.current;if(l?.id!==e.pointerId)return;onLook(e.clientX-l.x,e.clientY-l.y);look.current={id:e.pointerId,x:e.clientX,y:e.clientY};}}
 onPointerUp={releaseLook} onPointerCancel={releaseLook} onLostPointerCapture={releaseLook}/>
 <div data-testid="touch-move" aria-label="Movement joystick" className="absolute rounded-full border-2 border-white/35 bg-slate-950/50 shadow-[0_0_24px_rgba(0,0,0,0.45)] pointer-events-auto" style={{left:'max(14px, env(safe-area-inset-left))',bottom:'max(20px, env(safe-area-inset-bottom))',width:'clamp(96px, 24vmin, 142px)',aspectRatio:'1',touchAction:'none'}}
 onPointerDown={e=>{if(movement.current!==null)return;e.preventDefault();movement.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);move(e);}}
 onPointerMove={e=>{if(movement.current===e.pointerId)move(e);}} onPointerUp={releaseMove} onPointerCancel={releaseMove} onLostPointerCapture={releaseMove}>
 <div className="absolute inset-[28%] rounded-full border border-white/60 bg-white/25 shadow-inner" style={{transform:'translate('+knob.x+'px,'+knob.y+'px)'}}/>
 </div>
 <button type="button" data-testid="touch-gadget" className="absolute rounded-md border border-white/35 bg-slate-950/85 px-3 py-2 text-xs font-bold text-white shadow-lg active:scale-95 transition-transform duration-75 pointer-events-auto" style={{right:'max(12px, env(safe-area-inset-right))',bottom:'calc(max(12px, env(safe-area-inset-bottom)) + 3 * clamp(42px, 10vmin, 62px) + 18px)'}} onClick={()=>{try{navigator.vibrate?.(8);}catch{}onGadget();}}>Gadgets</button>
 <div className="absolute grid grid-cols-4 gap-1.5 pointer-events-auto" style={{right:'max(10px, env(safe-area-inset-right))',bottom:'max(12px, env(safe-area-inset-bottom))',touchAction:'none'}}>
 {buttons.map(({action,label})=>{
  const isPressed=pressed.includes(action);
  const isPrimary=['attack','swing','jump'].includes(action);
  return <button key={action} type="button" data-testid={'touch-'+action} aria-label={label} className={'rounded-xl border text-white font-bold text-[10px] tracking-tight transition-transform duration-75 '+(isPressed?'scale-90 bg-red-600/90 border-white shadow-[0_0_12px_rgba(248,113,113,0.7)]':isPrimary?'bg-red-900/80 border-red-300/45 shadow-md':'bg-slate-950/75 border-white/30')} style={{width:'clamp(42px, 10vmin, 62px)',height:'clamp(42px, 10vmin, 62px)',touchAction:'none'}}
  onContextMenu={e=>e.preventDefault()} onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);actions.current.set(e.pointerId,action);syncPressed();pulseHaptic(action);onAction(action,true);}} onPointerUp={releaseAction} onPointerCancel={releaseAction} onLostPointerCapture={releaseAction}>{hero!=='spiderman'&&action==='swing'?'Fly / leap':hero!=='spiderman'&&action==='web'?'Special':label}</button>;
 })}
 </div></div>;
}
