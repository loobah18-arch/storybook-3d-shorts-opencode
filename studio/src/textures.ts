import * as THREE from "three";

// Seeded PRNG so textures look identical across all 20 render shards.
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Deterministic 3D value-noise fBm used for coherent vertex displacement and ridge sculpting.
function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const h = (a: number, b: number, c: number) => {
    const n = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const x00 = mix(h(xi, yi, zi), h(xi + 1, yi, zi), u);
  const x10 = mix(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u);
  const x01 = mix(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u);
  const x11 = mix(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u);
  return mix(mix(x00, x10, v), mix(x01, x11, v), w);
}

export function fbm3(x: number, y: number, z: number, octaves = 3): number {
  let sum = 0, amp = 0.55, freq = 1;
  for (let o = 0; o < octaves; o++) {
    sum += noise3(x * freq, y * freq, z * freq) * amp;
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum;
}

export interface TexPair {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  return [c, ctx];
}

function finishTex(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  srgb = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function hexShift(hex: string, dr: number, dg: number, db: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, ((n >> 16) & 255) + dr));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + dg));
  const b = Math.max(0, Math.min(255, (n & 255) + db));
  return `rgb(${r},${g},${b})`;
}

export interface TextureLibrary {
  woodDeck: TexPair;
  floorBoards: TexPair;
  cobble: TexPair;
  stoneBlock: TexPair;
  plasterCache: Map<string, THREE.CanvasTexture>;
  roofTileCache: Map<string, TexPair>;
  grass: TexPair;
  forestDirt: TexPair;
  snow: TexPair;
  bark: TexPair;
  leafCluster: THREE.CanvasTexture;
  pineBough: THREE.CanvasTexture;
  grassTuft: THREE.CanvasTexture;
  fernFrond: THREE.CanvasTexture;
  rug: THREE.CanvasTexture;
  tableCloth: THREE.CanvasTexture;
  waterBump: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  softGlow: THREE.CanvasTexture;
  cloudTex: THREE.CanvasTexture;
  beamTex: THREE.CanvasTexture;
  snowBokeh: THREE.CanvasTexture;
  getPlaster: (hex: string, seed?: number) => THREE.CanvasTexture;
  getRoof: (hex: string) => TexPair;
}

