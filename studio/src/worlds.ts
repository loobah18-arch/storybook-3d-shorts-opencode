import * as THREE from "three";
import { LightId, WeatherId, WorldId } from "./types";
import { TextureLibrary, addInkOutline, fbm3, mulberry32 } from "./textures";
import {
  LightPreset,
  WARM_2400K,
  createFoggedWindow,
  createPuddle,
  createReflectiveWater,
  createWetSheen,
} from "./environment";
import {
  AnimatedFoliage,
  GrassInstance,
  LampNode,
  makeBarrel,
  makeBench,
  makeBoulder,
  makeBroadleafTree,
  makeCrate,
  makeFernCluster,
  makeFlowerBox,
  makeInstancedGrassField,
  makeLampPost,
  makeMarketStall,
  makePineTree,
  makeRowboat,
  makeSignPost,
  makeSplitRailFence,
} from "./props_fx";


function makeRidgeSilhouette(z: number, color: number, seed: number, height: number, offsetX = 0): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(-110, -4);
  let h = height * 0.42;
  for (let x = -110; x <= 110; x += 2.8) {
    // fBm-displaced ridgeline: rolling macro peaks + craggy high-frequency noise.
    const n = fbm3(x * 0.045 + seed * 3.7, seed * 1.9, 0.5, 4);
    const jag = fbm3(x * 0.17 + seed * 2.3, 4.1, seed, 2);
    const target = height * (0.2 + n * 0.95) + jag * height * 0.28;
    h = h * 0.38 + target * 0.62;
    shape.lineTo(x + offsetX, Math.max(height * 0.16, h));
  }
  shape.lineTo(110 + offsetX, -4);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  const mat = new THREE.MeshBasicMaterial({ color, fog: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.z = z;
  return mesh;
}

export interface WorldHandle {
  id: WorldId;
  root: THREE.Group;
  indoor: boolean;
  update: (t: number, light: LightId, weather: WeatherId, preset: LightPreset) => void;
}

function makeHouse(
  tex: TextureLibrary,
  w: number,
  h: number,
  d: number,
  wallHex: string,
  roofHex: string,
  seed: number,
  windowMats: THREE.MeshStandardMaterial[],
  chimneys?: THREE.Vector3[]
): THREE.Group {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({
    map: tex.getPlaster(wallHex, seed),
    roughness: 0.88,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  addInkOutline(body, 35, 0.24);
  g.add(body);

  // Dressed stone foundation skirt
  const baseMat = new THREE.MeshStandardMaterial({
    map: tex.stoneBlock.map,
    bumpMap: tex.stoneBlock.bumpMap,
    bumpScale: 0.05,
    roughness: 0.92,
  });
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 0.72, d + 0.16), baseMat);
  plinth.position.y = 0.36;
  plinth.receiveShadow = true;
  g.add(plinth);

  // Pitched tiled roof with overhanging eaves
  const roofPair = tex.getRoof(roofHex);
  const roofMat = new THREE.MeshStandardMaterial({
    map: roofPair.map,
    bumpMap: roofPair.bumpMap,
    bumpScale: 0.06,
    roughness: 0.8,
  });
  const roofGeo = new THREE.ConeGeometry(Math.max(w, d) * 0.76, h * 0.56, 4);
  roofGeo.rotateY(Math.PI / 4);
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.scale.set((w + 0.7) / Math.max(w, d), 1, (d + 0.7) / Math.max(w, d));
  roof.position.y = h + h * 0.27;
  roof.castShadow = true;
  addInkOutline(roof, 35, 0.22);
  g.add(roof);

  // Chimney
  const chim = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.45, 0.68), baseMat);
  chim.position.set(w * 0.24, h + h * 0.34, 0);
  chim.castShadow = true;
  g.add(chim);
  if (chimneys) chimneys.push(new THREE.Vector3(w * 0.24, h + h * 0.34 + 0.8, 0));

  // Recessed mullioned windows + wooden shutters + flower boxes
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.82 });
  const shutterMat = new THREE.MeshStandardMaterial({ color: seed % 2 === 0 ? 0x3f6958 : 0x6f3b32, roughness: 0.8 });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0x6e8fa8,
    emissive: WARM_2400K,
    emissiveIntensity: 0.45,
    roughness: 0.22,
  });
  windowMats.push(winMat);

  const cols = Math.max(2, Math.floor(w / 2.2));
  const rows = h > 5.0 ? 2 : 1;
  for (let r = 0; r < rows; r++) {
    const wy = 2.0 + r * 2.5;
    for (let c = 0; c < cols; c++) {
      const wx = -w * 0.34 + (cols > 1 ? (c / (cols - 1)) * w * 0.68 : 0);
      const wz = d / 2 + 0.03;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.24, 0.1), trimMat);
      frame.position.set(wx, wy, wz);
      g.add(frame);

      const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 1.06), winMat);
      pane.position.set(wx, wy, wz + 0.06);
      g.add(pane);

      // Mullion crossbars
      const barV = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.06, 0.05), trimMat);
      barV.position.set(wx, wy, wz + 0.07);
      const barH = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.05, 0.05), trimMat);
      barH.position.set(wx, wy, wz + 0.07);
      g.add(barV, barH);

      // Shutters
      for (const side of [-1, 1]) {
        const sh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.18, 0.06), shutterMat);
        sh.position.set(wx + side * 0.66, wy, wz + 0.02);
        g.add(sh);
      }

      if (r === 0 && (c + seed) % 2 === 0) {
        const fb = makeFlowerBox(tex, 1.02, seed + c * 7);
        fb.position.set(wx, wy - 0.66, wz + 0.16);
        g.add(fb);
      }
    }
  }
  return g;
}

// Wet darkening: rain multiplies ground albedo by 0.45 and lowers roughness for a soaked sheen.
function registerWet(mats: THREE.MeshStandardMaterial[], mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  mat.userData.wetBaseColor = mat.color.clone();
  mat.userData.wetBaseRough = mat.roughness;
  mats.push(mat);
  return mat;
}
function applyWet(mats: THREE.MeshStandardMaterial[], wet: boolean) {
  for (const m of mats) {
    const base = m.userData.wetBaseColor as THREE.Color | undefined;
    if (!base) continue;
    if (wet) {
      m.color.copy(base).multiplyScalar(0.45);
      m.roughness = Math.min(m.roughness, 0.32);
    } else {
      m.color.copy(base);
      m.roughness = (m.userData.wetBaseRough as number) ?? m.roughness;
    }
  }
}

