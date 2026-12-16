import * as THREE from 'three';
import type {WeatherMode} from '../game/types';
type Palette={sky:number;horizon:number;ground:number;building:number;sun:number};
const palette:Record<WeatherMode,Palette>={sunset:{sky:0x659acb,horizon:0xf4d6b5,ground:0x4c4b48,building:0x526373,sun:0xffe8c9},night:{sky:0x07132a,horizon:0x2a4161,ground:0x151d28,building:0x1a2538,sun:0x829ab9},rain:{sky:0x596b82,horizon:0x9daab2,ground:0x303b44,building:0x384958,sun:0xb8c4ce}};
export function createOutdoorReflections(renderer:THREE.WebGLRenderer){
  const cache=new Map<WeatherMode,THREE.WebGLRenderTarget>();
  function get(mode:WeatherMode){
    const old=cache.get(mode);if(old)return old.texture;
    const c=document.createElement('canvas');c.width=512;c.height=256;
    const ctx=c.getContext('2d')!,p=palette[mode],hex=(n:number)=>'#'+n.toString(16).padStart(6,'0');
    const grad=ctx.createLinearGradient(0,0,0,256);grad.addColorStop(0,hex(p.sky));grad.addColorStop(.45,hex(p.horizon));grad.addColorStop(.53,hex(p.horizon));grad.addColorStop(.65,hex(p.ground));grad.addColorStop(1,hex(p.ground));ctx.fillStyle=grad;ctx.fillRect(0,0,512,256);
    // Distant skyline in the reflection environment only, not new playable geometry.
    let seed=92008;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    for(let x=0;x<512;){const w=5+Math.floor(rand()*11),height=5+rand()*27;ctx.fillStyle=hex(p.building);ctx.globalAlpha=.42+rand()*.5;ctx.fillRect(x,132-height,w,18+height);
      if(mode==='night'){ctx.globalAlpha=.4;ctx.fillStyle='#a89979';for(let yy=134-height;yy<130;yy+=4)for(let xx=x+1;xx<x+w-1;xx+=3)if(rand()<.24)ctx.fillRect(xx,yy,1,1);}
      x+=w+1;}
    ctx.globalAlpha=1;const glow=ctx.createRadialGradient(328,91,1,328,91,mode==='sunset'?64:32);glow.addColorStop(0,hex(p.sun));glow.addColorStop(.55,hex(p.horizon));glow.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=glow;ctx.fillRect(260,24,136,136);
    const texture=new THREE.CanvasTexture(c);texture.mapping=THREE.EquirectangularReflectionMapping;texture.colorSpace=THREE.SRGBColorSpace;
    const gen=new THREE.PMREMGenerator(renderer),target=gen.fromEquirectangular(texture);texture.dispose();gen.dispose();cache.set(mode,target);return target.texture;
  }
  return {get,dispose(){for(const t of cache.values())t.dispose();cache.clear();}};
}
