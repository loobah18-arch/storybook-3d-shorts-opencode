export type WorldId = "bridge_town" | "forest_trail" | "cozy_room" | "harbor_street";

export type LightId =
  | "morning"
  | "day"
  | "golden"
  | "dusk"
  | "storm"
  | "snowy"
  | "sunrise";

export type WeatherId = "clear" | "rain" | "fog" | "snow" | "petals" | "leaves";

export type SceneId =
  | "bridge_wide"
  | "duo_bridge"
  | "hero_cu"
  | "partner_cu"
  | "town_window"
  | "partner_alone"
  | "swing_park"
  | "bridge_run"
  | "climax_moment"
  | "tower_balcony"
  | "river_view"
  | "town_square"
  | "sunrise_wide"
  | "forest_wide"
  | "forest_walk"
  | "forest_pond"
  | "forest_log"
  | "forest_cu"
  | "room_wide"
  | "hearth_side"
  | "table_tea"
  | "room_window"
  | "room_cu"
  | "harbor_wide"
  | "harbor_walk"
  | "pier_boat"
  | "lighthouse_view"
  | "harbor_cu";

export type ActorRole = "hero" | "partner" | "third";
export type WhoId = "duo" | "hero" | "partner" | "third" | "crowd" | "hero_third" | "partner_third";
export type GenderId = "male" | "female" | "neutral";
export type BuildId = "adult" | "stout" | "elder" | "kid";

export type HatId =
  | "hair"
  | "bun"
  | "braids"
  | "bob"
  | "cap"
  | "beret"
  | "knit_hat"
  | "hood"
  | "tophat"
  | "bonnet"
  | "flatcap";

export type OutfitId = "coat" | "sweater" | "dress" | "apron" | "cape" | "vest";

export type ActionId =
  | "idle"
  | "walk"
  | "run"
  | "run_urgent"
  | "wave"
  | "sit"
  | "sit_chair_or_bench"
  | "sit_swing"
  | "sit_wall_slump"
  | "lie_side_by_side"
  | "hug_embrace"
  | "hand_hold"
  | "lean_comfort_or_kiss"
  | "push_door_open"
  | "walk_stairs"
  | "handover"
  | "handover_prop"
  | "hold_up"
  | "shiver"
  | "cry_sit"
  | "cry_kneel_or_hunch"
  | "cheer"
  | "look_back"
  | "kneel"
  | "polish_prop"
  | "open_prop";

export type ExprId =
  | "neutral"
  | "stern"
  | "angry"
  | "smirk"
  | "grin"
  | "laugh"
  | "nervous"
  | "shock"
  | "relief"
  | "smile"
  | "smile_closed"
  | "sad"
  | "cry"
  | "crying_stream"
  | "soft_smile"
  | "shy"
  | "determined";

export type PropId =
  | "letter"
  | "umbrella"
  | "flower"
  | "teacup"
  | "bell"
  | "key"
  | "book"
  | "paper_boat"
  | "gift_box"
  | "lantern"
  | "broom"
  | "basket"
  | "bread"
  | "snowball"
  | "pinecone"
  | "blanket"
  | "spare_lamp";

export type MoodId = "warm" | "gentle" | "sad" | "joy" | "tense" | "climax" | "hope";

export type SfxId =
  | "lantern_chime"
  | "bell_toll"
  | "paper_boat"
  | "swing"
  | "heartbeat"
  | "shatter"
  | "birds"
  | "thunder"
  | "door_creak"
  | "door_knock"
  | "teacup_clink"
  | "hearth_crackle"
  | "waves"
  | "forest_leaves"
  | "footsteps_wood"
  | "footsteps_snow"
  | "footsteps_stone"
  | "whoosh"
  | "sparkle"
  | "wind_gust"
  | "thud"
  | "chime"
  | "rain";

export type ShotPresetId =
  | "establishing_wide"
  | "tracking_motion"
  | "macro_prop_insert"
  | "emotional_closeup"
  | "two_shot_height_contrast"
  | "over_shoulder"
  | "door_threshold_reveal"
  | "low_angle_sky"
  | "high_angle_sunrise_pullback";

export type SpeakerId = "narrator" | "hero" | "partner" | "third";

export interface SubShotTiming {
  index: number;
  preset: ShotPresetId;
  u0: number;
  u1: number;
  start: number;
  end: number;
}

export interface DiegeticState {
  kind: "lantern_lit" | "box_open" | "note_found" | "counter";
  value: number;
  label?: string;
}

export interface CharacterLook {
  name: string;
  gender: GenderId;
  build: BuildId;
  outfit: OutfitId;
  hat: HatId;
  skin: string;
  hair: string;
  coat: string;
  accent: string;
  pants: string;
  boots: string;
  cap?: string;
  scarf?: string;
  scarfTail?: boolean;
  buttons?: string;
  moustache?: string;
  glasses?: boolean;
  freckles?: boolean;
  blush?: string;
}

export interface CastMap {
  hero: CharacterLook;
  partner: CharacterLook;
  third: CharacterLook;
}

export interface WordTiming {
  w: string;
  t0: number;
  t1: number;
  seg: number;
  speaker?: SpeakerId;
  amp?: number;
}

export interface SegmentTiming {
  id: string;
  idx: number;
  act: number;
  beat?: number;
  world: WorldId;
  light: LightId;
  weather: WeatherId;
  scene: SceneId;
  who: WhoId;
  actor: ActorRole;
  hero_action: ActionId;
  partner_action: ActionId;
  third_action?: ActionId;
  hero_prop: PropId | null;
  partner_prop: PropId | null;
  third_prop?: PropId | null;
  hero_expr: ExprId;
  partner_expr: ExprId;
  third_expr: ExprId;
  mood: MoodId;
  rain: boolean;
  thunder: boolean;
  sfx: SfxId | null;
  text: string;
  speaker?: SpeakerId;
  shot_preset?: ShotPresetId;
  sub_shots?: SubShotTiming[];
  pause_after?: number;
  diegetic?: DiegeticState | null;
  start: number;
  spoken_end: number;
  end: number;
  a: number;
  b: number;
}

export interface TimingsData {
  id: string;
  schema_version?: number;
  title: string;
  kicker: string;
  premise: string;
  use_lanterns?: boolean;
  cast: CastMap;
  fps: number;
  duration: number;
  total_frames: number;
  segments: SegmentTiming[];
  words: WordTiming[];
  amp?: number[];
  shot_count?: number;
}

export function sceneDefaultWorld(scene: SceneId): WorldId {
  if (scene.startsWith("forest_")) return "forest_trail";
  if (scene.startsWith("room_") || scene === "hearth_side" || scene === "table_tea") return "cozy_room";
  if (scene.startsWith("harbor_") || scene === "pier_boat" || scene === "lighthouse_view") return "harbor_street";
  return "bridge_town";
}