// Rhythmic eave/awning drips: one drop every 0.8 s with a small ground ripple at impact.
function makeDripLine(points: [number, number, number][]): { group: THREE.Group; update: (t: number, rainAmt: number) => void } {
  const group = new THREE.Group();
  const dropGeo = new THREE.SphereGeometry(0.032, 6, 6);
  const ringGeo = new THREE.RingGeometry(0.06, 0.085, 14);
  ringGeo.rotateX(-Math.PI / 2);
  const drops: THREE.Mesh[] = [];
  const rings: THREE.Mesh[] = [];
  for (const [x, y, z] of points) {
    const d = new THREE.Mesh(
      dropGeo,
      new THREE.MeshBasicMaterial({ color: 0xdff1ff, transparent: true, opacity: 0.9, depthWrite: false })
    );
    d.position.set(x, y, z);
    d.visible = false;
    group.add(d);
    drops.push(d);
    const r = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0xdbeeff, transparent: true, opacity: 0.6, depthWrite: false })
    );
    r.position.set(x, 0.04, z);
    r.visible = false;
    group.add(r);
    rings.push(r);
  }
  return {
    group,
    update(t, rainAmt) {
      group.visible = rainAmt > 0.05;
      if (!group.visible) return;
      const period = 0.8;
      const fallFrac = 0.72;
      const fallTime = period * fallFrac;
      for (let i = 0; i < points.length; i++) {
        const [x, y, z] = points[i];
        const cyc = (((t / period + i * 0.31) % 1) + 1) % 1;
        const d = drops[i];
        const r = rings[i];
        if (cyc < fallFrac) {
          const tt = (cyc / fallFrac) * fallTime;
          d.visible = true;
          d.position.set(x, Math.max(0.04, y * (1 - (tt / fallTime) ** 2)), z);
          (d.material as THREE.MeshBasicMaterial).opacity = 0.9 * rainAmt;
          r.visible = false;
        } else {
          d.visible = false;
          const ru = (cyc - fallFrac) / (1 - fallFrac);
          r.visible = true;
          r.position.set(x, 0.04, z);
          r.scale.setScalar(0.5 + ru * 2.4);
          (r.material as THREE.MeshBasicMaterial).opacity = (1 - ru) * 0.6 * rainAmt;
        }
      }
    },
  };
}

function makeSmokePuffs(count: number, anchors: THREE.Vector3[]): { group: THREE.Group; update: (t: number) => void } {
  const group = new THREE.Group();
  const puffs: { m: THREE.Mesh; a: THREE.Vector3; off: number }[] = [];
  const geo = new THREE.SphereGeometry(0.32, 7, 6);
  for (let i = 0; i < count; i++) {
    const a = anchors[i % anchors.length];
    const m = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ color: 0xe8edf2, transparent: true, opacity: 0.45, depthWrite: false })
    );
    group.add(m);
    puffs.push({ m, a, off: (i * 0.9) % 4.0 });
  }
  return {
    group,
    update(t) {
      for (const p of puffs) {
        const cyc = (t * 0.42 + p.off) % 3.2;
        p.m.position.set(
          p.a.x + Math.sin(t * 0.9 + p.off) * 0.35 + cyc * 0.25,
          p.a.y + cyc * 1.15,
          p.a.z + cyc * 0.12
        );
        p.m.scale.setScalar(0.65 + cyc * 0.55);
        (p.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - cyc / 3.2) * 0.42);
      }
    },
  };
}

