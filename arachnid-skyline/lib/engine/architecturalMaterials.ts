import * as THREE from 'three';
import type { WeatherMode } from '../game/types';
export {facadeVariant,FACADE_SPANS} from '../game/architectureLayout';

type RGB=[number,number,number];
const palettes:{wall:RGB;frame:RGB;glass:RGB;style:'glass'|'stone'|'brick'}[]=[
  {wall:[101,116,127],frame:[118,129,134],glass:[58,88,106],style:'glass'},
  {wall:[126,130,128],frame:[142,147,146],glass:[72,96,109],style:'glass'},
  {wall:[169,159,144],frame:[194,184,166],glass:[61,77,84],style:'stone'},
  {wall:[150,148,141],frame:[178,175,166],glass:[65,82,90],style:'stone'},
  {wall:[124,85,70],frame:[158,141,119],glass:[57,69,77],style:'brick'},
  {wall:[137,112,96],frame:[174,158,142],glass:[62,76,85],style:'brick'}
];

function rgb(a:RGB,d=0){return 'rgb('+a.map(v=>Math.max(0,Math.min(255,Math.round(v+d)))).join(',')+')';}
function canvas(w:number,h:number){const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d');if(!ctx)throw Error('Canvas2D unavailable');return {c,ctx};}
function rng(seed:number){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
function texture(c:HTMLCanvasElement,color:boolean){const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;t.anisotropy=8;return t;}
export function createArchitecturalMaterials(highQuality=true){
  const textures:THREE.Texture[]=[],materials:THREE.MeshStandardMaterial[]=[];
  let disposed=false,scanComposites=0;
  const make=(index:number,shop=false)=>{
    const p=palettes[index],rand=rng(4439+index*313+(shop?111:0));
    const size=512,resolution=highQuality?1024:512,{c,ctx}=canvas(resolution,resolution),{c:bump,ctx:b}=canvas(resolution,resolution),{c:rough,ctx:r}=canvas(resolution,resolution),{c:em,ctx:e}=canvas(size,size);
    for(const context of [ctx,b,r])context.scale(resolution/size,resolution/size);
    const isGlass=p.style==='glass'&&!shop;
    const masonry=canvas(size,size);masonry.ctx.fillStyle='#fff';masonry.ctx.fillRect(0,0,size,size);
    ctx.fillStyle=rgb(p.wall);ctx.fillRect(0,0,size,size);
    b.fillStyle='#999';b.fillRect(0,0,size,size);r.fillStyle=isGlass?'#8c8c8c':'#d5d5d5';r.fillRect(0,0,size,size);
    e.fillStyle='#000';e.fillRect(0,0,size,size);
    if(p.style==='brick'&&!shop){
      for(let y=0;y<size;y+=8)for(let x=-16;x<size;x+=32){const xx=x+(Math.floor(y/8)%2)*16;ctx.fillStyle=rgb(p.wall,(rand()-.5)*23);ctx.fillRect(xx+1,y+1,30,6);b.fillStyle='#aaaaaa';b.fillRect(xx+1,y+1,30,6);}
    }else{
      for(let y=0;y<size;y+=32){ctx.fillStyle=rgb(p.wall,-15);ctx.fillRect(0,y,size,1);b.fillStyle='#777';b.fillRect(0,y,size,1);}
    }
    // Mineral variation, weathering and imperfect window reflections; seeded, no per-frame noise.
    for(let k=0;k<16000;k++){const x=rand()*size,y=rand()*size;ctx.fillStyle=rand()<.5?'rgba(255,255,255,.045)':'rgba(20,24,29,.055)';ctx.fillRect(x,y,1+rand()*4,1+rand()*2);}
    const cols=shop?4:8,rows=shop?1:8,cw=size/cols,ch=size/rows;
    for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
      const x=col*cw,y=row*ch;
      const inset=isGlass?(index===0?3:2):shop?7:(index===2?15:index===3?10:index===4?12:8);
      const top=shop?76:isGlass?(index===1?16:3):index===2?5:index===5?18:8,bottom=shop?39:isGlass?(index===1?19:8):index===3?12:index===5?22:15;
      const wx=x+inset,wy=y+top,ww=cw-inset*2,wh=ch-top-bottom;
      ctx.fillStyle=rgb(p.frame,-24);ctx.fillRect(wx-2,wy-2,ww+4,wh+4);
      b.fillStyle='#666';b.fillRect(wx-2,wy-2,ww+4,wh+4);
      const g=ctx.createLinearGradient(wx,wy,wx+ww,wy+wh);const d=(rand()-.5)*48;
      g.addColorStop(0,rgb(p.glass,d+48));g.addColorStop(.36,rgb(p.glass,d+12));g.addColorStop(.72,rgb(p.glass,d-12));g.addColorStop(1,rgb(p.glass,d-32));
      ctx.fillStyle=g;ctx.fillRect(wx,wy,ww,wh);
      if(isGlass){
        const reflection=ctx.createLinearGradient(wx,wy,wx+ww,wy+wh);
        reflection.addColorStop(0,'rgba(211,228,239,.35)');reflection.addColorStop(.38,'rgba(165,192,207,.09)');reflection.addColorStop(.4,'rgba(24,36,48,.16)');reflection.addColorStop(1,'rgba(15,26,35,.28)');
        ctx.fillStyle=reflection;ctx.fillRect(wx,wy,ww,wh);
      }
      masonry.ctx.clearRect(wx-3,wy-3,ww+6,wh+7);r.fillStyle=isGlass?'#3c3c3c':'#666';r.fillRect(wx,wy,ww,wh);b.fillStyle='#777';b.fillRect(wx,wy,ww,wh);
      if(rand()<.25){
        const blind=wh*(.25+rand()*.5);ctx.fillStyle='rgba(170,167,149,.38)';ctx.fillRect(wx+2,wy+2,ww-4,blind);
        ctx.fillStyle='rgba(45,48,48,.19)';for(let yy=wy+4;yy<wy+blind;yy+=4)ctx.fillRect(wx+2,yy,ww-4,1);
      }else if(isGlass){
        ctx.fillStyle='rgba(188,207,212,.12)';ctx.beginPath();ctx.moveTo(wx,wy);ctx.lineTo(wx+ww*.45,wy);ctx.lineTo(wx+ww,wy+wh*.7);ctx.lineTo(wx+ww,wy+wh);ctx.closePath();ctx.fill();
      }
      ctx.fillStyle=rgb(p.frame,-29);if(index!==1||shop)ctx.fillRect(wx+ww/2-1,wy,2,wh);if(index!==5||shop)ctx.fillRect(wx,wy+wh*.63,ww,1.5);
      ctx.fillStyle=rgb(p.frame,12);ctx.fillRect(wx-3,wy+wh,ww+6,shop?5:3);
      // Baked sill shadows and frame highlights give depth without extra facade meshes.
      ctx.fillStyle='rgba(13,20,26,.22)';ctx.fillRect(wx-2,wy+wh+3,ww+4,3);
      ctx.fillStyle='rgba(232,239,242,.17)';ctx.fillRect(wx,wy,ww,1);ctx.fillRect(wx,wy,1,wh);
      b.fillStyle='#b9b9b9';b.fillRect(wx-3,wy+wh,ww+6,3);
      // Interior silhouettes and selective illumination instead of uniform glowing panes.
      if(rand()<(shop?.68:.24)){
        ctx.fillStyle=shop?'rgba(220,183,125,.24)':'rgba(205,180,138,.18)';ctx.fillRect(wx+2,wy+2,ww-4,wh-4);
        ctx.fillStyle='rgba(22,29,32,.38)';ctx.fillRect(wx+3,wy+wh*.78,ww-6,wh*.19);ctx.fillRect(wx+ww*.16,wy+wh*.58,ww*.25,wh*.21);
        e.fillStyle=shop?'#b38a55':'#9b7950';e.fillRect(wx+2,wy+2,ww-4,wh-4);e.fillStyle='#231b15';e.fillRect(wx+3,wy+wh*.78,ww-6,wh*.19);
      }
      if(!isGlass&&!shop){
        ctx.fillStyle=rgb(p.wall,-18);ctx.fillRect(x,y+ch-3,cw,2);
        if(index===2||index===3){
          ctx.fillStyle=rgb(p.frame,10);ctx.fillRect(x+2,y,3,ch);ctx.fillRect(x,y+ch-7,cw,3);
          b.fillStyle='#b2b2b2';b.fillRect(x+2,y,3,ch);b.fillRect(x,y+ch-7,cw,3);
          if(index===2){ctx.fillStyle=rgb(p.frame,15);ctx.fillRect(wx-4,wy-5,ww+8,3);}
        }else{
          ctx.fillStyle='rgba(37,30,25,.12)';ctx.fillRect(wx-2,wy+wh+4,ww+4,3);
        }
      }
      if(shop){
        // Recessed displays, shelves and pools of warm interior light.
        ctx.fillStyle='rgba(10,19,27,.42)';ctx.fillRect(wx+2,wy+2,ww-4,wh-4);
        for(let shelf=0;shelf<3;shelf++){
          const sy=wy+wh*(.5+shelf*.16);
          ctx.fillStyle='#303537';ctx.fillRect(wx+5,sy,ww*.56,5);
          for(let item=0;item<5;item++){
            const h=13+((item+row+col*3+shelf*2)%4)*6;
            ctx.fillStyle=['#90725a','#735a46','#6c7775','#bca383'][(item+shelf+col)%4];
            ctx.fillRect(wx+5+item*ww*.106,sy-h,ww*.078,h);
          }
        }
        for(const u of [.22,.76]){
          const sx=wx+ww*u;
          ctx.fillStyle='#292e30';ctx.fillRect(sx,wy,1,40);
          ctx.fillStyle='#eed9ac';ctx.fillRect(sx-8,wy+40,16,5);
          e.fillStyle='#ffdb9d';e.fillRect(sx-8,wy+40,16,5);
          const light=ctx.createLinearGradient(sx,wy+45,sx,wy+wh*.8);
          light.addColorStop(0,'rgba(255,207,143,.32)');light.addColorStop(1,'rgba(255,207,143,0)');
          ctx.fillStyle=light;ctx.fillRect(sx-16,wy+45,32,wh*.6);
        }
        masonry.ctx.clearRect(x+4,15,cw-8,45);
        const signs=index===2?['BOOKS','CAFE','FLORIST','BAKERY']:['MARKET','DELI','REPAIR','DINER'];ctx.fillStyle=['#394b46','#6b493c','#465061','#59554c'][(index+col)%4];ctx.fillRect(x+4,15,cw-8,45);
        ctx.font='bold 15px Arial';ctx.textAlign='center';ctx.fillStyle='#ddd8cb';ctx.fillText(signs[(index+col)%4],x+cw/2,43);
        ctx.fillStyle='rgba(12,20,24,.25)';ctx.fillRect(wx+3,wy+wh*.72,ww-6,wh*.22);
        const doorX=wx+ww*.66;ctx.fillStyle=rgb(p.frame,-22);ctx.fillRect(doorX,wy+5,4,wh-5);ctx.fillRect(doorX+12,wy+wh*.55,3,12);
        ctx.fillStyle=rgb(p.frame,-8);ctx.fillRect(x+4,wy+wh+6,cw-8,18);
        ctx.fillStyle='rgba(235,221,182,.28)';ctx.fillRect(wx+7,wy+wh*.56,ww*.43,5);
      }
    }
    const maps=[texture(c,true),texture(bump,false),texture(rough,false),texture(em,true)];textures.push(...maps);
    const m=new THREE.MeshStandardMaterial({map:maps[0],bumpMap:maps[1],bumpScale:isGlass?.018:.20,roughnessMap:maps[2],roughness:1,metalness:isGlass?.34:.02,envMapIntensity:isGlass?1.28:.42,vertexColors:true,emissiveMap:maps[3],emissive:0xffddb1,emissiveIntensity:0,side:THREE.DoubleSide});
    // The roughness atlas already distinguishes glass from masonry.
    // Project a second plane behind each window in facade coordinates.
    // The sill, side walls and back wall separate as the camera moves.
    m.customProgramCacheKey=()=>shop?'shop-depth-v1':'window-depth-v1';
    m.onBeforeCompile=shader=>{
      shader.uniforms.windowGrid={value:new THREE.Vector2(cols,rows)};
      shader.fragmentShader='uniform vec2 windowGrid;\n'+shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        float glazing=1.-smoothstep(.42,.52,roughnessFactor);
        float nearPane=1.-smoothstep(38.,145.,length(vViewPosition));
        if(glazing*nearPane>.01){
          vec3 viewRay=normalize(vViewPosition);
          vec3 vertical=normalize(mat3(viewMatrix)*vec3(0.,1.,0.));
          vec3 across=normalize(cross(vertical,nonPerturbedNormal));
          vec2 uvRoom=vMapUv*windowGrid;
          vec2 offset=vec2(dot(viewRay,across),dot(viewRay,vertical))/
            max(.32,abs(dot(viewRay,nonPerturbedNormal)));
          vec2 back=fract(uvRoom)-.5-offset*vec2(.22,.16);
          float side=smoothstep(.29,.34,abs(back.x));
          float floorPane=1.-smoothstep(-.36,-.29,back.y);
          float ceiling=smoothstep(.29,.34,back.y);
          float variety=fract(dot(floor(uvRoom),vec2(.73,.39)));
          vec3 room=vec3(.75,.81,.88)+variety*.26;
          room*=1.-.38*side-.23*floorPane;
          room+=vec3(.17,.15,.12)*ceiling;
          float facing=clamp(abs(dot(viewRay,nonPerturbedNormal)),0.,1.);
          diffuseColor.rgb*=mix(vec3(1.),room,glazing*nearPane*facing);
          diffuseColor.rgb+=vec3(.065,.09,.115)*(1.-facing)*glazing*nearPane;
        }`);
    };
    materials.push(m);
    if(!isGlass){
      const scanName=p.style==='brick'?(index===4?'brick-red':'brick-brown'):'limestone',img=new Image();
      img.onload=()=>{
        if(disposed)return;
        const layer=canvas(size,size),tile=shop?96:p.style==='brick'?64:128;
        for(let yy=0;yy<size;yy+=tile)for(let xx=0;xx<size;xx+=tile)layer.ctx.drawImage(img,xx,yy,tile,tile);
        layer.ctx.globalCompositeOperation='destination-in';layer.ctx.drawImage(masonry.c,0,0);
        ctx.save();ctx.globalCompositeOperation='soft-light';ctx.globalAlpha=.88;ctx.drawImage(layer.c,0,0,size,size);ctx.restore();
        maps[0].needsUpdate=true;document.documentElement.dataset.nycFacadeScans=String(++scanComposites);
      };img.onerror=()=>console.warn('Facade scan missing',scanName);img.src='/textures/nyc-scans/'+scanName+'-color.png';
    }
    return m;
  };
  const facades=palettes.map((_,i)=>make(i));
  const storefronts=[make(2,true),make(4,true)];
  const loader=new THREE.TextureLoader();
  const plain=(name:string,tint:number)=>{const t=loader.load('/textures/nyc/'+name+'_d.jpg');t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;textures.push(t);const m=new THREE.MeshStandardMaterial({color:tint,map:t,roughness:.95,vertexColors:true,side:THREE.DoubleSide});materials.push(m);return m;};
  const partyWalls=[plain('brick',0xa99787),plain('concrete',0xbbb9b1)];
  return {facades,storefronts,partyWalls,setWeather(mode:WeatherMode){for(const m of materials){m.emissiveIntensity=mode==='night'?.72:mode==='rain'?.15:0;m.roughness=mode==='rain'?.77:1;}},dispose(){disposed=true;materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());}};
}
