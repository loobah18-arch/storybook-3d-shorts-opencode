import * as THREE from "three";
import { LightId, WeatherId } from "./types";
import { TextureLibrary, addInkOutline, mulberry32 } from "./textures";

export interface AnimatedFoliage {
  node: THREE.Object3D;
  phase: number;
  amp: number;
  baseRotZ: number;
}

export interface LampNode {
  glowMat: THREE.SpriteMaterial;
  glassMat: THREE.MeshStandardMaterial;
  pointLight?: THREE.PointLight;
}

export function makeBroadleafTree(
  tex: TextureLibrary,
  seed: number,
  scale = 1.0,
  tintHex = 0xffffff,
  swayList?: AnimatedFoliage[]
): THREE.Group {
  const g = new THREE.Group();
  const rng = mulberry32(seed);

  const barkMat = new THREE.MeshStandardMaterial({
    map: tex.bark.map,
    bumpMap: tex.bark.bumpMap,
    bumpScale: 0.08,
    roughness: 0.92,
  });

  // Curved tapering trunk via TubeGeometry
  const h = 3.2 + rng() * 1.4;
  const leanX = (rng() - 0.5) * 0.65;
  const leanZ = (rng() - 0.5) * 0.65;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(leanX * 0.4, h * 0.4, leanZ * 0.4),
    new THREE.Vector3(leanX, h, leanZ),
  ]);
  const trunk = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.23, 7, false), barkMat);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  // 3 spreading branches
  const crown = new THREE.Group();
  crown.position.set(leanX, h * 0.85, leanZ);
  const leafMat = new THREE.MeshLambertMaterial({
    map: tex.leafCluster,
    color: tintHex,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
  });

  for (let b = 0; b < 4; b++) {
    const ba = (b / 4) * Math.PI * 2 + rng() * 0.5;
    const blen = 1.15 + rng() * 0.7;
    const bCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(Math.cos(ba) * blen * 0.55, blen * 0.45, Math.sin(ba) * blen * 0.55),
      new THREE.Vector3(Math.cos(ba) * blen, blen * 0.85, Math.sin(ba) * blen),
    ]);
    const bm = new THREE.Mesh(new THREE.TubeGeometry(bCurve, 5, 0.085, 5, false), barkMat);
    bm.castShadow = true;
    crown.add(bm);

    // Layered crossed painted leaf cards at each branch tip
    const tip = new THREE.Vector3(Math.cos(ba) * blen, blen * 0.85, Math.sin(ba) * blen);
    for (let c = 0; c < 4; c++) {
      const cardSize = 2.0 + rng() * 0.9;
      const card = new THREE.Mesh(new THREE.PlaneGeometry(cardSize, cardSize), leafMat);
      card.position.copy(tip).add(new THREE.Vector3((rng() - 0.5) * 0.9, (rng() - 0.2) * 0.7, (rng() - 0.5) * 0.9));
      card.rotation.set((rng() - 0.5) * 0.7, (c / 4) * Math.PI + rng() * 0.4, (rng() - 0.5) * 0.4);
      card.castShadow = true;
      card.receiveShadow = true;
      crown.add(card);
    }
  }
  // Top central canopy volume
  for (let c = 0; c < 4; c++) {
    const card = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.4), leafMat);
    card.position.set((rng() - 0.5) * 0.7, 1.35 + rng() * 0.65, (rng() - 0.5) * 0.7);
    card.rotation.set((rng() - 0.5) * 0.5, (c / 4) * Math.PI, (rng() - 0.5) * 0.35);
    card.castShadow = true;
    crown.add(card);
  }
  g.add(crown);
  if (swayList) {
    swayList.push({ node: crown, phase: rng() * Math.PI * 2, amp: 0.025 + rng() * 0.015, baseRotZ: 0 });
  }
  g.scale.setScalar(scale);
  g.userData.isOccluder = true;
  return g;
}