function buildBridgeTown(tex: TextureLibrary): WorldHandle {
  const root = new THREE.Group();
  const sway: AnimatedFoliage[] = [];
  const lamps: LampNode[] = [];
  const winMats: THREE.MeshStandardMaterial[] = [];
  const wetMats: THREE.MeshStandardMaterial[] = [];
  const fogPanes: { update: (t: number, wet: number) => void }[] = [];
  const smokeAnchors: THREE.Vector3[] = [];

  // Wooden suspension bridge deck spanning z=-14..14, width 6.8
  const deckMat = registerWet(
    wetMats,
    new THREE.MeshStandardMaterial({
      map: tex.woodDeck.map,
      bumpMap: tex.woodDeck.bumpMap,
      bumpScale: 0.08,
      roughness: 0.78,
    })
  );
  const deck = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.42, 28), deckMat);
  deck.position.y = -0.21;
  deck.receiveShadow = true;
  addInkOutline(deck, 38, 0.24);
  root.add(deck);

  // Organic low-ground puddles: sky reflection, stretched warm reflections and ripples.
  const puddle1 = createPuddle(2.2, 2.9, 11.0);
  puddle1.mesh.position.set(-1.3, 0.02, 4.2);
  root.add(puddle1.mesh);
  const puddle2 = createPuddle(1.7, 2.2, 23.0);
  puddle2.mesh.position.set(1.5, 0.02, -3.5);
  root.add(puddle2.mesh);
  const puddle3 = createPuddle(1.5, 2.0, 37.0);
  puddle3.mesh.position.set(0.4, 0.02, 10.2);
  root.add(puddle3.mesh);
  const deckSheen = createWetSheen(6.8, 28, [
    [-2.65, 9, 0.9],
    [2.65, -9, 0.85],
    [-2.65, -3, 0.65],
    [2.65, 3, 0.6],
  ]);
  deckSheen.mesh.position.set(0, 0.028, 0);
  root.add(deckSheen.mesh);

  // Stone bridge railings & iron vertical hangers + catenary chains
  const stoneMat = new THREE.MeshStandardMaterial({
    map: tex.stoneBlock.map,
    bumpMap: tex.stoneBlock.bumpMap,
    bumpScale: 0.07,
    roughness: 0.88,
  });
  const woodRailMat = new THREE.MeshStandardMaterial({ map: tex.woodDeck.map, color: 0x6f4a2d, roughness: 0.85 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.45, metalness: 0.65 });

  for (const sx of [-3.32, 3.32]) {
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 28), woodRailMat);
    topRail.position.set(sx, 1.08, 0);
    topRail.castShadow = true;
    addInkOutline(topRail, 35, 0.25);
    root.add(topRail);

    const lowRail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 28), woodRailMat);
    lowRail.position.set(sx, 0.52, 0);
    root.add(lowRail);

    for (let z = -12; z <= 12; z += 3) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.2, 0.22), woodRailMat);
      post.position.set(sx, 0.58, z);
      post.castShadow = true;
      root.add(post);
    }

    // Catenary suspension cable
    const pts: THREE.Vector3[] = [];
    for (let z = -14; z <= 14; z += 2) {
      const cy = 2.0 + Math.pow(Math.abs(z) / 14, 2) * 5.6;
      pts.push(new THREE.Vector3(sx, cy, z));
      if (Math.abs(z) < 13) {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, cy - 0.9, 5), ironMat);
        rod.position.set(sx, 0.9 + (cy - 0.9) * 0.5, z);
        root.add(rod);
      }
    }
    const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.09, 6, false), ironMat);
    cable.castShadow = true;
    root.add(cable);
  }

  // Twin stone archway towers (with balcony deck on north tower at z=-14, y=6.8)
  for (const tz of [-14, 14]) {
    const tower = new THREE.Group();
    tower.position.z = tz;
    for (const sx of [-3.4, 3.4]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(2.2, 9.0, 2.2), stoneMat);
      pier.position.set(sx, 2.3, 0);
      pier.castShadow = true;
      pier.receiveShadow = true;
      addInkOutline(pier, 35, 0.26);
      tower.add(pier);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(9.2, 2.1, 2.35), stoneMat);
    lintel.position.set(0, 6.2, 0);
    lintel.castShadow = true;
    addInkOutline(lintel, 35, 0.26);
    tower.add(lintel);

    // Balcony parapet rail for dramatic tower_balcony shot
    const bRail = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.14, 0.18), ironMat);
    bRail.position.set(0, 8.15, 1.05);
    tower.add(bRail);
    for (let px = -3.8; px <= 3.8; px += 1.25) {
      const bp = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.95, 0.1), ironMat);
      bp.position.set(px, 7.68, 1.05);
      tower.add(bp);
    }
    root.add(tower);
  }

  // River below bridge + drifting paper boats
  const river = createReflectiveWater(90, 28, tex, 0x3b7ca1, 0.92);
  river.mesh.position.y = -4.2;
  root.add(river.mesh);

  const paperBoats: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const pb = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.ConeGeometry(0.36, 0.26, 4),
      new THREE.MeshStandardMaterial({ color: 0xf7f2e7, roughness: 0.7 })
    );
    hull.rotation.x = Math.PI;
    hull.rotation.y = Math.PI / 4;
    const sail = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.42, 3),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 })
    );
    sail.position.y = 0.22;
    pb.add(hull, sail);
    pb.position.set(-10 + i * 8, -4.08, -1.5 + i * 2.2);
    root.add(pb);
    paperBoats.push(pb);
  }

  // Cobblestone town embankments at north (z < -15) & south (z > 15)
  const cobbleMat = registerWet(
    wetMats,
    new THREE.MeshStandardMaterial({
      map: tex.cobble.map,
      bumpMap: tex.cobble.bumpMap,
      bumpScale: 0.08,
      roughness: 0.74,
    })
  );
  const grassMat = registerWet(
    wetMats,
    new THREE.MeshStandardMaterial({
      map: tex.grass.map,
      bumpMap: tex.grass.bumpMap,
      bumpScale: 0.05,
      roughness: 0.92,
    })
  );
  for (const sz of [-1, 1]) {
    const quay = new THREE.Mesh(new THREE.BoxGeometry(74, 4.4, 34), cobbleMat);
    quay.position.set(0, -2.2, sz * 31.2);
    quay.receiveShadow = true;
    root.add(quay);

    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(72, 16), grassMat);
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.set(0, 0.015, sz * 36);
    lawn.receiveShadow = true;
    root.add(lawn);
  }

  // Painted half-timber houses framing square & riverbanks
  const wallCols = ["#e8d2ab", "#d6a080", "#b8ccd4", "#e3c07c", "#d9c2a8", "#c29c9b"];
  const roofCols = ["#a84b36", "#5c6c7c", "#964632", "#6c7354"];
  const specs: [number, number, number, number, number, number, number][] = [
    [-9.5, -20.5, 0, 5.4, 6.2, 4.8, 0],
    [-16.0, -21.2, 0.06, 5.0, 5.4, 4.5, 1],
    [9.8, -20.8, 0, 5.8, 6.6, 4.9, 2],
    [16.2, -21.8, -0.05, 5.2, 5.8, 4.5, 3],
    [-9.6, 20.6, Math.PI, 5.4, 5.8, 4.6, 4],
    [9.8, 20.8, Math.PI, 5.6, 6.2, 4.8, 5],
    [-16.8, 21.0, Math.PI * 0.96, 5.0, 5.2, 4.4, 2],
    [16.6, 21.2, -Math.PI * 0.96, 5.2, 6.0, 4.5, 0],
    // Far side skyline along bank
    [-22.5, -18.5, 0.25, 6.0, 7.6, 5.0, 3],
    [22.8, -18.5, -0.25, 5.8, 7.2, 5.0, 1],
  ];
  specs.forEach(([x, z, ry, w, h, d, ci], idx) => {
    const hs = makeHouse(tex, w, h, d, wallCols[ci % wallCols.length], roofCols[idx % roofCols.length], 20 + idx * 13, winMats, smokeAnchors);
    hs.position.set(x, 0, z);
    hs.rotation.y = ry;
    root.add(hs);
    // Transform last smoke anchor to world
    const a = smokeAnchors[smokeAnchors.length - 1];
    a.applyAxisAngle(new THREE.Vector3(0, 1, 0), ry).add(hs.position);
  });

  // Fogged cottage panes facing the bridge: condensation, wiped heart and running droplet trails.
  const bridgeFog1 = createFoggedWindow(0.9, 1.12, 5.0, true);
  bridgeFog1.mesh.position.set(-11.34, 2.0, -17.96);
  root.add(bridgeFog1.mesh);
  fogPanes.push(bridgeFog1);
  const bridgeFog2 = createFoggedWindow(0.9, 1.12, 8.0, false);
  bridgeFog2.mesh.position.set(-7.66, 2.0, -17.96);
  root.add(bridgeFog2.mesh);
  fogPanes.push(bridgeFog2);

  // Park swing set on south-west lawn (x=-9.5, z=18.2 facing bridge/camera)
  const swingGroup = new THREE.Group();
  swingGroup.position.set(-5.2, 0, 17.5);
  const swingFrame = new THREE.Group();
  swingFrame.userData.isOccluder = true;
  const frameMat = new THREE.MeshStandardMaterial({ map: tex.woodDeck.map, color: 0x6f4a2e, roughness: 0.85 });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.16, 0.16), frameMat);
  bar.position.y = 3.42;
  bar.castShadow = true;
  swingFrame.add(bar);
  for (const sx of [-1.6, 1.6]) {
    for (const sz of [-0.9, 0.9]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 3.55, 6), frameMat);
      leg.position.set(sx, 1.68, sz * 0.55);
      leg.rotation.x = sz > 0 ? -0.32 : 0.32;
      leg.castShadow = true;
      swingFrame.add(leg);
    }
  }
  swingGroup.add(swingFrame);
  const swingSeat = new THREE.Group();
  swingSeat.position.set(0, 2.85, 0);
  const ropeMat = new THREE.MeshBasicMaterial({ color: 0x3b2c1d });
  for (const rx of [-0.45, 0.45]) {
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2.05, 4), ropeMat);
    rope.position.set(rx, -1.02, 0);
    swingSeat.add(rope);
  }
  const plank = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.08, 0.36), frameMat);
  plank.position.y = -2.05;
  swingSeat.add(plank);
  swingGroup.add(swingSeat);
  // Subtle painted chalk stars on ground
  for (let s = 0; s < 4; s++) {
    const st = new THREE.Mesh(
      new THREE.CircleGeometry(0.28 + (s % 2) * 0.1, 5),
      new THREE.MeshBasicMaterial({ color: s % 2 === 0 ? 0xf5df9b : 0xa5d8f0, transparent: true, opacity: 0.72 })
    );
    st.rotation.x = -Math.PI / 2;
    st.position.set(-1.1 + s * 0.78, 0.03, 1.2 + (s % 2) * 0.55);
    swingGroup.add(st);
  }
  root.add(swingGroup);

  // Market stall, benches, crates, barrels, sign post, iron lampposts
  const stall = makeMarketStall(tex, 0xc94238);
  stall.position.set(5.4, 0, 17.8);
  stall.rotation.y = Math.PI - 0.35;
  root.add(stall);

  const bench1 = makeBench(tex);
  bench1.position.set(-2.3, 0, 6.2);
  bench1.rotation.y = Math.PI / 2;
  root.add(bench1);

  const bench2 = makeBench(tex);
  bench2.position.set(4.6, 0, -17.2);
  root.add(bench2);

  const c1 = makeCrate(tex, 0.65);
  c1.position.set(2.4, 0.325, 16.5);
  root.add(c1);
  const b1 = makeBarrel(tex);
  b1.position.set(3.2, 0, 16.8);
  root.add(b1);

  const sign = makeSignPost(tex, "OLD BRIDGE");
  sign.position.set(-4.3, 0, 14.5);
  root.add(sign);

  const lampSpots: [number, number, boolean][] = [
    [-3.1, 9.0, true],
    [3.1, -9.0, true],
    [-3.1, -3.0, false],
    [3.1, 3.0, false],
    [5.0, -16.8, false],
    [-6.0, -16.8, false],
  ];
  lampSpots.forEach(([x, z, pl]) => {
    const lp = makeLampPost(tex, 3.35, pl, lamps);
    lp.position.set(x, 0, z);
    if (x > 0) lp.rotation.y = Math.PI;
    root.add(lp);
  });

  // Rich broadleaf trees, pines & grass tufts along riverbanks
  const treeSpots: [number, number, number, number][] = [
    [-14.2, -16.2, 1.08, 0xe8f5cf],
    [13.8, -16.0, 1.15, 0xd8f0b8],
    [-13.5, 16.8, 1.02, 0xfff0cc],
    [13.2, 16.8, 1.1, 0xdff0c4],
    [-2.5, -24.8, 1.28, 0xe5f0c0],
    [4.2, -26.5, 1.2, 0xd9ecbe],
  ];
  treeSpots.forEach(([x, z, s, col], i) => {
    const tr = makeBroadleafTree(tex, 300 + i * 19, s, col, sway);
    tr.position.set(x, 0, z);
    root.add(tr);
  });
  for (let i = 0; i < 6; i++) {
    const pt = makePineTree(tex, 600 + i * 29, 0.95 + (i % 3) * 0.14, false, sway);
    pt.position.set(-22 + i * 8.8, 0, -29 - (i % 2) * 3.5);
    root.add(pt);
  }
  // Instanced lawn foliage: hundreds of wind-bent crossed grass cards in a single draw call.
  const rng = mulberry32(777);
  const lawnTints = [0xffffff, 0xe6f2c4, 0xd6e8ae, 0xf4e8c2];
  const lawnGrass: GrassInstance[] = [];
  for (let i = 0; i < 820; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const gx = (rng() - 0.5) * 46;
    const gz = side * (16.2 + rng() * 11.2);
    if (Math.abs(gx) < 3.9 && Math.abs(gz) < 18.4) continue;
    lawnGrass.push({
      x: gx,
      z: gz,
      scale: 0.72 + rng() * 0.58,
      rotY: rng() * Math.PI * 2,
      tint: lawnTints[i % lawnTints.length],
    });
  }
  const grassField = makeInstancedGrassField(tex, lawnGrass);
  root.add(grassField.mesh);

  // Distant rolling hills + church spire silhouette
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x5c7f5a, roughness: 0.95, metalness: 0 });
  for (let i = 0; i < 5; i++) {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(24, 16, 10), hillMat);
    hill.scale.set(1.6, 0.45 + (i % 2) * 0.15, 1.0);
    hill.position.set(-48 + i * 24, -4, -62 - (i % 2) * 10);
    root.add(hill);
  }
  const spire = new THREE.Mesh(
    new THREE.ConeGeometry(1.6, 14, 6),
    new THREE.MeshStandardMaterial({ color: 0x454e5d, roughness: 0.8, metalness: 0.1 })
  );
  spire.position.set(0.8, 12.5, -40);
  root.add(spire);
  const spireBase = new THREE.Mesh(new THREE.BoxGeometry(3.4, 10, 3.4), stoneMat);
  spireBase.position.set(0.8, 3, -40);
  root.add(spireBase);

  const smoke = makeSmokePuffs(14, smokeAnchors);
  root.add(smoke.group);

  return {
    id: "bridge_town",
    root,
    indoor: false,
    update(t, light, weather, preset) {
      const wet = weather === "rain";
      const wetAmt = wet ? 1 : 0.35;
      river.update(t, preset);
      puddle1.update(t, preset, wetAmt);
      puddle2.update(t, preset, wetAmt);
      puddle3.update(t, preset, wetAmt);
      deckSheen.update(t, preset, wet ? 1 : 0.18);
      applyWet(wetMats, wet);
      for (const fp of fogPanes) fp.update(t, wet ? 1 : 0);
      grassField.update(t);
      smoke.update(t);
      swingSeat.rotation.x = Math.sin(t * 2.2) * 0.28;
      paperBoats.forEach((pb, i) => {
        pb.position.x = ((t * 0.55 + i * 9) % 26) - 13;
        pb.rotation.z = Math.sin(t * 2.6 + i) * 0.08;
      });
      for (const s of sway) {
        s.node.rotation.z = s.baseRotZ + Math.sin(t * 1.45 + s.phase) * s.amp;
      }
      for (const wm of winMats) wm.emissiveIntensity = preset.windowGlow * (wet ? 1.3 : 1);
      for (const lp of lamps) {
        const fl = 0.92 + 0.08 * Math.sin(t * 7.5 + lp.glassMat.id);
        lp.glassMat.emissiveIntensity = preset.lampGlow * fl;
        lp.glowMat.opacity = Math.min(0.9, preset.lampGlow * 0.45 * fl);
        if (lp.pointLight) lp.pointLight.intensity = light === "day" ? 0.2 : preset.lampGlow * 3.4 * fl;
      }
    },
  };
}

