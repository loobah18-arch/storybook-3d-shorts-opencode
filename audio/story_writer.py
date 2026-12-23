#!/usr/bin/env python3
"""
2-Step First-Person Emotional Story Writer + Visual Shot Director
for Lantern Story Studio (loobah18-arch/lantern-story-studio).

Supports 4 reusable 3D worlds:
  - bridge_town   (European chain bridge, town square, window, park swing, river, balcony)
  - forest_trail  (Winding dirt trail, broadleaf oaks & pines, pond, log seat, footbridge)
  - cozy_room     (Wood floor, woven rug, fireplace hearth, tea table, live-weather window)
  - harbor_street (Wet cobble waterfront, pier, bobbing rowboat, bay, lighthouse, snowy pines)

Automation guarantees:
  - Fresh cast gender/outfits/colors every run (strict gender guard — zero wrong hats/moustaches).
  - Line-by-line visual consistency guard (narration matches world, scene, weather, prop, action & mood).
  - ZERO fallback stories: retries Groq up to 6 times across live models; if all 6 fail,
    exits non-zero cleanly so the day is skipped and nothing broken is rendered or uploaded.
"""
import argparse
import datetime
import json
import os
import random
import re
import time
import urllib.error
import urllib.request
from pathlib import Path

VALID_WORLDS = ("bridge_town", "forest_trail", "cozy_room", "harbor_street")
VALID_LIGHTS = ("morning", "day", "golden", "dusk", "storm", "snowy", "sunrise")
VALID_WEATHERS = ("clear", "rain", "fog", "snow", "petals", "leaves")
VALID_SCENES = (
    "bridge_wide", "duo_bridge", "hero_cu", "partner_cu", "town_window",
    "partner_alone", "swing_park", "bridge_run", "climax_moment", "tower_balcony",
    "river_view", "town_square", "sunrise_wide",
    "forest_wide", "forest_walk", "forest_pond", "forest_log", "forest_cu",
    "room_wide", "hearth_side", "table_tea", "room_window", "room_cu",
    "harbor_wide", "harbor_walk", "pier_boat", "lighthouse_view", "harbor_cu",
)
VALID_WHO = ("duo", "hero", "partner", "third", "crowd")
VALID_ACTORS = ("hero", "partner", "third")
VALID_ACTIONS = (
    "idle", "walk", "run", "wave", "sit", "kneel",
    "handover", "hold_up", "shiver", "cry_sit", "cheer", "look_back",
)
VALID_EXPRS = (
    "neutral", "stern", "angry", "smirk", "grin", "laugh", "nervous", "shock",
    "relief", "smile", "smile_closed", "sad", "cry", "soft_smile", "shy", "determined",
)
VALID_PROPS = (
    None, "letter", "umbrella", "flower", "teacup", "bell", "key", "book",
    "paper_boat", "gift_box", "lantern", "broom", "basket", "bread", "snowball",
)
VALID_MOODS = ("warm", "gentle", "sad", "joy", "tense", "climax", "hope")
VALID_SFX = (
    None, "lantern_chime", "bell_toll", "paper_boat", "swing", "heartbeat",
    "shatter", "birds", "thunder", "door_creak", "teacup_clink", "hearth_crackle",
    "waves", "forest_leaves", "footsteps_wood", "footsteps_snow", "footsteps_stone",
    "whoosh", "sparkle",
)

FEMALE_HATS = ("hair", "bun", "braids", "bob", "beret", "knit_hat", "bonnet")
MALE_HATS = ("hair", "cap", "flatcap", "knit_hat", "beret", "tophat")
FEMALE_OUTFITS = ("dress", "coat", "sweater", "apron", "cape")
MALE_OUTFITS = ("coat", "sweater", "vest", "cape")

FEMALE_NAMES = {
    "lily", "anna", "clara", "rose", "grace", "emma", "hannah", "eva", "lucy",
    "sophie", "sofia", "chloe", "mia", "zoe", "ellie", "ruby", "ivy", "iris",
    "fiona", "hazel", "june", "mary", "sarah", "kate", "jane", "elena", "mara",
    "naomi", "leah", "rachel", "violet", "daisy", "bella", "amy", "ella", "tessa",
    "nina", "mira", "wren", "cora", "edith", "ruth", "helen", "claire",
    "audrey", "sylvia", "mabel", "opal", "faye", "lydia",
    "eliza", "celia", "nadia", "freya", "alma", "beatrice",
}
MALE_NAMES = {
    "owen", "milo", "theo", "jack", "sam", "ben", "max", "arthur", "lucas", "noah",
    "henry", "oliver", "felix", "walter", "harold", "thomas", "james", "peter",
    "paul", "mark", "daniel", "david", "simon", "martin", "oscar", "miles", "alex",
    "caleb", "finn", "eli", "ezra", "toby", "charlie", "george", "edward", "frank",
    "jonah", "rowan", "hugh", "gideon", "august", "otto", "silas", "jasper", "hector",
    "willem", "bram", "edgar", "alfie", "victor", "emil", "leo",
}

PREFERRED_MODELS = [
    "openai/gpt-oss-120b",
    "llama-3.3-70b-versatile",
    "meta-llama/llama-4-scout-17b-16e-instruct",
    "qwen/qwen3-32b",
    "openai/gpt-oss-20b",
    "llama-3.1-8b-instant",
]

BANNED_PHRASES = [
    "ethan", "maya", "leo", "nora", "lantern bridge",
    "garrick", "liora", "maren", "brass fish",
    "tessa", "clara", "bell that rang late", "fogbound promise",
    "whistling postman", "dumbest math", "whole saturday",
    "too much sugar", "pinky promise", "loud. obnoxious. perfect",
    "she thinks we didn't notice", "stopped walking her home",
]

