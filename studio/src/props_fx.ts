import * as THREE from "three";
import { LightId, WeatherId } from "./types";
import { TextureLibrary, addInkOutline, fbm3, mulberry32 } from "./textures";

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
  const leafMat = new THREE.MeshStandardMaterial({
    map: tex.leafCluster,
    color: tintHex,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.78,
    metalness: 0,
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
  const boughMat = new THREE.MeshStandardMaterial({
    map: tex.pineBough,
    color: snowy ? 0xd2e4e0 : 0xffffff,
    alphaTest: 0.3,
    side: THREE.DoubleSide,
    roughness: 0.8,
    metalness: 0,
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
  const mat = new THREE.MeshStandardMaterial({
    map: tex.grassTuft,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.86,
    metalness: 0,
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

export interface GrassInstance {
  x: number;
  z: number;
  scale: number;
  rotY: number;
  tint?: number;
}

// One InstancedMesh draws hundreds of crossed grass cards with a vertex-shader wind bend.
export function makeInstancedGrassField(
  tex: TextureLibrary,
  items: GrassInstance[]
): { mesh: THREE.InstancedMesh; update: (t: number) => void } {
  const mkPlane = (rotY: number) => {
    const p = new THREE.PlaneGeometry(0.92, 0.78, 1, 2);
    p.translate(0, 0.39, 0);
    p.rotateY(rotY);
    return p;
  };
  const a = mkPlane(0), b = mkPlane(Math.PI / 2);
  const pos: number[] = [], nor: number[] = [], uvs: number[] = [], idx: number[] = [];
  let offset = 0;
  for (const g of [a, b]) {
    pos.push(...(g.attributes.position.array as Float32Array));
    nor.push(...(g.attributes.normal.array as Float32Array));
    uvs.push(...(g.attributes.uv.array as Float32Array));
    const ind = g.index!;
    for (let i = 0; i < ind.count; i++) idx.push(ind.getX(i) + offset);
    offset += g.attributes.position.count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);

  const uTime = { value: 0 };
  const mat = new THREE.MeshStandardMaterial({
    map: tex.grassTuft,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.85,
    metalness: 0,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.vertexShader = "uniform float uTime;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 iPos = vec3(instanceMatrix[3].x, instanceMatrix[3].y, instanceMatrix[3].z);
        float gust = sin(uTime * 1.75 + iPos.x * 0.72 + iPos.z * 0.55) * 0.16
                   + sin(uTime * 3.1 + iPos.z * 1.3) * 0.05;
        transformed.x += gust * uv.y * uv.y;
      #endif`
    );
  };
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  items.forEach((it, i) => {
    dummy.position.set(it.x, 0, it.z);
    dummy.rotation.set(0, it.rotY, 0);
    dummy.scale.setScalar(it.scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, color.setHex(it.tint ?? 0xffffff));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return { mesh, update: (t) => { uTime.value = t; } };
}

export function makeSplitRailFence(tex: TextureLibrary, length = 4.8): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({
    map: tex.woodDeck.map,
    bumpMap: tex.woodDeck.bumpMap,
    bumpScale: 0.04,
    color: 0x8a643f,
    roughness: 0.9,
  });
  const posts = Math.max(2, Math.round(length / 1.6) + 1);
  for (let i = 0; i < posts; i++) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, 0.14), wood);
    post.position.set(-length / 2 + (i / (posts - 1)) * length, 0.52, 0);
    post.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.025;
    post.castShadow = true;
    post.receiveShadow = true;
    g.add(post);
  }
  for (const y of [0.38, 0.78]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(length + 0.2, 0.1, 0.07), wood);
    rail.position.y = y;
    rail.rotation.z = y > 0.5 ? 0.012 : -0.008;
    rail.castShadow = true;
    g.add(rail);
  }
  return g;
}

export function makeFernCluster(tex: TextureLibrary, x: number, y: number, z: number, scale = 1.0): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    map: tex.fernFrond,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.84,
    metalness: 0,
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

  const leafMat = new THREE.MeshStandardMaterial({ color: 0x457c35, roughness: 0.82, metalness: 0 });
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
  const pos = geo.attributes.position;
  // Coherent fBm displacement (vertices sharing a position stay welded; rock reads sculpted, not random-spiky).
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = fbm3(x * 1.55 / radius + seed * 0.37, y * 1.55 / radius, z * 1.55 / radius + seed * 0.19, 3);
    const s = 0.74 + n * 0.52;
    pos.setXYZ(i, x * s, y * s * 0.74, z * s);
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

// GPU point-sprite cloud: bokeh snow/dust, rain streaks, tumbling petals/leaves and star sparkles.
class ParticleCloud {
  readonly points: THREE.Points;
  readonly positions: Float32Array;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly mat: THREE.ShaderMaterial;

  constructor(opts: {
    count: number;
    shape: number;
    blending: THREE.Blending;
    opacity: number;
    colors: number[];
    sizeRange: [number, number];
    seed: number;
  }) {
    const rng = mulberry32(opts.seed);
    this.positions = new Float32Array(opts.count * 3);
    const sizes = new Float32Array(opts.count);
    const phases = new Float32Array(opts.count);
    const colors = new Float32Array(opts.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < opts.count; i++) {
      sizes[i] = opts.sizeRange[0] + rng() * (opts.sizeRange[1] - opts.sizeRange[0]);
      phases[i] = rng();
      c.setHex(opts.colors[Math.floor(rng() * opts.colors.length) % opts.colors.length]);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("position", this.posAttr);
    geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    geo.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));

    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: opts.opacity },
        uShape: { value: opts.shape },
        uPixelScale: { value: 1900 },
        uTint: { value: new THREE.Color(0xffffff) },
        uFocus: { value: new THREE.Vector3(0, 1.8, 0) },
        uBack: { value: 0 },
        uWarm: { value: new THREE.Color(0xffc07a) },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aPhase;
        attribute vec3 aColor;
        uniform float uTime;
        uniform float uShape;
        uniform float uPixelScale;
        uniform vec3 uTint;
        uniform vec3 uFocus;
        uniform float uBack;
        uniform vec3 uWarm;
        varying vec3 vColor;
        varying float vPhase;
        varying float vAlpha;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vec4 mv = viewMatrix * wp;
          gl_Position = projectionMatrix * mv;
          float lampGlow = 0.0;
          if (uBack > 0.5) {
            float dxz = distance(wp.xz, uFocus.xz);
            float vy = (wp.y - 2.2) / 2.6;
            float vert = exp(-vy * vy);
            lampGlow = exp(-dxz * 0.24) * (0.35 + 0.65 * vert);
          }
          float back = mix(1.0, 0.16 + 1.85 * lampGlow, step(0.5, uBack));
          float twinkle = uShape > 3.5 ? (0.55 + 0.45 * sin(uTime * 2.6 + aPhase * 6.2831)) : 1.0;
          vAlpha = twinkle * back;
          float maxSize = (uShape > 0.5 && uShape < 1.5) ? 190.0 : 120.0;
          gl_PointSize = clamp(aSize * uPixelScale / max(0.6, -mv.z), 1.0, maxSize);
          vColor = aColor * uTint;
          if (uBack > 0.5) vColor = mix(vColor, uWarm, clamp(lampGlow * 1.15, 0.0, 0.85));
          vPhase = aPhase * 6.2831 + uTime * ((uShape > 1.5 && uShape < 2.5) ? 1.8 : 0.0);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        uniform float uShape;
        varying vec3 vColor;
        varying float vPhase;
        varying float vAlpha;
        void main() {
          vec2 pc = gl_PointCoord - 0.5;
          float a = 0.0;
          if (uShape < 0.5) {
            float d = length(pc);
            a = 1.0 - smoothstep(0.06, 0.5, d);
            a *= a;
          } else if (uShape < 1.5) {
            float x = pc.x + pc.y * 0.16;
            float line = 1.0 - smoothstep(0.0, 0.06, abs(x));
            float ends = 1.0 - smoothstep(0.34, 0.5, abs(pc.y));
            a = line * ends;
          } else if (uShape < 2.5) {
            float c = cos(vPhase), s = sin(vPhase);
            vec2 r = vec2(c * pc.x - s * pc.y, s * pc.x + c * pc.y);
            float leaf = length(vec2(r.x * 2.4, r.y * 1.15));
            a = 1.0 - smoothstep(0.16, 0.5, leaf);
          } else if (uShape < 3.5) {
            float d = length(pc);
            float core = 1.0 - smoothstep(0.0, 0.26, d);
            float star = max(0.0, 1.0 - abs(pc.x) * 16.0) * max(0.0, 1.0 - abs(pc.y) * 2.3)
                       + max(0.0, 1.0 - abs(pc.y) * 16.0) * max(0.0, 1.0 - abs(pc.x) * 2.3);
            a = clamp(core + star * 0.75, 0.0, 1.0);
          } else {
            float d = length(pc);
            a = 1.0 - smoothstep(0.0, 0.5, d);
            a = pow(a, 1.8);
          }
          if (a < 0.012) discard;
          gl_FragColor = vec4(vColor, a * uOpacity * vAlpha);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: opts.blending,
      toneMapped: false,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
  }

  setPos(i: number, x: number, y: number, z: number) {
    this.positions[i * 3] = x;
    this.positions[i * 3 + 1] = y;
    this.positions[i * 3 + 2] = z;
  }

  setTint(hex: number) {
    this.mat.uniforms.uTint.value.setHex(hex);
  }

  setFocus(x: number, y: number, z: number) {
    this.mat.uniforms.uFocus.value.set(x, y, z);
  }

  setBack(v: number) {
    this.mat.uniforms.uBack.value = v;
  }

  commit(t: number) {
    this.mat.uniforms.uTime.value = t;
    this.posAttr.needsUpdate = true;
  }
}

export class FxSystem {
  readonly group: THREE.Group;
  private rainGroup: THREE.Group;
  private rainCloud: ParticleCloud;
  private crownCloud: ParticleCloud;
  private splashRings: THREE.Mesh[] = [];
  private snowCloud: ParticleCloud;
  private petalGroup: THREE.Group;
  private petalCloud: ParticleCloud;
  private leafCloud: ParticleCloud;
  private moteCloud: ParticleCloud;
  private sparkleCloud: ParticleCloud;
  private birdGroup: THREE.Group;
  private birds: THREE.Group[] = [];
  private seeds: ParticleSeed[] = [];
  private footprints: THREE.Mesh[] = [];

  constructor() {
    this.group = new THREE.Group();
    const rng = mulberry32(9900);

    for (let i = 0; i < 1000; i++) {
      this.seeds.push({
        x: (rng() - 0.5) * 26,
        y: rng() * 14,
        z: (rng() - 0.5) * 26,
        sp: 0.7 + rng() * 0.8,
        ph: rng() * Math.PI * 2,
        scale: 0.7 + rng() * 0.7,
      });
    }

    // Rain: 900 GPU streaks backlit by lamps + ripples, splash crowns and timed drips.
    this.rainGroup = new THREE.Group();
    this.rainCloud = new ParticleCloud({
      count: 900,
      shape: 1,
      blending: THREE.NormalBlending,
      opacity: 0.82,
      colors: [0xbdd8f5, 0xd7e8ff, 0xa9c8ea],
      sizeRange: [0.2, 0.34],
      seed: 310,
    });
    this.rainCloud.setBack(1);
    this.rainGroup.add(this.rainCloud.points);
    const ringGeo = new THREE.PlaneGeometry(1, 1);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 24; i++) {
      const ringMat = new THREE.ShaderMaterial({
        uniforms: { uCycle: { value: 0 } },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uCycle;
          varying vec2 vUv;
          void main() {
            float d = length(vUv - 0.5) * 2.0;
            float fade = clamp(1.0 - uCycle, 0.0, 1.0);
            float rings = 0.0;
            for (int k = 0; k < 2; k++) {
              float rr = 0.5 + float(k) * 0.26;
              float band = 1.0 - smoothstep(0.0, 0.15, abs(d - rr));
              // ring = sin(d - t) * fade
              rings += max(0.0, sin(d * 28.0 - uCycle * 20.0)) * band;
            }
            float a = rings * fade * fade * (1.0 - smoothstep(0.72, 1.0, d)) * 0.85;
            if (a < 0.01) discard;
            gl_FragColor = vec4(0.86, 0.94, 1.0, a);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const rm = new THREE.Mesh(ringGeo, ringMat);
      rm.position.y = 0.03;
      this.rainGroup.add(rm);
      this.splashRings.push(rm);
    }
    // Splash crowns: 8 tiny droplets erupting per raindrop impact.
    this.crownCloud = new ParticleCloud({
      count: 24 * 8,
      shape: 0,
      blending: THREE.NormalBlending,
      opacity: 0.9,
      colors: [0xe6f4ff, 0xffffff, 0xcfe6ff],
      sizeRange: [0.055, 0.095],
      seed: 316,
    });
    this.rainGroup.add(this.crownCloud.points);
    this.group.add(this.rainGroup);

    // Dense soft round bokeh snowflakes.
    this.snowCloud = new ParticleCloud({
      count: 700,
      shape: 0,
      blending: THREE.NormalBlending,
      opacity: 0.92,
      colors: [0xffffff, 0xf3f9ff, 0xe6f2ff],
      sizeRange: [0.07, 0.23],
      seed: 311,
    });
    this.group.add(this.snowCloud.points);

    // Tumbling petals / autumn leaves.
    this.petalGroup = new THREE.Group();
    this.petalCloud = new ParticleCloud({
      count: 100,
      shape: 2,
      blending: THREE.NormalBlending,
      opacity: 0.9,
      colors: [0xf5a8b8, 0xf7cdd6, 0xffd7e4, 0xf0b6c5],
      sizeRange: [0.055, 0.105],
      seed: 312,
    });
    this.leafCloud = new ParticleCloud({
      count: 100,
      shape: 2,
      blending: THREE.NormalBlending,
      opacity: 0.92,
      colors: [0xeba859, 0xd86b42, 0xf1c15c, 0xb97a3c],
      sizeRange: [0.07, 0.14],
      seed: 313,
    });
    this.petalGroup.add(this.petalCloud.points, this.leafCloud.points);
    this.petalGroup.visible = false;
    this.group.add(this.petalGroup);

    // Warm dust motes / dusk fireflies (additive glow with per-mote twinkle).
    this.moteCloud = new ParticleCloud({
      count: 150,
      shape: 4,
      blending: THREE.AdditiveBlending,
      opacity: 0.8,
      colors: [0xffe69c, 0xffd98a, 0xfff1bd],
      sizeRange: [0.03, 0.078],
      seed: 314,
    });
    this.group.add(this.moteCloud.points);

    // Rising climax/reveal star sparkles.
    this.sparkleCloud = new ParticleCloud({
      count: 64,
      shape: 3,
      blending: THREE.AdditiveBlending,
      opacity: 0.95,
      colors: [0xffe28a, 0xfff1b8, 0xffd36b],
      sizeRange: [0.08, 0.17],
      seed: 315,
    });
    this.group.add(this.sparkleCloud.points);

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
      for (let i = 0; i < 900; i++) {
        const s = this.seeds[i];
        const y = 13.5 - ((t * 16.5 * s.sp + s.y) % 13.5);
        this.rainCloud.setPos(i, center.x + s.x * 0.78 + ((t * 2.9 + s.ph) % 3.4) - 1.7, y, center.z + s.z * 0.78);
      }
      this.rainCloud.setFocus(center.x, 1.8, center.z);
      this.rainCloud.commit(t);
      for (let i = 0; i < this.splashRings.length; i++) {
        const s = this.seeds[i];
        const cyc = (((t * 2.1 + s.ph) % 1.0) + 1.0) % 1.0;
        const sx = center.x + s.x * 0.45;
        const sz = center.z + s.z * 0.45;
        const rm = this.splashRings[i];
        rm.position.set(sx, center.y + 0.035, sz);
        rm.scale.setScalar(0.85 + cyc * 2.3);
        (rm.material as THREE.ShaderMaterial).uniforms.uCycle.value = cyc;
        for (let j = 0; j < 8; j++) {
          const idx = i * 8 + j;
          if (cyc < 0.72) {
            const a = (j / 8) * Math.PI * 2 + s.ph;
            const r = 0.035 + 0.42 * Math.pow(cyc / 0.72, 0.6);
            const h = 1.55 * cyc * (1.0 - cyc) + 0.02;
            this.crownCloud.setPos(idx, sx + Math.cos(a) * r, center.y + 0.04 + h, sz + Math.sin(a) * r);
          } else {
            this.crownCloud.setPos(idx, 0, -60, 0);
          }
        }
      }
      this.crownCloud.commit(t);
    }

    this.snowCloud.points.visible = !indoor && weather === "snow";
    if (this.snowCloud.points.visible) {
      for (let i = 0; i < 700; i++) {
        const s = this.seeds[i];
        const depth = 0.55 + (i % 5) * 0.24;
        const y = 12 - ((t * (1.15 + depth * 0.5) * s.sp + s.y) % 12);
        const dx = Math.sin(t * 0.85 + s.ph) * 1.5 + t * 0.22 * depth;
        const dz = Math.cos(t * 0.7 + s.ph) * 1.15;
        this.snowCloud.setPos(i, center.x + s.x * 0.78 + dx, center.y + y, center.z + s.z * 0.78 + dz);
      }
      this.snowCloud.commit(t);
    }

    this.petalGroup.visible = !indoor && (weather === "petals" || weather === "leaves");
    if (this.petalGroup.visible) {
      const isLeaves = weather === "leaves";
      const cloud = isLeaves ? this.leafCloud : this.petalCloud;
      this.petalCloud.points.visible = !isLeaves;
      this.leafCloud.points.visible = isLeaves;
      const speed = isLeaves ? 1.1 : 0.85;
      for (let i = 0; i < 100; i++) {
        const s = this.seeds[i];
        const y = 10.5 - ((t * speed * s.sp + s.y) % 10.5);
        cloud.setPos(
          i,
          center.x + s.x * 0.65 + Math.sin(t * 1.5 + s.ph) * 1.6,
          center.y + y,
          center.z + s.z * 0.65 + Math.cos(t * 1.1 + s.ph) * 1.2
        );
      }
      cloud.commit(t);
    }

    // Motes visible in indoor rooms, sunrise, golden, or dusk (fireflies!)
    this.moteCloud.points.visible = indoor || light === "golden" || light === "sunrise" || light === "dusk";
    if (this.moteCloud.points.visible) {
      for (let i = 0; i < 150; i++) {
        const s = this.seeds[i];
        this.moteCloud.setPos(
          i,
          center.x + s.x * 0.42 + Math.sin(t * 0.45 + s.ph) * 0.9,
          center.y + 0.8 + (s.y % 5.0) + Math.cos(t * 0.55 + s.ph) * 0.35,
          center.z + s.z * 0.42
        );
      }
      this.moteCloud.setTint(!indoor && light === "dusk" ? 0xd9ff7a : 0xffffff);
      this.moteCloud.commit(t);
    }

    this.sparkleCloud.points.visible = climaxGlow;
    if (climaxGlow) {
      for (let i = 0; i < 64; i++) {
        const s = this.seeds[i];
        const cyc = (t * 0.85 * s.sp + s.ph) % 3.8;
        this.sparkleCloud.setPos(
          i,
          center.x + Math.cos(s.ph + t * 0.5) * (0.9 + cyc * 0.45),
          center.y + 0.4 + cyc * 1.15,
          center.z + Math.sin(s.ph + t * 0.5) * (0.9 + cyc * 0.45)
        );
      }
      this.sparkleCloud.commit(t);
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