function buildForestTrail(tex: TextureLibrary): WorldHandle {
  const root = new THREE.Group();
  const sway: AnimatedFoliage[] = [];
  const lamps: LampNode[] = [];
  const wetMats: THREE.MeshStandardMaterial[] = [];

  const meadowMat = registerWet(
    wetMats,
    new THREE.MeshStandardMaterial({
      map: tex.grass.map,
      bumpMap: tex.grass.bumpMap,
      bumpScale: 0.08,
      roughness: 0.94,
    })
  );
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(86, 86), meadowMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);

  // Winding dirt & stepping-stone trail
  const dirtMat = registerWet(
    wetMats,
    new THREE.MeshStandardMaterial({
      map: tex.forestDirt.map,
      bumpMap: tex.forestDirt.bumpMap,
      bumpScale: 0.08,
      roughness: 0.92,
    })
  );
  const pathPts: THREE.Vector3[] = [];
  for (let z = -22; z <= 22; z += 2) {
    pathPts.push(new THREE.Vector3(Math.sin(z * 0.14) * 1.9, 0.02, z));
  }
  for (let i = 0; i < pathPts.length - 1; i++) {
    const p0 = pathPts[i];
    const p1 = pathPts[i + 1];
    const seg = new THREE.Mesh(new THREE.PlaneGeometry(2.85, 2.35), dirtMat);
    seg.rotation.x = -Math.PI / 2;
    seg.rotation.z = -Math.atan2(p1.x - p0.x, p1.z - p0.z);
    seg.position.set((p0.x + p1.x) / 2, 0.02, (p0.z + p1.z) / 2);
    seg.receiveShadow = true;
    root.add(seg);
  }

  // Reflective forest pond
  const pond = createReflectiveWater(8.8, 7.6, tex, 0x366f7d, 0.9);
  pond.mesh.position.set(5.4, 0.04, -2.5);
  root.add(pond.mesh);

  // Rain-fed trail puddles in low ruts along the path.
  const trailPuddle1 = createPuddle(1.5, 2.1, 71.0);
  trailPuddle1.mesh.position.set(0.85, 0.032, 3.1);
  root.add(trailPuddle1.mesh);
  const trailPuddle2 = createPuddle(1.6, 2.3, 83.0);
  trailPuddle2.mesh.position.set(-1.65, 0.032, -7.5);
  root.add(trailPuddle2.mesh);

  // Boulders & ferns ringing pond
  const rng = mulberry32(2233);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const bx = 5.4 + Math.cos(a) * (4.1 + rng() * 0.6);
    const bz = -2.5 + Math.sin(a) * (3.6 + rng() * 0.6);
    const rock = makeBoulder(tex, 0.48 + rng() * 0.42, 400 + i);
    rock.position.set(bx, 0.18, bz);
    root.add(rock);
    if (i % 2 === 0) root.add(makeFernCluster(tex, bx + (rng() - 0.5) * 0.8, 0, bz + (rng() - 0.5) * 0.8, 1.05));
  }

  // Fallen mossy log seat + trail bench + sign post + rustic lantern post
  const logMat = new THREE.MeshStandardMaterial({ map: tex.bark.map, bumpMap: tex.bark.bumpMap, bumpScale: 0.08, roughness: 0.9 });
  const log = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 2.8, 10), logMat);
  log.rotation.z = Math.PI / 2;
  log.rotation.y = 0.25;
  log.position.set(-2.35, 0.28, 1.2);
  log.castShadow = true;
  log.receiveShadow = true;
  root.add(log);

  const bench = makeBench(tex);
  bench.position.set(2.3, 0, 5.2);
  bench.rotation.y = -Math.PI * 0.45;
  root.add(bench);

  const sign = makeSignPost(tex, "WHISPER TRAIL");
  sign.position.set(-2.4, 0, -5.8);
  root.add(sign);

  // Procedural split-rail fence tracing the winding trail (clear of path and pond).
  for (const [fz, side] of [[-11, -1], [-6.5, -1], [9.5, -1], [10.5, 1]] as [number, number][]) {
    const fence = makeSplitRailFence(tex, 4.2);
    fence.position.set(Math.sin(fz * 0.14) * 1.9 + side * 2.85, 0.02, fz);
    fence.rotation.y = Math.atan2(Math.cos(fz * 0.14) * 0.266, 1);
    root.add(fence);
  }

  const lamp = makeLampPost(tex, 3.0, true, lamps);
  lamp.position.set(1.9, 0, -1.6);
  lamp.rotation.y = Math.PI;
  root.add(lamp);

  // Small wooden plank bridge across far back edge of pond
  const fBridge = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.2, 5.2),
    new THREE.MeshStandardMaterial({ map: tex.woodDeck.map, roughness: 0.85 })
  );
  fBridge.position.set(0.4, 0.16, -9.2);
  fBridge.receiveShadow = true;
  fBridge.castShadow = true;
  addInkOutline(fBridge, 35, 0.28);
  root.add(fBridge);

  // Dense multi-species forest (broadleaf oaks + tiered pines framing open sightline)
  const leafTints = [0xffffff, 0xe8f2b8, 0xf5d69a, 0xd4ebb8];
  for (let i = 0; i < 18; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const z = -20 + i * 2.3 + (rng() - 0.5) * 1.4;
    const x = side * (4.4 + rng() * 6.5);
    if (x > 1.5 && x < 9.5 && z > -6.5 && z < 1.5) continue; // keep pond clear
    const tr =
      i % 3 === 0
        ? makePineTree(tex, 700 + i * 17, 1.0 + rng() * 0.45, false, sway)
        : makeBroadleafTree(tex, 500 + i * 23, 0.95 + rng() * 0.42, leafTints[i % leafTints.length], sway);
    tr.position.set(x, 0, z);
    root.add(tr);
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const rad = 18 + rng() * 10;
    const pt = makePineTree(tex, 900 + i * 31, 1.25 + rng() * 0.5, false, sway);
    pt.position.set(Math.cos(a) * rad, 0, Math.sin(a) * rad);
    root.add(pt);
  }

  // Rich ground flora: one InstancedMesh for ~1000 swaying grass cards + scattered ferns.
  const forestTints = [0xffffff, 0xdfefb4, 0xcfe6a2, 0xf0e6b0];
  const forestGrass: GrassInstance[] = [];
  let fernCount = 0;
  for (let i = 0; i < 1350; i++) {
    const gx = (rng() - 0.5) * 42;
    const gz = (rng() - 0.5) * 46;
    if (Math.abs(gx - Math.sin(gz * 0.14) * 1.9) < 1.55) continue;
    if (gx > 1.0 && gx < 9.8 && gz > -6.8 && gz < 1.8) continue;
    if (gx > -4.4 && gx < 0 && gz > 0.4 && gz < 2.2) continue;
    forestGrass.push({
      x: gx,
      z: gz,
      scale: 0.7 + rng() * 0.62,
      rotY: rng() * Math.PI * 2,
      tint: forestTints[i % forestTints.length],
    });
    if (fernCount < 24 && i % 53 === 0) {
      root.add(makeFernCluster(tex, gx + 0.4, 0, gz - 0.3, 0.8 + rng() * 0.3));
      fernCount++;
    }
  }
  const grassField = makeInstancedGrassField(tex, forestGrass);
  root.add(grassField.mesh);

  return {
    id: "forest_trail",
    root,
    indoor: false,
    update(t, light, weather, preset) {
      const wet = weather === "rain";
      const wetAmt = wet ? 1 : 0.15;
      pond.update(t, preset);
      trailPuddle1.update(t, preset, wetAmt);
      trailPuddle2.update(t, preset, wetAmt);
      applyWet(wetMats, wet);
      grassField.update(t);
      for (const s of sway) {
        s.node.rotation.z = s.baseRotZ + Math.sin(t * 1.5 + s.phase) * s.amp;
      }
      for (const lp of lamps) {
        const fl = 0.92 + 0.08 * Math.sin(t * 8.1);
        lp.glassMat.emissiveIntensity = Math.max(0.45, preset.lampGlow * fl);
        lp.glowMat.opacity = Math.max(0.25, preset.lampGlow * 0.45 * fl);
        if (lp.pointLight) lp.pointLight.intensity = light === "day" ? 0.5 : preset.lampGlow * 3.8 * fl;
      }
    },
  };
}

