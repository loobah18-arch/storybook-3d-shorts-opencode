import { ActionId, ActorRole, SceneId, SegmentTiming, WhoId, WorldId, sceneDefaultWorld } from "./types";

export interface StageActor {
  visible: boolean;
  x: number;
  y: number;
  z: number;
  facing: 1 | -1;
  actionOverride?: ActionId;
}

export interface ShotPlan {
  world: WorldId;
  camPos: [number, number, number];
  lookAt: [number, number, number];
  fov: number;
  hero: StageActor;
  partner: StageActor;
  third: StageActor;
  shake: number;
  roll: number;
  speedLines: boolean;
  climaxGlow: boolean;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function ease(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

export function planShot(seg: SegmentTiming, u: number, t: number): ShotPlan {
  const e = ease(u);
  const scene: SceneId = seg.scene;
  const world: WorldId = seg.world || sceneDefaultWorld(scene);
  const actor: ActorRole = seg.actor || "hero";
  const who: WhoId = seg.who || "duo";
  const whoRoles: Record<WhoId, ActorRole[]> = {
    duo: ["hero", "partner"],
    hero: ["hero"],
    partner: ["partner"],
    third: ["third"],
    crowd: ["hero", "partner", "third"],
    hero_third: ["hero", "third"],
    partner_third: ["partner", "third"],
  };
  const want = new Set<ActorRole>(whoRoles[who] || ["hero", "partner"]);
  want.add(actor);

  // Subtle natural camera breathing
  const brX = Math.sin(t * 0.9) * 0.08;
  const brY = Math.cos(t * 0.72) * 0.06;

  // Base hidden positions
  const hide: StageActor = { visible: false, x: 0, y: 0, z: 0, facing: 1 };
  let hero: StageActor = { visible: true, x: -0.95, y: 0, z: 2.0, facing: 1 };
  let partner: StageActor = { visible: true, x: 0.95, y: 0, z: 1.85, facing: -1 };
  let third: StageActor = { ...hide };
  const hideAll = () => {
    hero = { ...hide };
    partner = { ...hide };
    third = { ...hide };
  };
  const place = (role: ActorRole, spec: StageActor) => {
    if (role === "hero") hero = spec;
    else if (role === "partner") partner = spec;
    else third = spec;
  };
  let camPos: [number, number, number] = [brX, 2.35 + brY, 9.2];
  let lookAt: [number, number, number] = [0, 1.35, 0];
  let fov = 44;
  let shake = 0;
  let roll = 0;
  let speedLines = false;
  let climaxGlow = seg.mood === "climax" || seg.light === "sunrise";

  if (seg.thunder) shake += 0.14 * Math.abs(Math.sin(t * 19));

  switch (scene) {
    // -------- WORLD 1: BRIDGE TOWN --------
    case "bridge_wide":
      camPos = [lerp(-1.8, 1.2, e) + brX, lerp(3.4, 2.6, e) + brY, lerp(12.2, 9.6, e)];
      lookAt = [0, 1.7, -2.5];
      hero = { visible: true, x: -0.9, y: 0, z: 1.5, facing: 1 };
      partner = { visible: true, x: 1.1, y: 0, z: 1.2, facing: -1 };
      fov = 48;
      break;
    case "duo_bridge":
      camPos = [lerp(-0.9, 0.7, e) + brX, 1.9 + brY, lerp(6.8, 5.7, e)];
      lookAt = [0, 1.32, 1.5];
      hero = { visible: true, x: -0.88, y: 0, z: 1.8, facing: 1 };
      partner = { visible: true, x: 0.92, y: 0, z: 1.65, facing: -1 };
      break;
    case "hero_cu":
      camPos = [-0.55 + brX * 0.5, 1.72 + brY * 0.5, lerp(4.6, 3.8, e)];
      lookAt = [-0.7, 1.48, 1.6];
      hideAll();
      place(actor, { visible: true, x: -0.7, y: 0, z: 1.6, facing: 1 });
      fov = 38;
      break;
    case "partner_cu":
      camPos = [0.55 + brX * 0.5, 1.72 + brY * 0.5, lerp(4.6, 3.8, e)];
      lookAt = [0.7, 1.48, 1.6];
      hideAll();
      place(actor, { visible: true, x: 0.7, y: 0, z: 1.6, facing: -1 });
      fov = 38;
      break;
    case "town_window":
      camPos = [lerp(-9.0, -9.8, e), 2.0 + brY, lerp(-12.8, -14.2, e)];
      lookAt = [-9.5, 1.5, -18.0];
      hideAll();
      place(actor, { visible: true, x: -9.5, y: 0, z: -17.3, facing: 1 });
      break;
    case "partner_alone":
      camPos = [lerp(2.2, 1.3, e), 1.45 + brY, lerp(5.4, 4.3, e)];
      lookAt = [0.25, 0.92, 1.9];
      hideAll();
      place(actor, { visible: true, x: 0.3, y: 0, z: 1.9, facing: -1 });
      fov = 40;
      break;
    case "swing_park":
      camPos = [lerp(-1.2, -2.1, e), 1.9 + brY, lerp(23.2, 22.0, e)];
      lookAt = [-5.2, 1.5, 17.5];
      hero = { visible: true, x: -3.6, y: 0, z: 18.2, facing: -1 };
      partner = { visible: true, x: -5.2, y: 0.42, z: 17.5 + Math.sin(t * 2.2) * 0.55, facing: 1 };
      fov = 46;
      break;
    case "bridge_run": {
      const rz = lerp(8.2, -3.2, u);
      const step = Math.sin(t * 10.5);
      camPos = [lerp(1.1, -0.5, e) + step * 0.05, 1.42 + Math.abs(step) * 0.12, rz + 4.4];
      lookAt = [0, 1.3, rz];
      hero = { visible: true, x: 0, y: 0, z: rz, facing: 1, actionOverride: "run" };
      partner = { visible: true, x: 0.85, y: 0, z: rz - 0.9, facing: -1, actionOverride: "run" };
      third = { ...hide };
      shake += 0.09;
      roll = -0.055 + step * 0.012;
      speedLines = true;
      break;
    }
    case "climax_moment":
      camPos = [lerp(-1.4, 1.4, e), lerp(1.55, 2.05, e), lerp(5.3, 4.7, e)];
      lookAt = [0, 1.38, 1.0];
      hero = { visible: true, x: -0.78, y: 0, z: 1.1, facing: 1 };
      partner = { visible: true, x: 0.78, y: 0, z: 1.1, facing: -1 };
      climaxGlow = true;
      roll = Math.sin(t * 0.8) * 0.03;
      break;
    case "tower_balcony":
      camPos = [lerp(-1.6, 1.2, e), 8.2 + brY, lerp(-8.8, -9.8, e)];
      lookAt = [0, 7.6, -13.9];
      hideAll();
      place(actor, { visible: true, x: 0, y: 7.25, z: -13.8, facing: 1 });
      break;
    case "river_view":
      camPos = [lerp(-8.6, -7.4, e) + brX, lerp(1.8, 1.4, e) + brY, 4.2];
      lookAt = [0, 0.7, 0.2];
      hero = { visible: true, x: -1.5, y: 0, z: 1.2, facing: 1 };
      partner = { visible: true, x: 1.0, y: 0, z: 1.4, facing: -1 };
      fov = 50;
      break;
    case "town_square":
      camPos = [lerp(-3.5, 2.5, e), 3.1 + brY, 26.5];
      lookAt = [0.2, 1.8, 16.5];
      hero = { visible: true, x: -1.1, y: 0, z: 19.2, facing: 1 };
      partner = { visible: true, x: 1.1, y: 0, z: 19.0, facing: -1 };
      third = { visible: true, x: 4.1, y: 0, z: 18.6, facing: -1 };
      fov = 50;
      break;
    case "sunrise_wide":
      camPos = [brX, lerp(2.2, 4.2, e), lerp(9.2, 13.8, e)];
      lookAt = [0, 2.2, -16];
      hero = { visible: true, x: -0.78, y: 0, z: 0.4, facing: 1 };
      partner = { visible: true, x: 0.78, y: 0, z: 0.4, facing: -1 };
      third = { visible: true, x: -2.4, y: 0, z: 15.8, facing: 1 };
      climaxGlow = true;
      fov = 50;
      break;

    // -------- WORLD 2: FOREST TRAIL --------
    case "forest_wide":
      camPos = [lerp(-1.4, 1.6, e), 2.5 + brY, lerp(11.5, 8.8, e)];
      lookAt = [0.6, 1.5, -3.0];
      hero = { visible: true, x: -0.7, y: 0, z: 2.4, facing: 1 };
      partner = { visible: true, x: 1.0, y: 0, z: 1.7, facing: -1 };
      fov = 50;
      break;
    case "forest_walk": {
      const fz = lerp(7.2, -1.6, u);
      const fx = Math.sin(fz * 0.14) * 1.9;
      const step = Math.sin(t * 6.4);
      camPos = [fx + 1.4 + step * 0.04, 1.9 + brY + Math.abs(Math.cos(t * 6.4)) * 0.04, fz + 5.8];
      lookAt = [fx, 1.35, fz];
      hero = { visible: true, x: fx - 0.6, y: 0, z: fz, facing: 1, actionOverride: "walk" };
      partner = { visible: true, x: fx + 0.7, y: 0, z: fz - 0.4, facing: -1, actionOverride: "walk" };
      roll = Math.sin(t * 3.2) * 0.018;
      break;
    }
    case "forest_pond":
      camPos = [lerp(-0.5, 1.4, e), 2.0 + brY, lerp(4.8, 3.6, e)];
      lookAt = [4.6, 0.9, -2.5];
      hero = { visible: true, x: 1.7, y: 0, z: -0.9, facing: 1 };
      partner = { visible: true, x: 2.9, y: 0, z: -1.8, facing: -1 };
      fov = 48;
      break;
    case "forest_log":
      camPos = [lerp(-0.4, -0.9, e), 1.5 + brY, lerp(6.2, 5.2, e)];
      lookAt = [-2.2, 1.05, 1.2];
      hero = { visible: true, x: -2.8, y: 0.12, z: 1.2, facing: 1 };
      partner = { visible: true, x: -1.65, y: 0.12, z: 1.15, facing: -1 };
      break;
    case "forest_cu":
      camPos = [brX * 0.5, 1.65 + brY * 0.5, lerp(5.0, 4.1, e)];
      lookAt = [0, 1.42, 1.4];
      hideAll();
      place(actor, { visible: true, x: 0, y: 0, z: 1.4, facing: 1 });
      fov = 39;
      break;

    // -------- WORLD 3: COZY ROOM --------
    case "room_wide":
      camPos = [lerp(-0.9, 1.1, e), 2.35 + brY, 4.7];
      lookAt = [-0.2, 1.45, -1.8];
      hero = { visible: true, x: -0.9, y: 0, z: -0.8, facing: 1 };
      partner = { visible: true, x: 0.95, y: 0, z: -1.1, facing: -1 };
      fov = 52;
      break;
    case "hearth_side":
      camPos = [lerp(-0.6, -1.3, e), 1.7 + brY, lerp(3.4, 2.7, e)];
      lookAt = [-3.6, 1.2, -0.4];
      hero = { visible: true, x: -2.6, y: 0, z: 0.4, facing: -1 };
      partner = { visible: true, x: -2.1, y: 0, z: -1.5, facing: -1 };
      break;
    case "table_tea":
      camPos = [lerp(-0.4, 0.2, e), 1.85 + brY, lerp(3.4, 2.6, e)];
      lookAt = [2.1, 1.15, -1.65];
      hero = { visible: true, x: 1.0, y: 0, z: -1.5, facing: 1 };
      partner = { visible: true, x: 3.1, y: 0, z: -1.4, facing: -1 };
      break;
    case "room_window":
      camPos = [brX * 0.5, 1.85 + brY * 0.5, lerp(2.2, 0.6, e)];
      lookAt = [0, 2.25, -4.8];
      hideAll();
      place(actor, { visible: true, x: 0, y: 0, z: -2.6, facing: 1 });
      break;
    case "room_cu":
      camPos = [brX * 0.5, 1.65 + brY * 0.5, lerp(2.8, 2.1, e)];
      lookAt = [0, 1.4, -0.9];
      hideAll();
      place(actor, { visible: true, x: 0, y: 0, z: -0.9, facing: 1 });
      fov = 40;
      break;

    // -------- WORLD 4: HARBOR STREET --------
    case "harbor_wide":
      camPos = [lerp(1.5, 0.2, e), lerp(2.8, 2.2, e), lerp(12.2, 9.2, e)];
      lookAt = [1.5, 1.6, -5.0];
      hero = { visible: true, x: -0.7, y: 0, z: 2.2, facing: 1 };
      partner = { visible: true, x: 1.0, y: 0, z: 1.9, facing: -1 };
      fov = 50;
      break;
    case "harbor_walk": {
      const hz = lerp(7.5, -1.5, u);
      const step = Math.sin(t * 6.4);
      camPos = [1.5 + step * 0.04, 1.85 + brY + Math.abs(Math.cos(t * 6.4)) * 0.04, hz + 5.6];
      lookAt = [-0.2, 1.35, hz];
      hero = { visible: true, x: -0.8, y: 0, z: hz, facing: 1, actionOverride: "walk" };
      partner = { visible: true, x: 0.7, y: 0, z: hz - 0.5, facing: -1, actionOverride: "walk" };
      roll = Math.sin(t * 3.0 + 1) * 0.018;
      break;
    }
    case "pier_boat":
      camPos = [lerp(1.8, 0.6, e), 1.9 + brY, lerp(2.8, 1.6, e)];
      lookAt = [6.8, 1.1, -4.0];
      hero = { visible: true, x: 5.4, y: 0, z: -3.7, facing: 1 };
      partner = { visible: true, x: 6.9, y: 0, z: -4.2, facing: -1 };
      fov = 48;
      break;
    case "lighthouse_view":
      camPos = [lerp(-1.2, 1.0, e), 2.5 + brY, 8.8];
      lookAt = [11.5, 4.2, -16.0];
      hideAll();
      if (want.has("hero")) hero = { visible: true, x: 0.2, y: 0, z: 2.1, facing: 1 };
      if (want.has("partner")) partner = { visible: true, x: 1.1, y: 0, z: 2.0, facing: -1 };
      if (want.has("third")) third = { visible: true, x: want.has("hero") ? 1.1 : 0.2, y: 0, z: 2.05, facing: 1 };
      fov = 50;
      break;
    case "harbor_cu":
      camPos = [0.2 + brX * 0.5, 1.68 + brY * 0.5, lerp(5.1, 4.2, e)];
      lookAt = [0, 1.44, 1.6];
      hideAll();
      place(actor, { visible: true, x: 0, y: 0, z: 1.6, facing: 1 });
      fov = 39;
      break;
  }

  // Place any requested actor the scene layout left hidden, next to the acting character
  const ensureVisible = (role: ActorRole) => {
    if (!want.has(role)) return;
    const cur = role === "hero" ? hero : role === "partner" ? partner : third;
    if (cur.visible) return;
    const refRole: ActorRole = actor !== role ? actor : role === "hero" ? "partner" : "hero";
    const ref = refRole === "hero" ? hero : refRole === "partner" ? partner : third;
    const base = ref.visible ? ref : { x: lookAt[0], y: 0, z: lookAt[2], facing: 1 as const };
    const dx = role === "hero" ? -0.9 : role === "partner" ? 0.9 : 1.2;
    place(role, { visible: true, x: base.x + dx, y: base.y, z: base.z, facing: role === "partner" ? -1 : 1 });
  };
  ensureVisible("hero");
  ensureVisible("partner");
  ensureVisible("third");

  // Only the characters the narration actually puts in this beat are rendered
  hero.visible = want.has("hero");
  partner.visible = want.has("partner");
  third.visible = want.has("third");

  return {
    world,
    camPos,
    lookAt,
    fov,
    hero,
    partner,
    third,
    shake,
    roll,
    speedLines,
    climaxGlow,
  };
}