UNFILMABLE_WORDS = [
    "hospital", "doctor", "surgery", "ambulance",
    "classroom", "school bus", "chalkboard",
    "airplane", "airport", "train station", "subway", "highway", "freeway",
    "truck", "motorcycle", "pirate ship", "submarine", "spaceship",
    "office", "elevator", "mall", "grocery", "smartphone", "iphone",
    "laptop", "computer", "television", "video game",
]

ARCHETYPES = [
    ("lighthouse_friend", "me (a young harbor keeper) and my quiet friend who checks the pier lamp every dusk"),
    ("tea_and_fireplace", "me and my stubborn older neighbor who pours two hot teacups by the hearth every rainstorm"),
    ("forest_notebook", "me and a shy book-lover who leaves secret notes on the mossy forest log"),
    ("umbrella_habit", "me and my best friend who keeps pretending they don't need an umbrella"),
    ("baker_bread", "me and a warm-hearted friend who brings fresh bread along the snowy harbor lane"),
    ("bridge_bell", "me and the grumpy bell-keeper who sits beside the old bridge railing"),
    ("flower_planter", "me and a neighbor who leaves one single tulip by the cottage door"),
    ("paper_boat_promise", "me and a childhood friend returning to launch one paper boat before sunrise"),
    ("snowy_key", "me and a curious kid fascinated by the brass key to the bridge tower"),
    ("gift_in_fog", "me and a quiet carpenter who leaves a ribboned parcel during foggy mornings"),
]

STORY_SHAPES = [
    "secret_kindness: someone's odd daily habit turns out to be quietly protecting me",
    "brave_apology: my stubborn pride breaks our routine until one quiet brave act fixes it before sunrise",
    "promise_kept: a small promise tied to a key, book, or letter finally comes true during a storm",
    "unlikely_bond: two people who kept their distance discover during one rough night why they needed each other",
    "last_chance: right before one friend leaves from the harbor pier, a tiny gift brings everything full circle at dawn",
]

PROP_FOCUSES = [
    ("lantern", "fog", "a warm glowing brass hand lantern carried through dusk and fog"),
    ("umbrella", "rain", "one bright red umbrella shared during heavy storms"),
    ("teacup", "snow", "a steaming ceramic teacup waiting by the warm cottage hearth"),
    ("letter", "rain", "a wax-sealed cream letter tucked inside a coat pocket"),
    ("key", "fog", "an ornate brass key to the stone tower balcony"),
    ("book", "leaves", "a worn stitched red notebook traded on the mossy forest log"),
    ("bread", "snow", "a warm loaf of crusty bread wrapped in cloth"),
    ("flower", "petals", "one single red tulip left on the bridge railing"),
    ("paper_boat", "clear", "a white folded paper boat launched from the harbor pier"),
    ("bell", "fog", "a small brass hand bell rung when someone gets lost in mist"),
    ("gift_box", "snow", "a ribbon-tied kraft gift box held back until the storm passes"),
]

SKIN_TONES = ["#f4d2b4", "#ecc8aa", "#dfb088", "#c89068", "#a8704a"]
HAIR_COLORS = ["#2b1b14", "#4a2e1e", "#6b3d24", "#8c562c", "#c89448", "#3d3330", "#c9c4be"]
COAT_COLORS = ["#2c4c7e", "#8f3246", "#3e6259", "#a85c38", "#6c4f8a", "#4d6e3f", "#3d5e7a", "#9c4640", "#7c5c3e"]
ACCENT_COLORS = ["#d49b3c", "#c94238", "#e8b85c", "#7fb5bd", "#f0dfc0", "#e6a468"]
PANT_COLORS = ["#2a2f3d", "#3d342c", "#2d3533", "#38343d", "#453a32"]
BOOT_COLORS = ["#221814", "#36251c", "#1e1a1b", "#4a3224"]


def scene_world(scene: str) -> str:
    if scene.startswith("forest_"):
        return "forest_trail"
    if scene.startswith("room_") or scene in ("hearth_side", "table_tea"):
        return "cozy_room"
    if scene.startswith("harbor_") or scene in ("pier_boat", "lighthouse_view"):
        return "harbor_street"
    return "bridge_town"


