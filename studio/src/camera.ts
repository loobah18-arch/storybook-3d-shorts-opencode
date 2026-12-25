import { ActionId, ActorRole, SceneId, SegmentTiming, ShotPresetId, WhoId, WorldId, sceneDefaultWorld } from "./types";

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
  shotPreset: ShotPresetId;
  shotIndex: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function ease(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}


const SHOT_PRESETS: ShotPresetId[] = [
  "establishing_wide",
  "tracking_motion",
  "macro_prop_insert",
  "emotional_closeup",
  "two_shot_height_contrast",
  "over_shoulder",
  "door_threshold_reveal",
  "low_angle_sky",
  "high_angle_sunrise_pullback",
];

const WALKISH: ActionId[] = ["walk", "walk_stairs", "run", "run_urgent"];

function autoPreset(seg: SegmentTiming): ShotPresetId {
  if (seg.shot_preset && SHOT_PRESETS.includes(seg.shot_preset)) return seg.shot_preset;
  if (seg.idx === 0) return "establishing_wide";
  if (seg.light === "sunrise") return "high_angle_sunrise_pullback";
  if (seg.hero_action === "push_door_open" || seg.partner_action === "push_door_open") return "door_threshold_reveal";
  if (WALKISH.includes(seg.hero_action) || WALKISH.includes(seg.partner_action)) return "tracking_motion";
  if (seg.scene.endsWith("_cu") || seg.scene === "partner_alone" || seg.scene === "town_window") return "emotional_closeup";
  if (seg.hero_prop || seg.partner_prop || seg.third_prop) {
    const propActs: ActionId[] = ["hold_up", "handover", "handover_prop", "polish_prop", "open_prop", "cry_sit", "cry_kneel_or_hunch"];
    if (propActs.includes(seg.hero_action) || propActs.includes(seg.partner_action) || seg.mood === "climax") return "macro_prop_insert";
  }
  if (seg.scene === "lighthouse_view" || seg.scene === "river_view" || seg.scene === "tower_balcony") return "low_angle_sky";
  if (seg.who === "duo" || seg.who === "crowd" || seg.who === "hero_third" || seg.who === "partner_third") return "two_shot_height_contrast";
  return "establishing_wide";
}

function activeShot(seg: SegmentTiming, u: number): { preset: ShotPresetId; v: number; index: number } {
  const subs = seg.sub_shots || [];
  if (subs.length) {
    let hit = subs[subs.length - 1];
    for (const sh of subs) {
      if (u >= sh.u0 && u <= sh.u1) {
        hit = sh;
        break;
      }
    }
    const span = Math.max(0.0001, hit.u1 - hit.u0);
    return { preset: hit.preset, v: Math.max(0, Math.min(1, (u - hit.u0) / span)), index: hit.index };
  }
  return { preset: autoPreset(seg), v: u, index: 0 };
}