export function makePineTree(
  tex: TextureLibrary,
  seed: number,
  scale = 1.0,
  snowy = false,
  swayList?: AnimatedFoliage[]
): THREE.Group {
  const g = new THREE.Group();
  const rng = mulberry32(seed);
  const h = 5.4 + rng() * 2.2;

  const trunkMat = new THREE.MeshStandardMaterial({
    map: tex.bark.map,
    bumpMap: tex.bark.bumpMap,
    bumpScale: 0.06,
    roughness: 0.92,
  });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.28, h * 0.85, 7), trunkMat);
  trunk.position.y = h * 0.425;
  trunk.castShadow = true;
  g.add(trunk);

  const foliage = new THREE.Group();
  const boughMat = new THREE.MeshLambertMaterial({
    map: tex.pineBough,
    color: snowy ? 0xd2e4e0 : 0xffffff,
    alphaTest: 0.3,
    side: THREE.DoubleSide,
  });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xecf4fc, roughness: 0.7 });

  const tiers = 5;
  for (let t = 0; t < tiers; t++) {
    const frac = t / (tiers - 1);
    const y = h * (0.28 + frac * 0.62);
    const rad = (1 - frac * 0.68) * 1.95;
    const count = t === tiers - 1 ? 4 : 6;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + t * 0.45 + rng() * 0.18;
      const card = new THREE.Mesh(new THREE.PlaneGeometry(rad * 1.25, rad * 1.45), boughMat);
      card.position.set(Math.cos(a) * rad * 0.38, y, Math.sin(a) * rad * 0.38);
      card.rotation.order = "YXZ";
      card.rotation.y = -a + Math.PI / 2;
      card.rotation.x = 0.88 + frac * 0.12;
      card.castShadow = true;
      card.receiveShadow = true;
      foliage.add(card);

      if (snowy && i % 2 === 0) {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(rad * 0.26, 7, 5), snowMat);
        cap.scale.set(1.4, 0.32, 0.9);
        cap.position.set(Math.cos(a) * rad * 0.5, y + 0.14, Math.sin(a) * rad * 0.5);
        foliage.add(cap);
      }
    }
  }
  g.add(foliage);
  if (swayList) {
    swayList.push({ node: foliage, phase: rng() * Math.PI * 2, amp: 0.018, baseRotZ: 0 });
  }
  g.scale.setScalar(scale);
  g.userData.isOccluder = true;
  return g;
}

export function makeGrassCluster(
  tex: TextureLibrary,
  x: number,
  y: number,
  z: number,
  scale: number,
  seed: number,
  swayList?: AnimatedFoliage[]
): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({
    map: tex.grassTuft,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
  });
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.9 * scale, 0.72 * scale), mat);
    p.position.y = 0.34 * scale;
    p.rotation.y = (i / 3) * Math.PI;
    p.receiveShadow = true;
    g.add(p);
  }
  g.position.set(x, y, z);
  if (swayList) swayList.push({ node: g, phase: seed * 1.37, amp: 0.065, baseRotZ: 0 });
  return g;
}

export function makeFernCluster(tex: TextureLibrary, x: number, y: number, z: number, scale = 1.0): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({
    map: tex.fernFrond,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
  });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.75 * scale, 0.9 * scale), mat);
    p.position.set(Math.cos(a) * 0.25 * scale, 0.26 * scale, Math.sin(a) * 0.25 * scale);
    p.rotation.order = "YXZ";
    p.rotation.y = -a + Math.PI / 2;
    p.rotation.x = 0.85;
    g.add(p);
  }
  g.position.set(x, y, z);
  return g;
}

export function makeFlowerBox(tex: TextureLibrary, width = 1.15, seed = 11): THREE.Group {
  const g = new THREE.Group();
  const rng = mulberry32(seed);
  const woodMat = new THREE.MeshStandardMaterial({ map: tex.woodDeck.map, color: 0x8f623e, roughness: 0.88 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(width, 0.24, 0.28), woodMat);
  box.castShadow = true;
  addInkOutline(box, 35, 0.3);
  g.add(box);

  const leafMat = new THREE.MeshLambertMaterial({ color: 0x457c35 });
  const palette = [0xe85a6a, 0xf2c84b, 0xf5f0e6, 0xd874b8, 0xeb8445];
  const n = Math.max(4, Math.floor(width * 6));
  for (let i = 0; i < n; i++) {
    const lx = -width * 0.42 + (i / (n - 1)) * width * 0.84;
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11 + rng() * 0.04, 0), leafMat);
    bush.position.set(lx, 0.16, (rng() - 0.5) * 0.08);
    g.add(bush);
    const fl = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 6, 5),
      new THREE.MeshStandardMaterial({ color: palette[i % palette.length], roughness: 0.65 })
    );
    fl.position.set(lx + (rng() - 0.5) * 0.06, 0.26 + rng() * 0.05, (rng() - 0.5) * 0.08);
    g.add(fl);
  }
  return g;
}

