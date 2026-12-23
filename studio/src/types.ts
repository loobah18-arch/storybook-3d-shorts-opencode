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
  | "wave"
  | "sit"
  | "kneel"
  | "handover"
  | "hold_up"
  | "shiver"
  | "cry_sit"
  | "cheer"
  | "look_back";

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
  | "snowball";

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
  | "teacup_clink"
  | "hearth_crackle"
  | "waves"
  | "forest_leaves"
  | "footsteps_wood"
  | "footsteps_snow"
  | "footsteps_stone"
  | "whoosh"
  | "sparkle";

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
}

export interface SegmentTiming {
  id: string;
  idx: number;
  act: number;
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
  start: number;
  spoken_end: number;
  end: number;
  a: number;
  b: number;
}

export interface TimingsData {
  id: string;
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
}

export function sceneDefaultWorld(scene: SceneId): WorldId {
  if (scene.startsWith("forest_")) return "forest_trail";
  if (scene.startsWith("room_") || scene === "hearth_side" || scene === "table_tea") return "cozy_room";
  if (scene.startsWith("harbor_") || scene === "pier_boat" || scene === "lighthouse_view") return "harbor_street";
  return "bridge_town";
}
