'use client';
import {useState} from 'react';
import Image from 'next/image';
import type {CommsMessage} from '@/lib/game/types';
type Portrait=CommsMessage['portrait'];
const portraits:Record<Portrait,[string,string,string]>={
 hero:['spiderman.jpg','Spider-Man','#d84b53'],hulk:['hulk.jpg','Hulk','#71bd70'],hulkbuster:['hulkbuster.jpg','Hulkbuster','#d4a253'],maya:['mj.svg','MJ Watson','#c77b69'],captain:['yuri.svg','Captain Yuri Watanabe','#7f9fc4'],vulture:['vulture.jpg','Vulture','#75a38d'],rhino:['rhino.jpg','Rhino','#c0a578'],venom:['venom.jpg','Venom','#a2a1bc'],doom:['doom.jpg','Doctor Doom','#7bab91'],shocker:['shocker.jpg','Shocker','#d1a551'],lizard:['lizard.jpg','Lizard','#78aa79'],darkseid:['darkseid.svg','Darkseid','#e65c61'],abomination:['abomination.svg','Abomination','#84cc16'],tony:['tony.jpg','Tony Stark','#89a9cb']
};
export const portraitFile=(id:Portrait)=>portraits[id][0];
interface Props {portrait:Portrait;size?:number;className?:string}
function Face({portrait,size=44,className=''}:Props){
 const [failed,setFailed]=useState(false);const [file,name,accent]=portraits[portrait];
 return <span data-testid={'character-portrait-'+portrait} className={'relative flex shrink-0 items-center justify-center overflow-hidden rounded-sm border bg-slate-900 '+className} style={{width:size,height:size,borderColor:accent}}>
 {failed?<span role="img" aria-label={name} className="font-bold text-xs" style={{color:accent}}>{name.split(' ').map(s=>s[0]).join('').slice(0,2)}</span>:<Image src={'/images/portraits/'+file} alt={name} width={size} height={size} className="h-full w-full object-cover" onError={()=>setFailed(true)}/>}
 </span>;
}
export default function CharacterPortrait(props:Props){return <Face key={props.portrait} {...props}/>;}