export function makeBoulder(tex: TextureLibrary, radius = 0.65, seed = 21): THREE.Mesh {
  const geo = new THREE.DodecahedronGeometry(radius, 1);
  const rng = mulberry32(seed);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const s = 0.84 + rng() * 0.28;
    pos.setXYZ(i, pos.getX(i) * s, pos.getY(i) * s * 0.72, pos.getZ(i) * s);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    map: tex.stoneBlock.map,
    bumpMap: tex.stoneBlock.bumpMap,
    bumpScale: 0.08,
    color: 0x868a84,
    roughness: 0.94,
  });
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function makeBench(tex: TextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ map: tex.woodDeck.map, color: 0x9b6d42, roughness: 0.84 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.55, metalness: 0.5 });

  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.09, 0.52), wood);
  seat.position.y = 0.46;
  seat.castShadow = true;
  seat.receiveShadow = true;
  addInkOutline(seat, 35, 0.3);
  g.add(seat);

  const back = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.38, 0.07), wood);
  back.position.set(0, 0.78, -0.22);
  back.rotation.x = -0.14;
  back.castShadow = true;
  addInkOutline(back, 35, 0.3);
  g.add(back);

  for (const sx of [-0.72, 0.72]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 0.48), iron);
    leg.position.set(sx, 0.23, 0);
    leg.castShadow = true;
    g.add(leg);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.46), iron);
    arm.position.set(sx, 0.64, -0.02);
    g.add(arm);
  }
  return g;
}

export function makeCrate(tex: TextureLibrary, size = 0.62): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(size, size, size),
    new THREE.MeshStandardMaterial({ map: tex.woodDeck.map, bumpMap: tex.woodDeck.bumpMap, bumpScale: 0.05, roughness: 0.88 })
  );
  m.castShadow = true;
  m.receiveShadow = true;
  addInkOutline(m, 35, 0.32);
  return m;
}

export function makeBarrel(tex: TextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ map: tex.woodDeck.map, color: 0x7c5030, roughness: 0.85 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x2e3136, roughness: 0.48, metalness: 0.65 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.25, 0.72, 12), wood);
  body.position.y = 0.36;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  for (const hy of [0.16, 0.56]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.268, 0.018, 6, 16), iron);
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = hy;
    g.add(hoop);
  }
  return g;
}

