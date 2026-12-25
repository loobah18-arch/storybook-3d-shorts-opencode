import * as THREE from "three";
import { LightId, WeatherId } from "./types";
import { TextureLibrary, mulberry32 } from "./textures";

// Warm interior lamp/window colour (~2400 K) contrasting cool rain exteriors.
export const WARM_2400K = 0xffb066;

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
  cloudMats: THREE.SpriteMaterial[];
  sunbeams: THREE.Mesh[];
  fog: THREE.FogExp2;
  applyPreset: (lightId: LightId, weather: WeatherId, t: number, flashBoost?: number) => void;
  updateCloudsAndBeams: (t: number, focusX: number, focusZ: number, camX: number, camZ: number) => void;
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
  const sc = 18;
  sunLight.shadow.camera.left = -sc;
  sunLight.shadow.camera.right = sc;
  sunLight.shadow.camera.top = sc;
  sunLight.shadow.camera.bottom = -sc;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.025;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const rimLight = new THREE.DirectionalLight(0xeaf4ff, 0.5);
  rimLight.position.set(-18, 12, -20);
  scene.add(rimLight);

  // Soft FBM-textured cloud sprite layers drifting across sky (no overlapping oval spheres).
  const cloudsGroup = new THREE.Group();
  const cloudMats: THREE.SpriteMaterial[] = [];
  const rng = mulberry32(4242);
  for (let i = 0; i < 22; i++) {
    const mat = new THREE.SpriteMaterial({
      map: tex.cloudTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      fog: false,
    });
    cloudMats.push(mat);
    const sp = new THREE.Sprite(mat);
    const ang = (i / 22) * Math.PI * 2 + rng() * 0.32;
    const rad = 62 + rng() * 38;
    const w = 34 + rng() * 26;
    sp.position.set(Math.cos(ang) * rad, 18 + rng() * 24, Math.sin(ang) * rad);
    sp.scale.set(w, w * (0.34 + rng() * 0.12), 1);
    sp.userData.baseX = sp.position.x;
    sp.userData.speed = 0.25 + rng() * 0.4;
    sp.userData.phase = rng() * 100;
    cloudsGroup.add(sp);
  }
  scene.add(cloudsGroup);

  // Soft volumetric light shafts: animated noise-strand shader cards placed behind the subject.
  const sunbeams: THREE.Mesh[] = [];
  const beamGeo = new THREE.PlaneGeometry(7.4, 26);
  const beamGroup = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: tex.beamTex },
        uColor: { value: new THREE.Color(0xffe4aa) },
        uOpacity: { value: 0.2 },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float mask = texture2D(uMap, vec2(vUv.x, 1.0 - vUv.y)).a;
          float strand = 0.72 + 0.28 * sin(vUv.x * 26.0 + uTime * 0.55) * sin(vUv.x * 11.0 - uTime * 0.37 + 1.7);
          float fall = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.82, 1.0, vUv.y));
          float a = mask * strand * fall * uOpacity;
          gl_FragColor = vec4(uColor, clamp(a, 0.0, 1.0));
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const bm = new THREE.Mesh(beamGeo, mat);
    bm.visible = false;
    bm.frustumCulled = false;
    beamGroup.add(bm);
    sunbeams.push(bm);
  }
  scene.add(beamGroup);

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
      const rainy = weather === "rain";
      skyMat.uniforms.uTop.value.setHex(p.skyTop);
      skyMat.uniforms.uMid.value.setHex(p.skyMid);
      skyMat.uniforms.uHorizon.value.setHex(p.skyHorizon);
      skyMat.uniforms.uSunDir.value.set(p.sunPos[0], p.sunPos[1], p.sunPos[2]).normalize();
      skyMat.uniforms.uSunColor.value.setHex(p.sunColor);
      // Overcast rain light: sun disc off, soft sky fill carries the scene.
      skyMat.uniforms.uSunStrength.value = rainy ? 0.05 : lightId === "storm" ? 0.12 : lightId === "snowy" ? 0.4 : 0.95;

      // Keep fog tasteful so foreground/midground stay super sharp (never whiteout wash!)
      let fogD = p.fogDensity;
      if (weather === "fog") fogD = Math.max(fogD, 0.022);
      else if (weather === "rain") fogD = Math.max(fogD, 0.017);
      else if (weather === "snow") fogD = Math.max(fogD, 0.016);
      fog.color.setHex(weather === "fog" ? 0xcad6df : p.fogColor);
      fog.density = fogD;

      sunLight.color.setHex(flashBoost > 0.01 ? 0xdbeeff : rainy ? 0xcfe0f2 : p.sunColor);
      sunLight.intensity = (rainy ? p.sunIntensity * 0.08 : p.sunIntensity) + flashBoost * 2.8;
      sunLight.position.set(p.sunPos[0], p.sunPos[1], p.sunPos[2]);

      hemiLight.color.setHex(p.hemiSky);
      hemiLight.groundColor.setHex(p.hemiGround);
      hemiLight.intensity = p.hemiIntensity * (rainy ? 1.22 : 1.0) + flashBoost * 0.55;

      rimLight.color.setHex(p.rimColor);
      rimLight.intensity = p.rimIntensity * (rainy ? 0.55 : 1.0);

      for (const cm of cloudMats) {
        cm.color.setHex(p.cloudTint);
        cm.opacity = weather === "fog" ? 0.34 : lightId === "storm" ? 0.9 : lightId === "dusk" ? 0.62 : 0.78;
      }

      for (let i = 0; i < sunbeams.length; i++) {
        const bm = sunbeams[i];
        const mat = bm.material as THREE.ShaderMaterial;
        const show = p.sunbeamOpacity > 0.05 && weather !== "rain" && weather !== "fog";
        bm.visible = show;
        mat.uniforms.uOpacity.value =
          Math.min(0.42, p.sunbeamOpacity * 1.7) * (0.78 + 0.22 * Math.sin(t * 0.65 + i * 1.7));
        mat.uniforms.uColor.value.setHex(lightId === "sunrise" || lightId === "golden" ? 0xffb566 : 0xffe8c0);
        mat.uniforms.uTime.value = t + i * 1.3;
      }
    },
    updateCloudsAndBeams(t, focusX, focusZ, camX, camZ) {
      for (const child of cloudsGroup.children) {
        const sp = child.userData.speed as number;
        const bx = child.userData.baseX as number;
        const ph = child.userData.phase as number;
        child.position.x = bx + Math.sin(t * 0.04 * sp + ph) * 14;
      }
      // Fan the shafts out behind the shot focus (relative to camera) so they backlight the subject.
      let dx = focusX - camX, dz = focusZ - camZ;
      const len = Math.hypot(dx, dz);
      if (len < 0.01) {
        dx = 0;
        dz = -1;
      } else {
        dx /= len;
        dz /= len;
      }
      const px = -dz, pz = dx;
      for (let i = 0; i < sunbeams.length; i++) {
        const bm = sunbeams[i];
        const lateral = (i - (sunbeams.length - 1) / 2) * 3.8 + ((i % 2) - 0.5) * 1.2;
        const back = 8.5 + (i % 2) * 3.5;
        bm.position.set(focusX + dx * back + px * lateral, 9.8 + (i % 2) * 1.6, focusZ + dz * back + pz * lateral);
        bm.lookAt(camX, bm.position.y - 2.5, camZ);
        bm.rotateZ((i % 2 === 0 ? 1 : -1) * 0.32);
        bm.rotateX(0.16);
      }
    },
  };
}

