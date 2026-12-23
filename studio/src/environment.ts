import * as THREE from "three";
import { LightId, WeatherId } from "./types";
import { TextureLibrary, mulberry32 } from "./textures";

export interface LightPreset {
  skyTop: number;
  skyMid: number;
  skyHorizon: number;
  fogColor: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimColor: number;
  rimIntensity: number;
  windowGlow: number;
  lampGlow: number;
  sunbeamOpacity: number;
  cloudTint: number;
  waterTint: number;
}

export const LIGHT_PRESETS: Record<LightId, LightPreset> = {
  morning: {
    skyTop: 0x5c8fc7,
    skyMid: 0xaed0e8,
    skyHorizon: 0xf9dfc2,
    fogColor: 0xe3dfd6,
    fogDensity: 0.011,
    sunColor: 0xffe4bd,
    sunIntensity: 2.3,
    sunPos: [22, 18, 16],
    hemiSky: 0xbad6f2,
    hemiGround: 0x6f604e,
    hemiIntensity: 0.95,
    rimColor: 0xffe7c2,
    rimIntensity: 0.55,
    windowGlow: 0.35,
    lampGlow: 0.25,
    sunbeamOpacity: 0.14,
    cloudTint: 0xfff5e8,
    waterTint: 0x457d9c,
  },
  day: {
    skyTop: 0x3b7ac4,
    skyMid: 0x86bce8,
    skyHorizon: 0xdcebf7,
    fogColor: 0xd4e4ef,
    fogDensity: 0.009,
    sunColor: 0xfff3d8,
    sunIntensity: 2.65,
    sunPos: [24, 28, 18],
    hemiSky: 0xa7d0f5,
    hemiGround: 0x6b604f,
    hemiIntensity: 1.0,
    rimColor: 0xeaf4ff,
    rimIntensity: 0.45,
    windowGlow: 0.2,
    lampGlow: 0.1,
    sunbeamOpacity: 0.09,
    cloudTint: 0xffffff,
    waterTint: 0x3b7ca1,
  },
  golden: {
    skyTop: 0x446094,
    skyMid: 0xc98b68,
    skyHorizon: 0xfcd08a,
    fogColor: 0xe5b88a,
    fogDensity: 0.0115,
    sunColor: 0xffbe6b,
    sunIntensity: 2.85,
    sunPos: [28, 10, -24],
    hemiSky: 0xf0ba8b,
    hemiGround: 0x573f33,
    hemiIntensity: 0.9,
    rimColor: 0xffcf86,
    rimIntensity: 0.85,
    windowGlow: 0.85,
    lampGlow: 0.72,
    sunbeamOpacity: 0.22,
    cloudTint: 0xffdfb0,
    waterTint: 0x6c6e78,
  },
  dusk: {
    skyTop: 0x1d2b4f,
    skyMid: 0x584d78,
    skyHorizon: 0xc97b6d,
    fogColor: 0x534c69,
    fogDensity: 0.014,
    sunColor: 0xe89274,
    sunIntensity: 1.45,
    sunPos: [-22, 8, -26],
    hemiSky: 0x6d7aa8,
    hemiGround: 0x2f2830,
    hemiIntensity: 0.72,
    rimColor: 0xf5a27d,
    rimIntensity: 0.75,
    windowGlow: 1.45,
    lampGlow: 1.5,
    sunbeamOpacity: 0.07,
    cloudTint: 0xd09ea0,
    waterTint: 0x2e3f57,
  },
  storm: {
    skyTop: 0x151e30,
    skyMid: 0x28354c,
    skyHorizon: 0x45556e,
    fogColor: 0x2c3749,
    fogDensity: 0.019,
    sunColor: 0x8eaad4,
    sunIntensity: 1.15,
    sunPos: [-16, 22, 18],
    hemiSky: 0x4e6485,
    hemiGround: 0x1f222a,
    hemiIntensity: 0.72,
    rimColor: 0x99bde8,
    rimIntensity: 0.75,
    windowGlow: 1.8,
    lampGlow: 1.95,
    sunbeamOpacity: 0.02,
    cloudTint: 0x526073,
    waterTint: 0x1f2f40,
  },
  snowy: {
    skyTop: 0x6a84a8,
    skyMid: 0xaabbd1,
    skyHorizon: 0xe3eaf2,
    fogColor: 0xcbd5e2,
    fogDensity: 0.014,
    sunColor: 0xf0f4ff,
    sunIntensity: 1.95,
    sunPos: [18, 20, 20],
    hemiSky: 0xcbdaf0,
    hemiGround: 0x798494,
    hemiIntensity: 1.05,
    rimColor: 0xffffff,
    rimIntensity: 0.6,
    windowGlow: 1.35,
    lampGlow: 1.25,
    sunbeamOpacity: 0.06,
    cloudTint: 0xeef3fa,
    waterTint: 0x48647c,
  },
  sunrise: {
    skyTop: 0x486da8,
    skyMid: 0xe29a86,
    skyHorizon: 0xffe09c,
    fogColor: 0xf2c9a0,
    fogDensity: 0.010,
    sunColor: 0xffd280,
    sunIntensity: 2.95,
    sunPos: [0, 9.5, -52],
    hemiSky: 0xffd6b0,
    hemiGround: 0x5e4d42,
    hemiIntensity: 1.05,
    rimColor: 0xffe0a1,
    rimIntensity: 0.95,
    windowGlow: 0.65,
    lampGlow: 0.55,
    sunbeamOpacity: 0.28,
    cloudTint: 0xffe6bd,
    waterTint: 0x808094,
  },
};