export function makeLampPost(
  tex: TextureLibrary,
  height = 3.45,
  withPointLight = false,
  lamps?: LampNode[]
): THREE.Group {
  const g = new THREE.Group();
  const iron = new THREE.MeshStandardMaterial({ color: 0x252a30, roughness: 0.45, metalness: 0.68 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.2, 0.65, 8), iron);
  base.position.y = 0.325;
  base.castShadow = true;
  g.add(base);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, height, 8), iron);
  pole.position.y = height * 0.5;
  pole.castShadow = true;
  g.add(pole);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.07, 0.07), iron);
  arm.position.set(0.22, height - 0.1, 0);
  g.add(arm);

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xffeba8,
    emissive: 0xffb347,
    emissiveIntensity: 1.0,
    roughness: 0.2,
  });
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.13, 0.36, 6), glassMat);
  lantern.position.set(0.45, height - 0.34, 0);
  g.add(lantern);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.18, 6), iron);
  cap.position.set(0.45, height - 0.08, 0);
  g.add(cap);

  const glowMat = new THREE.SpriteMaterial({
    map: tex.softGlow,
    color: 0xffc864,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.position.set(0.45, height - 0.34, 0);
  glow.scale.set(2.3, 2.3, 1);
  g.add(glow);

  let pointLight: THREE.PointLight | undefined;
  if (withPointLight) {
    pointLight = new THREE.PointLight(0xffbe66, 3.0, 12, 1.8);
    pointLight.position.set(0.45, height - 0.38, 0);
    g.add(pointLight);
  }
  if (lamps) lamps.push({ glowMat, glassMat, pointLight });
  g.userData.isOccluder = true;
  return g;
}

export function makeMarketStall(tex: TextureLibrary, stripeHex = 0xc94238): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ map: tex.woodDeck.map, roughness: 0.85 });
  const counter = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 0.9), wood);
  counter.position.y = 0.45;
  counter.castShadow = true;
  counter.receiveShadow = true;
  addInkOutline(counter, 35, 0.3);
  g.add(counter);

  for (const sx of [-1.2, 1.2]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 2.3, 6), wood);
    post.position.set(sx, 1.15, -0.35);
    post.castShadow = true;
    g.add(post);
  }

  // Striped canvas awning
  const ac = document.createElement("canvas");
  ac.width = 256;
  ac.height = 128;
  const ctx = ac.getContext("2d")!;
  ctx.fillStyle = "#f4ede1";
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = "#" + stripeHex.toString(16).padStart(6, "0");
  for (let x = 0; x < 256; x += 48) ctx.fillRect(x, 0, 24, 128);
  const atex = new THREE.CanvasTexture(ac);
  atex.colorSpace = THREE.SRGBColorSpace;
  const awning = new THREE.Mesh(
    new THREE.BoxGeometry(2.9, 0.08, 1.45),
    new THREE.MeshStandardMaterial({ map: atex, roughness: 0.82 })
  );
  awning.position.set(0, 2.25, 0.08);
  awning.rotation.x = 0.28;
  awning.castShadow = true;
  addInkOutline(awning, 35, 0.25);
  g.add(awning);

  // Small apples/crates on counter
  const fruitCols = [0xd9483b, 0xe8b63a, 0x6ba644];
  for (let i = 0; i < 3; i++) {
    const tray = makeCrate(tex, 0.42);
    tray.scale.set(1.2, 0.35, 0.9);
    tray.position.set(-0.75 + i * 0.75, 0.97, 0);
    g.add(tray);
    for (let f = 0; f < 4; f++) {
      const apple = new THREE.Mesh(
        new THREE.SphereGeometry(0.065, 6, 5),
        new THREE.MeshStandardMaterial({ color: fruitCols[i], roughness: 0.55 })
      );
      apple.position.set(-0.84 + i * 0.75 + (f % 2) * 0.14, 1.07, -0.06 + Math.floor(f / 2) * 0.12);
      g.add(apple);
    }
  }
  return g;
}

export function makeRowboat(tex: TextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ map: tex.woodDeck.map, color: 0x8a5c38, roughness: 0.82 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xc94238, roughness: 0.7 });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.52, 3.1), wood);
  hull.scale.set(1, 0.9, 1);
  hull.position.y = 0.26;
  hull.castShadow = true;
  addInkOutline(hull, 32, 0.32);
  g.add(hull);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.05, 4), trim);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.position.set(0, 0.28, -2.02);
  bow.scale.set(0.98, 1, 0.45);
  g.add(bow);
  for (const sz of [-0.6, 0.5]) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.08, 0.36), wood);
    bench.position.set(0, 0.48, sz);
    g.add(bench);
  }
  return g;
}

export function makeSignPost(tex: TextureLibrary, text: string): THREE.Group {
  const g = new THREE.Group();
  g.userData.isOccluder = true;
  const wood = new THREE.MeshStandardMaterial({ map: tex.woodDeck.map, color: 0x6b482c, roughness: 0.88 });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 2.2, 6), wood);
  post.position.y = 1.1;
  post.castShadow = true;
  g.add(post);

  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#efe0be";
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = "#3a2818";
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 502, 118);
  ctx.fillStyle = "#2b1d12";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let fs = 64;
  ctx.font = `800 ${fs}px "DejaVu Sans", "Liberation Sans", sans-serif`;
  while (fs > 26 && ctx.measureText(text).width > 512 - 44) {
    fs -= 2;
    ctx.font = `800 ${fs}px "DejaVu Sans", "Liberation Sans", sans-serif`;
  }
  ctx.fillText(text, 256, 68);
  const stex = new THREE.CanvasTexture(c);
  stex.colorSpace = THREE.SRGBColorSpace;
  stex.anisotropy = 4;
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(1.55, 0.39, 0.06),
    new THREE.MeshStandardMaterial({ map: stex, roughness: 0.8 })
  );
  board.position.set(0.3, 1.88, 0);
  board.rotation.z = -0.035;
  board.castShadow = true;
  g.add(board);
  return g;
}