// Custom animated water shader: layered wave normals, Fresnel sky reflection, sun glints and fog.
export function createReflectiveWater(
  width: number,
  depth: number,
  _tex: TextureLibrary,
  tintHex = 0x3b7ca1,
  opacity = 0.88
): { mesh: THREE.Mesh; update: (t: number, preset: LightPreset) => void } {
  const seg = width > 20 || depth > 20 ? 36 : 24;
  const geo = new THREE.PlaneGeometry(width, depth, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const chop = Math.min(1, Math.max(0.25, Math.min(width, depth) / 10));

  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uChop: { value: chop },
        uColor: { value: new THREE.Color(tintHex) },
        uHorizon: { value: new THREE.Color(0x86bce8) },
        uMid: { value: new THREE.Color(0x3b7ac4) },
        uSunColor: { value: new THREE.Color(0xfff3d8) },
        uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.4).normalize() },
        uOpacity: { value: opacity },
      },
    ]),
    vertexShader: `
      uniform float uTime;
      uniform float uChop;
      varying vec3 vWorldPos;
      #include <fog_pars_vertex>
      void main() {
        vec3 p = position;
        float wave = sin(p.x * 0.55 + uTime * 0.8) * 0.045
                   + sin(p.z * 0.38 - uTime * 1.05) * 0.05
                   + sin((p.x + p.z) * 0.24 + uTime * 0.6) * 0.04;
        p.y += wave * uChop;
        vec4 worldPos = modelMatrix * vec4(p, 1.0);
        vWorldPos = worldPos.xyz;
        vec4 mvPosition = viewMatrix * worldPos;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform vec3 uHorizon;
      uniform vec3 uMid;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uOpacity;
      varying vec3 vWorldPos;
      #include <fog_pars_fragment>
      float waveHeight(vec2 p, float t) {
        return sin(p.x * 0.58 + t * 0.9) * 0.5
             + sin(p.y * 0.41 - t * 1.1 + 1.3) * 0.38
             + sin((p.x + p.y) * 0.27 + t * 0.65) * 0.26
             + sin((p.x - p.y) * 1.15 + t * 1.8) * 0.10
             + sin(p.x * 2.3 - t * 2.4) * 0.045;
      }
      void main() {
        vec2 p = vWorldPos.xz;
        float e = 0.18;
        float h0 = waveHeight(p, uTime);
        float hx = waveHeight(p + vec2(e, 0.0), uTime);
        float hz = waveHeight(p + vec2(0.0, e), uTime);
        vec3 n = normalize(vec3((h0 - hx) * 0.55, 1.0, (h0 - hz) * 0.55));
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fres = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);
        vec3 refl = reflect(-viewDir, n);
        vec3 sunDir = normalize(uSunDir);
        vec3 skyRefl = mix(uHorizon, uMid, clamp(refl.y * 1.3, 0.0, 1.0));
        float sunAmt = pow(max(dot(refl, sunDir), 0.0), 110.0);
        float glint = pow(max(dot(refl, sunDir), 0.0), 520.0) * 2.4;
        vec3 col = mix(uColor * 0.52, mix(uColor, skyRefl, 0.72), clamp(fres * 0.9 + 0.18, 0.0, 1.0));
        col += uSunColor * (sunAmt * 0.75 + glint);
        gl_FragColor = vec4(col, uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
    transparent: opacity < 1,
    fog: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;

  return {
    mesh,
    update(t, preset) {
      mat.uniforms.uTime.value = t;
      mat.uniforms.uColor.value.setHex(preset.waterTint);
      mat.uniforms.uHorizon.value.setHex(preset.skyHorizon);
      mat.uniforms.uMid.value.setHex(preset.skyMid);
      mat.uniforms.uSunColor.value.setHex(preset.sunColor);
      mat.uniforms.uSunDir.value.set(preset.sunPos[0], preset.sunPos[1], preset.sunPos[2]).normalize();
    },
  };
}

// Organic low-ground puddle: wet-stone sky reflection, stretched warm light reflections and rain ripples.
export function createPuddle(
  width: number,
  depth: number,
  seed: number
): { mesh: THREE.Mesh; update: (t: number, preset: LightPreset, wet?: number) => void } {
  const geo = new THREE.PlaneGeometry(width, depth, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uWet: { value: 1 },
      uSeed: { value: seed },
      uSky: { value: new THREE.Color(0x86bce8) },
      uDeep: { value: new THREE.Color(0x223344) },
      uWarm: { value: new THREE.Color(WARM_2400K) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uWet;
      uniform float uSeed;
      uniform vec3 uSky;
      uniform vec3 uDeep;
      uniform vec3 uWarm;
      varying vec2 vUv;
      float hash21(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      void main() {
        vec2 q = (vUv - 0.5) * 2.0;
        // height < 0.1 ? water : stone — irregular low-ground waterline.
        float wob = sin(q.x * 5.0 + uSeed) * 0.06 + sin(q.y * 6.0 + uSeed * 1.7) * 0.06
                  + sin((q.x + q.y) * 9.0 + uSeed * 2.3) * 0.035;
        float mask = smoothstep(0.98, 0.84, length(q * vec2(0.92, 1.0)) + wob);
        if (mask < 0.01) discard;

        float fres = 0.32 + 0.36 * smoothstep(0.0, 1.0, vUv.y);
        vec3 col = mix(uDeep, uSky, fres);

        // Stretched reflections: warm window/lamp columns smeared along the wet surface.
        float tx1 = (q.x + 0.30 + sin(q.y * 3.0 + uSeed) * 0.04) / 0.17;
        float tx2 = (q.x - 0.34 + sin(q.y * 2.4 + uSeed) * 0.04) / 0.12;
        float sx1 = exp(-tx1 * tx1);
        float sx2 = exp(-tx2 * tx2);
        float sy = 0.55 + 0.45 * sin(q.y * 17.0 + uTime * 2.2 + uSeed);
        float stretch = (sx1 * 0.75 + sx2 * 0.55) * smoothstep(-0.95, 0.85, q.y) * (0.72 + 0.28 * sy);
        col += uWarm * stretch * 0.8 * uWet;

        // Ripples: ring = sin(d - t) * fade, three cycling drops.
        float ring = 0.0;
        for (int i = 0; i < 3; i++) {
          float fi = float(i);
          float cyc = fract(uTime * 0.55 + hash21(vec2(uSeed, fi * 7.3)));
          vec2 c = (vec2(hash21(vec2(fi + 1.7, uSeed)), hash21(vec2(fi + 4.1, uSeed + 3.0))) - 0.5) * 1.15;
          float d = length(q - c);
          float rad = cyc * 0.55;
          float band = 1.0 - smoothstep(0.0, 0.07, abs(d - rad));
          float wave = max(0.0, sin((d - rad) * 42.0 - uTime * 4.0)) * band;
          ring += wave * (1.0 - cyc) * (1.0 - smoothstep(0.6, 0.95, d));
        }
        col += vec3(0.82, 0.92, 1.0) * ring * 0.85 * uWet;

        gl_FragColor = vec4(col, mask * (0.55 + 0.4 * uWet));
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 1;

  return {
    mesh,
    update(t, preset, wet = 1) {
      mat.uniforms.uTime.value = t;
      mat.uniforms.uWet.value = wet;
      mat.uniforms.uSky.value.setHex(preset.skyMid).lerp(new THREE.Color(preset.skyHorizon), 0.35);
      mat.uniforms.uDeep.value.setHex(preset.waterTint).multiplyScalar(0.45);
    },
  };
}

// Stretched wet-street reflections: long smeared warm lamp/window columns blurred along the ground.
export function createWetSheen(
  width: number,
  depth: number,
  lamps: [number, number, number][]
): { mesh: THREE.Mesh; update: (t: number, preset: LightPreset, wet?: number) => void } {
  const geo = new THREE.PlaneGeometry(width, depth, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const lampVecs = lamps.slice(0, 4).map(([x, z, s]) => new THREE.Vector3(x, z, s));
  while (lampVecs.length < 4) lampVecs.push(new THREE.Vector3(0, 0, 0));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uWet: { value: 1 },
      uSize: { value: new THREE.Vector2(width, depth) },
      uWarm: { value: new THREE.Color(WARM_2400K) },
      uCool: { value: new THREE.Color(0x86bce8) },
      uLamps: { value: lampVecs },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uWet;
      uniform vec2 uSize;
      uniform vec3 uWarm;
      uniform vec3 uCool;
      uniform vec3 uLamps[4];
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * uSize - uSize * 0.5;
        vec3 col = vec3(0.0);
        for (int i = 0; i < 4; i++) {
          vec2 d = p - uLamps[i].xy;
          float reach = smoothstep(-0.9, 0.25, d.y) * exp(-max(d.y, 0.0) * 0.17) * (1.0 - smoothstep(9.0, 17.0, d.y));
          // blur.y = 14 * roughness: wider, softer blur further down the stretched tail.
          float wid = 0.24 + max(d.y, 0.0) * 0.085;
          float band = exp(-(d.x * d.x) / (wid * wid));
          float breakup = 0.62 + 0.38 * sin(p.y * 16.0 + d.x * 8.0 + uTime * 1.7) * sin(p.x * 7.0 - uTime * 1.1 + float(i));
          col += uWarm * uLamps[i].z * band * reach * max(0.0, breakup);
        }
        float sheen = 0.05 + 0.04 * sin(p.x * 2.7 + p.y * 1.9 + uTime * 0.7);
        col += uCool * max(0.0, sheen);
        gl_FragColor = vec4(col * uWet, 1.0);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 1;

  return {
    mesh,
    update(t, preset, wet = 1) {
      mat.uniforms.uTime.value = t;
      mat.uniforms.uWet.value = wet;
      mat.uniforms.uCool.value.setHex(preset.skyMid).multiplyScalar(0.55);
    },
  };
}

// Fogged glass: condensation inside vs cold outside, hand-wiped heart and running droplet trails.
export function createFoggedWindow(
  width: number,
  height: number,
  seed: number,
  heart = false
): { mesh: THREE.Mesh; update: (t: number, wet: number) => void } {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uWet: { value: 0 },
      uSeed: { value: seed },
      uHeart: { value: heart ? 1 : 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uWet;
      uniform float uSeed;
      uniform float uHeart;
      varying vec2 vUv;
      float hash21(vec2 p) {
        return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5453);
      }
      void main() {
        vec2 uv = vUv;
        // Condensation fog: denser toward the cold window frame.
        float n = sin(uv.x * 17.0 + uSeed) * sin(uv.y * 13.0 + uSeed * 2.1) * 0.25 + 0.5;
        n += (sin(uv.y * 39.0 + uv.x * 7.0 + uSeed) * 0.5 + 0.5) * 0.2;
        float edge = min(min(uv.x, 1.0 - uv.x) * 3.2, min(uv.y, 1.0 - uv.y) * 3.2);
        float fog = (0.40 + 0.34 * n + 0.24 * (1.0 - smoothstep(0.0, 0.75, edge))) * uWet;

        // Hand-wiped heart traced in the fog.
        vec2 hq = (uv - vec2(0.5, 0.55)) * vec2(2.55, 2.2);
        hq.y = -hq.y + 0.12;
        float ha = hq.x * hq.x + hq.y * hq.y - 0.62;
        float h = ha * ha * ha - hq.x * hq.x * hq.y * hq.y * hq.y;
        float heart = (1.0 - smoothstep(-0.06, 0.10 + 0.03 * sin(uv.x * 70.0), h)) * uHeart;
        fog *= 1.0 - heart * 0.92;

        // Droplet trails eat the fog as drops run down the glass.
        float trailClear = 0.0;
        float headGlint = 0.0;
        for (int i = 0; i < 6; i++) {
          float fi = float(i);
          float bx = 0.12 + 0.76 * hash21(vec2(fi + 3.1, uSeed));
          float speed = 0.055 + 0.07 * hash21(vec2(fi + 9.4, uSeed + 1.0));
          float ph = hash21(vec2(fi + 5.7, uSeed + 2.0));
          float headY = 1.04 - fract(uTime * speed + ph) * 1.08;
          float wob = sin(uv.y * 14.0 + fi * 2.1 + uSeed) * 0.025 + sin(uv.y * 31.0 + fi) * 0.008;
          float tx = bx + wob;
          float lineW = 0.014 + 0.010 * hash21(vec2(fi + 1.9, uSeed));
          float channel = 1.0 - smoothstep(lineW * 0.6, lineW * 1.5, abs(uv.x - tx));
          float above = smoothstep(headY - 0.015, headY + 0.025, uv.y);
          float dry = exp(-max(uv.y - headY, 0.0) * 2.6);
          trailClear += channel * above * dry * 0.45;
          float hd = length(vec2((uv.x - tx) / (lineW * 1.9), (uv.y - headY) / 0.034));
          headGlint += (1.0 - smoothstep(0.15, 1.0, hd)) * uWet;
        }
        fog *= 1.0 - clamp(trailClear, 0.0, 0.86);

        float alpha = fog * 0.82 + clamp(headGlint, 0.0, 1.0) * 0.75;
        if (alpha < 0.01) discard;
        vec3 col = mix(vec3(0.80, 0.88, 0.94), vec3(1.0, 0.88, 0.70), 0.28 + 0.2 * n);
        col = mix(col, vec3(1.0, 0.97, 0.9), clamp(headGlint, 0.0, 1.0));
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.94));
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);

  return {
    mesh,
    update(t, wet) {
      mat.uniforms.uTime.value = t;
      mat.uniforms.uWet.value = wet;
      mesh.visible = wet > 0.02;
    },
  };
}