export interface EnvRig {
  skyMesh: THREE.Mesh;
  skyMat: THREE.ShaderMaterial;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  rimLight: THREE.DirectionalLight;
  cloudsGroup: THREE.Group;
  cloudMats: THREE.MeshLambertMaterial[];
  sunbeams: THREE.Mesh[];
  fog: THREE.FogExp2;
  applyPreset: (lightId: LightId, weather: WeatherId, t: number, flashBoost?: number) => void;
  updateCloudsAndBeams: (t: number) => void;
  getPreset: (lightId: LightId) => LightPreset;
}

export function createEnvironment(scene: THREE.Scene, tex: TextureLibrary): EnvRig {
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(0x3b7ac4) },
      uMid: { value: new THREE.Color(0x86bce8) },
      uHorizon: { value: new THREE.Color(0xdcebf7) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.35, -0.85).normalize() },
      uSunColor: { value: new THREE.Color(0xfff1c4) },
      uSunStrength: { value: 0.8 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunStrength;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.28, h));
        col = mix(col, uTop, smoothstep(0.24, 0.88, h));
        float sd = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sd, 90.0) * 0.9 * uSunStrength;
        col += uSunColor * pow(sd, 8.0) * 0.26 * uSunStrength;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(140, 28, 18), skyMat);
  scene.add(skyMesh);

  const fog = new THREE.FogExp2(0xd4e4ef, 0.009);
  scene.fog = fog;

  const hemiLight = new THREE.HemisphereLight(0xa7d0f5, 0x6b604f, 1.0);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff3d8, 2.65);
  sunLight.position.set(24, 28, 18);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 96;
  const sc = 22;
  sunLight.shadow.camera.left = -sc;
  sunLight.shadow.camera.right = sc;
  sunLight.shadow.camera.top = sc;
  sunLight.shadow.camera.bottom = -sc;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.03;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const rimLight = new THREE.DirectionalLight(0xeaf4ff, 0.5);
  rimLight.position.set(-18, 12, -20);
  scene.add(rimLight);

  // Soft layered painted clouds drifting across sky
  const cloudsGroup = new THREE.Group();
  const cloudMats: THREE.MeshLambertMaterial[] = [];
  const rng = mulberry32(4242);
  for (let i = 0; i < 16; i++) {
    const cg = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    cloudMats.push(mat);
    const puffs = 3 + Math.floor(rng() * 3);
    for (let p = 0; p < puffs; p++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(2.8 + rng() * 2.4, 12, 10), mat);
      m.position.set((p - puffs / 2) * 3.1, (rng() - 0.5) * 1.1, (rng() - 0.5) * 1.8);
      m.scale.set(1.4, 0.55 + rng() * 0.25, 0.85);
      cg.add(m);
    }
    const ang = (i / 16) * Math.PI * 2 + rng() * 0.25;
    const rad = 48 + rng() * 36;
    cg.position.set(Math.cos(ang) * rad, 22 + rng() * 14, Math.sin(ang) * rad);
    cg.userData.baseX = cg.position.x;
    cg.userData.baseZ = cg.position.z;
    cg.userData.speed = 0.35 + rng() * 0.4;
    cg.userData.phase = rng() * 100;
    cloudsGroup.add(cg);
  }
  scene.add(cloudsGroup);

  // Volumetric sunbeam cones (used warmly in sunrise, golden, morning, forest_trail)
  const sunbeams: THREE.Mesh[] = [];
  const beamGeo = new THREE.ConeGeometry(4.6, 26, 16, 1, true);
  for (let i = 0; i < 3; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffe4aa,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
      map: tex.softGlow,
    });
    const bm = new THREE.Mesh(beamGeo, mat);
    bm.position.set(-4 + i * 4.5, 9, -6 - i * 4);
    bm.rotation.set(0.32, 0.15 * i, -0.35);
    bm.visible = false;
    scene.add(bm);
    sunbeams.push(bm);
  }

  return {
    skyMesh,
    skyMat,
    sunLight,
    hemiLight,
    rimLight,
    cloudsGroup,
    cloudMats,
    sunbeams,
    fog,
    getPreset: (lightId: LightId) => LIGHT_PRESETS[lightId] || LIGHT_PRESETS.day,
    applyPreset(lightId, weather, t, flashBoost = 0) {
      const p = LIGHT_PRESETS[lightId] || LIGHT_PRESETS.day;
      skyMat.uniforms.uTop.value.setHex(p.skyTop);
      skyMat.uniforms.uMid.value.setHex(p.skyMid);
      skyMat.uniforms.uHorizon.value.setHex(p.skyHorizon);
      skyMat.uniforms.uSunDir.value.set(p.sunPos[0], p.sunPos[1], p.sunPos[2]).normalize();
      skyMat.uniforms.uSunColor.value.setHex(p.sunColor);
      skyMat.uniforms.uSunStrength.value = lightId === "storm" ? 0.12 : lightId === "snowy" ? 0.4 : 0.95;

      // Keep fog tasteful so foreground/midground stay super sharp (never whiteout wash!)
      let fogD = p.fogDensity;
      if (weather === "fog") fogD = Math.max(fogD, 0.022);
      else if (weather === "rain") fogD = Math.max(fogD, 0.017);
      else if (weather === "snow") fogD = Math.max(fogD, 0.016);
      fog.color.setHex(weather === "fog" ? 0xcad6df : p.fogColor);
      fog.density = fogD;

      sunLight.color.setHex(flashBoost > 0.01 ? 0xdbeeff : p.sunColor);
      sunLight.intensity = p.sunIntensity + flashBoost * 2.4;
      sunLight.position.set(p.sunPos[0], p.sunPos[1], p.sunPos[2]);

      hemiLight.color.setHex(p.hemiSky);
      hemiLight.groundColor.setHex(p.hemiGround);
      hemiLight.intensity = p.hemiIntensity + flashBoost * 0.55;

      rimLight.color.setHex(p.rimColor);
      rimLight.intensity = p.rimIntensity;

      for (const cm of cloudMats) {
        cm.color.setHex(p.cloudTint);
        cm.opacity = weather === "fog" ? 0.42 : lightId === "storm" ? 0.88 : 0.72;
      }

      for (let i = 0; i < sunbeams.length; i++) {
        const bm = sunbeams[i];
        const mat = bm.material as THREE.MeshBasicMaterial;
        const show = p.sunbeamOpacity > 0.05 && weather !== "rain" && weather !== "fog";
        bm.visible = show;
        mat.opacity = p.sunbeamOpacity * (0.78 + 0.22 * Math.sin(t * 0.65 + i * 1.9));
        mat.color.setHex(lightId === "sunrise" || lightId === "golden" ? 0xffd584 : 0xfff0cc);
      }
    },
    updateCloudsAndBeams(t) {
      for (const child of cloudsGroup.children) {
        const sp = child.userData.speed as number;
        const bx = child.userData.baseX as number;
        const ph = child.userData.phase as number;
        child.position.x = bx + Math.sin(t * 0.04 * sp + ph) * 14;
      }
    },
  };
}

// Animated glossy reflective water/puddle plane using bump ripples + fresnel specular sky reflection
export function createReflectiveWater(
  width: number,
  depth: number,
  tex: TextureLibrary,
  tintHex = 0x3b7ca1,
  opacity = 0.88
): { mesh: THREE.Mesh; update: (t: number, preset: LightPreset) => void } {
  const geo = new THREE.PlaneGeometry(width, depth, 24, 24);
  geo.rotateX(-Math.PI / 2);
  const bump = tex.waterBump.clone();
  bump.needsUpdate = true;
  bump.repeat.set(Math.max(1, Math.round(width / 5)), Math.max(1, Math.round(depth / 5)));

  const mat = new THREE.MeshPhysicalMaterial({
    color: tintHex,
    roughness: 0.11,
    metalness: 0.18,
    reflectivity: 0.95,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    bumpMap: bump,
    bumpScale: 0.045,
    transparent: opacity < 1,
    opacity,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;

  return {
    mesh,
    update(t, preset) {
      bump.offset.set(t * 0.045, t * 0.028);
      mat.color.setHex(preset.waterTint);
      mat.roughness = 0.09 + 0.03 * Math.sin(t * 0.7);
    },
  };
}
