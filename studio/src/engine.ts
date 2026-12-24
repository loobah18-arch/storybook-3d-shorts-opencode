import * as THREE from "three";
import { LightId, SegmentTiming, TimingsData, WorldId } from "./types";
import { createTextureLibrary, TextureLibrary } from "./textures";
import { createEnvironment, EnvRig } from "./environment";
import { createWorld, WorldHandle } from "./worlds";
import { CharacterRig } from "./characters";
import { FxSystem } from "./props_fx";
import { planShot } from "./camera";
import { CaptionRenderer } from "./captions";

const W = 1080;
const H = 1920;

// Cinematic 2D grade layered over the WebGL render: warm/cool split, glow bloom and deep vignette.
const GRADES: Record<LightId, { contrast: number; sat: number; bright: number; bloom: number; sunX: number; sunY: number; warm: string; cool: string; vig: number }> = {
  morning: { contrast: 1.09, sat: 1.2, bright: 1.02, bloom: 0.38, sunX: 0.3, sunY: 0.22, warm: "rgba(255,201,140,0.26)", cool: "rgba(18,46,92,0.2)", vig: 0.4 },
  day: { contrast: 1.09, sat: 1.18, bright: 1.0, bloom: 0.26, sunX: 0.32, sunY: 0.16, warm: "rgba(255,232,182,0.16)", cool: "rgba(18,52,104,0.18)", vig: 0.34 },
  golden: { contrast: 1.12, sat: 1.24, bright: 1.0, bloom: 0.52, sunX: 0.78, sunY: 0.44, warm: "rgba(255,160,78,0.34)", cool: "rgba(38,28,82,0.24)", vig: 0.44 },
  dusk: { contrast: 1.14, sat: 1.18, bright: 0.98, bloom: 0.58, sunX: 0.2, sunY: 0.52, warm: "rgba(255,142,104,0.26)", cool: "rgba(20,26,78,0.32)", vig: 0.48 },
  storm: { contrast: 1.16, sat: 1.06, bright: 0.97, bloom: 0.5, sunX: 0.5, sunY: 0.18, warm: "rgba(140,180,255,0.18)", cool: "rgba(8,16,42,0.36)", vig: 0.52 },
  snowy: { contrast: 1.07, sat: 1.1, bright: 1.03, bloom: 0.46, sunX: 0.5, sunY: 0.22, warm: "rgba(220,234,255,0.2)", cool: "rgba(30,50,88,0.22)", vig: 0.36 },
  sunrise: { contrast: 1.1, sat: 1.24, bright: 1.01, bloom: 0.62, sunX: 0.5, sunY: 0.56, warm: "rgba(255,180,96,0.34)", cool: "rgba(46,34,86,0.2)", vig: 0.42 },
};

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
  private heroRig!: CharacterRig;
  private partnerRig!: CharacterRig;
  private thirdRig!: CharacterRig;
  private timings: TimingsData | null = null;
  private activeWorldId: WorldId | null = null;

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
  }

  init(timings: TimingsData) {
    this.timings = timings;
    this.captions.setWords(timings.words || []);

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
    this.env.updateCloudsAndBeams(t);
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

    // Fit directional shadow camera tightly around shot focus for crisp shadows!
    this.env.sunLight.target.position.set(plan.lookAt[0], 0, plan.lookAt[2]);
    this.env.sunLight.position.set(
      plan.lookAt[0] + preset.sunPos[0] * 0.85,
      preset.sunPos[1],
      plan.lookAt[2] + preset.sunPos[2] * 0.85
    );

    world.update(t, seg.light, seg.weather, preset);

    // Subtle character tint matching room/storm/golden/sunrise atmosphere
    const charTint =
      world.indoor
        ? "#ffe6c4"
        : seg.light === "storm"
        ? "#b4c6de"
        : seg.light === "dusk"
        ? "#d9b4ba"
        : seg.light === "golden" || seg.light === "sunrise"
        ? "#ffe8c6"
        : "#ffffff";

    const talking = t <= seg.spoken_end;
    const heroAction = plan.hero.actionOverride || seg.hero_action || "idle";
    const partnerAction = plan.partner.actionOverride || seg.partner_action || "idle";

    this.heroRig.group.visible = plan.hero.visible;
    if (plan.hero.visible) {
      this.heroRig.group.position.set(plan.hero.x, plan.hero.y, plan.hero.z);
      this.heroRig.update(
        { action: heroAction, expr: seg.hero_expr, prop: seg.hero_prop, t, facing: plan.hero.facing, talking, lightTint: charTint },
        this.camera
      );
    }

    this.partnerRig.group.visible = plan.partner.visible;
    if (plan.partner.visible) {
      this.partnerRig.group.position.set(plan.partner.x, plan.partner.y, plan.partner.z);
      this.partnerRig.update(
        { action: partnerAction, expr: seg.partner_expr, prop: seg.partner_prop, t, facing: plan.partner.facing, talking: false, lightTint: charTint },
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
          talking: false,
          lightTint: charTint,
        },
        this.camera
      );
    }

    // FX particles centered on active scene focus
    const focus = new THREE.Vector3(plan.lookAt[0], 0, plan.lookAt[2]);
    const moving = heroAction === "run" || partnerAction === "run" ? "run" : heroAction === "walk" || partnerAction === "walk" ? "walk" : undefined;
    this.fx.update(
      t,
      focus,
      seg.weather,
      seg.light,
      world.indoor,
      plan.climaxGlow,
      moving ? this.heroRig.group.position : undefined,
      moving ? new THREE.Vector3(0, 0, -1) : undefined
    );

    this.renderer.render(this.scene, this.camera);

    // Composite onto output 1080x1920 2D canvas with cinematic grade + glow bloom
    const ctx = this.outCtx;
    const grade = GRADES[seg.light] || GRADES.day;
    ctx.save();
    ctx.filter = `contrast(${grade.contrast}) saturate(${grade.sat}) brightness(${grade.bright})`;
    ctx.drawImage(this.glCanvas, 0, 0, W, H);
    ctx.restore();

    // Cheap highlight bloom: threshold dark tones down, blur a small copy, screen it back over
    const bctx = this.bloomCtx;
    bctx.save();
    bctx.clearRect(0, 0, this.bloomCanvas.width, this.bloomCanvas.height);
    bctx.filter = "contrast(2.2) brightness(1.28) saturate(1.4) blur(5px)";
    bctx.drawImage(this.glCanvas, 0, 0, this.bloomCanvas.width, this.bloomCanvas.height);
    bctx.restore();
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = grade.bloom;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.bloomCanvas, 0, 0, W, H);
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

    // Deep cinematic vignette framing the vertical image
    const vg = ctx.createRadialGradient(W / 2, H * 0.46, W * 0.3, W / 2, H * 0.5, H * 0.64);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(0.72, `rgba(8,10,20,${(grade.vig * 0.45).toFixed(3)})`);
    vg.addColorStop(1, `rgba(6,8,18,${grade.vig.toFixed(3)})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);

    // Smooth gentle fade-in on world/light transitions (prevents harsh jarring pops)
    if (prev && (prev.world !== seg.world || prev.light !== seg.light) && localT < 0.24) {
      const a = (1 - localT / 0.24) * 0.38;
      ctx.fillStyle = `rgba(18,18,26,${a.toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }

    // Opening title badge (first 2.8 seconds, crisp & small near upper sky)
    if (t < 2.8 && this.timings) {
      const fade = t < 0.4 ? t / 0.4 : t > 2.2 ? (2.8 - t) / 0.6 : 1;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, fade));
      ctx.textAlign = "center";
      ctx.font = '800 32px "DejaVu Sans", sans-serif';
      ctx.lineWidth = 8;
      ctx.strokeStyle = "#161214";
      ctx.strokeText(this.timings.kicker || "IN THIS TOWN", W / 2, 168);
      ctx.fillStyle = "#ffd66b";
      ctx.fillText(this.timings.kicker || "IN THIS TOWN", W / 2, 168);

      ctx.font = '900 56px "DejaVu Sans", sans-serif';
      ctx.lineWidth = 12;
      ctx.strokeText(this.timings.title, W / 2, 232);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(this.timings.title, W / 2, 232);
      ctx.restore();
    }

    if (drawCaptions) {
      this.captions.draw(ctx, t, W, H);
    }
  }
}
