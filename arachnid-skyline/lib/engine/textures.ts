import * as THREE from 'three';

export interface ProceduralTextureSet {
  glassFacade: THREE.CanvasTexture;
  artDecoFacade: THREE.CanvasTexture;
  brickFacade: THREE.CanvasTexture;
  spireFacade: THREE.CanvasTexture;
  storefrontFacade: THREE.CanvasTexture;
  windowGlowMask: THREE.CanvasTexture;
  billboardA: THREE.CanvasTexture;
  billboardB: THREE.CanvasTexture;
  asphaltRoad: THREE.CanvasTexture;
  rooftopSurface: THREE.CanvasTexture;
  parkGrass: THREE.CanvasTexture;
  heroSuitRed: THREE.CanvasTexture;
  heroSuitBlue: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  bumpGrid: THREE.CanvasTexture;
  nycAsphaltNormal: THREE.Texture;
  nycSidewalkDiffuse: THREE.Texture;
  nycConcreteDiffuse: THREE.Texture;
  nycConcreteNormal: THREE.Texture;
  nycStoneDiffuse: THREE.Texture;
  nycBrickNormal: THREE.Texture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  maxAniso: number,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(16, maxAniso);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates 100% procedural high-craft PBR textures for Manhattan-inspired architecture,
 * wet golden-hour asphalt streets, micro-weave superhero fabric, and soft contact shadows.
 */
export function createProceduralTextures(maxAniso: number): ProceduralTextureSet {
  const textures: THREE.CanvasTexture[] = [];

  // 1. Modern Curtain-Wall Glass Skyscraper Facade
  const glassTex = (() => {
    const [c, ctx] = makeCanvas(512, 512);
    ctx.fillStyle = '#1b2b3d';
    ctx.fillRect(0, 0, 512, 512);

    const cols = 8;
    const rows = 12;
    const cw = 512 / cols;
    const rh = 512 / rows;

    for (let r = 0; r < rows; r++) {
      // Spandrel floor slab band
      ctx.fillStyle = '#121d2a';
      ctx.fillRect(0, r * rh, 512, rh * 0.24);
      for (let col = 0; col < cols; col++) {
        const seed = (r * 31 + col * 17) % 100;
        const x = col * cw + 4;
        const y = r * rh + rh * 0.26;
        const w = cw - 8;
        const h = rh * 0.68;

        // Sky reflection + occasional warm golden interior office light
        const grad = ctx.createLinearGradient(x, y, x, y + h);
        if (seed < 26) {
          grad.addColorStop(0, '#ffd89b');
          grad.addColorStop(1, '#c98a4b');
        } else if (seed < 42) {
          grad.addColorStop(0, '#8fb8d8');
          grad.addColorStop(1, '#4c7394');
        } else {
          grad.addColorStop(0, '#3a5875');
          grad.addColorStop(1, '#1e3348');
        }
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, w, h);

        // Specular diagonal reflection streak
        ctx.fillStyle = 'rgba(255, 245, 225, 0.12)';
        ctx.fillRect(x + 2, y + 2, w * 0.35, h - 4);
      }
    }
    const t = finalizeTexture(c, maxAniso, true, 2, 4);
    textures.push(t);
    return t;
  })();

