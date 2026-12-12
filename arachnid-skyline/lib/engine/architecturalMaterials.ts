import * as THREE from 'three';
import type { WeatherMode } from '../game/types';

type RGB=[number,number,number];
const palettes:{wall:RGB;frame:RGB;glass:RGB;style:'glass'|'stone'|'brick'}[]=[
  {wall:[101,116,127],frame:[118,129,134],glass:[58,88,106],style:'glass'},
  {wall:[126,130,128],frame:[142,147,146],glass:[72,96,109],style:'glass'},
  {wall:[169,159,144],frame:[194,184,166],glass:[61,77,84],style:'stone'},
  {wall:[150,148,141],frame:[178,175,166],glass:[65,82,90],style:'stone'},
  {wall:[124,85,70],frame:[158,141,119],glass:[57,69,77],style:'brick'},
  {wall:[137,112,96],frame:[174,158,142],glass:[62,76,85],style:'brick'}
];
export function facadeVariant(style:string,id:string):number{
  let h=2166136261;for(let i=0;i<id.length;i++)h=Math.imul(h^id.charCodeAt(i),16777619);
  return (style==='glass_tower'?0:style==='art_deco'?2:4)+(h>>>0)%2;
}
export const FACADE_SPANS:readonly [number,number][]=[[19.2,25.6],[19.2,25.6],[19.2,25.6],[19.2,25.6],[16,25.6],[16,25.6]];
function rgb(a:RGB,d=0){return 'rgb('+a.map(v=>Math.max(0,Math.min(255,Math.round(v+d)))).join(',')+')';}
function canvas(w:number,h:number){const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d');if(!ctx)throw Error('Canvas2D unavailable');return {c,ctx};}
function rng(seed:number){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
function texture(c:HTMLCanvasElement,color:boolean){const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;t.anisotropy=4;return t;}
export function createArchitecturalMaterials(highQuality=true){
  const textures:THREE.Texture[]=[],materials:THREE.MeshStandardMaterial[]=[];
  let disposed=false;
  const make=(index:number,shop=false)=>{
    const p=palettes[index],rand=rng(4439+index*313+(shop?111:0));
    const size=512,resolution=highQuality?1024:512,{c,ctx}=canvas(resolution,resolution),{c:bump,ctx:b}=canvas(resolution,resolution),{c:rough,ctx:r}=canvas(resolution,resolution),{c:em,ctx:e}=canvas(size,size);
    for(const context of [ctx,b,r])context.scale(resolution/size,resolution/size);
    const isGlass=p.style==='glass'&&!shop;
    ctx.fillStyle=rgb(p.wall);ctx.fillRect(0,0,size,size);
    b.fillStyle='#999';b.fillRect(0,0,size,size);r.fillStyle=isGlass?'#8c8c8c':'#d5d5d5';r.fillRect(0,0,size,size);
    e.fillStyle='#000';e.fillRect(0,0,size,size);
    if(p.style==='brick'&&!shop){
      for(let y=0;y<size;y+=8)for(let x=-22;x<size;x+=44){const xx=x+(Math.floor(y/8)%2)*22;ctx.fillStyle=rgb(p.wall,(rand()-.5)*23);ctx.fillRect(xx+1,y+1,42,6);b.fillStyle='#aaaaaa';b.fillRect(xx+1,y+1,42,6);}
    }else{
      for(let y=0;y<size;y+=32){ctx.fillStyle=rgb(p.wall,-15);ctx.fillRect(0,y,size,1);b.fillStyle='#777';b.fillRect(0,y,size,1);}
    }
    // Mineral variation, weathering and imperfect window reflections; seeded, no per-frame noise.
    for(let k=0;k<(highQuality?16000:6000);k++){const x=rand()*size,y=rand()*size;ctx.fillStyle=rand()<.5?'rgba(255,255,255,.045)':'rgba(20,24,29,.055)';ctx.fillRect(x,y,1+rand()*4,1+rand()*2);}
    const wallMask=new Path2D();wallMask.rect(0,0,size,size);
    const cols=shop?4:8,rows=shop?1:8,cw=size/cols,ch=size/rows;
    for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
      const x=col*cw,y=row*ch;
      const inset=isGlass?3:shop?7:12;
      const top=shop?76:isGlass?3:8,bottom=shop?39:isGlass?8:15;
      const wx=x+inset,wy=y+top,ww=cw-inset*2,wh=ch-top-bottom;
      wallMask.rect(wx-3,wy-3,ww+6,wh+6);
      ctx.fillStyle=rgb(p.frame,-24);ctx.fillRect(wx-2,wy-2,ww+4,wh+4);
      b.fillStyle='#666';b.fillRect(wx-2,wy-2,ww+4,wh+4);
      const g=ctx.createLinearGradient(wx,wy,wx+ww,wy+wh);const d=(rand()-.5)*38;
      g.addColorStop(0,rgb(p.glass,d+35));g.addColorStop(.55,rgb(p.glass,d));g.addColorStop(1,rgb(p.glass,d-24));
      ctx.fillStyle=g;ctx.fillRect(wx,wy,ww,wh);
      // Subtle sky reflection and differentiated lower glass, without emissive daytime windows.
      const reflection=ctx.createLinearGradient(wx,wy,wx+ww,wy+wh);
      reflection.addColorStop(0,'rgba(200,220,231,.22)');reflection.addColorStop(.38,'rgba(165,192,207,.05)');reflection.addColorStop(.4,'rgba(24,36,48,.12)');reflection.addColorStop(1,'rgba(15,26,35,.22)');
      ctx.fillStyle=reflection;ctx.fillRect(wx,wy,ww,wh);
      r.fillStyle=isGlass?'#484848':'#666';r.fillRect(wx,wy,ww,wh);b.fillStyle='#777';b.fillRect(wx,wy,ww,wh);
      if(rand()<.23){ctx.fillStyle='rgba(170,167,149,.3)';ctx.fillRect(wx+2,wy+2,ww-4,wh*.58);}
      ctx.fillStyle=rgb(p.frame,-29);ctx.fillRect(wx+ww/2-1,wy,2,wh);ctx.fillRect(wx,wy+wh*.63,ww,1.5);
      ctx.fillStyle=rgb(p.frame,12);ctx.fillRect(wx-3,wy+wh,ww+6,shop?5:3);
      if(!isGlass&&!shop){ctx.fillStyle=rgb(p.wall,-24);ctx.fillRect(wx-4,wy+wh+3,ww+8,2);ctx.fillStyle=rgb(p.wall,15);ctx.fillRect(wx-3,wy-4,ww+6,1.5);}
      b.fillStyle='#b9b9b9';b.fillRect(wx-3,wy+wh,ww+6,3);
      if(rand()<.18){e.fillStyle=shop?'#ae8d66':'#78624a';e.fillRect(wx+2,wy+2,ww-4,wh-4);}
      if(!isGlass&&!shop){ctx.fillStyle=rgb(p.wall,-18);ctx.fillRect(x,y+ch-3,cw,2);}
      if(shop){
        const signs=['MARKET','CAFE','DELI','STUDIO'];ctx.fillStyle=['#394b46','#6b493c','#465061','#59554c'][(index+col)%4];ctx.fillRect(x+4,15,cw-8,45);
        ctx.font='bold 15px Arial';ctx.textAlign='center';ctx.fillStyle='#ddd8cb';ctx.fillText(signs[(index+col)%4],x+cw/2,43);
        ctx.fillStyle='rgba(12,20,24,.25)';ctx.fillRect(wx+3,wy+wh*.72,ww-6,wh*.22);
      }
    }
    const maps=[texture(c,true),texture(bump,false),texture(rough,false),texture(em,true)];textures.push(...maps);
    const m=new THREE.MeshStandardMaterial({map:maps[0],bumpMap:maps[1],bumpScale:isGlass?.035:.10,roughnessMap:maps[2],roughness:1,metalness:isGlass?.34:.03,envMapIntensity:isGlass?.95:.28,emissiveMap:maps[3],emissive:0xffddb1,emissiveIntensity:0,side:THREE.DoubleSide});
    // Layer supplied surface photography onto masonry only, retaining the authored windows.
    if(!isGlass&&!shop){
      const img=new Image();
      img.onload=()=>{
        if(disposed)return;
        ctx.save();ctx.clip(wallMask,'evenodd');ctx.globalCompositeOperation='soft-light';ctx.globalAlpha=.42;
        const tileSize=p.style==='brick'?128:256;
        for(let y=0;y<size;y+=tileSize)for(let x=0;x<size;x+=tileSize)ctx.drawImage(img,x,y,tileSize,tileSize);
        ctx.restore();maps[0].needsUpdate=true;
      };
      img.src='/textures/nyc/'+(p.style==='brick'?'brick_d.jpg':'stone_d.jpg');
    }
    materials.push(m);return m;
  };
  const facades=palettes.map((_,i)=>make(i));
  const storefronts=[make(2,true),make(4,true)];
  return {facades,storefronts,setWeather(mode:WeatherMode){for(const m of materials)m.emissiveIntensity=mode==='night'?.42:mode==='rain'?.12:0;},dispose(){disposed=true;materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());}};
}