def build_character_look(name: str, gender: str, role: str, story_text: str, rng: random.Random) -> dict:
    low = name.strip().lower()
    pron_f = bool(re.search(rf"\b{re.escape(low)}\b[^.!?]{{0,65}}\b(she|her|hers|sister|woman|girl|mother|aunt|grandma)\b", story_text, re.I))
    pron_m = bool(re.search(rf"\b{re.escape(low)}\b[^.!?]{{0,65}}\b(he|him|his|brother|man|boy|father|uncle|grandpa)\b", story_text, re.I))
    if low in FEMALE_NAMES:
        g = "female"
    elif low in MALE_NAMES:
        g = "male"
    elif pron_f and not pron_m:
        g = "female"
    elif pron_m and not pron_f:
        g = "male"
    elif gender in ("male", "female"):
        g = gender
    else:
        g = "female" if role == "partner" and rng.random() > 0.5 else "male"

    is_kid = bool(re.search(rf"\b{re.escape(low)}\b[^.!?]{{0,50}}\b(kid|child|little brother|little sister|boy|girl|young)\b", story_text, re.I))
    is_elder = bool(re.search(rf"\b{re.escape(low)}\b[^.!?]{{0,50}}\b(grandpa|grandma|old|elder|retired|gray hair)\b", story_text, re.I))
    build = "kid" if is_kid else "elder" if is_elder else ("stout" if (g == "male" and role != "hero" and rng.random() < 0.35) else "adult")

    hat = rng.choice(FEMALE_HATS if g == "female" else MALE_HATS)
    outfit = rng.choice(FEMALE_OUTFITS if g == "female" else MALE_OUTFITS)
    hair = "#c9c4be" if is_elder else rng.choice(HAIR_COLORS[:-1])
    coat = rng.choice(COAT_COLORS)
    accent = rng.choice(ACCENT_COLORS)
    look = {
        "name": name.strip()[:24],
        "gender": g,
        "build": build,
        "outfit": outfit,
        "hat": hat,
        "skin": rng.choice(SKIN_TONES),
        "hair": hair,
        "coat": coat,
        "accent": accent,
        "pants": rng.choice(PANT_COLORS),
        "boots": rng.choice(BOOT_COLORS),
        "cap": rng.choice(COAT_COLORS),
        "scarf": accent,
        "scarfTail": rng.random() < 0.7,
        "buttons": "#e8c86a",
        "glasses": bool(is_elder or rng.random() < 0.16),
        "freckles": bool(is_kid or (g == "female" and rng.random() < 0.28)),
    }
    # Strict hard guard: NEVER moustache or tophat on female, NEVER dress/bonnet on male!
    if g == "male" and is_elder and rng.random() < 0.6:
        look["moustache"] = hair
    if g == "female":
        look.pop("moustache", None)
        if look["hat"] == "tophat":
            look["hat"] = "beret"
    else:
        if look["hat"] == "bonnet":
            look["hat"] = "flatcap"
        if look["outfit"] == "dress":
            look["outfit"] = "coat"
    return look


def load_history(path: Path) -> dict:
    if path.exists():
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                for k in ("used_ids", "used_titles", "used_names", "used_archetypes", "runs"):
                    data.setdefault(k, [])
                return data
        except Exception as exc:
            print(f"[WARN] Could not parse history {path}: {exc}")
    return {"used_ids": [], "used_titles": [], "used_names": [], "used_archetypes": [], "runs": []}


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")[:40] or f"story_{random.randint(1000, 9999)}"