  // 2. Classic Art-Deco Limestone & Bronze Skyscraper Facade
  const artDecoTex = (() => {
    const [c, ctx] = makeCanvas(512, 512);
    ctx.fillStyle = '#b9ad99';
    ctx.fillRect(0, 0, 512, 512);

    // Vertical pilasters
    const cols = 8;
    const rows = 10;
    const cw = 512 / cols;
    const rh = 512 / rows;
    for (let col = 0; col < cols; col++) {
      ctx.fillStyle = '#cfc4b0';
      ctx.fillRect(col * cw, 0, 10, 512);
      ctx.fillStyle = '#8b7f6c';
      ctx.fillRect(col * cw + 10, 0, 3, 512);
    }

    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = '#9c907c';
      ctx.fillRect(0, r * rh, 512, 8);
      for (let col = 0; col < cols; col++) {
        const seed = (r * 19 + col * 29) % 100;
        const x = col * cw + 16;
        const y = r * rh + 12;
        const w = cw - 22;
        const h = rh - 18;
        ctx.fillStyle = seed < 30 ? '#f6cb87' : '#263242';
        ctx.fillRect(x, y, w, h);
        // Mullion cross
        ctx.fillStyle = '#5c5244';
        ctx.fillRect(x + w * 0.48, y, 2, h);
      }
    }
    const t = finalizeTexture(c, maxAniso, true, 2, 4);
    textures.push(t);
    return t;
  })();

  // 3. Warm Terracotta / Manhattan Brick Apartment Facade
  const brickTex = (() => {
    const [c, ctx] = makeCanvas(512, 512);
    ctx.fillStyle = '#8a4c3b';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle masonry courses
    for (let y = 0; y < 512; y += 16) {
      ctx.fillStyle = 'rgba(40, 18, 12, 0.16)';
      ctx.fillRect(0, y, 512, 2);
      const offset = (y / 16) % 2 === 0 ? 0 : 16;
      for (let x = offset; x < 512; x += 32) {
        ctx.fillStyle = 'rgba(255, 225, 200, 0.06)';
        ctx.fillRect(x, y + 2, 28, 12);
      }
    }

    // Apartment windows with stone sills
    const cols = 6;
    const rows = 8;
    const cw = 512 / cols;
    const rh = 512 / rows;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const seed = (r * 23 + col * 41) % 100;
        const x = col * cw + 14;
        const y = r * rh + 12;
        const w = cw - 28;
        const h = rh - 24;
        // Stone lintel & sill
        ctx.fillStyle = '#c4b8a6';
        ctx.fillRect(x - 3, y - 4, w + 6, 5);
        ctx.fillRect(x - 4, y + h, w + 8, 5);
        ctx.fillStyle = seed < 35 ? '#f5c77e' : '#1f2937';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(x, y + h * 0.5, w, 2);
      }
    }
    const t = finalizeTexture(c, maxAniso, true, 2, 3);
    textures.push(t);
    return t;
  })();

  // 4. Flagship Central Spire Reflective Steel & Sapphire Facade
  const spireTex = (() => {
    const [c, ctx] = makeCanvas(512, 512);
    const bg = ctx.createLinearGradient(0, 0, 512, 512);
    bg.addColorStop(0, '#2a4a6b');
    bg.addColorStop(0.5, '#1c3550');
    bg.addColorStop(1, '#375e85');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 512);

    // Silver diagrid & crisp vertical fins
    ctx.strokeStyle = 'rgba(215, 232, 248, 0.52)';
    ctx.lineWidth = 4;
    for (let i = -512; i <= 1024; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 512, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i + 512, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
    }

    for (let y = 0; y < 512; y += 32) {
      ctx.fillStyle = 'rgba(255, 214, 153, 0.16)';
      ctx.fillRect(0, y + 18, 512, 6);
    }

    const t = finalizeTexture(c, maxAniso, true, 2, 5);
    textures.push(t);
    return t;
  })();

  // 5. Urban Asphalt Street Texture with Subtle Grain & Lane Markings
  const asphaltTex = (() => {
    const [c, ctx] = makeCanvas(512, 512);
    ctx.fillStyle = '#2b2f38';
    ctx.fillRect(0, 0, 512, 512);

    // Fine mineral speckle
    for (let i = 0; i < 4500; i++) {
      const x = (i * 73) % 512;
      const y = (i * 197) % 512;
      const bright = i % 3 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.12)';
      ctx.fillStyle = bright;
      ctx.fillRect(x, y, 2, 2);
    }

    // Double yellow center line
    ctx.fillStyle = '#e5a928';
    ctx.fillRect(249, 0, 5, 512);
    ctx.fillRect(258, 0, 5, 512);

    // Dashed white lane dividers
    ctx.fillStyle = 'rgba(235, 240, 248, 0.78)';
    for (let y = 16; y < 512; y += 64) {
      ctx.fillRect(128, y, 4, 30);
      ctx.fillRect(380, y, 4, 30);
    }

    const t = finalizeTexture(c, maxAniso, true, 1, 20);
    textures.push(t);
    return t;
  })();

  // 6. Concrete Rooftop Tar & Gravel
  const roofTex = (() => {
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#5c626d';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2000; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect((i * 53) % 256, (i * 107) % 256, 2, 2);
    }
    ctx.strokeStyle = 'rgba(30, 34, 42, 0.35)';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, 248, 248);
    const t = finalizeTexture(c, maxAniso, true, 3, 3);
    textures.push(t);
    return t;
  })();

  // 7. Midtown Park Lush Grass
  const grassTex = (() => {
    const [c, ctx] = makeCanvas(512, 512);
    let seed=42133;
    const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    ctx.fillStyle='#53633c';ctx.fillRect(0,0,512,512);
    // Layered turf, exposed earth, and fine grass strokes; seeded to avoid regular grids.
    for(let i=0;i<650;i++){
      const x=rand()*512,y=rand()*512,r=7+rand()*32;
      const gradient=ctx.createRadialGradient(x,y,0,x,y,r);
      gradient.addColorStop(0,i%4===0?'rgba(110,97,59,.21)':'rgba(50,76,42,.20)');
      gradient.addColorStop(1,'rgba(70,80,40,0)');ctx.fillStyle=gradient;ctx.fillRect(x-r,y-r,r*2,r*2);
    }
    for(let i=0;i<23000;i++){
      const x=rand()*512,y=rand()*512;
      ctx.strokeStyle=['rgba(42,61,33,.40)','rgba(119,130,78,.35)','rgba(81,95,52,.46)','rgba(150,143,89,.23)'][i%4];
      ctx.lineWidth=.6+rand();ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+(rand()-.5)*3,y-1-rand()*5);ctx.stroke();
    }
    const t = finalizeTexture(c, maxAniso, true, 6, 6);
    textures.push(t);
    return t;
  })();

  // 8. Hero Scarlet Weaver Crimson Micro-Web Suit Texture
  const suitRedTex = (() => {
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#c81924';
    ctx.fillRect(0, 0, 256, 256);

    // Subtle carbon-weave diamond micro texture
    ctx.strokeStyle = 'rgba(20, 8, 12, 0.36)';
    ctx.lineWidth = 2;
    for (let y = 0; y < 256; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    for (let x = 0; x < 256; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    // Fine athletic specular grain
    for (let i = 0; i < 1200; i++) {
      ctx.fillStyle = 'rgba(255, 110, 110, 0.08)';
      ctx.fillRect((i * 37) % 256, (i * 61) % 256, 2, 2);
    }
    const t = finalizeTexture(c, maxAniso, true, 2, 2);
    textures.push(t);
    return t;
  })();

  // 9. Hero Midnight Navy Armored Panels Texture
  const suitBlueTex = (() => {
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#142748';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(130, 175, 255, 0.14)';
    ctx.lineWidth = 1.5;
    for (let i = -256; i < 512; i += 20) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 256, 256);
      ctx.stroke();
    }
    const t = finalizeTexture(c, maxAniso, true, 2, 2);
    textures.push(t);
    return t;
  })();

  // 10. Soft Radial Contact Shadow Disc
  const contactShadowTex = (() => {
    const [c, ctx] = makeCanvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    g.addColorStop(0, 'rgba(6, 10, 18, 0.65)');
    g.addColorStop(0.55, 'rgba(6, 10, 18, 0.30)');
    g.addColorStop(1, 'rgba(6, 10, 18, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const t = finalizeTexture(c, maxAniso, true, 1, 1);
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    textures.push(t);
    return t;
  })();

  // 11. Linear Bump / Micro-Relief Map
  const bumpTex = (() => {
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#404040';
    ctx.lineWidth = 3;
    for (let y = 0; y < 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    for (let x = 0; x < 256; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    const t = finalizeTexture(c, maxAniso, false, 2, 4);
    textures.push(t);
    return t;
  })();

  // 12. Street-Level Manhattan Storefronts, Granite Columns & Warm Lit Shop Windows
  const storefrontTex = (() => {
    const [c, ctx] = makeCanvas(512, 256);
    ctx.fillStyle = '#393e47';
    ctx.fillRect(0, 0, 512, 256);

    // Granite cornice band at top & curb base
    ctx.fillStyle = '#525965';
    ctx.fillRect(0, 0, 512, 28);
    ctx.fillStyle = '#252930';
    ctx.fillRect(0, 224, 512, 32);

    const bays = 4;
    const bw = 512 / bays;
    const awningColors = ['#8c2222', '#1c425e', '#264d36', '#7c4b1e'];
    for (let i = 0; i < bays; i++) {
      const bx = i * bw;
      // Stone column pilaster
      ctx.fillStyle = '#606875';
      ctx.fillRect(bx, 28, 16, 196);
      // Warm lit display window
      const wx = bx + 20;
      const ww = bw - 26;
      const g = ctx.createLinearGradient(wx, 68, wx, 218);
      g.addColorStop(0, i % 2 === 0 ? '#f6d198' : '#b7d4ec');
      g.addColorStop(1, i % 2 === 0 ? '#785028' : '#2c4966');
      ctx.fillStyle = g;
      ctx.fillRect(wx, 68, ww, 150);

      // Dark bronze mullions
      ctx.fillStyle = '#1d222b';
      ctx.fillRect(wx + ww * 0.5 - 2, 68, 4, 150);
      ctx.fillRect(wx, 118, ww, 4);

      // Fabric storefront awning
      ctx.fillStyle = awningColors[i % awningColors.length];
      ctx.fillRect(wx - 2, 42, ww + 4, 28);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      for (let sx = wx; sx < wx + ww; sx += 16) {
        ctx.fillRect(sx, 42, 6, 28);
      }
    }
    const t = finalizeTexture(c, maxAniso, true, 3, 1);
    textures.push(t);
    return t;
  })();

  // 13. Skyscraper Interior Emissive Window Glow Mask (illuminates towers at Night & Rain!)
  const windowGlowMask = (() => {
    const [c, ctx] = makeCanvas(512, 512);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 512, 512);
    const cols = 8;
    const rows = 12;
    const cw = 512 / cols;
    const rh = 512 / rows;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const seed = (r * 37 + col * 19 + r * col * 7) % 100;
        if (seed > 46) continue;
        const x = col * cw + 5;
        const y = r * rh + rh * 0.28;
        const w = cw - 10;
        const h = rh * 0.64;
        ctx.fillStyle = seed < 14 ? '#7dd3fc' : seed < 34 ? '#fde68a' : '#f59e0b';
        ctx.fillRect(x, y, w, h);
      }
    }
    const t = finalizeTexture(c, maxAniso, true, 2, 4);
    textures.push(t);
    return t;
  })();

  // 14. Midtown Neon Billboard A ("OSCORP INDUSTRIES")
  const billboardA = (() => {
    const [c, ctx] = makeCanvas(512, 256);
    const grad = ctx.createLinearGradient(0, 0, 512, 256);
    grad.addColorStop(0, '#041f16');
    grad.addColorStop(0.55, '#0b3d2c');
    grad.addColorStop(1, '#041712');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 492, 236);

    // Geometric Oscorp hex emblem
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.moveTo(76, 58);
    ctx.lineTo(120, 128);
    ctx.lineTo(76, 198);
    ctx.lineTo(32, 128);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 54px sans-serif';
    ctx.fillText('OSCORP', 140, 118);
    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('INDUSTRIES · MANHATTAN', 142, 162);
    ctx.fillStyle = '#a7f3d0';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('HEALING THE WORLD · TOWER NORTH', 142, 198);

    const t = finalizeTexture(c, maxAniso, true, 1, 1);
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    textures.push(t);
    return t;
  })();

  // 15. Midtown Neon Billboard B ("THE DAILY BUGLE")
  const billboardB = (() => {
    const [c, ctx] = makeCanvas(512, 256);
    const grad = ctx.createLinearGradient(0, 0, 512, 256);
    grad.addColorStop(0, '#2a060e');
    grad.addColorStop(0.55, '#991b1b');
    grad.addColorStop(1, '#1e050b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 492, 236);

    ctx.fillStyle = '#facc15';
    ctx.fillRect(34, 42, 180, 32);
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('J.J.J. EXCLUSIVE', 46, 65);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 50px sans-serif';
    ctx.fillText('DAILY BUGLE', 34, 144);
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 23px sans-serif';
    ctx.fillText('SPIDER-MAN: HERO OR MENACE?', 34, 194);

    const t = finalizeTexture(c, maxAniso, true, 1, 1);
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    textures.push(t);
    return t;
  })();

  // 16. Real 4K->512px PBR NYC Surface Maps from /textures/nyc/
  const loader = new THREE.TextureLoader();
  const loadedNycTextures: THREE.Texture[] = [];
  const loadNycTex = (
    url: string,
    isColor: boolean,
    repX: number,
    repY: number
  ): THREE.Texture => {
    const t = loader.load(url);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repX, repY);
    t.anisotropy = Math.min(16, maxAniso);
    t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    loadedNycTextures.push(t);
    return t;
  };

  const nycAsphaltNormal = loadNycTex('/textures/nyc/asphalt_n.jpg', false, 2, 24);
  const nycSidewalkDiffuse = loadNycTex('/textures/nyc/sidewalk_d.jpg', true, 48, 42);
  const nycConcreteDiffuse = loadNycTex('/textures/nyc/concrete_d.jpg', true, 3, 3);
  const nycConcreteNormal = loadNycTex('/textures/nyc/concrete_n.jpg', false, 3, 3);
  const nycStoneDiffuse = loadNycTex('/textures/nyc/stone_d.jpg', true, 6, 6);
  const nycBrickNormal = loadNycTex('/textures/nyc/brick_n.jpg', false, 2, 3);

  return {
    glassFacade: glassTex,
    artDecoFacade: artDecoTex,
    brickFacade: brickTex,
    spireFacade: spireTex,
    storefrontFacade: storefrontTex,
    windowGlowMask,
    billboardA,
    billboardB,
    asphaltRoad: asphaltTex,
    rooftopSurface: roofTex,
    parkGrass: grassTex,
    heroSuitRed: suitRedTex,
    heroSuitBlue: suitBlueTex,
    contactShadow: contactShadowTex,
    bumpGrid: bumpTex,
    nycAsphaltNormal,
    nycSidewalkDiffuse,
    nycConcreteDiffuse,
    nycConcreteNormal,
    nycStoneDiffuse,
    nycBrickNormal,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      loadedNycTextures.forEach((t) => t.dispose());
    },
  };
}
