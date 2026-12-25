import * as THREE from "three";
import { LightId, SegmentTiming, TimingsData, WorldId } from "./types";
import { createTextureLibrary, TextureLibrary } from "./textures";
import { createEnvironment, EnvRig } from "./environment";
import { createWorld, WorldHandle } from "./worlds";
import { CharacterRig } from "./characters";
import { FxSystem } from "./props_fx";
import { planShot, ShotPlan } from "./camera";
import { CaptionRenderer, CaptionRect } from "./captions";

const W = 1080;
const H = 1920;
const FONT = '"DejaVu Sans", "Liberation Sans", "Noto Sans", system-ui, sans-serif';
const SAFE_SIDE = Math.round(W * 0.1);
const SAFE_TOP = Math.round(H * 0.12);

// Cinematic 2D grade layered over the WebGL render: warm/cool split, glow bloom and soft vignette.
const GRADES: Record<LightId, { contrast: number; sat: number; bright: number; bloom: number; sunX: number; sunY: number; warm: string; cool: string; vig: number }> = {
  morning: { contrast: 1.08, sat: 1.2, bright: 1.03, bloom: 0.36, sunX: 0.3, sunY: 0.22, warm: "rgba(255,201,140,0.26)", cool: "rgba(18,46,92,0.18)", vig: 0.34 },
  day: { contrast: 1.08, sat: 1.18, bright: 1.02, bloom: 0.25, sunX: 0.32, sunY: 0.16, warm: "rgba(255,232,182,0.16)", cool: "rgba(18,52,104,0.16)", vig: 0.3 },
  golden: { contrast: 1.1, sat: 1.22, bright: 1.03, bloom: 0.4, sunX: 0.78, sunY: 0.44, warm: "rgba(255,160,78,0.27)", cool: "rgba(38,28,82,0.2)", vig: 0.36 },
  dusk: { contrast: 1.1, sat: 1.2, bright: 1.1, bloom: 0.46, sunX: 0.2, sunY: 0.52, warm: "rgba(255,152,112,0.28)", cool: "rgba(20,26,78,0.22)", vig: 0.38 },
  storm: { contrast: 1.08, sat: 1.12, bright: 1.17, bloom: 0.42, sunX: 0.5, sunY: 0.18, warm: "rgba(148,186,255,0.22)", cool: "rgba(8,16,42,0.26)", vig: 0.4 },
  snowy: { contrast: 1.07, sat: 1.1, bright: 1.05, bloom: 0.44, sunX: 0.5, sunY: 0.22, warm: "rgba(220,234,255,0.2)", cool: "rgba(30,50,88,0.18)", vig: 0.32 },
  sunrise: { contrast: 1.09, sat: 1.22, bright: 1.03, bloom: 0.46, sunX: 0.5, sunY: 0.56, warm: "rgba(255,180,96,0.28)", cool: "rgba(46,34,86,0.18)", vig: 0.34 },
};

interface SpeechState {
  active: boolean;
  speaker: string;
  amp: number;
}

export class StudioEngine {
  readonly outCanvas: HTMLCanvasElement;
  readonly outCtx: CanvasRenderingContext2D;
  readonly glCanvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly tex: TextureLibrary;
  readonly env: EnvRig;
  readonly worlds: Map<WorldId, WorldHandle> = new Map();
  readonly fx: FxSystem;
  readonly captions: CaptionRenderer;
  private readonly bloomCanvas: HTMLCanvasElement;
  private readonly bloomCtx: CanvasRenderingContext2D;
  private readonly bloomSmallCanvas: HTMLCanvasElement;
  private readonly bloomSmallCtx: CanvasRenderingContext2D;
  private heroRig!: CharacterRig;
  private partnerRig!: CharacterRig;
  private thirdRig!: CharacterRig;
  private timings: TimingsData | null = null;
  private activeWorldId: WorldId | null = null;
  private occluderList = new Map<WorldId, THREE.Object3D[]>();
  private hiddenOccluders = new Map<string, THREE.Object3D[]>();