function buildCozyRoom(tex: TextureLibrary): WorldHandle {
  const root = new THREE.Group();
  const winMats: THREE.MeshStandardMaterial[] = [];

  // Wood plank floor + woven rug
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(13, 11),
    new THREE.MeshStandardMaterial({ map: tex.floorBoards.map, bumpMap: tex.floorBoards.bumpMap, bumpScale: 0.07, roughness: 0.65 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  const rug = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 4.0),
    new THREE.MeshStandardMaterial({ map: tex.rug, roughness: 0.95 })
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.015, 0.2);
  rug.receiveShadow = true;
  root.add(rug);

  // Warm plaster walls + timber wainscoting + ceiling beams
  const wallMat = new THREE.MeshStandardMaterial({ map: tex.getPlaster("#e8dac0", 88), roughness: 0.9 });
  const timberMat = new THREE.MeshStandardMaterial({ map: tex.woodDeck.map, color: 0x5c3c24, roughness: 0.85 });

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(13, 6.2, 0.3), wallMat);
  backWall.position.set(0, 3.1, -5.0);
  backWall.receiveShadow = true;
  root.add(backWall);

  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.3, 6.2, 11), wallMat);
  leftWall.position.set(-6.0, 3.1, 0);
  leftWall.receiveShadow = true;
  root.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.3, 6.2, 11), wallMat);
  rightWall.position.set(6.0, 3.1, 0);
  rightWall.receiveShadow = true;
  root.add(rightWall);

  // Wainscot paneling
  for (const [x, z, ry, len] of [
    [0, -4.82, 0, 12.6],
    [-5.82, 0, Math.PI / 2, 10.6],
    [5.82, 0, Math.PI / 2, 10.6],
  ] as [number, number, number, number][]) {
    const ws = new THREE.Mesh(new THREE.BoxGeometry(len, 1.35, 0.08), timberMat);
    ws.position.set(x, 0.675, z);
    ws.rotation.y = ry;
    root.add(ws);
  }

  // Ceiling + timber rafters
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(13, 11), new THREE.MeshStandardMaterial({ color: 0xd9cbb0, roughness: 0.95 }));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = 6.0;
  root.add(ceil);
  for (let bx = -4.5; bx <= 4.5; bx += 3.0) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 11), timberMat);
    beam.position.set(bx, 5.82, 0);
    root.add(beam);
  }

  // Arched recessed window on back wall showing live sky/weather color!
  const skyPaneMat = new THREE.MeshStandardMaterial({
    color: 0x8cc2eb,
    emissive: 0x99ccff,
    emissiveIntensity: 0.65,
    roughness: 0.15,
  });
  winMats.push(skyPaneMat);
  const wFrame = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.8, 0.18), timberMat);
  wFrame.position.set(0, 3.15, -4.82);
  root.add(wFrame);
  const wPane = new THREE.Mesh(new THREE.PlaneGeometry(2.96, 2.38), skyPaneMat);
  wPane.position.set(0, 3.15, -4.71);
  root.add(wPane);
  const mV = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.4, 0.1), timberMat);
  mV.position.set(0, 3.15, -4.68);
  const mH = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.08, 0.1), timberMat);
  mH.position.set(0, 3.15, -4.68);
  root.add(mV, mH);

  // Rainy-day condensation on the arched window: hand-wiped heart + droplet trails.
  const roomFog = createFoggedWindow(2.9, 2.32, 3.0, true);
  roomFog.mesh.position.set(0, 3.15, -4.695);
  root.add(roomFog.mesh);

  // Swaying linen curtains
  const curtainMat = new THREE.MeshStandardMaterial({ color: 0xf2e4cc, roughness: 0.92, side: THREE.DoubleSide });
  const curtains: THREE.Mesh[] = [];
  for (const sx of [-1.75, 1.75]) {
    const cur = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 3.3, 4, 4), curtainMat);
    cur.position.set(sx, 2.95, -4.55);
    root.add(cur);
    curtains.push(cur);
  }

  // Stone hearth fireplace on left wall with flickering flame + warm point light!
  const stoneMat = new THREE.MeshStandardMaterial({ map: tex.stoneBlock.map, bumpMap: tex.stoneBlock.bumpMap, bumpScale: 0.08, roughness: 0.9 });
  const hearth = new THREE.Group();
  hearth.position.set(-4.85, 0, -0.4);
  const chimBox = new THREE.Mesh(new THREE.BoxGeometry(1.5, 5.9, 2.8), stoneMat);
  chimBox.position.y = 2.95;
  chimBox.castShadow = true;
  addInkOutline(chimBox, 35, 0.25);
  hearth.add(chimBox);
  const firebox = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.15, 1.45), new THREE.MeshBasicMaterial({ color: 0x1e1410 }));
  firebox.position.set(0.42, 0.65, 0);
  hearth.add(firebox);
  const mantle = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.18, 3.2), timberMat);
  mantle.position.set(0.15, 1.82, 0);
  hearth.add(mantle);

  const flameMat = new THREE.MeshBasicMaterial({ color: 0xff9d36 });
  flameMat.toneMapped = false;
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.72, 7), flameMat);
  flame.position.set(0.62, 0.56, 0);
  hearth.add(flame);
  const fireGlowMat = new THREE.SpriteMaterial({
    map: tex.softGlow,
    color: 0xffa64d,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const fireGlow = new THREE.Sprite(fireGlowMat);
  fireGlow.position.set(0.82, 0.85, 0);
  fireGlow.scale.set(3.4, 3.4, 1);
  hearth.add(fireGlow);
  const fireLight = new THREE.PointLight(0xff9b40, 7.2, 13, 1.6);
  fireLight.position.set(1.25, 1.25, 0);
  hearth.add(fireLight);
  root.add(hearth);

  // Cozy wooden table with checkered cloth + steaming teacup + open book + brass lamp
  const table = new THREE.Group();
  table.position.set(2.45, 0, -1.65);
  const tTop = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.1, 1.4), timberMat);
  tTop.position.y = 0.88;
  tTop.castShadow = true;
  tTop.receiveShadow = true;
  table.add(tTop);
  const cloth = new THREE.Mesh(
    new THREE.BoxGeometry(1.88, 0.28, 1.48),
    new THREE.MeshStandardMaterial({ map: tex.tableCloth, roughness: 0.9 })
  );
  cloth.position.y = 0.82;
  table.add(cloth);
  for (const lx of [-0.9, 0.9]) {
    for (const lz of [-0.55, 0.55]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.88, 0.1), timberMat);
      leg.position.set(lx, 0.44, lz);
      leg.castShadow = true;
      table.add(leg);
    }
  }
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.15, 10), new THREE.MeshStandardMaterial({ color: 0xf6eee2, roughness: 0.4 }));
  mug.position.set(-0.42, 1.04, 0.15);
  table.add(mug);
  const book = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.07, 0.34), new THREE.MeshStandardMaterial({ color: 0x8c2e38, roughness: 0.8 }));
  book.position.set(0.35, 1.0, -0.05);
  book.rotation.y = 0.22;
  table.add(book);
  root.add(table);

  // Framed paintings on back wall + bookshelf on right wall + hanging pendant lamp
  for (const [px, col] of [
    [-3.4, 0x6b8fb0],
    [3.5, 0xb87654],
  ] as [number, number][]) {
    const fr = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.05, 0.08), timberMat);
    fr.position.set(px, 3.2, -4.82);
    const art = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.82), new THREE.MeshStandardMaterial({ color: col, roughness: 0.7 }));
    art.position.set(px, 3.2, -4.77);
    root.add(fr, art);
  }

  // Hanging warm pendant lamp
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.7, 5), new THREE.MeshBasicMaterial({ color: 0x262426 }));
  cord.position.set(0.6, 5.1, -0.4);
  const shade = new THREE.Mesh(
    new THREE.ConeGeometry(0.55, 0.42, 10, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xd99e4c, side: THREE.DoubleSide, roughness: 0.6 })
  );
  shade.position.set(0.6, 4.18, -0.4);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff0b8 });
  bulbMat.toneMapped = false;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), bulbMat);
  bulb.position.set(0.6, 4.02, -0.4);
  const pendantGlowMat = new THREE.SpriteMaterial({
    map: tex.softGlow,
    color: 0xffd999,
    transparent: true,
    opacity: 0.48,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const pendantGlow = new THREE.Sprite(pendantGlowMat);
  pendantGlow.position.set(0.6, 4.02, -0.4);
  pendantGlow.scale.set(2.2, 2.2, 1);
  const pendantLight = new THREE.PointLight(0xffd28c, 6.2, 16, 1.5);
  pendantLight.position.set(0.6, 3.85, -0.4);
  root.add(cord, shade, bulb, pendantGlow, pendantLight);

  // Corner potted leafy plant
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.22, 0.56, 10), new THREE.MeshStandardMaterial({ color: 0xb05d3c, roughness: 0.85 }));
  pot.position.set(-3.1, 0.28, -3.7);
  root.add(pot);
  root.add(makeFernCluster(tex, -3.1, 0.52, -3.7, 0.88));

  return {
    id: "cozy_room",
    root,
    indoor: true,
    update(t, light, weather, preset) {
      // Live sky color through cottage window!
      skyPaneMat.color.setHex(preset.skyMid);
      skyPaneMat.emissive.setHex(light === "storm" ? 0x3b4d66 : weather === "snow" ? 0xcad8ea : preset.skyHorizon);
      skyPaneMat.emissiveIntensity = light === "storm" ? 0.5 : 0.78;
      roomFog.update(t, weather === "rain" ? 1 : 0);
      // Fireplace flicker
      const fl = 0.85 + 0.15 * Math.sin(t * 11.4) + 0.08 * Math.sin(t * 21.1);
      flame.scale.set(0.95 + Math.sin(t * 15) * 0.1, fl, 0.95 + Math.cos(t * 12) * 0.1);
      fireLight.intensity = 6.8 * fl;
      fireGlowMat.opacity = 0.46 + 0.16 * fl;
      pendantGlowMat.opacity = 0.42 + 0.05 * Math.sin(t * 2.3);
      // Curtain breeze
      curtains.forEach((c, i) => {
        c.rotation.z = Math.sin(t * 1.1 + i * 2) * 0.035;
      });
    },
  };
}