function createWoodPlanks(seed: number, baseHex: string, plankCount: number, repX: number, repY: number): TexPair {
  const W = 512;
  const H = 512;
  const [c, ctx] = makeCanvas(W, H);
  const [bc, bctx] = makeCanvas(W, H);
  const rng = mulberry32(seed);
  const ph = H / plankCount;

  ctx.fillStyle = "#2b1d14";
  ctx.fillRect(0, 0, W, H);
  bctx.fillStyle = "#141414";
  bctx.fillRect(0, 0, W, H);

  for (let p = 0; p < plankCount; p++) {
    const y0 = p * ph;
    const tone = Math.round((rng() - 0.5) * 28);
    ctx.fillStyle = hexShift(baseHex, tone, Math.round(tone * 0.8), Math.round(tone * 0.58));
    ctx.fillRect(0, y0 + 2.5, W, ph - 5);

    const bBase = 165 + Math.round((rng() - 0.5) * 35);
    bctx.fillStyle = `rgb(${bBase},${bBase},${bBase})`;
    bctx.fillRect(0, y0 + 2.5, W, ph - 5);

    // Subtle brushed wood grain streaks
    for (let g = 0; g < 22; g++) {
      const gy = y0 + 4 + rng() * (ph - 8);
      const alpha = 0.05 + rng() * 0.09;
      ctx.strokeStyle = rng() > 0.5 ? `rgba(38,22,12,${alpha})` : `rgba(245,216,178,${alpha * 0.7})`;
      ctx.lineWidth = 1 + rng() * 1.8;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      const wave = (rng() - 0.5) * 6;
      ctx.bezierCurveTo(W * 0.33, gy + wave, W * 0.66, gy - wave, W, gy);
      ctx.stroke();

      bctx.strokeStyle = `rgba(90,90,90,${alpha * 1.5})`;
      bctx.lineWidth = 1.2;
      bctx.beginPath();
      bctx.moveTo(0, gy);
      bctx.lineTo(W, gy + (rng() - 0.5) * 2);
      bctx.stroke();
    }

    // Plank butt seam + iron nail heads
    const seamX = Math.floor((0.18 + rng() * 0.64) * W);
    ctx.fillStyle = "rgba(26,16,10,0.72)";
    ctx.fillRect(seamX, y0 + 2, 3, ph - 4);
    bctx.fillStyle = "#181818";
    bctx.fillRect(seamX, y0 + 2, 3, ph - 4);

    for (const nx of [seamX - 10, seamX + 12]) {
      for (const ny of [y0 + ph * 0.28, y0 + ph * 0.72]) {
        ctx.fillStyle = "rgba(32,26,24,0.85)";
        ctx.beginPath();
        ctx.arc((nx + W) % W, ny, 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(180,175,168,0.45)";
        ctx.beginPath();
        ctx.arc(((nx + W) % W) - 0.7, ny - 0.7, 1.0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Soft bevel highlight on upper plank edge
    ctx.fillStyle = "rgba(255,235,205,0.12)";
    ctx.fillRect(0, y0 + 2.5, W, 3);
    ctx.fillStyle = "rgba(20,12,8,0.22)";
    ctx.fillRect(0, y0 + ph - 5.5, W, 3);
  }

  return {
    map: finishTex(c, repX, repY, true),
    bumpMap: finishTex(bc, repX, repY, false),
  };
}

function createCobble(seed: number): TexPair {
  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  const [bc, bctx] = makeCanvas(S, S);
  const rng = mulberry32(seed);

  ctx.fillStyle = "#48443e";
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = "#1d1d1d";
  bctx.fillRect(0, 0, S, S);

  const rows = 10;
  const cols = 8;
  const rh = S / rows;
  const cw = S / cols;
  const palette = ["#8d897f", "#7e7b74", "#9a9284", "#747370", "#a29a8c", "#83858a"];

  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let col = -1; col <= cols; col++) {
      const cx = col * cw + off + cw * 0.5 + (rng() - 0.5) * 4;
      const cy = r * rh + rh * 0.5 + (rng() - 0.5) * 3;
      const sw = cw * (0.82 + rng() * 0.1);
      const sh = rh * (0.76 + rng() * 0.12);
      const base = palette[Math.floor(rng() * palette.length)];
      const shade = Math.round((rng() - 0.5) * 20);

      const drawStone = (target: CanvasRenderingContext2D, fill: string, shrink = 0) => {
        target.fillStyle = fill;
        target.beginPath();
        target.roundRect(cx - sw / 2 + shrink, cy - sh / 2 + shrink, sw - shrink * 2, sh - shrink * 2, 10);
        target.fill();
      };

      drawStone(ctx, hexShift(base, shade - 18, shade - 18, shade - 16), 0);
      drawStone(ctx, hexShift(base, shade + 8, shade + 6, shade + 4), 3);
      // subtle specular crown highlight
      ctx.fillStyle = "rgba(255,248,232,0.13)";
      ctx.beginPath();
      ctx.ellipse(cx - sw * 0.12, cy - sh * 0.18, sw * 0.28, sh * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();

      drawStone(bctx, "#8c8c8c", 0);
      drawStone(bctx, `rgb(${185 + shade},${185 + shade},${185 + shade})`, 5);
    }
  }
  return {
    map: finishTex(c, 5, 5, true),
    bumpMap: finishTex(bc, 5, 5, false),
  };
}

function createStoneBlocks(seed: number): TexPair {
  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  const [bc, bctx] = makeCanvas(S, S);
  const rng = mulberry32(seed);
  ctx.fillStyle = "#5c574f";
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = "#222222";
  bctx.fillRect(0, 0, S, S);

  const rows = 8;
  const rh = S / rows;
  for (let r = 0; r < rows; r++) {
    let x = (r % 2) * -42;
    while (x < S) {
      const w = 78 + Math.floor(rng() * 52);
      const t = Math.round((rng() - 0.5) * 32);
      ctx.fillStyle = hexShift("#b5ac9a", t, t - 2, t - 6);
      ctx.fillRect(x + 3, r * rh + 3, w - 6, rh - 6);
      // subtle bottom moss/weathering
      ctx.fillStyle = `rgba(74,82,62,${0.05 + rng() * 0.1})`;
      ctx.fillRect(x + 3, r * rh + rh * 0.65, w - 6, rh * 0.35 - 3);
      ctx.fillStyle = "rgba(255,248,230,0.16)";
      ctx.fillRect(x + 3, r * rh + 3, w - 6, 4);

      const bv = 175 + Math.round((rng() - 0.5) * 40);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x + 4, r * rh + 4, w - 8, rh - 8);
      x += w;
    }
  }
  return {
    map: finishTex(c, 2, 2, true),
    bumpMap: finishTex(bc, 2, 2, false),
  };
}

function createPlaster(hex: string, seed: number): THREE.CanvasTexture {
  const S = 256;
  const [c, ctx] = makeCanvas(S, S);
  const rng = mulberry32(seed);
  const grad = ctx.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0, hexShift(hex, 10, 8, 6));
  grad.addColorStop(0.75, hex);
  grad.addColorStop(1, hexShift(hex, -28, -26, -24));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  for (let i = 0; i < 420; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const r = 4 + rng() * 14;
    ctx.fillStyle = rng() > 0.5 ? "rgba(255,250,240,0.05)" : "rgba(52,40,28,0.055)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return finishTex(c, 1, 1, true);
}

function createRoofTiles(hex: string, seed: number): TexPair {
  const S = 256;
  const [c, ctx] = makeCanvas(S, S);
  const [bc, bctx] = makeCanvas(S, S);
  const rng = mulberry32(seed);
  ctx.fillStyle = hexShift(hex, -36, -30, -28);
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = "#202020";
  bctx.fillRect(0, 0, S, S);

  const rows = 8;
  const cols = 8;
  const rh = S / rows;
  const cw = S / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let col = -1; col <= cols; col++) {
      const tx = col * cw + off;
      const ty = r * rh;
      const t = Math.round((rng() - 0.5) * 26);
      ctx.fillStyle = hexShift(hex, t, Math.round(t * 0.7), Math.round(t * 0.6));
      ctx.beginPath();
      ctx.roundRect(tx + 2, ty + 1, cw - 4, rh + 2, [0, 0, 10, 10]);
      ctx.fill();
      ctx.fillStyle = "rgba(255,236,210,0.14)";
      ctx.fillRect(tx + 4, ty + 2, cw - 8, 4);

      bctx.fillStyle = `rgb(${180 + t},${180 + t},${180 + t})`;
      bctx.beginPath();
      bctx.roundRect(tx + 2, ty + 2, cw - 4, rh - 2, [0, 0, 8, 8]);
      bctx.fill();
    }
  }
  return {
    map: finishTex(c, 3, 2, true),
    bumpMap: finishTex(bc, 3, 2, false),
  };
}

