'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {loadAudioSettings,audioChannelGain,type AudioSettings} from '@/lib/game/audioSettings';
const MENU_MUSIC='/audio/music_menu.mp3';
export function useTitleMusic(active:boolean,studio=false){
 const audio=useRef<HTMLAudioElement|null>(null),wanted=useRef(true),activeRef=useRef(active);
 const [playing,setPlaying]=useState(false);
 const fadeFrame=useRef(0);
 const cancelFade=useCallback(()=>{if(fadeFrame.current)cancelAnimationFrame(fadeFrame.current);fadeFrame.current=0;},[]);
 activeRef.current=active;
 const ensure=useCallback(()=>{
  if(!audio.current){const el=new Audio(MENU_MUSIC);el.loop=true;el.preload='auto';el.volume=0;
   el.addEventListener('playing',()=>{if(audio.current===el)setPlaying(true);});
   el.addEventListener('pause',()=>{if(audio.current===el)setPlaying(false);});
   el.addEventListener('error',()=>{if(audio.current===el)setPlaying(false);});
   audio.current=el;
  }
  return audio.current;
 },[]);
 const start=useCallback(()=>{
  const el=ensure();
  void el.play().catch(()=>{if(audio.current===el)setPlaying(false);});
 },[ensure]);
 const prime=useCallback(()=>{if(wanted.current){const el=ensure();el.volume=.16*audioChannelGain(loadAudioSettings(),'music');start();}},[ensure,start]);
 const stop=useCallback(()=>{cancelFade();audio.current?.pause();setPlaying(false);},[cancelFade]);
 const applySettings=useCallback((settings:AudioSettings)=>{
  cancelFade();
  if(audio.current)audio.current.volume=activeRef.current?(studio ? .16 : .23)*audioChannelGain(settings,'music'):0;
 },[cancelFade,studio]);
 useEffect(()=>{
  if(!active){stop();return;}
  const el=ensure();cancelFade();
  const target=(studio ? .16 : .23)*audioChannelGain(loadAudioSettings(),'music');
  if(wanted.current){
   const initial=el.paused?0:el.volume;
   if(el.paused){try{el.currentTime=0;}catch{}}
   el.volume=initial;start();
   const begin=performance.now();
   const fade=(now:number)=>{
    if(!activeRef.current||!wanted.current||audio.current!==el)return;
    const f=Math.min(1,Math.max(0,(now-begin)/950));el.volume=initial+(target-initial)*f*f*(3-2*f);
    fadeFrame.current=f<1?requestAnimationFrame(fade):0;
   };
   fadeFrame.current=requestAnimationFrame(fade);
  }else applySettings(loadAudioSettings());
  // Browsers may refuse autoplay without a gesture (e.g. a reload).
  const retry=()=>{if(wanted.current&&el.paused)start();};
  window.addEventListener('pointerdown',retry);window.addEventListener('keydown',retry);
  return()=>{cancelFade();window.removeEventListener('pointerdown',retry);window.removeEventListener('keydown',retry);};
 },[active,studio,ensure,applySettings,start,stop,cancelFade]);
 useEffect(()=>()=>{cancelFade();const el=audio.current;audio.current=null;if(el){el.pause();el.removeAttribute('src');el.load();}},[cancelFade]);
 const toggle=useCallback(()=>{
  const el=ensure();
  if(!el.paused){wanted.current=false;stop();}
  else{wanted.current=true;applySettings(loadAudioSettings());start();}
 },[ensure,stop,applySettings,start]);
 return {playing,toggle,prime,stop,applySettings};
}
