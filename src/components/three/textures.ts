import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphaltAlbedo: THREE.CanvasTexture;
  asphaltNormal: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  concreteAlbedo: THREE.CanvasTexture;
  concreteNormal: THREE.CanvasTexture;
  buildingFacade: THREE.CanvasTexture;
  subgradeAlbedo: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  speedSignTex: THREE.CanvasTexture;
  hazardSignTex: THREE.CanvasTexture;
  foliageAlbedo: THREE.CanvasTexture;
  foliageNormal: THREE.CanvasTexture;
  dispose: () => void;
}

function makeSeededRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const aniso = Math.max(1, Math.min(8, maxAnisotropy));

  // =========================================================================
  // 1. High-Resolution Photorealistic Asphalt Albedo (1024x1024)
  // Mineral aggregate matrix, dual wheel-path tire darkening, oil drip tracks,
  // previous repair patches with bituminous seam sealing, and weathered markings.
  // =========================================================================
  const asphaltCanvas = document.createElement('canvas');
  asphaltCanvas.width = 1024;
  asphaltCanvas.height = 1024;
  const aCtx = asphaltCanvas.getContext('2d')!;

  // Base asphalt substrate - oxidized bitumen tone
  aCtx.fillStyle = '#26292d';
  aCtx.fillRect(0, 0, 1024, 1024);

  const randA = makeSeededRandom(7729103);

  // Broad tonal variations (weathering, oxidation clouds)
  for (let i = 0; i < 28; i++) {
    const cx = randA() * 1024;
    const cy = randA() * 1024;
    const rad = 80 + randA() * 160;
    const grad = aCtx.createRadialGradient(cx, cy, 10, cx, cy, rad);
    const dark = randA() > 0.5;
    grad.addColorStop(0, dark ? 'rgba(22, 24, 27, 0.45)' : 'rgba(52, 56, 62, 0.35)');
    grad.addColorStop(1, 'rgba(38, 41, 45, 0)');
    aCtx.fillStyle = grad;
    aCtx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  }

  // Wheel path heavy traffic compaction bands (two lanes, 4 tire tracks)
  // Lane 1 (Left): x ~ 180-260 & 360-440; Lane 2 (Right): x ~ 580-660 & 760-840
  const tireTracks = [
    { x1: 170, x2: 270, alpha: 0.38 },
    { x1: 350, x2: 450, alpha: 0.34 },
    { x1: 570, x2: 670, alpha: 0.36 },
    { x1: 750, x2: 850, alpha: 0.40 },
  ];
  tireTracks.forEach((t) => {
    const tg = aCtx.createLinearGradient(t.x1, 0, t.x2, 0);
    tg.addColorStop(0, 'rgba(15, 17, 19, 0)');
    tg.addColorStop(0.3, `rgba(14, 16, 18, ${t.alpha})`);
    tg.addColorStop(0.7, `rgba(14, 16, 18, ${t.alpha})`);
    tg.addColorStop(1, 'rgba(15, 17, 19, 0)');
    aCtx.fillStyle = tg;
    aCtx.fillRect(t.x1, 0, t.x2 - t.x1, 1024);
  });

  // Center dripline oil & fluid staining
  for (const cx of [310, 710]) {
    const og = aCtx.createLinearGradient(cx - 35, 0, cx + 35, 0);
    og.addColorStop(0, 'rgba(12, 13, 14, 0)');
    og.addColorStop(0.5, 'rgba(12, 13, 14, 0.28)');
    og.addColorStop(1, 'rgba(12, 13, 14, 0)');
    aCtx.fillStyle = og;
    aCtx.fillRect(cx - 35, 0, 70, 1024);
  }

  // Dense mineral aggregate matrix (45,000 distinct crushed granite & limestone stones)
  for (let i = 0; i < 45000; i++) {
    const x = Math.floor(randA() * 1024);
    const y = Math.floor(randA() * 1024);
    const stoneType = randA();
    let col = 'rgb(45, 48, 52)';
    let sz = 1;

    if (stoneType < 0.25) {
      // Light quartz / limestone speck
      const v = 60 + Math.floor(randA() * 45);
      col = `rgb(${v}, ${v + 1}, ${v + 2})`;
      sz = randA() > 0.8 ? 2 : 1;
    } else if (stoneType < 0.55) {
      // Dark basalt / dark granite
      const v = 20 + Math.floor(randA() * 18);
      col = `rgb(${v}, ${v}, ${v})`;
      sz = randA() > 0.7 ? 2 : 1;
    } else if (stoneType < 0.8) {
      // Medium gray aggregate
      const v = 42 + Math.floor(randA() * 25);
      col = `rgb(${v}, ${v - 1}, ${v - 2})`;
      sz = 1;
    } else {
      // Brownish mineral iron specks
      const r = 50 + Math.floor(randA() * 25);
      const g = 42 + Math.floor(randA() * 20);
      const b = 34 + Math.floor(randA() * 15);
      col = `rgb(${r}, ${g}, ${b})`;
      sz = randA() > 0.9 ? 3 : 1;
    }
    aCtx.fillStyle = col;
    aCtx.fillRect(x, y, sz, sz);
  }

  // Previous municipal asphalt repair patches with dark tar overbanding seams
  const patchConfigs = [
    { x: 220, y: 140, w: 180, h: 260, rot: 0.04 },
    { x: 640, y: 580, w: 220, h: 190, rot: -0.03 },
  ];
  patchConfigs.forEach((p) => {
    aCtx.save();
    aCtx.translate(p.x, p.y);
    aCtx.rotate(p.rot);
    // Darker fresh cold-lay bituminous patch
    aCtx.fillStyle = 'rgba(20, 22, 25, 0.75)';
    aCtx.fillRect(0, 0, p.w, p.h);
    // Overbanded hot-pour rubberized bitumen perimeter crack seal
    aCtx.strokeStyle = 'rgba(10, 11, 12, 0.9)';
    aCtx.lineWidth = 4;
    aCtx.strokeRect(0, 0, p.w, p.h);
    // Inner aggregate texture inside patch
    for (let k = 0; k < 1800; k++) {
      const px = Math.floor(randA() * p.w);
      const py = Math.floor(randA() * p.h);
      const v = 30 + Math.floor(randA() * 30);
      aCtx.fillStyle = `rgb(${v}, ${v}, ${v})`;
      aCtx.fillRect(px, py, 1, 1);
    }
    aCtx.restore();
  });

  // Weathered, abraded thermoplastic road markings
  // Outer solid edge lines (White with chipping and grit)
  const drawThermoplasticLine = (x: number, w: number, color: string, dashes: boolean) => {
    aCtx.save();
    aCtx.fillStyle = color;
    if (!dashes) {
      aCtx.fillRect(x, 0, w, 1024);
      // Abrasion holes in paint
      for (let j = 0; j < 350; j++) {
        const ax = x + Math.floor(randA() * w);
        const ay = Math.floor(randA() * 1024);
        aCtx.fillStyle = '#26292d';
        aCtx.fillRect(ax, ay, randA() > 0.5 ? 2 : 1, randA() > 0.5 ? 3 : 2);
      }
    } else {
      // Center dashed yellow municipal lane divider (72px dash, 56px gap)
      for (let y = 20; y < 1024; y += 128) {
        aCtx.fillStyle = color;
        aCtx.fillRect(x, y, w, 76);
        // Paint wear along edges of dash
        for (let j = 0; j < 60; j++) {
          const ax = x + Math.floor(randA() * w);
          const ay = y + Math.floor(randA() * 76);
          aCtx.fillStyle = '#26292d';
          aCtx.fillRect(ax, ay, 2, 2);
        }
      }
    }
    aCtx.restore();
  };

  // Outer solid edge guide lines (White, slightly worn)
  drawThermoplasticLine(48, 14, '#e2ddd3', false);
  drawThermoplasticLine(962, 14, '#e2ddd3', false);

  // Center divider (Amber Municipal Highway Yellow, weathered)
  drawThermoplasticLine(505, 14, '#eab308', true);

  const asphaltAlbedo = new THREE.CanvasTexture(asphaltCanvas);
  asphaltAlbedo.colorSpace = THREE.SRGBColorSpace;
  asphaltAlbedo.wrapS = THREE.RepeatWrapping;
  asphaltAlbedo.wrapT = THREE.RepeatWrapping;
  asphaltAlbedo.repeat.set(1, 8);
  asphaltAlbedo.anisotropy = aniso;

  // =========================================================================
  // 2. High-Resolution Asphalt Normal Map (1024x1024)
  // Generates real 3D micro-grain relief and surface roughness for physically
  // accurate grazing-angle sun reflections and specular highlights.
  // =========================================================================
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = 1024;
  normalCanvas.height = 1024;
  const nCtx = normalCanvas.getContext('2d')!;

  // Neutral tangent space normal (128, 128, 255)
  nCtx.fillStyle = '#8080ff';
  nCtx.fillRect(0, 0, 1024, 1024);

  const randN = makeSeededRandom(44189);
  // Micro surface grain perturbations
  for (let i = 0; i < 35000; i++) {
    const x = Math.floor(randN() * 1024);
    const y = Math.floor(randN() * 1024);
    const nx = 120 + Math.floor(randN() * 18);
    const ny = 120 + Math.floor(randN() * 18);
    const nz = 230 + Math.floor(randN() * 25);
    nCtx.fillStyle = `rgb(${nx}, ${ny}, ${nz})`;
    nCtx.fillRect(x, y, randN() > 0.8 ? 2 : 1, randN() > 0.8 ? 2 : 1);
  }

  // Linear fine micro-cracks in normal map
  nCtx.strokeStyle = 'rgb(90, 128, 240)';
  nCtx.lineWidth = 1.5;
  for (let c = 0; c < 12; c++) {
    nCtx.beginPath();
    let cx = 100 + randN() * 824;
    let cy = randN() * 1024;
    nCtx.moveTo(cx, cy);
    for (let seg = 0; seg < 8; seg++) {
      cx += (randN() - 0.5) * 45;
      cy += (randN() - 0.3) * 60;
      nCtx.lineTo(cx, cy);
    }
    nCtx.stroke();
  }

  const asphaltNormal = new THREE.CanvasTexture(normalCanvas);
  asphaltNormal.wrapS = THREE.RepeatWrapping;
  asphaltNormal.wrapT = THREE.RepeatWrapping;
  asphaltNormal.repeat.set(1, 8);
  asphaltNormal.anisotropy = aniso;

  // =========================================================================
  // 3. Asphalt PBR Roughness Map (1024x1024)
  // High roughness (0.85-0.95) on porous shoulders, polished smooth roughness
  // (0.45-0.65) along compacted wheel-paths, and very low roughness (0.2) in oil spots.
  // =========================================================================
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 1024;
  roughCanvas.height = 1024;
  const rCtx = roughCanvas.getContext('2d')!;

  rCtx.fillStyle = '#dcdcdc'; // Baseline rough asphalt
  rCtx.fillRect(0, 0, 1024, 1024);

  // Smooth wheel tracks (darker in roughness map = shinier / smoother)
  tireTracks.forEach((t) => {
    const tr = rCtx.createLinearGradient(t.x1, 0, t.x2, 0);
    tr.addColorStop(0, 'rgba(180, 180, 180, 0)');
    tr.addColorStop(0.5, 'rgba(110, 110, 110, 0.45)');
    tr.addColorStop(1, 'rgba(180, 180, 180, 0)');
    rCtx.fillStyle = tr;
    rCtx.fillRect(t.x1, 0, t.x2 - t.x1, 1024);
  });

  // Repair patches smoother than worn surface
  patchConfigs.forEach((p) => {
    rCtx.fillStyle = 'rgba(95, 95, 95, 0.6)';
    rCtx.fillRect(p.x, p.y, p.w, p.h);
  });

  const asphaltRoughness = new THREE.CanvasTexture(roughCanvas);
  asphaltRoughness.wrapS = THREE.RepeatWrapping;
  asphaltRoughness.wrapT = THREE.RepeatWrapping;
  asphaltRoughness.repeat.set(1, 8);
  asphaltRoughness.anisotropy = aniso;

  // =========================================================================
  // 4. Concrete Sidewalk & Curb Albedo + Normal (512x512)
  // Individual paver slabs, sawn expansion joints, fine aggregate grit.
  // =========================================================================
  const concCanvas = document.createElement('canvas');
  concCanvas.width = 512;
  concCanvas.height = 512;
  const cCtx = concCanvas.getContext('2d')!;
  cCtx.fillStyle = '#d1ccc0';
  cCtx.fillRect(0, 0, 512, 512);

  const randC = makeSeededRandom(66129);
  for (let i = 0; i < 18000; i++) {
    const x = Math.floor(randC() * 512);
    const y = Math.floor(randC() * 512);
    const v = 185 + Math.floor(randC() * 45);
    cCtx.fillStyle = `rgb(${v}, ${v - 4}, ${v - 12})`;
    cCtx.fillRect(x, y, 2, 2);
  }

  // Dark mastic expansion joints every 128px
  cCtx.fillStyle = 'rgba(75, 70, 62, 0.7)';
  for (let y = 126; y < 512; y += 128) {
    cCtx.fillRect(0, y, 512, 4);
  }

  const concreteAlbedo = new THREE.CanvasTexture(concCanvas);
  concreteAlbedo.colorSpace = THREE.SRGBColorSpace;
  concreteAlbedo.wrapS = THREE.RepeatWrapping;
  concreteAlbedo.wrapT = THREE.RepeatWrapping;
  concreteAlbedo.repeat.set(1, 16);
  concreteAlbedo.anisotropy = aniso;

  const concNormCanvas = document.createElement('canvas');
  concNormCanvas.width = 512;
  concNormCanvas.height = 512;
  const cnCtx = concNormCanvas.getContext('2d')!;
  cnCtx.fillStyle = '#8080ff';
  cnCtx.fillRect(0, 0, 512, 512);
  cnCtx.fillStyle = '#5050ff';
  for (let y = 126; y < 512; y += 128) {
    cnCtx.fillRect(0, y, 512, 4);
  }
  const concreteNormal = new THREE.CanvasTexture(concNormCanvas);
  concreteNormal.wrapS = THREE.RepeatWrapping;
  concreteNormal.wrapT = THREE.RepeatWrapping;
  concreteNormal.repeat.set(1, 16);
  concreteNormal.anisotropy = aniso;

  // =========================================================================
  // 5. Urban Architectural Building Facade (512x512)
  // Realistic multi-tier windows, spandrel panels, and architectural framing
  // so city buildings have depth and visual credibility instead of bare boxes.
  // =========================================================================
  const bldgCanvas = document.createElement('canvas');
  bldgCanvas.width = 512;
  bldgCanvas.height = 512;
  const bCtx = bldgCanvas.getContext('2d')!;
  bCtx.fillStyle = '#dcd7cd'; // Architectural stone / cast concrete
  bCtx.fillRect(0, 0, 512, 512);

  // 4 floors of recessed windows
  const floorH = 128;
  const winW = 44;
  const winH = 68;
  for (let f = 0; f < 4; f++) {
    const fy = f * floorH + 30;
    // Horizontal concrete floor spandrel
    bCtx.fillStyle = '#b8b2a5';
    bCtx.fillRect(0, f * floorH, 512, 12);

    for (let c = 0; c < 6; c++) {
      const wx = c * 82 + 24;
      // Window frame sill
      bCtx.fillStyle = '#292524';
      bCtx.fillRect(wx - 2, fy - 2, winW + 4, winH + 4);
      // Tinted double-glazed window glass
      const glassGrad = bCtx.createLinearGradient(wx, fy, wx + winW, fy + winH);
      glassGrad.addColorStop(0, '#1e293b');
      glassGrad.addColorStop(0.5, '#334155');
      glassGrad.addColorStop(1, '#0f172a');
      bCtx.fillStyle = glassGrad;
      bCtx.fillRect(wx, fy, winW, winH);
      // Interior warm ambient hint or venetian blind slats
      bCtx.fillStyle = 'rgba(254, 240, 138, 0.15)';
      for (let s = 6; s < winH; s += 8) {
        bCtx.fillRect(wx + 2, fy + s, winW - 4, 2);
      }
    }
  }

  const buildingFacade = new THREE.CanvasTexture(bldgCanvas);
  buildingFacade.colorSpace = THREE.SRGBColorSpace;
  buildingFacade.wrapS = THREE.RepeatWrapping;
  buildingFacade.wrapT = THREE.RepeatWrapping;
  buildingFacade.repeat.set(2, 2);
  buildingFacade.anisotropy = aniso;

  // =========================================================================
  // 6. Geological Subgrade Soil & Base Aggregate (512x512)
  // Layered sedimentary soil and crushed granite stone.
  // =========================================================================
  const subCanvas = document.createElement('canvas');
  subCanvas.width = 512;
  subCanvas.height = 512;
  const sCtx = subCanvas.getContext('2d')!;
  sCtx.fillStyle = '#7c6a53';
  sCtx.fillRect(0, 0, 512, 512);
  const randS = makeSeededRandom(12984);
  for (let i = 0; i < 14000; i++) {
    const x = Math.floor(randS() * 512);
    const y = Math.floor(randS() * 512);
    const r = 90 + Math.floor(randS() * 65);
    const g = 75 + Math.floor(randS() * 50);
    const b = 55 + Math.floor(randS() * 40);
    sCtx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    sCtx.fillRect(x, y, 3, 2);
  }
  const subgradeAlbedo = new THREE.CanvasTexture(subCanvas);
  subgradeAlbedo.colorSpace = THREE.SRGBColorSpace;
  subgradeAlbedo.wrapS = THREE.RepeatWrapping;
  subgradeAlbedo.wrapT = THREE.RepeatWrapping;
  subgradeAlbedo.repeat.set(2, 8);
  subgradeAlbedo.anisotropy = aniso;

  // =========================================================================
  // 7. Soft Radial Ambient Occlusion Contact Shadow
  // =========================================================================
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const shCtx = shadowCanvas.getContext('2d')!;
  const rad = shCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  rad.addColorStop(0, 'rgba(16, 14, 12, 0.65)');
  rad.addColorStop(0.55, 'rgba(16, 14, 12, 0.28)');
  rad.addColorStop(1, 'rgba(16, 14, 12, 0)');
  shCtx.fillStyle = rad;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shadowCanvas);

  // =========================================================================
  // 8. Municipal Road Signs (Speed 40 & Road Work Hazard)
  // =========================================================================
  const speedCanvas = document.createElement('canvas');
  speedCanvas.width = 256;
  speedCanvas.height = 256;
  const spCtx = speedCanvas.getContext('2d')!;
  spCtx.fillStyle = '#ffffff';
  spCtx.beginPath();
  spCtx.arc(128, 128, 124, 0, Math.PI * 2);
  spCtx.fill();
  spCtx.lineWidth = 26;
  spCtx.strokeStyle = '#dc2626';
  spCtx.stroke();
  spCtx.fillStyle = '#0f172a';
  spCtx.font = '900 116px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  spCtx.textAlign = 'center';
  spCtx.textBaseline = 'middle';
  spCtx.fillText('40', 128, 134);
  const speedSignTex = new THREE.CanvasTexture(speedCanvas);
  speedSignTex.colorSpace = THREE.SRGBColorSpace;

  const hazCanvas = document.createElement('canvas');
  hazCanvas.width = 256;
  hazCanvas.height = 256;
  const hzCtx = hazCanvas.getContext('2d')!;
  hzCtx.fillStyle = '#f59e0b';
  hzCtx.fillRect(0, 0, 256, 256);
  hzCtx.lineWidth = 16;
  hzCtx.strokeStyle = '#0f172a';
  hzCtx.strokeRect(12, 12, 232, 232);
  hzCtx.fillStyle = '#0f172a';
  hzCtx.font = '900 38px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  hzCtx.textAlign = 'center';
  hzCtx.textBaseline = 'middle';
  hzCtx.fillText('ROAD', 128, 96);
  hzCtx.fillText('WORK', 128, 154);
  const hazardSignTex = new THREE.CanvasTexture(hazCanvas);
  hazardSignTex.colorSpace = THREE.SRGBColorSpace;

  // =========================================================================
  // 10. Organic Canopy Foliage Albedo & Normal Maps (512x512)
  // Dappled leaf clusters, chlorophyll tones, and leaf bump relief
  // =========================================================================
  const folCanvas = document.createElement('canvas');
  folCanvas.width = 512;
  folCanvas.height = 512;
  const fCtx = folCanvas.getContext('2d')!;
  fCtx.fillStyle = '#275222';
  fCtx.fillRect(0, 0, 512, 512);

  const randF = makeSeededRandom(491823);
  for (let i = 0; i < 4500; i++) {
    const lx = randF() * 512;
    const ly = randF() * 512;
    const lw = 6 + randF() * 14;
    const lh = 5 + randF() * 10;
    const rot = randF() * Math.PI;
    const colorPick = randF();
    let col = 'rgba(45, 90, 39, 0.75)';
    if (colorPick < 0.25) col = 'rgba(28, 58, 24, 0.85)';
    else if (colorPick < 0.55) col = 'rgba(56, 108, 48, 0.78)';
    else if (colorPick < 0.85) col = 'rgba(74, 138, 64, 0.72)';
    else col = 'rgba(95, 160, 80, 0.65)';
    fCtx.save();
    fCtx.translate(lx, ly);
    fCtx.rotate(rot);
    fCtx.fillStyle = col;
    fCtx.beginPath();
    fCtx.ellipse(0, 0, lw / 2, lh / 2, 0, 0, Math.PI * 2);
    fCtx.fill();
    fCtx.restore();
  }

  const foliageAlbedo = new THREE.CanvasTexture(folCanvas);
  foliageAlbedo.colorSpace = THREE.SRGBColorSpace;
  foliageAlbedo.wrapS = THREE.RepeatWrapping;
  foliageAlbedo.wrapT = THREE.RepeatWrapping;
  foliageAlbedo.repeat.set(3, 3);
  foliageAlbedo.anisotropy = aniso;

  const folNormCanvas = document.createElement('canvas');
  folNormCanvas.width = 256;
  folNormCanvas.height = 256;
  const fnCtx = folNormCanvas.getContext('2d')!;
  const fnImg = fnCtx.createImageData(256, 256);
  const fnData = fnImg.data;
  const randFn = makeSeededRandom(849102);
  for (let p = 0; p < 256 * 256; p++) {
    const idx = p * 4;
    const jx = (randFn() - 0.5) * 55;
    const jy = (randFn() - 0.5) * 55;
    fnData[idx] = Math.max(0, Math.min(255, 128 + jx));
    fnData[idx + 1] = Math.max(0, Math.min(255, 128 + jy));
    fnData[idx + 2] = 225;
    fnData[idx + 3] = 255;
  }
  fnCtx.putImageData(fnImg, 0, 0);
  const foliageNormal = new THREE.CanvasTexture(folNormCanvas);
  foliageNormal.wrapS = THREE.RepeatWrapping;
  foliageNormal.wrapT = THREE.RepeatWrapping;
  foliageNormal.repeat.set(3, 3);
  foliageNormal.anisotropy = aniso;

  return {
    asphaltAlbedo,
    asphaltNormal,
    asphaltRoughness,
    concreteAlbedo,
    concreteNormal,
    buildingFacade,
    subgradeAlbedo,
    contactShadow,
    speedSignTex,
    hazardSignTex,
    foliageAlbedo,
    foliageNormal,
    dispose: () => {
      asphaltAlbedo.dispose();
      asphaltNormal.dispose();
      asphaltRoughness.dispose();
      concreteAlbedo.dispose();
      concreteNormal.dispose();
      buildingFacade.dispose();
      subgradeAlbedo.dispose();
      contactShadow.dispose();
      speedSignTex.dispose();
      hazardSignTex.dispose();
      foliageAlbedo.dispose();
      foliageNormal.dispose();
    },
  };
}
