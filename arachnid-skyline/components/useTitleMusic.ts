'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {loadAudioSettings,audioChannelGain,type AudioSettings} from '@/lib/game/audioSettings';
const MENU_MUSIC='/audio/music_menu.mp3';
export function useTitleMusic(active:boolean){
 const audio=useRef<HTMLAudioElement|null>(null),wanted=useRef(true),activeRef=useRef(active);
 const [playing,setPlaying]=useState(false);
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
 const prime=useCallback(()=>{if(wanted.current){const el=ensure();el.volume=0;start();}},[ensure,start]);
 const stop=useCallback(()=>{audio.current?.pause();setPlaying(false);},[]);
 const applySettings=useCallback((settings:AudioSettings)=>{
  if(audio.current)audio.current.volume=activeRef.current?.23*audioChannelGain(settings,'music'):0;
 },[]);
 useEffect(()=>{
  if(!active){stop();return;}
  const el=ensure();applySettings(loadAudioSettings());
  if(wanted.current){try{el.currentTime=0;}catch{}start();}
  // Browsers may refuse autoplay without a gesture (e.g. a reload).
  const retry=()=>{if(wanted.current&&el.paused)start();};
  window.addEventListener('pointerdown',retry);window.addEventListener('keydown',retry);
  return()=>{window.removeEventListener('pointerdown',retry);window.removeEventListener('keydown',retry);};
 },[active,ensure,applySettings,start,stop]);
 useEffect(()=>()=>{const el=audio.current;audio.current=null;if(el){el.pause();el.removeAttribute('src');el.load();}},[]);
 const toggle=useCallback(()=>{
  const el=ensure();
  if(!el.paused){wanted.current=false;stop();}
  else{wanted.current=true;applySettings(loadAudioSettings());start();}
 },[ensure,stop,applySettings,start]);
 return {playing,toggle,prime,stop,applySettings};
}