  constructor(outCanvas: HTMLCanvasElement) {
    this.outCanvas = outCanvas;
    this.outCanvas.width = W;
    this.outCanvas.height = H;
    this.outCtx = outCanvas.getContext("2d")!;

    this.glCanvas = document.createElement("canvas");
    this.glCanvas.width = W;
    this.glCanvas.height = H;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.glCanvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    this.renderer.setSize(W, H, false);
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(44, W / H, 0.15, 220);

    this.tex = createTextureLibrary();
    this.env = createEnvironment(this.scene, this.tex);

    for (const id of ["bridge_town", "forest_trail", "cozy_room", "harbor_street"] as WorldId[]) {
      const wh = createWorld(id, this.tex);
      wh.root.visible = false;
      this.worlds.set(id, wh);
      this.scene.add(wh.root);
    }

    this.fx = new FxSystem();
    this.scene.add(this.fx.group);
    this.captions = new CaptionRenderer();

    this.bloomCanvas = document.createElement("canvas");
    this.bloomCanvas.width = 270;
    this.bloomCanvas.height = 480;
    this.bloomCtx = this.bloomCanvas.getContext("2d")!;
    this.bloomSmallCanvas = document.createElement("canvas");
    this.bloomSmallCanvas.width = 135;
    this.bloomSmallCanvas.height = 240;
    this.bloomSmallCtx = this.bloomSmallCanvas.getContext("2d")!;
  }

  init(timings: TimingsData) {
    this.timings = timings;
    this.captions.setWords(timings.words || []);
    this.hiddenOccluders.clear();

    if (this.heroRig) this.scene.remove(this.heroRig.group);
    if (this.partnerRig) this.scene.remove(this.partnerRig.group);
    if (this.thirdRig) this.scene.remove(this.thirdRig.group);

    this.heroRig = new CharacterRig(timings.cast.hero, this.tex, 0.0);
    this.partnerRig = new CharacterRig(timings.cast.partner, this.tex, 1.35);
    this.thirdRig = new CharacterRig(timings.cast.third, this.tex, 2.7);
    this.scene.add(this.heroRig.group, this.partnerRig.group, this.thirdRig.group);
  }