function createGrass(seed: number): TexPair {
  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  const [bc, bctx] = makeCanvas(S, S);
  const rng = mulberry32(seed);
  ctx.fillStyle = "#4d7839";
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = "#7d7d7d";
  bctx.fillRect(0, 0, S, S);

  for (let i = 0; i < 650; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const r = 8 + rng() * 28;
    ctx.fillStyle = rng() > 0.5 ? "rgba(116,162,74,0.16)" : "rgba(54,88,42,0.16)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 1600; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const h = 4 + rng() * 9;
    ctx.strokeStyle = rng() > 0.35 ? "rgba(128,176,78,0.45)" : "rgba(46,78,34,0.45)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * 4, y - h);
    ctx.stroke();

    bctx.strokeStyle = "rgba(210,210,210,0.4)";
    bctx.beginPath();
    bctx.moveTo(x, y);
    bctx.lineTo(x, y - h);
    bctx.stroke();
  }
  // tiny warm meadow flecks
  for (let i = 0; i < 65; i++) {
    ctx.fillStyle = rng() > 0.4 ? "rgba(246,238,190,0.55)" : "rgba(242,196,208,0.5)";
    ctx.beginPath();
    ctx.arc(rng() * S, rng() * S, 1.8 + rng() * 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
  return {
    map: finishTex(c, 8, 8, true),
    bumpMap: finishTex(bc, 8, 8, false),
  };
}

function createForestDirt(seed: number): TexPair {
  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  const [bc, bctx] = makeCanvas(S, S);
  const rng = mulberry32(seed);
  ctx.fillStyle = "#6e553b";
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, S, S);

  for (let i = 0; i < 1200; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const r = 2 + rng() * 12;
    const tone = rng();
    ctx.fillStyle =
      tone < 0.4 ? "rgba(92,68,44,0.28)" : tone < 0.8 ? "rgba(138,108,74,0.22)" : "rgba(86,108,58,0.22)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    bctx.fillStyle = tone < 0.5 ? "rgba(65,65,65,0.25)" : "rgba(190,190,190,0.25)";
    bctx.beginPath();
    bctx.arc(x, y, r * 0.7, 0, Math.PI * 2);
    bctx.fill();
  }
  // scattered pebbles & twigs
  for (let i = 0; i < 160; i++) {
    const x = rng() * S;
    const y = rng() * S;
    ctx.fillStyle = rng() > 0.5 ? "#9c9488" : "#4b3827";
    ctx.beginPath();
    ctx.ellipse(x, y, 2.5 + rng() * 4, 1.8 + rng() * 2.5, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  return {
    map: finishTex(c, 4, 8, true),
    bumpMap: finishTex(bc, 4, 8, false),
  };
}

function createSnow(seed: number): TexPair {
  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  const [bc, bctx] = makeCanvas(S, S);
  const rng = mulberry32(seed);
  ctx.fillStyle = "#e8f0f8";
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = "#909090";
  bctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 260; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const r = 12 + rng() * 44;
    ctx.fillStyle = rng() > 0.5 ? "rgba(255,255,255,0.22)" : "rgba(182,202,226,0.16)";
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.55, 0.2, 0, Math.PI * 2);
    ctx.fill();
    bctx.fillStyle = rng() > 0.5 ? "rgba(215,215,215,0.2)" : "rgba(105,105,105,0.2)";
    bctx.beginPath();
    bctx.ellipse(x, y, r, r * 0.55, 0.2, 0, Math.PI * 2);
    bctx.fill();
  }
  for (let i = 0; i < 220; i++) {
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.beginPath();
    ctx.arc(rng() * S, rng() * S, 1 + rng() * 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
  return {
    map: finishTex(c, 5, 5, true),
    bumpMap: finishTex(bc, 5, 5, false),
  };
}

function createBark(seed: number): TexPair {
  const S = 256;
  const [c, ctx] = makeCanvas(S, S);
  const [bc, bctx] = makeCanvas(S, S);
  const rng = mulberry32(seed);
  ctx.fillStyle = "#4d382a";
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = "#6a6a6a";
  bctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) {
    const x = rng() * S;
    ctx.strokeStyle = rng() > 0.45 ? "rgba(42,28,18,0.55)" : "rgba(116,92,68,0.4)";
    ctx.lineWidth = 2 + rng() * 4;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (rng() - 0.5) * 14, S * 0.35, x + (rng() - 0.5) * 14, S * 0.7, x, S);
    ctx.stroke();

    bctx.strokeStyle = rng() > 0.5 ? "rgba(220,220,220,0.45)" : "rgba(28,28,28,0.45)";
    bctx.lineWidth = 2 + rng() * 3;
    bctx.beginPath();
    bctx.moveTo(x, 0);
    bctx.lineTo(x + (rng() - 0.5) * 6, S);
    bctx.stroke();
  }
  return {
    map: finishTex(c, 1, 2, true),
    bumpMap: finishTex(bc, 1, 2, false),
  };
}

function createLeafCluster(): THREE.CanvasTexture {
  const S = 256;
  const [c, ctx] = makeCanvas(S, S);
  const rng = mulberry32(808);
  ctx.clearRect(0, 0, S, S);

  // Draw overlapping storybook painted leaf shapes with subtle dark ink contour
  for (let i = 0; i < 64; i++) {
    const a = rng() * Math.PI * 2;
    const rad = Math.pow(rng(), 0.65) * 92;
    const x = S / 2 + Math.cos(a) * rad;
    const y = S / 2 + Math.sin(a) * rad;
    const rot = a + (rng() - 0.5) * 1.1;
    const rx = 18 + rng() * 14;
    const ry = 10 + rng() * 7;
    const light = 0.72 + (S / 2 - y) / S * 0.35 + (rng() - 0.5) * 0.14;
    const r = Math.min(255, Math.round(78 * light));
    const g = Math.min(255, Math.round(142 * light));
    const b = Math.min(255, Math.round(56 * light));

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.strokeStyle = "rgba(24,42,20,0.45)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPineBough(): THREE.CanvasTexture {
  const S = 256;
  const [c, ctx] = makeCanvas(S, S);
  const rng = mulberry32(909);
  ctx.clearRect(0, 0, S, S);

  // Center woody stem
  ctx.strokeStyle = "#3c2a1d";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(S / 2, S - 14);
  ctx.lineTo(S / 2, 22);
  ctx.stroke();

  for (let i = 0; i < 120; i++) {
    const t = i / 120;
    const y = S - 22 - t * (S - 44);
    const spread = (1 - t * 0.8) * 96 + (rng() - 0.5) * 14;
    const side = i % 2 === 0 ? 1 : -1;
    const lgt = 0.72 + t * 0.35 + (rng() - 0.5) * 0.14;
    ctx.strokeStyle = `rgb(${Math.round(34 * lgt)},${Math.round(92 * lgt)},${Math.round(54 * lgt)})`;
    ctx.lineWidth = 3.2 + rng() * 1.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(S / 2, y);
    ctx.quadraticCurveTo(S / 2 + side * spread * 0.55, y - 6, S / 2 + side * spread, y + 10 + rng() * 10);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGrassTuft(): THREE.CanvasTexture {
  const S = 128;
  const [c, ctx] = makeCanvas(S, S);
  const rng = mulberry32(1212);
  ctx.clearRect(0, 0, S, S);
  for (let i = 0; i < 11; i++) {
    const bx = 24 + (i / 10) * 80 + (rng() - 0.5) * 8;
    const lean = (bx - S / 2) * 0.55 + (rng() - 0.5) * 20;
    const h = 48 + rng() * 62;
    const grad = ctx.createLinearGradient(bx, S, bx + lean, S - h);
    grad.addColorStop(0, "#2f5724");
    grad.addColorStop(1, rng() > 0.4 ? "#87bd58" : "#6ca546");
    ctx.strokeStyle = grad;
    ctx.lineWidth = 5.5 - rng() * 1.8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(bx, S);
    ctx.quadraticCurveTo(bx + lean * 0.35, S - h * 0.55, bx + lean, S - h);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFernFrond(): THREE.CanvasTexture {
  const S = 128;
  const [c, ctx] = makeCanvas(S, S);
  ctx.clearRect(0, 0, S, S);
  ctx.strokeStyle = "#3f6b2c";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(S / 2, S);
  ctx.quadraticCurveTo(S / 2 + 8, S * 0.5, S / 2, 10);
  ctx.stroke();
  for (let i = 0; i < 10; i++) {
    const t = i / 9;
    const y = S - 16 - t * (S - 36);
    const len = (1 - t * 0.72) * 44;
    for (const side of [-1, 1]) {
      ctx.fillStyle = i % 2 === 0 ? "#5c8f3c" : "#4b7b30";
      ctx.beginPath();
      ctx.ellipse(S / 2 + side * len * 0.55, y - 4, len * 0.58, 5.5, side * -0.28, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRug(): THREE.CanvasTexture {
  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  ctx.fillStyle = "#8a2f2f";
  ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = "#e8c47a";
  ctx.lineWidth = 18;
  ctx.strokeRect(24, 24, S - 48, S - 48);
  ctx.strokeStyle = "#2b4658";
  ctx.lineWidth = 10;
  ctx.strokeRect(52, 52, S - 104, S - 104);
  ctx.fillStyle = "#b5483a";
  ctx.fillRect(72, 72, S - 144, S - 144);
  // Central diamond motif
  ctx.fillStyle = "#e9cf96";
  ctx.beginPath();
  ctx.moveTo(S / 2, 118);
  ctx.lineTo(S - 118, S / 2);
  ctx.lineTo(S / 2, S - 118);
  ctx.lineTo(118, S / 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#2d5163";
  ctx.beginPath();
  ctx.moveTo(S / 2, 168);
  ctx.lineTo(S - 168, S / 2);
  ctx.lineTo(S / 2, S - 168);
  ctx.lineTo(168, S / 2);
  ctx.closePath();
  ctx.fill();
  // Woven horizontal fiber overlay
  ctx.fillStyle = "rgba(0,0,0,0.08)";
  for (let y = 0; y < S; y += 6) ctx.fillRect(0, y, S, 2);
  return finishTex(c, 1, 1, true);
}

function createTableCloth(): THREE.CanvasTexture {
  const S = 256;
  const [c, ctx] = makeCanvas(S, S);
  ctx.fillStyle = "#f4ede1";
  ctx.fillRect(0, 0, S, S);
  const step = 32;
  ctx.fillStyle = "rgba(186, 52, 46, 0.55)";
  for (let x = 0; x < S; x += step * 2) ctx.fillRect(x, 0, step, S);
  for (let y = 0; y < S; y += step * 2) ctx.fillRect(0, y, S, step);
  return finishTex(c, 2, 2, true);
}

function createWaterBump(): THREE.CanvasTexture {
  const S = 256;
  const [c, ctx] = makeCanvas(S, S);
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x / S) * Math.PI * 2;
      const v = (y / S) * Math.PI * 2;
      const h =
        Math.sin(u * 3 + v * 2) * 0.35 +
        Math.cos(u * 5 - v * 4) * 0.28 +
        Math.sin(u * 8 + v * 6) * 0.16 +
        Math.cos(v * 9) * 0.12;
      const val = Math.max(0, Math.min(255, Math.round(128 + h * 92)));
      const idx = (y * S + x) * 4;
      img.data[idx] = val;
      img.data[idx + 1] = val;
      img.data[idx + 2] = val;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finishTex(c, 6, 6, false);
}

function createRadialSoftTex(inner: string, outer: string): THREE.CanvasTexture {
  const S = 128;
  const [c, ctx] = makeCanvas(S, S);
  const g = ctx.createRadialGradient(S / 2, S / 2, 4, S / 2, S / 2, S / 2);
  g.addColorStop(0, inner);
  g.addColorStop(0.55, inner.replace(/[\d.]+\)$/, (m) => `${parseFloat(m) * 0.45})`));
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}


function createCloudTex(): THREE.CanvasTexture {
  const W = 256, H = 128;
  const [c, ctx] = makeCanvas(W, H);
  const img = ctx.createImageData(W, H);
  const rng = mulberry32(7711);
  // Soft FBM noise grid (4 octaves) masked by an elliptical cloud envelope.
  const grids: number[][][] = [];
  for (const [gx, gy] of [[4, 3], [8, 5], [16, 9], [32, 18]]) {
    const g: number[][] = [];
    for (let y = 0; y <= gy; y++) {
      const row: number[] = [];
      for (let x = 0; x <= gx; x++) row.push(rng());
      g.push(row);
    }
    grids.push(g);
  }
  const sample = (g: number[][], gx: number, gy: number, u: number, v: number) => {
    const fx = u * gx, fy = v * gy;
    const x0 = Math.min(gx - 1, Math.max(0, Math.floor(fx)));
    const y0 = Math.min(gy - 1, Math.max(0, Math.floor(fy)));
    const tx = Math.min(1, Math.max(0, fx - x0)), ty = Math.min(1, Math.max(0, fy - y0));
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = g[y0][x0], b = g[y0][x0 + 1], d = g[y0 + 1][x0], e = g[y0 + 1][x0 + 1];
    return (a * (1 - sx) + b * sx) * (1 - sy) + (d * (1 - sx) + e * sx) * sy;
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1), v = y / (H - 1);
      const dx = (u - 0.5) / 0.5, dy = (v - 0.5) / 0.48;
      const env = Math.max(0, 1 - dx * dx * 0.92 - dy * dy);
      let n = 0, amp = 0.55;
      for (let o = 0; o < grids.length; o++) {
        const gx = grids[o][0].length - 1, gy = grids[o].length - 1;
        n += sample(grids[o], gx, gy, u, v) * amp;
        amp *= 0.5;
      }
      const alpha = Math.max(0, Math.min(1, (n * env * 1.55 - 0.18) * 1.8));
      const idx = (y * W + x) * 4;
      img.data[idx] = 255;
      img.data[idx + 1] = 250;
      img.data[idx + 2] = 242;
      img.data[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createBeamTex(): THREE.CanvasTexture {
  const W = 128, H = 512;
  const [c, ctx] = makeCanvas(W, H);
  const gx = ctx.createLinearGradient(0, 0, W, 0);
  gx.addColorStop(0, "rgba(255,236,190,0)");
  gx.addColorStop(0.28, "rgba(255,236,190,0.42)");
  gx.addColorStop(0.5, "rgba(255,246,220,0.8)");
  gx.addColorStop(0.72, "rgba(255,236,190,0.42)");
  gx.addColorStop(1, "rgba(255,236,190,0)");
  ctx.fillStyle = gx;
  ctx.fillRect(0, 0, W, H);
  const gy = ctx.createLinearGradient(0, 0, 0, H);
  gy.addColorStop(0, "rgba(0,0,0,0)");
  gy.addColorStop(0.18, "rgba(0,0,0,0.15)");
  gy.addColorStop(0.65, "rgba(0,0,0,0.75)");
  gy.addColorStop(1, "rgba(0,0,0,1)");
  ctx.globalCompositeOperation = "destination-in";
  ctx.fillStyle = gy;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = "source-over";
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSnowBokehTex(): THREE.CanvasTexture {
  const S = 128;
  const [c, ctx] = makeCanvas(S, S);
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(255,255,255,0.98)");
  g.addColorStop(0.38, "rgba(250,253,255,0.9)");
  g.addColorStop(0.68, "rgba(235,246,255,0.35)");
  g.addColorStop(1, "rgba(235,246,255,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createTextureLibrary(): TextureLibrary {
  const plasterCache = new Map<string, THREE.CanvasTexture>();
  const roofTileCache = new Map<string, TexPair>();

  const getPlaster = (hex: string, seed = 41) => {
    const key = `${hex}_${seed}`;
    let t = plasterCache.get(key);
    if (!t) {
      t = createPlaster(hex, seed);
      plasterCache.set(key, t);
    }
    return t;
  };

  const getRoof = (hex: string) => {
    let t = roofTileCache.get(hex);
    if (!t) {
      t = createRoofTiles(hex, hex.charCodeAt(1) * 31 + 17);
      roofTileCache.set(hex, t);
    }
    return t;
  };

  return {
    woodDeck: createWoodPlanks(101, "#a67b50", 12, 2, 5),
    floorBoards: createWoodPlanks(102, "#875a35", 10, 2, 2),
    cobble: createCobble(202),
    stoneBlock: createStoneBlocks(303),
    plasterCache,
    roofTileCache,
    grass: createGrass(404),
    forestDirt: createForestDirt(505),
    snow: createSnow(606),
    bark: createBark(707),
    leafCluster: createLeafCluster(),
    pineBough: createPineBough(),
    grassTuft: createGrassTuft(),
    fernFrond: createFernFrond(),
    rug: createRug(),
    tableCloth: createTableCloth(),
    waterBump: createWaterBump(),
    contactShadow: createRadialSoftTex("rgba(16,18,26,0.58)", "rgba(16,18,26,0.0)"),
    softGlow: createRadialSoftTex("rgba(255,214,128,0.85)", "rgba(255,190,90,0.0)"),
    cloudTex: createCloudTex(),
    beamTex: createBeamTex(),
    snowBokeh: createSnowBokehTex(),
    getPlaster,
    getRoof,
  };
}

// Adds subtle crisp storybook ink outlines on foreground architecture/props
// without turning the whole 3D world into heavy cartoon wireframe.
export function addInkOutline(
  mesh: THREE.Mesh,
  thresholdAngle = 32,
  opacity = 0.34,
  color = 0x1a1718
): void {
  const edges = new THREE.EdgesGeometry(mesh.geometry, thresholdAngle);
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(edges, mat);
  lines.renderOrder = 1;
  mesh.add(lines);
}