function lerpVec(a: [number, number, number], b: [number, number, number], k: number): [number, number, number] {
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

export function planShot(seg: SegmentTiming, u: number, t: number): ShotPlan {
  const shot = activeShot(seg, u);
  const preset = shot.preset;
  const v = shot.v;
  const e = ease(v);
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
    case "swing_park": {
      camPos = [lerp(-2.7, -2.2, e) + brX, 1.88 + brY, lerp(24.6, 23.4, e)];
      lookAt = [-4.75, 1.34, 17.35];
      const seatRole: ActorRole = actor === "partner" ? "partner" : "hero";
      const seat = { visible: true, x: -5.2, y: 0.5, z: 17.5, facing: 1 as const, actionOverride: "sit_swing" as ActionId };
      const stand = { visible: true, x: -3.45, y: 0, z: 18.0, facing: -1 as const, actionOverride: "idle" as ActionId };
      hero = seatRole === "hero" ? seat : stand;
      partner = seatRole === "partner" ? seat : stand;
      third = { ...hide };
      fov = 44;
      break;
    }
    case "bridge_run": {
      const rz = lerp(8.2, -3.2, v);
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
      camPos = [brX, lerp(3.0, 4.8, e), lerp(10.4, 14.6, e)];
      lookAt = [0, 2.15, -9.0];
      hero = { visible: true, x: -0.78, y: 0, z: 3.2, facing: 1 };
      partner = { visible: true, x: 0.78, y: 0, z: 3.2, facing: -1 };
      third = want.has("third") ? { visible: true, x: 2.25, y: 0, z: 2.9, facing: -1 } : { ...hide };
      climaxGlow = true;
      fov = 49;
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
      const fz = lerp(7.2, -1.6, v);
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
      camPos = [brX * 0.5, 1.72 + brY * 0.5, lerp(2.0, 1.2, e)];
      lookAt = [0, 1.5, -2.9];
      hideAll();
      place(actor, { visible: true, x: -0.42, y: 0, z: -2.55, facing: 1 });
      fov = 42;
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
      lookAt = [1.5, seg.light === "sunrise" ? 2.25 : 1.6, -5.0];
      hero = { visible: true, x: -0.7, y: 0, z: 2.2, facing: 1 };
      partner = { visible: true, x: 1.0, y: 0, z: 1.9, facing: -1 };
      fov = 50;
      break;
    case "harbor_walk": {
      const hz = lerp(7.5, -1.5, v);
      const step = Math.sin(t * 6.4);
      camPos = [1.5 + step * 0.04, 1.85 + brY + Math.abs(Math.cos(t * 6.4)) * 0.04, hz + 5.6];
      lookAt = [-0.2, 1.35, hz];
      hero = { visible: true, x: -0.8, y: 0, z: hz, facing: 1, actionOverride: "walk" };
      partner = { visible: true, x: 0.7, y: 0, z: hz - 0.5, facing: -1, actionOverride: "walk" };
      roll = Math.sin(t * 3.0 + 1) * 0.018;
      break;
    }
    case "pier_boat":
      camPos = [lerp(4.6, 5.1, e) + brX, 1.86 + brY, lerp(3.15, 2.45, e)];
      lookAt = [7.35, 1.12, -4.1];
      hero = { visible: true, x: 6.25, y: 0, z: -4.15, facing: 1 };
      partner = { visible: true, x: 7.75, y: 0, z: -4.35, facing: -1 };
      fov = 46;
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

  // Contact-pose paired spacing: keep hand-hold / hug / lean frames physically touching.
  const pairActions: ActionId[] = ["hand_hold", "hug_embrace", "lean_comfort_or_kiss"];
  if (hero.visible && partner.visible && (pairActions.includes(seg.hero_action) || pairActions.includes(seg.partner_action))) {
    hero.x = -0.42;
    partner.x = 0.42;
    partner.z = hero.z + 0.04;
    if (seg.hero_action === "hug_embrace" || seg.partner_action === "hug_embrace") {
      hero.x = -0.34;
      partner.x = 0.34;
    }
  }
  if (seg.hero_action === "lie_side_by_side" || seg.partner_action === "lie_side_by_side") {
    if (hero.visible) { hero.y = Math.max(hero.y, 0.22); hero.facing = 1; }
    if (partner.visible) { partner.y = Math.max(partner.y, 0.22); partner.facing = 1; }
  }

  // Explicit shot grammar: transform base blocking into one of the 9 camera presets.
  const rolePos = (role: ActorRole): StageActor => (role === "hero" ? hero : role === "partner" ? partner : third);
  const targetRole: ActorRole = rolePos(actor).visible ? actor : hero.visible ? "hero" : partner.visible ? "partner" : actor;
  const target = rolePos(targetRole);
  const visRoles = (["hero", "partner", "third"] as ActorRole[]).filter((r) => rolePos(r).visible);
  const midX = visRoles.length ? visRoles.reduce((s, r) => s + rolePos(r).x, 0) / visRoles.length : target.x;
  const midZ = visRoles.length ? visRoles.reduce((s, r) => s + rolePos(r).z, 0) / visRoles.length : target.z;
  const maxActorZ = visRoles.length ? Math.max(...visRoles.map((r) => rolePos(r).z)) : target.z;
  const hasProp = (targetRole === "hero" ? seg.hero_prop : targetRole === "partner" ? seg.partner_prop : seg.third_prop) != null;

  const ty = target.y;
  const midY = visRoles.length ? visRoles.reduce((s2, r) => s2 + rolePos(r).y, 0) / visRoles.length : ty;
  if (preset === "establishing_wide") {
    camPos = lerpVec(lookAt, camPos, 1.45);
    camPos[1] = Math.max(camPos[1], ty + 2.35);
    fov = Math.min(60, fov + 8);
  } else if (preset === "tracking_motion") {
    const duoMove = visRoles.length > 1;
    const cx = duoMove ? midX + 0.4 : target.x + 0.9;
    camPos = [cx, midY + 1.44 + (seg.hero_action === "run" || seg.hero_action === "run_urgent" ? 0.08 : 0), (duoMove ? midZ : target.z) + 7.0];
    lookAt = [duoMove ? midX : target.x, midY + 1.24, duoMove ? midZ : target.z];
    fov = 48;
    roll = roll || Math.sin(t * 2.4) * 0.015;
  } else if (preset === "emotional_closeup") {
    camPos = [target.x + 0.22, ty + 1.66, target.z + 3.65];
    lookAt = [target.x, ty + 1.46, target.z];
    fov = 34;
  } else if (preset === "macro_prop_insert") {
    if (hasProp) {
      camPos = [target.x + 0.1 * target.facing, ty + 1.36, target.z + 4.45];
      lookAt = [target.x + 0.14 * target.facing, ty + 1.26, target.z];
      fov = 36;
    } else {
      camPos = [target.x + 0.22, ty + 1.66, target.z + 3.65];
      lookAt = [target.x, ty + 1.46, target.z];
      fov = 34;
    }
  } else if (preset === "two_shot_height_contrast") {
    camPos = [midX + lerp(-0.3, 0.3, e), midY + 1.64, midZ + 8.6];
    lookAt = [midX, midY + 1.34, midZ];
    fov = 42;
  } else if (preset === "over_shoulder") {
    const fgRole = visRoles.find((r) => r !== targetRole) || targetRole;
    const fg = rolePos(fgRole);
    if (visRoles.length > 1) {
      camPos = [midX + (fg.x <= target.x ? -0.35 : 0.35), midY + 1.7, maxActorZ + 7.4];
      lookAt = [midX, midY + 1.4, midZ];
      fov = 44;
    } else {
      camPos = [target.x + 0.22, ty + 1.66, target.z + 3.65];
      lookAt = [target.x, ty + 1.46, target.z];
      fov = 34;
    }
  } else if (preset === "door_threshold_reveal") {
    camPos = [midX + 0.35, midY + 1.35, midZ + lerp(8.2, 7.0, e)];
    lookAt = [midX, midY + 1.42, midZ];
    fov = 46;
  } else if (preset === "low_angle_sky") {
    camPos = [midX, midY + 0.78, midZ + 9.5];
    lookAt = [midX, midY + 2.35, midZ - 1.5];
    fov = 46;
  } else if (preset === "high_angle_sunrise_pullback") {
    // Keep the lens centered on the blocking midpoint so duo beats stay inside the side margins.
    camPos = [midX + lerp(-0.25, 0.15, e), midY + lerp(3.9, 5.3, e), midZ + lerp(6.9, 9.7, e)];
    lookAt = [midX, midY + 1.75, midZ - 4.0];
    fov = 48;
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
  // Solo closeups frame only the acting character (others would sit off the safe margin).
  if (preset === "emotional_closeup" || preset === "macro_prop_insert") {
    if (targetRole !== "hero") hero.visible = false;
    if (targetRole !== "partner") partner.visible = false;
    if (targetRole !== "third") third.visible = false;
  }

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
    shotPreset: preset,
    shotIndex: shot.index,
  };
}