  private findSegment(t: number): { seg: SegmentTiming; u: number; prev: SegmentTiming | null } {
    const segs = this.timings!.segments;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if (t >= s.start && t <= s.end) {
        const u = Math.max(0, Math.min(1, (t - s.start) / Math.max(0.01, s.end - s.start)));
        return { seg: s, u, prev: i > 0 ? segs[i - 1] : null };
      }
      if (t < s.start) {
        return { seg: s, u: 0, prev: i > 0 ? segs[i - 1] : null };
      }
    }
    return { seg: segs[segs.length - 1], u: 1, prev: segs.length > 1 ? segs[segs.length - 2] : null };
  }

  renderFrame(frameIdx: number) {
    if (!this.timings) return;
    const fps = this.timings.fps || 30;
    const t = frameIdx / fps;
    const { seg, u, prev } = this.findSegment(t);
    this.renderSegment(seg, u, t, prev, true);
  }

  private speechAt(t: number, seg: SegmentTiming): SpeechState {
    const timings = this.timings;
    if (!timings) return { active: false, speaker: "narrator", amp: 0 };
    let active = false;
    let speaker = seg.speaker || "narrator";
    for (const w of timings.words || []) {
      if (t >= w.t0 - 0.02 && t <= w.t1 + 0.03) {
        active = true;
        if (w.speaker) speaker = w.speaker;
        break;
      }
    }
    if (!active && t <= seg.spoken_end && t >= seg.start - 0.02) {
      active = true;
      // Inside a mixed beat, hold the nearest word's speaker so narration gaps never inherit a side voice.
      let best = 1e9;
      speaker = "narrator";
      for (const w of timings.words || []) {
        if (w.seg !== seg.idx) continue;
        const d = t < w.t0 ? w.t0 - t : t - w.t1;
        if (d >= 0 && d < best) {
          best = d;
          if (w.speaker) speaker = w.speaker;
        }
      }
    }
    if (!active) return { active: false, speaker, amp: 0 };
    const fps = timings.fps || 30;
    let amp = 0;
    if (timings.amp && timings.amp.length) {
      const i = Math.max(0, Math.min(timings.amp.length - 1, Math.round(t * fps)));
      amp = timings.amp[i] || 0;
    } else {
      amp = 0.35 + 0.3 * Math.abs(Math.sin(t * 15.5));
    }
    return { active, speaker, amp: Math.max(0, Math.min(1, amp)) };
  }

  private projectPoint(p: THREE.Vector3): { x: number; y: number; z: number } {
    const v = p.clone().project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H, z: v.z };
  }

  private faceRects(plan: ShotPlan): CaptionRect[] {
    const rects: CaptionRect[] = [];
    const focal = (H * 0.5) / Math.tan((this.camera.fov * Math.PI) / 360);
    for (const a of [plan.hero, plan.partner, plan.third]) {
      if (!a.visible) continue;
      const head = new THREE.Vector3(a.x, a.y + 1.72, a.z);
      const s = this.projectPoint(head);
      if (s.z < -1 || s.z > 1) continue;
      const dist = Math.max(0.5, this.camera.position.distanceTo(head));
      const r = Math.max(38, (0.52 * focal) / dist);
      rects.push({ x: s.x - r, y: s.y - r, w: r * 2, h: r * 2 });
    }
    return rects;
  }

  private collectOccluders(worldId: WorldId): THREE.Object3D[] {
    let list = this.occluderList.get(worldId);
    if (list) return list;
    list = [];
    const world = this.worlds.get(worldId)!;
    world.root.traverse((o) => {
      if (o.userData && o.userData.isOccluder) list!.push(o);
    });
    this.occluderList.set(worldId, list);
    return list;
  }

  private sampleUs(seg: SegmentTiming): number[] {
    const subs = seg.sub_shots || [];
    if (!subs.length) return [0.02, 0.5, 0.98];
    const us: number[] = [];
    for (const sh of subs) us.push(sh.u0 + 0.01, (sh.u0 + sh.u1) * 0.5, sh.u1 - 0.01);
    return us;
  }

  // Raycast camera-to-subject at shot start/mid/end and hide any occluders crossing the lens.
  private resolveOccluders(seg: SegmentTiming, plan: ShotPlan, t: number): void {
    const key = `${seg.id}|${plan.shotIndex}`;
    if (this.hiddenOccluders.has(key)) return;
    const hidden = new Set<THREE.Object3D>();
    const occluders = this.collectOccluders(plan.world);
    const ray = new THREE.Raycaster();
    ray.camera = this.camera;
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3();
    for (const u of this.sampleUs(seg)) {
      const p = planShot(seg, Math.max(0, Math.min(1, u)), t);
      const actors: [number, number, number][] = [];
      for (const a of [p.hero, p.partner, p.third]) {
        if (!a.visible) continue;
        actors.push([a.x, a.y + 1.25, a.z], [a.x, a.y + 1.72, a.z]);
      }
      origin.set(p.camPos[0], p.camPos[1], p.camPos[2]);
      for (const target of actors) {
        dir.set(target[0] - origin.x, target[1] - origin.y, target[2] - origin.z);
        const dist = dir.length();
        if (dist < 0.6) continue;
        dir.normalize();
        ray.set(origin, dir);
        ray.near = 0.15;
        ray.far = dist - 0.35;
        const hits = ray.intersectObjects(occluders, true);
        for (const h of hits) {
          if ((h.object as THREE.Sprite).isSprite) continue;
          let o: THREE.Object3D | null = h.object;
          let rootHit: THREE.Object3D | null = null;
          while (o) {
            if (o.userData && o.userData.isOccluder) {
              rootHit = o;
              break;
            }
            o = o.parent;
          }
          if (rootHit) hidden.add(rootHit);
        }
      }
    }
    this.hiddenOccluders.set(key, Array.from(hidden));
  }

  // Compute framing/caption QA report without rendering (called from render shard 0).
  framingReport(): Record<string, unknown> {
    const timings = this.timings;
    if (!timings) return { error: "not initialized" };
    const violations: Record<string, unknown>[] = [];
    let shots = 0;
    const origFov = this.camera.fov;
    for (const seg of timings.segments) {
      const us = this.sampleUs(seg);
      for (const u of us) {
        const tt = seg.start + u * (seg.end - seg.start);
        const p = planShot(seg, u, tt);
        this.camera.fov = p.fov;
        this.camera.updateProjectionMatrix();
        this.camera.position.set(p.camPos[0], p.camPos[1], p.camPos[2]);
        this.camera.lookAt(p.lookAt[0], p.lookAt[1], p.lookAt[2]);
        this.camera.updateMatrixWorld();
        shots++;
        this.resolveOccluders(seg, p, tt);
        const actors: [string, { x: number; y: number; z: number; visible: boolean }][] = [
          ["hero", p.hero],
          ["partner", p.partner],
          ["third", p.third],
        ];
        const closeup = p.shotPreset === "emotional_closeup" || p.shotPreset === "macro_prop_insert" || p.shotPreset === "over_shoulder";
        for (const [name, a] of actors) {
          if (!a.visible) continue;
          const foot = this.projectPoint(new THREE.Vector3(a.x, a.y + 0.05, a.z));
          const head = this.projectPoint(new THREE.Vector3(a.x, a.y + 1.9, a.z));
          const crown = this.projectPoint(new THREE.Vector3(a.x, a.y + 2.15, a.z));
          // Skip actors fully outside the frame (e.g. partner in a solo closeup).
          if (head.z < -1 || head.z > 1 || head.x < -40 || head.x > W + 40) continue;
          if (crown.y < SAFE_TOP) {
            violations.push({ seg: seg.id, preset: p.shotPreset, u, kind: "top_safe_margin", detail: `${name} crown y=${Math.round(crown.y)} < ${SAFE_TOP}` });
          }
          // Subject head & feet must stay inside the 10% horizontal action-safe margin (centerline check for closeups).
          const minX = Math.min(head.x, closeup ? head.x : foot.x);
          const maxX = Math.max(head.x, closeup ? head.x : foot.x);
          if (minX < SAFE_SIDE || maxX > W - SAFE_SIDE) {
            violations.push({ seg: seg.id, preset: p.shotPreset, u, kind: "side_safe_margin", detail: `${name} x=${Math.round(minX)}..${Math.round(maxX)}` });
          }
          if (!closeup && foot.y > H - 40) {
            violations.push({ seg: seg.id, preset: p.shotPreset, u, kind: "bottom_clip", detail: `${name} foot y=${Math.round(foot.y)}` });
          }
        }
        const faces = this.faceRects(p);
        const cap = this.captions.layout(tt, W, H, faces);
        if (cap) {
          const cr = cap.rect;
          if (cr.x < 30 || cr.x + cr.w > W - 30) {
            violations.push({ seg: seg.id, preset: p.shotPreset, u, kind: "caption_side_margin", detail: `${Math.round(cr.x)}..${Math.round(cr.x + cr.w)}` });
          }
          for (const f of faces) {
            const ox = Math.max(0, Math.min(cr.x + cr.w, f.x + f.w) - Math.max(cr.x, f.x));
            const oy = Math.max(0, Math.min(cr.y + cr.h, f.y + f.h) - Math.max(cr.y, f.y));
            if (ox * oy > cr.w * cr.h * 0.12) {
              violations.push({ seg: seg.id, preset: p.shotPreset, u, kind: "caption_face_collision", detail: `overlap=${Math.round((ox * oy) / (cr.w * cr.h) * 100)}%` });
            }
          }
        }
      }
    }
    this.camera.fov = origFov;
    this.camera.updateProjectionMatrix();
    return {
      version: 1,
      width: W,
      height: H,
      safe: { side: SAFE_SIDE, top: SAFE_TOP, caption_band: [0.7, 0.76] },
      shots_checked: shots,
      occluders_resolved: this.hiddenOccluders.size,
      occluders_hidden: Array.from(this.hiddenOccluders.values()).reduce((n, a) => n + a.length, 0),
      violations,
    };
  }

  // Used by both renderFrame and quick world/pose preview stills
  renderSegment(seg: SegmentTiming, u: number, t: number, prev: SegmentTiming | null, drawCaptions: boolean) {
    const plan = planShot(seg, u, t);

    // Swap active 3D world cleanly
    if (this.activeWorldId !== plan.world) {
      this.worlds.forEach((w, id) => {
        w.root.visible = id === plan.world;
      });
      this.activeWorldId = plan.world;
    }
    const world = this.worlds.get(plan.world)!;

    // Subtle lightning flash on storm thunder lines
    const localT = Math.max(0, t - seg.start);
    const flash = seg.thunder && localT > 0.35 && localT < 0.72 ? Math.sin(((localT - 0.35) / 0.37) * Math.PI) : 0;
    const preset = this.env.getPreset(seg.light);
    this.env.applyPreset(seg.light, seg.weather, t, flash);
    // Keep sky & sunbeams tucked cleanly outside cozy room
    this.env.skyMesh.visible = !world.indoor;
    this.env.cloudsGroup.visible = !world.indoor;
    if (world.indoor) {
      this.env.fog.density = 0.008;
      this.env.fog.color.setHex(0x2d2420);
      this.env.sunbeams.forEach((b) => (b.visible = false));
    }

    // Camera choreography + subtle breathing & micro-shake
    const sx = plan.shake > 0 ? Math.sin(t * 37.3) * plan.shake : 0;
    const sy = plan.shake > 0 ? Math.cos(t * 41.7) * plan.shake * 0.7 : 0;
    this.camera.fov = plan.fov;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(plan.camPos[0] + sx, plan.camPos[1] + sy, plan.camPos[2]);
    this.camera.lookAt(plan.lookAt[0], plan.lookAt[1], plan.lookAt[2]);
    if (plan.roll) this.camera.rotateZ(plan.roll);
    this.camera.updateMatrixWorld();
    this.env.updateCloudsAndBeams(t, plan.lookAt[0], plan.lookAt[2], this.camera.position.x, this.camera.position.z);

    // Fit directional shadow camera tightly around shot focus for crisp shadows!
    this.env.sunLight.target.position.set(plan.lookAt[0], 0, plan.lookAt[2]);
    this.env.sunLight.position.set(
      plan.lookAt[0] + preset.sunPos[0] * 0.85,
      preset.sunPos[1],
      plan.lookAt[2] + preset.sunPos[2] * 0.85
    );

    world.update(t, seg.light, seg.weather, preset);

    // Hide occluders that cross the camera-to-subject line for this shot
    this.resolveOccluders(seg, plan, t);
    const hidden = this.hiddenOccluders.get(`${seg.id}|${plan.shotIndex}`) || [];
    const savedVis = hidden.map((o) => o.visible);
    hidden.forEach((o) => (o.visible = false));

    // Subtle character tint matching room/rain/storm/golden/sunrise atmosphere
    const rain = seg.weather === "rain" && !world.indoor;
    const charTint =
      world.indoor
        ? "#ffe6c4"
        : rain
        ? "#c8d8ea"
        : seg.light === "storm"
        ? "#b4c6de"
        : seg.light === "dusk"
        ? "#d9b4ba"
        : seg.light === "golden" || seg.light === "sunrise"
        ? "#ffe8c6"
        : "#ffffff";

    const speech = this.speechAt(t, seg);
    const heroAction = plan.hero.actionOverride || seg.hero_action || "idle";
    const partnerAction = plan.partner.actionOverride || seg.partner_action || "idle";
    const heroTalking = speech.active && (speech.speaker === "hero" || speech.speaker === "narrator");
    const partnerTalking = speech.active && speech.speaker === "partner";
    const thirdTalking = speech.active && speech.speaker === "third";

    this.heroRig.group.visible = plan.hero.visible;
    if (plan.hero.visible) {
      this.heroRig.group.position.set(plan.hero.x, plan.hero.y, plan.hero.z);
      this.heroRig.update(
        { action: heroAction, expr: seg.hero_expr, prop: seg.hero_prop, t, facing: plan.hero.facing, talking: heroTalking, mouthAmp: heroTalking ? speech.amp : 0, lightTint: charTint, rain },
        this.camera
      );
    }

    this.partnerRig.group.visible = plan.partner.visible;
    if (plan.partner.visible) {
      this.partnerRig.group.position.set(plan.partner.x, plan.partner.y, plan.partner.z);
      this.partnerRig.update(
        { action: partnerAction, expr: seg.partner_expr, prop: seg.partner_prop, t, facing: plan.partner.facing, talking: partnerTalking, mouthAmp: partnerTalking ? speech.amp : 0, lightTint: charTint, rain },
        this.camera
      );
    }

    this.thirdRig.group.visible = plan.third.visible;
    if (plan.third.visible) {
      this.thirdRig.group.position.set(plan.third.x, plan.third.y, plan.third.z);
      this.thirdRig.update(
        {
          action: plan.third.actionOverride || seg.third_action || (seg.actor === "third" ? seg.hero_action : "wave"),
          expr: seg.third_expr,
          prop: seg.third_prop ?? null,
          t,
          facing: plan.third.facing,
          talking: thirdTalking,
          mouthAmp: thirdTalking ? speech.amp : 0,
          lightTint: charTint,
          rain,
        },
        this.camera
      );
    }

    // FX particles centered on active scene focus; hard-disable outdoor weather/birds indoors
    const focus = new THREE.Vector3(plan.lookAt[0], 0, plan.lookAt[2]);
    const movingRun = heroAction === "run" || heroAction === "run_urgent" || partnerAction === "run" || partnerAction === "run_urgent";
    const movingWalk = heroAction === "walk" || heroAction === "walk_stairs" || partnerAction === "walk" || partnerAction === "walk_stairs";
    const moving = movingRun ? "run" : movingWalk ? "walk" : undefined;
    this.fx.update(
      t,
      focus,
      world.indoor ? "clear" : seg.weather,
      seg.light,
      world.indoor,
      plan.climaxGlow,
      moving ? this.heroRig.group.position : undefined,
      moving ? new THREE.Vector3(0, 0, -1) : undefined
    );

    const faceRects = this.faceRects(plan);

    // Project actor through camera to screen-space face rects before rendering overlays
    this.renderer.render(this.scene, this.camera);

    hidden.forEach((o, i) => (o.visible = savedVis[i]));

    // Composite onto output 1080x1920 2D canvas with cinematic grade + glow bloom
    const ctx = this.outCtx;
    const grade = GRADES[seg.light] || GRADES.day;
    ctx.save();
    ctx.filter = `contrast(${grade.contrast}) saturate(${grade.sat}) brightness(${grade.bright})`;
    ctx.drawImage(this.glCanvas, 0, 0, W, H);
    ctx.restore();

    // Dual-scale highlight bloom: threshold + blur at 1/4 res, then a softer 1/8 res halo screened on top.
    const bctx = this.bloomCtx;
    bctx.save();
    bctx.clearRect(0, 0, this.bloomCanvas.width, this.bloomCanvas.height);
    bctx.filter = "contrast(2.15) brightness(1.32) saturate(1.4) blur(4px)";
    bctx.drawImage(this.glCanvas, 0, 0, this.bloomCanvas.width, this.bloomCanvas.height);
    bctx.restore();
    const sctx = this.bloomSmallCtx;
    sctx.save();
    sctx.clearRect(0, 0, this.bloomSmallCanvas.width, this.bloomSmallCanvas.height);
    sctx.filter = "contrast(2.7) brightness(1.48) saturate(1.5) blur(6px)";
    sctx.drawImage(this.glCanvas, 0, 0, this.bloomSmallCanvas.width, this.bloomSmallCanvas.height);
    sctx.restore();
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = grade.bloom * 0.82;
    ctx.drawImage(this.bloomCanvas, 0, 0, W, H);
    ctx.globalAlpha = grade.bloom * 0.58;
    ctx.drawImage(this.bloomSmallCanvas, 0, 0, W, H);
    ctx.restore();

    // Warm sun wash + cool shadow wash for rich teal/orange storybook color
    ctx.save();
    ctx.globalCompositeOperation = "soft-light";
    const sunGrad = ctx.createRadialGradient(W * grade.sunX, H * grade.sunY, 40, W * grade.sunX, H * grade.sunY, H * 0.8);
    sunGrad.addColorStop(0, grade.warm);
    sunGrad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, W, H);
    const coolGrad = ctx.createLinearGradient(0, H * 0.45, 0, H);
    coolGrad.addColorStop(0, "rgba(0,0,0,0)");
    coolGrad.addColorStop(1, grade.cool);
    ctx.fillStyle = coolGrad;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    // Dynamic anime/storybook speed lines on running/urgent storm beats
    if (plan.speedLines) {
      ctx.save();
      ctx.strokeStyle = "rgba(255,255,255,0.22)";
      ctx.lineWidth = 4;
      for (let i = 0; i < 18; i++) {
        const ang = (i / 18) * Math.PI * 2 + Math.sin(t * 14 + i) * 0.08;
        const r0 = 360 + ((t * 900 + i * 73) % 140);
        ctx.beginPath();
        ctx.moveTo(W / 2 + Math.cos(ang) * r0, H * 0.44 + Math.sin(ang) * r0);
        ctx.lineTo(W / 2 + Math.cos(ang) * (r0 + 260), H * 0.44 + Math.sin(ang) * (r0 + 260));
        ctx.stroke();
      }
      ctx.restore();
    }

    // Cinematic vignette: a light always-on lens falloff, deepening on tense/storm/climax beats.
    const tense = seg.light === "storm" || seg.mood === "tense" || seg.mood === "climax" || seg.thunder;
    const vigA = grade.vig * (tense ? 0.62 : 0.2);
    const vg = ctx.createRadialGradient(W / 2, H * 0.47, W * 0.42, W / 2, H * 0.5, H * 0.72);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(0.74, `rgba(8,10,20,${(vigA * 0.45).toFixed(3)})`);
    vg.addColorStop(1, `rgba(6,8,18,${vigA.toFixed(3)})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);

    // Eased dip transitions at sub-shot cuts (within an otherwise continuous beat)
    const subs = seg.sub_shots || [];
    if (subs.length > 1) {
      let cur = subs[0];
      for (const sh of subs) if (u >= sh.u0 - 1e-6 && u <= sh.u1 + 1e-6) { cur = sh; break; }
      const lt = (u - cur.u0) * (seg.end - seg.start);
      if (cur.u0 > 0.001 && lt >= 0 && lt < 0.14) {
        ctx.fillStyle = `rgba(14,12,18,${(0.2 * (1 - lt / 0.14)).toFixed(3)})`;
        ctx.fillRect(0, 0, W, H);
      }
    }

    // Smooth gentle fade-in on world/light transitions (prevents harsh jarring pops)
    if (prev && (prev.world !== seg.world || prev.light !== seg.light) && localT < 0.24) {
      const a = (1 - localT / 0.24) * 0.32;
      ctx.fillStyle = `rgba(18,18,26,${a.toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }

    // Subtle title card in upper safe sky, fading out by 2.7 s
    if (t < 2.72 && this.timings) {
      const fade = t < 0.35 ? t / 0.35 : t > 2.12 ? Math.max(0, (2.72 - t) / 0.6) : 1;
      const kicker = (this.timings.kicker || "IN THIS TOWN").toUpperCase();
      const title = this.timings.title || "";
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, fade));
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 3;
      ctx.font = `800 25px ${FONT}`;
      ctx.fillStyle = "#ffd66b";
      ctx.fillText(kicker, W / 2, 276);
      ctx.font = `900 44px ${FONT}`;
      ctx.fillStyle = "#fffdf5";
      ctx.fillText(title, W / 2, 332);
      ctx.strokeStyle = "rgba(255,214,107,0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(W / 2 - 58, 362);
      ctx.lineTo(W / 2 + 58, 362);
      ctx.stroke();
      ctx.restore();
    }

    if (drawCaptions) {
      this.captions.draw(ctx, t, W, H, faceRects);
    }
  }
}