def discover_groq_models(api_key: str) -> list[str]:
    req = urllib.request.Request(
        "https://api.groq.com/openai/v1/models",
        headers={"Authorization": f"Bearer {api_key}", "User-Agent": "lantern-story-studio/1.0"},
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        avail = {m["id"] for m in payload.get("data", []) if isinstance(m, dict) and "id" in m}
    except Exception as exc:
        print(f"[WARN] Groq model discovery failed: {exc}")
        return list(PREFERRED_MODELS)
    ordered = [m for m in PREFERRED_MODELS if m in avail]
    skip = ("whisper", "guard", "tts", "playai", "embed", "safeguard", "orpheus", "canopylabs", "allam", "audio", "compound")
    for m in sorted(avail):
        if m not in ordered and not any(b in m.lower() for b in skip):
            ordered.append(m)
    return ordered[:6] or list(PREFERRED_MODELS)


def call_groq(api_key: str, model: str, system_prompt: str, user_prompt: str, json_mode: bool = False, temp: float = 0.85, max_tokens: int = 6000) -> str:
    payload: dict = {
        "model": model,
        "temperature": temp,
        "max_tokens": max_tokens,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
    }
    if "gpt-oss" in model:
        payload.pop("max_tokens", None)
        payload["max_completion_tokens"] = max_tokens
        payload["reasoning_effort"] = "low"
    if json_mode:
        payload["response_format"] = {"type": "json_object"}
    req = urllib.request.Request(
        "https://api.groq.com/openai/v1/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json", "User-Agent": "lantern-story-studio/1.0"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=75) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        if exc.code == 400 and (json_mode or "reasoning_effort" in payload):
            payload.pop("response_format", None)
            payload.pop("reasoning_effort", None)
            if "max_completion_tokens" in payload:
                payload["max_tokens"] = payload.pop("max_completion_tokens")
            req2 = urllib.request.Request(
                "https://api.groq.com/openai/v1/chat/completions",
                data=json.dumps(payload).encode("utf-8"),
                headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json", "User-Agent": "lantern-story-studio/1.0"},
                method="POST",
            )
            with urllib.request.urlopen(req2, timeout=75) as resp2:
                data = json.loads(resp2.read().decode("utf-8"))
        else:
            raise
    return (data["choices"][0]["message"].get("content") or "").strip()


def extract_json_object(raw: str) -> dict:
    s = raw.strip()
    if s.startswith("```"):
        s = re.sub(r"^```[a-zA-Z]*\s*", "", s)
        s = re.sub(r"\s*```$", "", s)
    i0, i1 = s.find("{"), s.rfind("}")
    if i0 < 0 or i1 <= i0:
        raise ValueError("No JSON object found")
    return json.loads(s[i0 : i1 + 1])


def prose_prompts(history: dict, arch_desc: str, shape_desc: str, prop_key: str, pref_weather: str, prop_desc: str, seed_hint: str) -> tuple[str, str]:
    banned_titles = history.get("used_titles", [])[-25:]
    banned_names = history.get("used_names", [])[-40:]
    system = (
        "You are an unforgettable animated short-film storyteller. Write ONE 100% original, warm, deeply emotional "
        "first-person spoken story (~390-465 words total, around 2–2.5 minutes spoken) like a friend talking straight to you.\n"
        "OUTPUT FORMAT (NO JSON, NO MARKDOWN, NO BULLETS):\n"
        "Line 1: TITLE: <Short 3-5 word title>\n"
        "Line 2: PREMISE: <One crisp sentence summary>\n"
        "Line 3: CAST: <HeroName>:<male|female> | <PartnerName>:<male|female> | <ThirdName>:<male|female>\n"
        "Then blank line, then EXACTLY 22 numbered spoken beats (18-23 words each, 2-3 short crisp sentences per beat):\n"
        "1. ...\n...\n22. <final warm line speaking straight to 'you'>\n\n"
        "ONLY USE PLACES & OBJECTS OUR 4 REUSABLE 3D WORLDS CAN FILM:\n"
        "1) Bridge town: chain bridge, wooden planks, river below, stone tower archway & balcony, cottage window, park swing, cobblestone square\n"
        "2) Forest trail: pine & oak trees, dirt trail, forest pond, mossy log seat, wooden footbridge\n"
        "3) Cozy room: warm fireplace hearth, checkered tea table, arched window looking at weather, armchair\n"
        "4) Harbor street: wet cobble waterfront lane, wooden pier, bobbing rowboat, calm sea bay, lighthouse\n"
        "Weather: clear, rain, fog, snow, flower petals, falling autumn leaves.\n"
        "Props: lantern, umbrella, letter, flower, teacup, bell, key, book, paper boat, gift box, broom, basket, bread, snowball.\n"
        "FORBIDDEN: hospital, doctor, classroom, car, truck, bus, train, plane, phone, laptop, office, mall, timer.\n"
        "STYLE: Short natural American English. Contractions welcome. Real heart and humor. Zero poetic purple prose."
    )
    hint = f"\nExtra hint: {seed_hint}\n" if seed_hint else ""
    user = f"""Write a completely fresh 22-beat first-person story visiting at least 2 or 3 of our 4 worlds naturally:
- Who: {arch_desc} (plus one warm neighbor or kid)
- Shape: {shape_desc}
- Main visual prop: {prop_key} ({prop_desc})
- Signature weather: {pref_weather}{hint}
- Banned old titles: {banned_titles}
- Banned old names: {banned_names}

Act arc across 22 beats:
- Beats 1-4 (morning/day): Curiosity hook + the strange rule or habit.
- Beats 5-8 (day): Introduce me ('I'), my partner (one real quirk), and the third person.
- Beats 9-11 (golden/dusk): My stubborn mistake that hurts or separates us (sitting alone / quiet hearth).
- Beats 12-14 (golden): One warm funny memory together (park swing, forest log, or pier boat).
- Beats 15-17 ({pref_weather}/storm): Everything nearly falls apart; I run across the bridge or harbor in urgency.
- Beats 18-22 (climax -> sunrise): One quiet brave act using {prop_key}, peaceful moment, warm sunrise ending speaking straight to 'you'."""
    return system, user


def parse_prose(raw: str) -> tuple[dict | None, str]:
    text = raw.strip()
    tm = re.search(r"^TITLE:\s*(.+)$", text, re.M | re.I)
    pm = re.search(r"^PREMISE:\s*(.+)$", text, re.M | re.I)
    cm = re.search(r"^CAST:\s*(.+)$", text, re.M | re.I)
    if not tm:
        return None, "Missing TITLE:"
    title = tm.group(1).strip().strip('"\'')
    premise = pm.group(1).strip() if pm else ""
    parts = [n.strip() for n in (cm.group(1).split("|") if cm else []) if n.strip()]
    if len(parts) < 3:
        return None, f"CAST needs 3 entries separated by | (got {parts})"
    names, genders = [], []
    for entry in parts[:3]:
        if ":" in entry:
            nm, gd = entry.split(":", 1)
            names.append(nm.strip())
            g = gd.strip().lower()
            genders.append(g if g in ("male", "female") else "neutral")
        else:
            names.append(entry.strip())
            genders.append("neutral")

    beats = []
    for line in text.splitlines():
        m = re.match(r"^\s*(\d{1,2})[.)]\s+(.+?)\s*$", line)
        if m:
            b = m.group(2).strip().strip('"')
            if len(b.split()) >= 5:
                beats.append(b)
    if not (18 <= len(beats) <= 25):
        return None, f"Expected 18-25 numbered beats, got {len(beats)}"
    return {"title": title, "premise": premise, "names": names, "genders": genders, "beats": beats}, ""


def validate_prose(prose: dict, history: dict) -> tuple[bool, str]:
    title = prose["title"]
    if len(title) < 4 or len(title) > 58:
        return False, f"Bad title length: {title!r}"
    if title.lower() in {t.strip().lower() for t in history.get("used_titles", [])}:
        return False, f"Duplicate title: {title!r}"
    used_names = {n.strip().lower() for n in history.get("used_names", [])}
    for nm in prose["names"][:2]:
        if nm.lower() in used_names:
            return False, f"Name already used: {nm!r}"
    beats = prose["beats"]
    wc = sum(len(b.split()) for b in beats)
    if wc < 310 or wc > 520:
        return False, f"Word count {wc} outside 310-520"
    joined = " ".join([title, prose["premise"]] + beats).lower()
    if len(re.findall(r"\b(i|i'm|i've|i'd|i'll|my|me|mine)\b", " ".join(beats), re.I)) < 12:
        return False, "Not first-person enough"
    for ph in BANNED_PHRASES:
        if re.search(rf"\b{re.escape(ph)}\b", joined):
            return False, f"Banned phrase: {ph!r}"
    for uw in UNFILMABLE_WORDS:
        if re.search(rf"\b{re.escape(uw)}\b", joined):
            return False, f"Unfilmable word: {uw!r}"
    return True, ""


def director_prompts(prose: dict, prop_key: str, pref_weather: str) -> tuple[str, str]:
    numbered = "\n".join(f"{i + 1}. {b}" for i, b in enumerate(prose["beats"]))
    system = "You are a film shot director. Return ONLY a valid JSON object matching every spoken beat accurately."
    user = f"""Direct these {len(prose['beats'])} spoken beats for '{prose['title']}'.
Cast: hero={prose['names'][0]} ('I'), partner={prose['names'][1]}, third={prose['names'][2]}.
Main prop={prop_key}. Signature weather={pref_weather}.

Beats:
{numbered}

Allowed values ONLY:
- light: morning | day | golden | dusk | storm | snowy | sunrise (LAST beat MUST be sunrise)
- weather: clear | rain | fog | snow | petals | leaves
- scene:
  bridge_town: bridge_wide | duo_bridge | hero_cu | partner_cu | town_window | partner_alone | swing_park | bridge_run | climax_moment | tower_balcony | river_view | town_square | sunrise_wide
  forest_trail: forest_wide | forest_walk | forest_pond | forest_log | forest_cu
  cozy_room: room_wide | hearth_side | table_tea | room_window | room_cu
  harbor_street: harbor_wide | harbor_walk | pier_boat | lighthouse_view | harbor_cu
- who: duo | hero | partner | third | crowd
- actor: hero | partner | third
- hero_action / partner_action: idle | walk | run | wave | sit | kneel | handover | hold_up | shiver | cry_sit | cheer | look_back
- hero_prop / partner_prop: null | letter | umbrella | flower | teacup | bell | key | book | paper_boat | gift_box | lantern | broom | basket | bread | snowball
- hero_expr / partner_expr / third_expr: neutral | stern | angry | smirk | grin | laugh | nervous | shock | relief | smile | smile_closed | sad | cry | soft_smile | shy | determined
- mood: warm | gentle | sad | joy | tense | climax | hope
- sfx: null | lantern_chime | bell_toll | paper_boat | swing | heartbeat | birds | thunder | door_creak | teacup_clink | hearth_crackle | waves | forest_leaves | footsteps_wood | footsteps_snow | footsteps_stone | whoosh | sparkle

Return ONLY JSON:
{{"shots":[{{"i":1,"act":1,"light":"morning","weather":"clear","scene":"bridge_wide","who":"duo","actor":"hero","hero_action":"idle","partner_action":"wave","hero_prop":null,"partner_prop":null,"hero_expr":"soft_smile","partner_expr":"smile","third_expr":"soft_smile","mood":"warm","sfx":null}}]}}"""
    return system, user


PROP_KEYWORDS = [
    ("lantern", r"\blanterns?\b"),
    ("umbrella", r"\bumbrellas?\b"),
    ("letter", r"\b(letter|postcard|envelope|note)\b"),
    ("flower", r"\b(flower|tulip|rose|daisy|blossom)\b"),
    ("teacup", r"\b(teacup|cup|tea|coffee|cocoa|mug)\b"),
    ("bell", r"\b(bell|chime)\b"),
    ("key", r"\bkeys?\b"),
    ("book", r"\b(book|notebook|journal|diary)\b"),
    ("paper_boat", r"\bpaper boats?\b"),
    ("gift_box", r"\b(gift|parcel|package)\b"),
    ("broom", r"\bbroom\b"),
    ("basket", r"\bbasket\b"),
    ("bread", r"\b(bread|loaf)\b"),
    ("snowball", r"\bsnowball\b"),
]


def apply_consistency(segs: list[dict], prose: dict, pref_weather: str):
    n = len(segs)
    names_low = [nm.lower() for nm in prose["names"]]
    for i, s in enumerate(segs):
        txt = s["text"].lower()
        # 1. Props mentioned appear in hand
        for prop_name, pat in PROP_KEYWORDS:
            if re.search(pat, txt):
                if re.search(rf"\b(no|never|without)\s+(a|an|the)?\s*{prop_name}\b", txt):
                    continue
                if names_low[1] in txt and names_low[0] not in txt:
                    s["partner_prop"], s["hero_prop"] = prop_name, None
                else:
                    s["hero_prop"], s["partner_prop"] = prop_name, None
                if prop_name == "bell" and not s.get("sfx"):
                    s["sfx"] = "bell_toll"
                elif prop_name == "teacup" and not s.get("sfx"):
                    s["sfx"] = "teacup_clink"
                elif prop_name == "lantern" and not s.get("sfx"):
                    s["sfx"] = "lantern_chime"
                break

        # 2. Weather matches words
        if re.search(r"\b(rain|raining|downpour|storm|thunder|drenched|soaked)\b", txt):
            s["weather"], s["rain"] = "rain", True
            if re.search(r"\bthunder|lightning\b", txt):
                s["thunder"], s["sfx"] = True, "thunder"
        elif re.search(r"\b(snow|snowing|snowstorm|snowflake|frost)\b", txt):
            s["weather"], s["rain"] = "snow", False
            if s["light"] in ("day", "morning"):
                s["light"] = "snowy"
        elif re.search(r"\b(fog|foggy|mist|misty)\b", txt):
            s["weather"], s["rain"] = "fog", False
        elif re.search(r"\b(petal|petals)\b", txt):
            s["weather"], s["rain"] = "petals", False
        elif re.search(r"\b(autumn leaves|falling leaves|leaves fell)\b", txt):
            s["weather"], s["rain"] = "leaves", False

        # 3. World/place words match exact 3D scene!
        if re.search(r"\b(fireplace|hearth|fire crackl|warm fire|cottage room|living room|inside the cottage)\b", txt):
            s["scene"] = "hearth_side"
            s["sfx"] = s["sfx"] or "hearth_crackle"
        elif re.search(r"\b(table|teacup|tea)\b", txt) and re.search(r"\b(inside|room|chair|warm)\b", txt):
            s["scene"] = "table_tea"
            s["sfx"] = s["sfx"] or "teacup_clink"
        elif re.search(r"\b(lighthouse)\b", txt):
            s["scene"] = "lighthouse_view"
            s["sfx"] = s["sfx"] or "waves"
        elif re.search(r"\b(pier|rowboat|harbor|bay|sea wall|dock)\b", txt):
            s["scene"] = "pier_boat" if re.search(r"\b(boat|rowboat|pier|dock)\b", txt) else "harbor_wide"
            s["sfx"] = s["sfx"] or "waves"
        elif re.search(r"\b(mossy log|fallen log)\b", txt):
            s["scene"] = "forest_log"
            s["sfx"] = s["sfx"] or "forest_leaves"
        elif re.search(r"\b(pond)\b", txt):
            s["scene"] = "forest_pond"
            s["sfx"] = s["sfx"] or "forest_leaves"
        elif re.search(r"\b(forest|pine trail|woods|trail)\b", txt) and not s["scene"].startswith("forest_"):
            s["scene"] = "forest_walk" if re.search(r"\b(walk|walked|walking|path)\b", txt) else "forest_wide"
            s["sfx"] = s["sfx"] or "forest_leaves"
        elif re.search(r"\bswing\b", txt):
            s["scene"], s["sfx"] = "swing_park", "swing"
        elif re.search(r"\b(balcony|tower top)\b", txt) and i < n - 1:
            s["scene"] = "tower_balcony"
        elif re.search(r"\bwindow\b", txt) and i < n - 1:
            s["scene"] = "room_window" if s["scene"].startswith("room_") or s["scene"] in ("hearth_side", "table_tea") else "town_window"
        elif re.search(r"\b(ran|raced|sprinted|dashed)\b", txt) and s["world"] == "bridge_town":
            s["scene"] = "bridge_run"
            s["hero_action"] = "run"
            s["sfx"] = "footsteps_wood"

        s["world"] = scene_world(s["scene"])

        # 4. Mood-safe expressions
        if re.search(r"\b(cry|crying|cried|tears?|alone|sorry|shiver|hurt|regret|lost|missed)\b", txt):
            s["mood"] = "sad"
            if s["hero_expr"] in ("laugh", "grin", "smirk", "smile"):
                s["hero_expr"] = "sad"
            if s["partner_expr"] in ("laugh", "grin", "smirk", "smile"):
                s["partner_expr"] = "cry" if s["scene"] == "partner_alone" else "sad"
        elif re.search(r"\b(storm|thunder|scared|panic|danger|shout|raced|slipped)\b", txt) and s["mood"] not in ("joy", "hope", "climax"):
            s["mood"] = "tense"
            if s["hero_expr"] in ("laugh", "grin", "smirk"):
                s["hero_expr"] = "nervous"

        # 5. Expressive pacing
        if s["scene"] == "bridge_run":
            s["rate"], s["pitch"], s["pause_after"] = "+12%", "-1Hz", 0.30
            s["sfx"] = s["sfx"] or "heartbeat"
        elif s["scene"] == "climax_moment":
            s["rate"], s["pitch"], s["pause_after"] = "+1%", "-2Hz", 0.78
            s["sfx"] = s["sfx"] or "sparkle"
        elif s["mood"] == "sad":
            s["rate"], s["pitch"], s["pause_after"] = "+2%", "-2Hz", 0.60
        elif s["mood"] == "tense":
            s["rate"], s["pitch"], s["pause_after"] = "+8%", "-1Hz", 0.42
        elif s["mood"] == "joy":
            s["rate"], s["pitch"], s["pause_after"] = "+9%", "+1Hz", 0.38
        elif s["mood"] == "hope":
            s["rate"], s["pitch"], s["pause_after"] = "+4%", "-1Hz", 0.56
        else:
            s["rate"], s["pitch"], s["pause_after"] = "+5%", "-1Hz", 0.44

        # Surface-matched footsteps when walking/running
        if s["hero_action"] in ("walk", "run") and not s.get("sfx"):
            s["sfx"] = "footsteps_snow" if s["weather"] == "snow" else "footsteps_wood" if s["world"] == "bridge_town" else "footsteps_stone"

        if s["light"] == "sunrise":
            s["rain"], s["thunder"] = False, False
            if s["weather"] == "rain":
                s["weather"] = "clear"

    # Anti-repeat scene guard (never 3 identical cameras back to back)
    alts = ["duo_bridge", "hero_cu", "partner_cu", "bridge_wide", "town_square"]
    for i in range(2, n - 1):
        if segs[i]["scene"] == segs[i - 1]["scene"] == segs[i - 2]["scene"]:
            segs[i]["scene"] = alts[i % len(alts)]
            segs[i]["world"] = scene_world(segs[i]["scene"])

    segs[-1]["light"] = "sunrise"
    segs[-1]["scene"] = "sunrise_wide"
    segs[-1]["world"] = "bridge_town"
    segs[-1]["mood"] = "hope"
    segs[-1]["rain"] = False
    segs[-1]["thunder"] = False
    segs[-1]["sfx"] = "birds"
    segs[-1]["rate"], segs[-1]["pitch"], segs[-1]["pause_after"] = "+3%", "-1Hz", 0.85


def assemble_story(prose: dict, shots_obj: dict, arch_key: str, prop_key: str, pref_weather: str, rng: random.Random) -> dict:
    raw_shots = shots_obj.get("shots", []) if isinstance(shots_obj, dict) else []
    n = len(prose["beats"])
    segs = []
    for idx, beat in enumerate(prose["beats"]):
        rs = raw_shots[idx] if idx < len(raw_shots) and isinstance(raw_shots[idx], dict) else {}
        act = max(1, min(6, int(rs.get("act") or (1 + idx * 6 // n))))
        def_light = "morning" if act == 1 else "day" if act == 2 else "golden" if act <= 4 else "storm" if act == 5 else "sunrise"
        light = rs.get("light") if rs.get("light") in VALID_LIGHTS else def_light
        weather = rs.get("weather") if rs.get("weather") in VALID_WEATHERS else (pref_weather if light == "storm" else "clear")
        scene = rs.get("scene") if rs.get("scene") in VALID_SCENES else ("bridge_wide" if idx in (0, n - 1) else "duo_bridge")
        segs.append({
            "id": f"s{idx + 1:02d}",
            "act": act,
            "world": scene_world(scene),
            "light": light,
            "weather": weather,
            "scene": scene,
            "who": rs.get("who") if rs.get("who") in VALID_WHO else "duo",
            "actor": rs.get("actor") if rs.get("actor") in VALID_ACTORS else "hero",
            "hero_action": rs.get("hero_action") if rs.get("hero_action") in VALID_ACTIONS else "idle",
            "partner_action": rs.get("partner_action") if rs.get("partner_action") in VALID_ACTIONS else "idle",
            "hero_prop": rs.get("hero_prop") if rs.get("hero_prop") in VALID_PROPS else None,
            "partner_prop": rs.get("partner_prop") if rs.get("partner_prop") in VALID_PROPS else None,
            "hero_expr": rs.get("hero_expr") if rs.get("hero_expr") in VALID_EXPRS else "soft_smile",
            "partner_expr": rs.get("partner_expr") if rs.get("partner_expr") in VALID_EXPRS else "smile",
            "third_expr": rs.get("third_expr") if rs.get("third_expr") in VALID_EXPRS else "soft_smile",
            "mood": rs.get("mood") if rs.get("mood") in VALID_MOODS else "warm",
            "pause_after": 0.45,
            "rate": "+5%",
            "pitch": "-1Hz",
            "rain": weather == "rain",
            "thunder": False,
            "sfx": rs.get("sfx") if rs.get("sfx") in VALID_SFX else None,
            "text": beat,
        })

    apply_consistency(segs, prose, pref_weather)
    story_text = " ".join(prose["beats"])
    cast = {
        role: build_character_look(prose["names"][i], prose["genders"][i], role, story_text, rng)
        for i, role in enumerate(("hero", "partner", "third"))
    }
    sid = f"{datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%d')}_{slugify(prose['title'])}"
    return {
        "id": sid,
        "title": prose["title"],
        "kicker": "IN THIS TOWN",
        "archetype": arch_key,
        "prop_focus": prop_key,
        "premise": prose["premise"],
        "voice": "en-US-BrianNeural",
        "voice_fallbacks": ["en-US-GuyNeural"],
        "kokoro_fallback": "am_michael",
        "cast": cast,
        "segments": segs,
    }


def record_history(history_path: Path, story: dict, source: str):
    history = load_history(history_path)
    sid, title, arch = story["id"], story["title"], story.get("archetype")
    if sid not in history["used_ids"]:
        history["used_ids"].append(sid)
    if title not in history["used_titles"]:
        history["used_titles"].append(title)
    if arch and arch not in history["used_archetypes"]:
        history["used_archetypes"].append(arch)
    for role in ("hero", "partner"):
        nm = (story.get("cast", {}).get(role) or {}).get("name")
        if nm and nm not in history["used_names"]:
            history["used_names"].append(nm)
    history["runs"].append({
        "date": datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z"),
        "id": sid,
        "title": title,
        "archetype": arch,
        "prop_focus": story.get("prop_focus"),
        "source": source,
    })
    history_path.parent.mkdir(parents=True, exist_ok=True)
    history_path.write_text(json.dumps(history, indent=2) + "\n", encoding="utf-8")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--history", default="story/used_stories.json")
    ap.add_argument("--out")
    ap.add_argument("--source-out")
    ap.add_argument("--seed-hint", default="")
    ap.add_argument("--record-from")
    ap.add_argument("--record-source", default="groq")
    ap.add_argument("--self-test", action="store_true")
    args = ap.parse_args()

    history_path = Path(args.history)
    if args.record_from:
        record_history(history_path, json.loads(Path(args.record_from).read_text(encoding="utf-8")), args.record_source)
        return

    rng = random.Random()
    if args.self_test:
        sample = {
            "title": "The Harbor Teacup Rule",
            "premise": "I finally learned why Mara waited with two warm mugs near the snowy harbor pier.",
            "names": ["Owen", "Mara", "Toby"],
            "genders": ["male", "female", "male"],
            "beats": [
                "In this town, every evening before dusk, someone sets two warm teacups beside the harbor pier lamp.",
                "I always thought it was a prank until I watched the steam rise over the cold wet cobbles.",
                "People walked past with hoods up. Nobody touched the extra mug. Nobody broke the quiet rule.",
                "I'm Owen. I fix loose planks on the old bridge and hate admitting when I feel cold.",
                "Mara lived in the blue cottage near the lighthouse. She laughed loudly and forgot her scarf every single morning.",
                "Toby, her little brother, waved from the cottage window whenever my boots clattered down the square.",
                "One windy afternoon we walked the forest trail together, kicking leaves beside the mossy wooden log.",
                "We sat by the pond and joked about racing paper boats across the whole wide bay.",
                "Then I got stubborn. I snapped at Mara over one tiny broken lantern clasp and stormed home alone.",
                "She sat alone by the bridge planks in the mist, hugging her worn red book against her chest.",
                "Inside the cottage room I stared at the flickering fireplace hearth, feeling awful in the silence.",
                "I couldn't stand how quiet the tea table looked with only one steaming mug sitting on the cloth.",
                "Remembering our laugh on the park swing gave me one tight tug right in my chest.",
                "Snow started falling over the harbor lane, covering the cobbles while the lighthouse beam swept across the water.",
                "Rain turned thick and storm clouds rolled past the bridge towers. Thunder rattled the window panes.",
                "I grabbed the red umbrella, dashed out into the dark street, and ran across the slick wooden planks.",
                "Every footstep splashed through puddles while my heart pounded harder than the waves against the pier.",
                "There stood Mara by the bobbing rowboat, shivering hard while clutching that small brass lantern.",
                "I held the umbrella right over her shoulder and handed her the warm loaf of bread tucked inside my coat.",
                "She blinked up in shock, let out a shaky laugh, and we walked straight home past the glowing window.",
                "At dawn I stood above the river watching pink clouds spill gold across every tile roof in town.",
                "If someone quietly keeps a warm cup waiting for you tonight, go sit beside them before sunrise.",
            ],
        }
        ok, err = validate_prose(sample, load_history(history_path))
        if not ok:
            raise SystemExit(f"Self-test failed: {err}")
        st = assemble_story(sample, {"shots": []}, "test", "teacup", "snow", random.Random(42))
        assert st["cast"]["partner"]["gender"] == "female"
        assert "moustache" not in st["cast"]["partner"]
        assert st["cast"]["partner"]["hat"] != "tophat"
        worlds = sorted({s["world"] for s in st["segments"]})
        print(f"OK self-test '{st['title']}' | {len(st['segments'])} segs | worlds={worlds} | partner={st['cast']['partner']['hat']}/{st['cast']['partner']['outfit']} (no moustache)")
        return

    if not args.out:
        raise SystemExit("--out is required")
    api_key = os.environ.get("GROQ_API_KEY", "").strip()
    if not api_key:
        raise SystemExit("GROQ_API_KEY missing — skipping run cleanly (ZERO fallback stories enabled).")

    history = load_history(history_path)
    models = discover_groq_models(api_key)
    avail_archs = [a for a in ARCHETYPES if a[0] not in set(history.get("used_archetypes", []))] or list(ARCHETYPES)
    chosen, source, last_err = None, "", ""

    for attempt in range(6):
        model = models[attempt % len(models)]
        arch_key, arch_desc = rng.choice(avail_archs)
        shape_desc = rng.choice(STORY_SHAPES)
        prop_key, pref_weather, prop_desc = rng.choice(PROP_FOCUSES)
        try:
            print(f"[Groq Step 1] {attempt + 1}/6 model={model} arch={arch_key} prop={prop_key}")
            sp1, up1 = prose_prompts(history, arch_desc, shape_desc, prop_key, pref_weather, prop_desc, args.seed_hint.strip())
            if last_err:
                up1 += f"\n\nFix from previous rejected draft: {last_err}"
            raw = call_groq(api_key, model, sp1, up1, json_mode=False, temp=0.85, max_tokens=6000)
            prose, err = parse_prose(raw)
            if not prose:
                last_err = err
                continue
            ok, err = validate_prose(prose, history)
            if not ok:
                last_err = err
                print(f"[WARN] Rejected '{prose['title']}': {err}")
                continue
            print(f"[Groq Step 2] Directing {len(prose['beats'])} shots for '{prose['title']}'...")
            sp2, up2 = director_prompts(prose, prop_key, pref_weather)
            shots_obj = {"shots": []}
            for dm in [model] + [m for m in models if m != model]:
                try:
                    cand = extract_json_object(call_groq(api_key, dm, sp2, up2, json_mode=True, temp=0.25, max_tokens=6000))
                    if len(cand.get("shots", [])) > len(shots_obj.get("shots", [])):
                        shots_obj = cand
                    if len(shots_obj.get("shots", [])) >= len(prose["beats"]):
                        break
                except urllib.error.HTTPError as exc:
                    if exc.code == 429:
                        time.sleep(2.5)
                except Exception:
                    pass
            chosen = assemble_story(prose, shots_obj, arch_key, prop_key, pref_weather, rng)
            source = f"groq:{model}"
            break
        except urllib.error.HTTPError as exc:
            last_err = f"HTTP {exc.code}"
            if exc.code == 429:
                time.sleep(3.0)
        except Exception as exc:
            last_err = str(exc)

    if not chosen:
        raise SystemExit(f"All 6 Groq attempts failed (last: {last_err}). Skipping cleanly — ZERO fallback stories used.")

    chosen["source"] = source
    out_p = Path(args.out)
    out_p.parent.mkdir(parents=True, exist_ok=True)
    out_p.write_text(json.dumps(chosen, indent=2) + "\n", encoding="utf-8")
    if args.source_out:
        Path(args.source_out).write_text(source, encoding="utf-8")
    worlds = sorted({s["world"] for s in chosen["segments"]})
    print(f"STORY READY: '{chosen['title']}' | worlds={worlds} | {len(chosen['segments'])} segs | source={source}")


if __name__ == "__main__":
    main()