interface ParticleSeed {
  x: number;
  y: number;
  z: number;
  sp: number;
  ph: number;
  scale: number;
}

export class FxSystem {
  readonly group: THREE.Group;
  private rainGroup: THREE.Group;
  private rainDrops: THREE.Mesh[] = [];
  private splashRings: THREE.Mesh[] = [];
  private snowGroup: THREE.Group;
  private snowFlakes: THREE.Mesh[] = [];
  private petalGroup: THREE.Group;
  private petals: THREE.Mesh[] = [];
  private moteGroup: THREE.Group;
  private motes: THREE.Mesh[] = [];
  private birdGroup: THREE.Group;
  private birds: THREE.Group[] = [];
  private sparkleGroup: THREE.Group;
  private sparkles: THREE.Mesh[] = [];
  private seeds: ParticleSeed[] = [];
  private footprints: THREE.Mesh[] = [];

  constructor() {
    this.group = new THREE.Group();
    const rng = mulberry32(9900);

    for (let i = 0; i < 160; i++) {
      this.seeds.push({
        x: (rng() - 0.5) * 26,
        y: rng() * 14,
        z: (rng() - 0.5) * 26,
        sp: 0.7 + rng() * 0.8,
        ph: rng() * Math.PI * 2,
        scale: 0.7 + rng() * 0.7,
      });
    }

    // Rain streaks
    this.rainGroup = new THREE.Group();
    const rGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.85, 4);
    const rMat = new THREE.MeshBasicMaterial({ color: 0xbdd8f5, transparent: true, opacity: 0.52, depthWrite: false });
    for (let i = 0; i < 150; i++) {
      const m = new THREE.Mesh(rGeo, rMat);
      m.rotation.z = 0.24;
      m.scale.set(0.7 + rng() * 0.9, 0.65 + rng() * 1.25, 1);
      this.rainGroup.add(m);
      this.rainDrops.push(m);
    }
    // Ground splash rings
    const ringGeo = new THREE.RingGeometry(0.08, 0.12, 14);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 20; i++) {
      const rm = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ color: 0xdbeeff, transparent: true, opacity: 0.55, depthWrite: false })
      );
      rm.position.y = 0.03;
      this.rainGroup.add(rm);
      this.splashRings.push(rm);
    }
    this.group.add(this.rainGroup);

    // Soft round bokeh snowflakes (radial sprite texture, depth-scaled, never square)
    this.snowGroup = new THREE.Group();
    const bokehCanvas = document.createElement("canvas");
    bokehCanvas.width = 128;
    bokehCanvas.height = 128;
    const bctx = bokehCanvas.getContext("2d")!;
    const bg = bctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    bg.addColorStop(0, "rgba(255,255,255,0.98)");
    bg.addColorStop(0.4, "rgba(250,253,255,0.86)");
    bg.addColorStop(0.7, "rgba(235,246,255,0.32)");
    bg.addColorStop(1, "rgba(235,246,255,0)");
    bctx.fillStyle = bg;
    bctx.beginPath();
    bctx.arc(64, 64, 64, 0, Math.PI * 2);
    bctx.fill();
    const sTex = new THREE.CanvasTexture(bokehCanvas);
    sTex.colorSpace = THREE.SRGBColorSpace;
    const sGeo = new THREE.PlaneGeometry(0.3, 0.3);
    const sMat = new THREE.MeshBasicMaterial({
      map: sTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    for (let i = 0; i < 150; i++) {
      const m = new THREE.Mesh(sGeo, sMat);
      this.snowGroup.add(m);
      this.snowFlakes.push(m);
    }
    this.group.add(this.snowGroup);

    // Tumbling petals / autumn leaves
    this.petalGroup = new THREE.Group();
    const pGeo = new THREE.PlaneGeometry(0.14, 0.09);
    const pCols = [0xf5a8b8, 0xf7cdd6, 0xeba859, 0xd86b42];
    for (let i = 0; i < 70; i++) {
      const m = new THREE.Mesh(
        pGeo,
        new THREE.MeshBasicMaterial({ color: pCols[i % 2], side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
      );
      m.userData.petalColor = pCols[i % 2];
      m.userData.leafColor = pCols[2 + (i % 2)];
      this.petalGroup.add(m);
      this.petals.push(m);
    }
    this.group.add(this.petalGroup);

    // Warm dust motes / fireflies
    this.moteGroup = new THREE.Group();
    const mGeo = new THREE.SphereGeometry(0.035, 5, 5);
    for (let i = 0; i < 42; i++) {
      const m = new THREE.Mesh(
        mGeo,
        new THREE.MeshBasicMaterial({
          color: 0xffe69c,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      this.moteGroup.add(m);
      this.motes.push(m);
    }
    this.group.add(this.moteGroup);

    // Rising climax/reveal sparkles
    this.sparkleGroup = new THREE.Group();
    const spGeo = new THREE.OctahedronGeometry(0.08, 0);
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(
        spGeo,
        new THREE.MeshBasicMaterial({
          color: 0xffe28a,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      this.sparkleGroup.add(m);
      this.sparkles.push(m);
    }
    this.group.add(this.sparkleGroup);

    // Flying silhouette birds / gulls
    this.birdGroup = new THREE.Group();
    const bMat = new THREE.MeshBasicMaterial({ color: 0x262933, side: THREE.DoubleSide });
    for (let i = 0; i < 7; i++) {
      const bg = new THREE.Group();
      const wl = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.12), bMat);
      wl.position.x = -0.2;
      const wr = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.12), bMat);
      wr.position.x = 0.2;
      bg.add(wl, wr);
      bg.userData = { wl, wr, seed: i * 1.9 + 3 };
      this.birdGroup.add(bg);
      this.birds.push(bg);
    }
    this.group.add(this.birdGroup);

    // Snow/mud footprints trailing walkers
    const fpGeo = new THREE.CircleGeometry(0.11, 8);
    fpGeo.rotateX(-Math.PI / 2);
    const fpMat = new THREE.MeshBasicMaterial({ color: 0x566478, transparent: true, opacity: 0.34, depthWrite: false });
    for (let i = 0; i < 10; i++) {
      const fp = new THREE.Mesh(fpGeo, fpMat);
      fp.visible = false;
      this.group.add(fp);
      this.footprints.push(fp);
    }
  }

  update(
    t: number,
    center: THREE.Vector3,
    weather: WeatherId,
    light: LightId,
    indoor: boolean,
    climaxGlow: boolean,
    walkerPos?: THREE.Vector3,
    walkerVel?: THREE.Vector3
  ) {
    this.rainGroup.visible = !indoor && weather === "rain";
    if (this.rainGroup.visible) {
      for (let i = 0; i < this.rainDrops.length; i++) {
        const s = this.seeds[i];
        const y = 13.5 - ((t * 16.5 * s.sp + s.y) % 13.5);
        this.rainDrops[i].position.set(center.x + s.x * 0.78 + ((t * 2.9 + s.ph) % 3.4) - 1.7, y, center.z + s.z * 0.78);
      }
      for (let i = 0; i < this.splashRings.length; i++) {
        const s = this.seeds[i];
        const cyc = (t * 2.1 + s.ph) % 1.0;
        const rm = this.splashRings[i];
        rm.position.set(center.x + s.x * 0.45, center.y + 0.035, center.z + s.z * 0.45);
        rm.scale.setScalar(0.5 + cyc * 3.2);
        (rm.material as THREE.MeshBasicMaterial).opacity = (1 - cyc) * 0.55;
      }
    }

    this.snowGroup.visible = !indoor && weather === "snow";
    if (this.snowGroup.visible) {
      for (let i = 0; i < this.snowFlakes.length; i++) {
        const s = this.seeds[i];
        const depth = 0.55 + (i % 5) * 0.24;
        const y = 12 - ((t * (1.15 + depth * 0.5) * s.sp + s.y) % 12);
        const dx = Math.sin(t * 0.85 + s.ph) * 1.5 + t * 0.22 * depth;
        const dz = Math.cos(t * 0.7 + s.ph) * 1.15;
        this.snowFlakes[i].position.set(center.x + s.x * 0.78 + dx, center.y + y, center.z + s.z * 0.78 + dz);
        this.snowFlakes[i].scale.setScalar(s.scale * depth * 1.35);
      }
    }

    this.petalGroup.visible = !indoor && (weather === "petals" || weather === "leaves");
    if (this.petalGroup.visible) {
      const isLeaves = weather === "leaves";
      for (let i = 0; i < this.petals.length; i++) {
        const s = this.seeds[i];
        const m = this.petals[i];
        (m.material as THREE.MeshBasicMaterial).color.setHex(
          isLeaves ? m.userData.leafColor : m.userData.petalColor
        );
        const y = 10.5 - ((t * (isLeaves ? 1.1 : 0.85) * s.sp + s.y) % 10.5);
        m.position.set(
          center.x + s.x * 0.65 + Math.sin(t * 1.5 + s.ph) * 1.6,
          center.y + y,
          center.z + s.z * 0.65 + Math.cos(t * 1.1 + s.ph) * 1.2
        );
        m.rotation.set(t * 1.8 + s.ph, t * 2.4 + s.ph, Math.sin(t * 3 + s.ph));
        m.scale.setScalar(isLeaves ? 1.55 * s.scale : s.scale);
      }
    }

    // Motes visible in indoor rooms, sunrise, golden, or dusk (fireflies!)
    this.moteGroup.visible = indoor || light === "golden" || light === "sunrise" || light === "dusk";
    if (this.moteGroup.visible) {
      for (let i = 0; i < this.motes.length; i++) {
        const s = this.seeds[i];
        const m = this.motes[i];
        m.position.set(
          center.x + s.x * 0.42 + Math.sin(t * 0.45 + s.ph) * 0.9,
          center.y + 0.8 + (s.y % 5.0) + Math.cos(t * 0.55 + s.ph) * 0.35,
          center.z + s.z * 0.42
        );
        const pulse = 0.45 + 0.55 * Math.sin(t * 2.2 + s.ph);
        (m.material as THREE.MeshBasicMaterial).opacity = (indoor ? 0.55 : 0.72) * pulse;
        (m.material as THREE.MeshBasicMaterial).color.setHex(light === "dusk" ? 0xd9ff7a : 0xffe49c);
      }
    }

    this.sparkleGroup.visible = climaxGlow;
    if (climaxGlow) {
      for (let i = 0; i < this.sparkles.length; i++) {
        const s = this.seeds[i];
        const m = this.sparkles[i];
        const cyc = (t * 0.85 * s.sp + s.ph) % 3.8;
        m.position.set(
          center.x + Math.cos(s.ph + t * 0.5) * (0.9 + cyc * 0.45),
          center.y + 0.4 + cyc * 1.15,
          center.z + Math.sin(s.ph + t * 0.5) * (0.9 + cyc * 0.45)
        );
        m.rotation.set(t * 2, t * 2.6, 0);
        m.scale.setScalar((1 - cyc / 3.8) * 1.25);
      }
    }

    this.birdGroup.visible = !indoor && light !== "storm";
    if (this.birdGroup.visible) {
      for (let i = 0; i < this.birds.length; i++) {
        const b = this.birds[i];
        const sd = b.userData.seed as number;
        const bx = ((t * 1.6 + sd * 6) % 44) - 22;
        const by = 11.5 + Math.sin(t * 0.5 + sd) * 1.8 + (i % 3) * 1.6;
        const bz = -18 - (i % 4) * 5;
        b.position.set(center.x * 0.3 + bx, by, center.z * 0.3 + bz);
        const flap = Math.sin(t * 7.5 + sd) * 0.55;
        b.userData.wl.rotation.z = flap;
        b.userData.wr.rotation.z = -flap;
      }
    }

    // Footprints trail behind active walker on snowy ground / harbor / muddy forest trail
    const showFp = !indoor && walkerPos && walkerVel && walkerVel.lengthSq() > 0.01 && (weather === "snow" || light === "snowy");
    for (let i = 0; i < this.footprints.length; i++) {
      const fp = this.footprints[i];
      if (!showFp || !walkerPos || !walkerVel) {
        fp.visible = false;
        continue;
      }
      fp.visible = true;
      const dir = walkerVel.clone().normalize();
      const perp = new THREE.Vector3(-dir.z, 0, dir.x);
      const side = i % 2 === 0 ? 0.16 : -0.16;
      fp.position.set(
        walkerPos.x - dir.x * (0.35 + i * 0.42) + perp.x * side,
        walkerPos.y + 0.025,
        walkerPos.z - dir.z * (0.35 + i * 0.42) + perp.z * side
      );
      fp.scale.set(0.85, 1.0, 1.35);
    }
  }
}