function buildHarborStreet(tex: TextureLibrary): WorldHandle {
  const root = new THREE.Group();
  const sway: AnimatedFoliage[] = [];
  const lamps: LampNode[] = [];
  const winMats: THREE.MeshStandardMaterial[] = [];
  const wetMats: THREE.MeshStandardMaterial[] = [];
  const fogPanes: { update: (t: number, wet: number) => void }[] = [];
  const smokeAnchors: THREE.Vector3[] = [];

  // Wet reflective cobblestone waterfront street (x = -8..3.5, z = -22..22)
  const cobbleMat = registerWet(
    wetMats,
    new THREE.MeshStandardMaterial({
      map: tex.cobble.map,
      bumpMap: tex.cobble.bumpMap,
      bumpScale: 0.08,
      roughness: 0.36,
      metalness: 0.18,
    })
  );
  const street = new THREE.Mesh(new THREE.BoxGeometry(13.5, 1.0, 46), cobbleMat);
  street.position.set(-3.2, -0.5, 0);
  street.receiveShadow = true;
  root.add(street);

  // Organic puddles in low spots along the curb + stretched warm reflections across the wet lane.
  const puddle = createPuddle(3.4, 10.5, 41.0);
  puddle.mesh.position.set(1.25, 0.02, 1.0);
  root.add(puddle.mesh);
  const puddle2 = createPuddle(1.9, 2.8, 53.0);
  puddle2.mesh.position.set(-2.0, 0.02, -6.4);
  root.add(puddle2.mesh);
  const puddle3 = createPuddle(1.7, 2.4, 67.0);
  puddle3.mesh.position.set(-3.6, 0.02, 8.8);
  root.add(puddle3.mesh);
  const streetSheen = createWetSheen(12.2, 44, [
    [4.55, -8, 0.85],
    [4.55, 1.5, 1.1],
    [4.55, 11, 0.85],
    [-1.95, 3.3, 1.1],
  ]);
  streetSheen.mesh.position.set(-2.4, 0.028, 0);
  root.add(streetSheen.mesh);

  // Sea wall curb & mooring bollards
  const stoneMat = new THREE.MeshStandardMaterial({ map: tex.stoneBlock.map, bumpMap: tex.stoneBlock.bumpMap, bumpScale: 0.07, roughness: 0.88 });
  const curb = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.42, 46), stoneMat);
  curb.position.set(3.45, 0.14, 0);
  curb.castShadow = true;
  root.add(curb);

  // Shimmering bay water + wooden pier + bobbing rowboat!
  const bay = createReflectiveWater(90, 90, tex, 0x2f6885, 0.94);
  bay.mesh.position.set(42, -0.82, 0);
  root.add(bay.mesh);

  const woodMat = new THREE.MeshStandardMaterial({ map: tex.woodDeck.map, bumpMap: tex.woodDeck.bumpMap, bumpScale: 0.07, roughness: 0.8 });
  const pier = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.28, 3.6), woodMat);
  pier.position.set(8.6, -0.14, -4.2);
  pier.receiveShadow = true;
  pier.castShadow = true;
  addInkOutline(pier, 35, 0.28);
  root.add(pier);

  for (const px of [5.2, 8.8, 12.8]) {
    for (const pz of [-5.8, -2.6]) {
      const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 2.2, 8), woodMat);
      pile.position.set(px, -0.55, pz);
      pile.castShadow = true;
      root.add(pile);
    }
  }

  const boat = makeRowboat(tex);
  boat.position.set(11.2, -0.82, 2.0);
  boat.rotation.y = 0.42;
  root.add(boat);

  // Waterfront gabled cottages on left side
  const cols = ["#c7d6df", "#e6d2b5", "#d9a282", "#c8b8d4"];
  const roofs = ["#45596e", "#9e4836", "#58685c", "#7a4438"];
  for (let i = 0; i < 4; i++) {
    const hs = makeHouse(tex, 5.2, 5.6 + (i % 2) * 0.9, 6.2, cols[i], roofs[i], 400 + i * 17, winMats, smokeAnchors);
    hs.position.set(-7.6, 0, -13.5 + i * 8.4);
    hs.rotation.y = Math.PI / 2;
    root.add(hs);
    const a = smokeAnchors[smokeAnchors.length - 1];
    a.applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2).add(hs.position);
  }

  // Harbour café frontage: warm 2400 K windows fogged with condensation and a hand-wiped heart.
  const cafeFog1 = createFoggedWindow(0.92, 1.14, 4.0, true);
  cafeFog1.mesh.position.set(-4.37, 2.0, 1.53);
  cafeFog1.mesh.rotation.y = Math.PI / 2;
  root.add(cafeFog1.mesh);
  fogPanes.push(cafeFog1);
  const cafeFog2 = createFoggedWindow(0.92, 1.14, 9.0, false);
  cafeFog2.mesh.position.set(-4.37, 2.0, 5.07);
  cafeFog2.mesh.rotation.y = Math.PI / 2;
  root.add(cafeFog2.mesh);
  fogPanes.push(cafeFog2);
  const awning = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.09, 5.4),
    new THREE.MeshStandardMaterial({ color: 0x7d2f2a, roughness: 0.82 })
  );
  awning.position.set(-3.95, 3.35, 3.3);
  awning.rotation.z = -0.12;
  awning.castShadow = true;
  addInkOutline(awning, 35, 0.25);
  root.add(awning);
  const cafeLight = new THREE.PointLight(WARM_2400K, 1.2, 8, 1.8);
  cafeLight.position.set(-3.7, 2.2, 3.3);
  root.add(cafeLight);
  // Rhythmic awning drips every 0.8 s onto the wet cobbles.
  const cafeDrips = makeDripLine([
    [-3.42, 3.27, 0.9],
    [-3.42, 3.27, 1.7],
    [-3.42, 3.27, 2.5],
    [-3.42, 3.27, 3.4],
    [-3.42, 3.27, 4.3],
    [-3.42, 3.27, 5.2],
    [-3.42, 3.27, 5.8],
  ]);
  root.add(cafeDrips.group);

  // Crates, barrels, harbor sign, wrought-iron lamps
  const c1 = makeCrate(tex, 0.68);
  c1.position.set(-3.2, 0.34, 4.2);
  const c2 = makeCrate(tex, 0.5);
  c2.position.set(-3.1, 0.92, 4.2);
  root.add(c1, c2);
  const br = makeBarrel(tex);
  br.position.set(-2.2, 0, 4.6);
  root.add(br);
  const sg = makeSignPost(tex, "NORTH PIER");
  sg.position.set(2.5, 0, -8.2);
  sg.rotation.y = 0.25;
  root.add(sg);

  for (const lz of [-8, 1.5, 11]) {
    const lp = makeLampPost(tex, 3.55, lz === 1.5, lamps);
    lp.position.set(2.6, 0, lz);
    lp.rotation.y = Math.PI;
    root.add(lp);
  }

  // Striped headland lighthouse with rotating warm light beam!
  const lh = new THREE.Group();
  lh.position.set(17, -0.5, -24);
  const rockBase = makeBoulder(tex, 3.8, 888);
  rockBase.scale.set(1.5, 0.65, 1.5);
  lh.add(rockBase);
  const lhMatW = new THREE.MeshStandardMaterial({ color: 0xf2eee6, roughness: 0.78 });
  const lhMatR = new THREE.MeshStandardMaterial({ color: 0xb83c34, roughness: 0.78 });
  for (let s = 0; s < 5; s++) {
    const ring = new THREE.Mesh(
      new THREE.CylinderGeometry(1.3 - s * 0.12, 1.42 - s * 0.12, 2.2, 12),
      s % 2 === 0 ? lhMatW : lhMatR
    );
    ring.position.y = 2.4 + s * 2.2;
    ring.castShadow = true;
    lh.add(ring);
  }
  const lanternMat = new THREE.MeshBasicMaterial({ color: 0xfff0b5 });
  lanternMat.toneMapped = false;
  const lanternRoom = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 1.3, 10), lanternMat);
  lanternRoom.position.y = 13.0;
  lh.add(lanternRoom);
  const lanternGlowMat = new THREE.SpriteMaterial({
    map: tex.softGlow,
    color: 0xffe2a0,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const lanternGlow = new THREE.Sprite(lanternGlowMat);
  lanternGlow.position.y = 13.0;
  lanternGlow.scale.set(10, 10, 1);
  lh.add(lanternGlow);
  const dome = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.0, 10), lhMatR);
  dome.position.y = 14.15;
  lh.add(dome);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffe4a0,
    transparent: true,
    opacity: 0.18,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  beamMat.toneMapped = false;
  const beam = new THREE.Mesh(new THREE.ConeGeometry(2.6, 22, 12, 1, true), beamMat);
  beam.rotation.z = Math.PI / 2;
  beam.position.x = -11;
  const beamPivot = new THREE.Group();
  beamPivot.position.y = 13.0;
  beamPivot.add(beam);
  lh.add(beamPivot);
  root.add(lh);

  // Snowy pines & distant peaks across the bay
  for (let i = 0; i < 8; i++) {
    const pt = makePineTree(tex, 1100 + i * 23, 1.15 + (i % 3) * 0.2, true, sway);
    pt.position.set(13 + (i % 3) * 3.8, 0.2, -20 - i * 1.4);
    root.add(pt);
  }
  // Layered painted ridge silhouettes + low mist cards across the bay (no grey pyramids)
  root.add(makeRidgeSilhouette(-84, 0x9fb0c3, 11, 17, -12));
  root.add(makeRidgeSilhouette(-70, 0x879cb4, 23, 22, 8));
  root.add(makeRidgeSilhouette(-58, 0x70879f, 37, 26, -4));
  for (let i = 0; i < 7; i++) {
    const mistMat = new THREE.SpriteMaterial({
      map: tex.cloudTex,
      color: 0xe9f1f8,
      transparent: true,
      opacity: 0.34 + (i % 3) * 0.08,
      depthWrite: false,
      fog: false,
    });
    const mist = new THREE.Sprite(mistMat);
    mist.position.set(-44 + i * 15, 5.5 + (i % 2) * 1.8, -48 - (i % 3) * 4);
    mist.scale.set(34, 9.5, 1);
    root.add(mist);
  }

  // Optional snowdrift patches (shown in snowy/snow mode)
  const snowGroup = new THREE.Group();
  const snMat = new THREE.MeshStandardMaterial({ map: tex.snow.map, bumpMap: tex.snow.bumpMap, bumpScale: 0.05, roughness: 0.65 });
  for (let i = 0; i < 6; i++) {
    // fBm-displaced lumpy snowdrifts instead of smooth ellipsoids.
    const dg = new THREE.SphereGeometry(1.8, 18, 10);
    const dp = dg.attributes.position;
    for (let v = 0; v < dp.count; v++) {
      const x = dp.getX(v), y = dp.getY(v), z = dp.getZ(v);
      const n = fbm3(x * 0.7 + i * 2.3, y * 0.7, z * 0.7 + i, 3);
      const s = 0.82 + n * 0.34;
      dp.setXYZ(v, x * s, y * 0.22 * (0.85 + n * 0.3), z * s);
    }
    dg.computeVertexNormals();
    const dr = new THREE.Mesh(dg, snMat);
    dr.scale.set(1.6, 1, 2.2);
    dr.position.set(-4.2, 0.05, -12 + i * 5.2);
    snowGroup.add(dr);
  }
  root.add(snowGroup);

  const smoke = makeSmokePuffs(10, smokeAnchors);
  root.add(smoke.group);

  return {
    id: "harbor_street",
    root,
    indoor: false,
    update(t, light, weather, preset) {
      const wet = weather === "rain";
      const wetAmt = wet ? 1 : 0.35;
      bay.update(t, preset);
      puddle.update(t, preset, wetAmt);
      puddle2.update(t, preset, wetAmt);
      puddle3.update(t, preset, wetAmt);
      streetSheen.update(t, preset, wet ? 1 : 0.2);
      applyWet(wetMats, wet);
      for (const fp of fogPanes) fp.update(t, wet ? 1 : 0);
      cafeDrips.update(t, wet ? 1 : 0);
      cafeLight.intensity = wet ? 2.8 : 1.2;
      smoke.update(t);
      boat.position.y = -0.78 + Math.sin(t * 1.6) * 0.08;
      boat.rotation.z = Math.sin(t * 1.2) * 0.04;
      beamPivot.rotation.y = t * 0.55;
      lanternGlowMat.opacity = 0.6 + 0.16 * Math.sin(t * 2.4);
      snowGroup.visible = weather === "snow" || light === "snowy";
      for (const s of sway) s.node.rotation.z = s.baseRotZ + Math.sin(t * 1.6 + s.phase) * s.amp;
      for (const wm of winMats) wm.emissiveIntensity = Math.max(0.4, preset.windowGlow) * (wet ? 1.3 : 1);
      for (const lp of lamps) {
        const fl = 0.92 + 0.08 * Math.sin(t * 7.8 + lp.glassMat.id);
        lp.glassMat.emissiveIntensity = Math.max(0.35, preset.lampGlow * fl);
        lp.glowMat.opacity = Math.max(0.2, preset.lampGlow * 0.45 * fl);
        if (lp.pointLight) lp.pointLight.intensity = light === "day" ? 0.3 : preset.lampGlow * 3.8 * fl;
      }
    },
  };
}

export function createWorld(id: WorldId, tex: TextureLibrary): WorldHandle {
  if (id === "forest_trail") return buildForestTrail(tex);
  if (id === "cozy_room") return buildCozyRoom(tex);
  if (id === "harbor_street") return buildHarborStreet(tex);
  return buildBridgeTown(tex);
}
