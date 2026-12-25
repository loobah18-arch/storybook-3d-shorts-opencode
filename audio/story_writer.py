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

_MANIFEST_PATH = Path(__file__).resolve().parent.parent / "studio" / "manifest.json"
MANIFEST = json.loads(_MANIFEST_PATH.read_text(encoding="utf-8"))
VALID_WORLDS = tuple(MANIFEST["worlds"])
VALID_LIGHTS = tuple(MANIFEST["lights"])
VALID_WEATHERS = tuple(MANIFEST["weathers"])
VALID_SCENES = tuple(sc for scenes in MANIFEST["scenes"].values() for sc in scenes)
VALID_WHO = tuple(MANIFEST["who"])
VALID_ACTORS = tuple(MANIFEST["actors"])
VALID_ACTIONS = tuple(MANIFEST["actions"])
VALID_EXPRS = tuple(MANIFEST["expressions"])
VALID_PROPS = (None, *MANIFEST["props"])
VALID_MOODS = tuple(MANIFEST["moods"])
VALID_SFX = (None, *MANIFEST["sfx"])
VALID_PRESETS = tuple(MANIFEST["shot_presets"])
VALID_SPEAKERS = ("narrator", "hero", "partner", "third")
ARC_BEATS = MANIFEST["arc_beats"]
TIME_RANK = MANIFEST["time_of_day_rank"]
SCENE_WORLD = {sc: w for w, scenes in MANIFEST["scenes"].items() for sc in scenes}


def scene_arc_beat(idx: int, n: int) -> dict:
    """Map a beat index onto the 7-beat arc (first beat -> 1, last -> 7)."""
    pos = 1 + (idx * 21 // max(1, n - 1)) if n > 1 else 1
    for arc in ARC_BEATS:
        lo, hi = arc["beats"][0], arc["beats"][-1]
        if lo <= pos <= hi:
            return arc
    return ARC_BEATS[-1]


def _quote_spans(text: str) -> list[tuple[int, int, str]]:
    out = []
    for m in re.finditer(r'"([^"]{1,300})"|“([^”]{1,300})”', text):
        q = m.group(1) if m.group(1) is not None else m.group(2)
        out.append((m.start(), m.end(), q or ""))
    return out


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
    "lantern bridge", "brass fish",
    "bell that rang late", "fogbound promise",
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

# Literary narration clichés a modern spoken storyteller would never say out loud.
LITERARY_PATTERNS = [
    r"\blike a dream\b",
    r"\bkiss(?:ed|es)? the (?:river|water|sky|clouds|sunrise)\b",
    r"\bbegan anew\b",
    r"\bfelt the bond grow\b",
    r"\bworld felt lighter\b",
    r"\bmoment of peace\b",
    r"\bfeeling the sting of\b",
    r"\ba splatter of red\b",
    r"\bheart thudding\b",
    r"\bfelt (?:the )?peace settle\b",
    r"\bspill(?:ing|ed)? (?:gold|pink|orange)\b",
    r"\beyes widening\b",
    r"\bthe weight of the\b",
    r"\bsting of (?:my|the)\b",
    r"\bheart heavy\b",
    r"\bheart steady\b",
    r"\bbreath ragged\b",
    r"\bvow(?:ed|s)? to\b",
]

# Outline/prompt language that makes narration sound like a beat sheet instead of a person talking.
PROMPT_PATTERNS = [
    r"\bi(?:'m| am)?\s+introduc(?:e|es|ed|ing)\s+myself\b",
    r"\bintroduc(?:e|es|ed|ing)\s+(?:me|myself)\b",
    r"\b(?:my|her|his|our|their|the)\s+quirk\b",
    r"\b(?:my|her|his|our|their|the)\s+partner\b",
    r"\b(?:main|visual)\s+prop\b",
    r"\bsignature\s+weather\b",
    r"\b(?:the\s+)?premise\b",
    r"\bact\s+arc\b",
    r"\bthis\s+story\b",
    r"\bthe\s+story\s+(?:follows|begins|is\s+about)\b",
    r"\bdear\s+friend,?\s+remember\b",
    r"\bfirst[- ]person\b",
    r"\bthird[- ]person\b",
    r"\bin\s+this\s+(?:scene|beat|story)\b",
    r"\bthe\s+narrator\b",
    r"\b(?:beat|shot)\s+\d+\b",
]

ARCHETYPES = [
    ("lighthouse_friend", "me (a young harbor keeper) and my quiet friend who checks the pier lamp every dusk"),
    ("tea_and_fireplace", "me and my stubborn older neighbor who pours two hot teacups by the hearth every rainstorm"),
    ("forest_notebook", "me and a shy friend who loves books and leaves secret notes on the mossy forest log"),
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


FRESH_FEMALE_NAMES = [
    "Talia", "Maya", "Priya", "Rosa", "Dana", "Chloe", "Zara", "Aisha", "Carmen",
    "Gina", "Hana", "Jade", "Kendra", "Lauren", "Megan", "Naomi", "Paige", "Quinn",
    "Rina", "Sasha", "Tessa", "Vera", "Willa", "Yara", "Nicole", "Amber", "Brooke",
]
FRESH_MALE_NAMES = [
    "Jesse", "Omar", "Diego", "Marcus", "Theo", "Caleb", "Andre", "Bryce", "Cody",
    "Devon", "Ethan", "Gavin", "Isaac", "Jonah", "Kyle", "Liam", "Mateo", "Nathan",
    "Pablo", "Reid", "Sean", "Travis", "Victor", "Wesley", "Zane", "Benji", "Cole",
]


def pick_fresh_cast(history: dict, rng: random.Random) -> list[tuple[str, str]]:
    """Pick 3 unused cast names so the model never recycles a banned name."""
    used = {n.strip().lower() for n in history.get("used_names", [])}
    pool = [(n, "female", "female") for n in FRESH_FEMALE_NAMES if n.lower() not in used]
    pool += [(n, "male", "male") for n in FRESH_MALE_NAMES if n.lower() not in used]
    rng.shuffle(pool)
    hero_gender = rng.choice(["male", "female"])
    hero = next((x for x in pool if x[1] == hero_gender), pool[0])
    rest = [x for x in pool if x[0] != hero[0]]
    partner, third = rest[0], rest[1]
    return [(hero[0], hero[1]), (partner[0], partner[1]), (third[0], third[1])]


def prose_prompts(
    history: dict,
    arch_desc: str,
    shape_desc: str,
    prop_key: str,
    pref_weather: str,
    prop_desc: str,
    seed_hint: str,
    cast: list[tuple[str, str]],
) -> tuple[str, str]:
    banned_titles = history.get("used_titles", [])[-25:]
    banned_names = history.get("used_names", [])[-40:]
    cast_cue = " | ".join(f"{nm}:{gd}" for nm, gd in cast)
    hero_name, partner_name, third_name = cast[0][0], cast[1][0], cast[2][0]
    system = (
        "You are a modern, natural spoken-word storyteller — sound like a real friend telling a wild little story out loud on a voice note or short video, NOT like a narrator reading a book — fast, funny, casual, present-tense spoken-word with zero bookish narration. "
        "Write ONE original, heartfelt 22-beat story in STRICT FIRST-PERSON POV (360-520 words, minimum 320 words, about 2-2.5 minutes spoken) "
        "in casual modern American English, like a real person talking across the table about something that actually happened — not a synopsis, not an outline, not a prompt, not literary narration.\n"
        "OUTPUT FORMAT (NO JSON, NO MARKDOWN, NO BULLETS):\n"
        "Line 1: TITLE: <Short 3-5 word title>\n"
        "Line 2: PREMISE: <One crisp first-person spoken sentence: 'I ...'>\n"
        f"Line 3: CAST: {cast_cue}  (copy these EXACT three names and genders exactly as written — do not invent or change any name)\n"
        f"HeroName is the narrator ('I') = {hero_name}. NEVER write 'my friend {hero_name}' or refer to {hero_name} in third person. "
        f"{partner_name} and {third_name} are the other named people; the narrator still says what I saw, said, felt and did.\n"
        "Then blank line, then EXACTLY 22 numbered spoken beats (16-24 words each, 2-3 short natural sentences per beat), following this 7-beat arc:\n"
        "1-3 ordinary daily ritual (morning) | 4-6 bond & small joy (day) | 7-9 friction/mistake (golden hour) | 10-12 hurt & alone (dusk) | "
        "13-15 warm memory (dusk) | 16-19 storm & brave act (storm) | 20-22 resolution (sunrise).\n"
        "1. ...\n...\n22. <quiet warm first-person ending in the sunrise; never address the viewer as 'you'>\n\n"
        "MODERN SPOKEN VOICE (most important — this is read aloud by TTS):\n"
        "- WRITE IN THE PRESENT TENSE, like it is happening right now while I'm telling a friend: 'So I'm standing on the bridge, rain is pouring, and I'm holding this tiny brass key.' Use present-tense verbs for me and everyone (I grab, she laughs, we run, it's pouring). Do NOT write past-tense book narration ('I shuffled', 'I pulled', 'I watched', 'I felt', 'I recalled', 'I pictured', 'I realized').\n"
        "- NO literary narration. It must sound like modern everyday speech, not a storybook being read. No 'behold', 'amidst', 'whilst', 'little did I know', 'in that moment', 'a tapestry of', 'my heart swelled', 'to my utter astonishment', 'as if the universe', 'cascading', 'silhouette', 'ever so', 'naught'.\n"
        "- Talk like a real person now: start some beats with natural spoken openers ('Look,', 'So,', 'Honestly,', 'Okay, so', 'Here's the thing,', 'And then,', 'I swear,', 'Turns out,', 'The thing is,'). Use contractions everywhere (I'm, didn't, couldn't, she's, that's, I'd). Mix short punchy sentences and fragments ('Total disaster.', 'Not even close.', 'Big mistake.'). Little rhetorical questions answered by me are great ('Am I nervous? Obviously.').\n"
        "- Show it live in the moment, not as a summary: 'My hands are shaking. I hand Sasha the letter and she just stares at it.' No summary lines like 'feeling the calm settle' or 'a moment of peace'.\n"
        "- NO metaphors, similes or poetic images ('fog hugged my shoulders', 'the first light kissed the river', 'sunrise spilling gold', 'felt peace settle like a soft blanket', 'eyes widening as she read the inked words', 'the weight of the cream paper', 'like the lantern's glow', 'like a dream', 'the day began anew'). Say it plain and spoken: 'the fog is everywhere', 'the sun comes up', 'my lantern flickers'. No 'felt the bond grow stronger', 'the sting of my own mistake', no 'realizing...' life lessons, no neat moral wrap-ups. End on a plain, warm, spoken line like a real person would say.\n"
        "- GOOD modern spoken beats: 'So I grab my red umbrella, pop it open, and step right into the rain. Big mistake? Maybe. But I've got somewhere to be.' "
        "GOOD: 'I meet Tessa by the harbor and she just looks at me. \"You forgot your keys again, didn't you?\"' "
        "BAD: 'I shuffled into the cozy room, slipped on my slippers, and poured tea while the rain drummed on the arched window.' BAD: 'I felt the sun kiss the river, my heart steady, and the day began anew.'\n"
        "- Read-it-out-loud test: if a line sounds like a book being narrated, rewrite it the way you'd actually say it to a friend. Short, clear, casual, present-tense, in-the-moment.\n"
        "- Show it, don't label or summarize it. BAD: 'I introduce myself to Mara at the cozy room, a warm hearth crackling beside my teacup.' BAD: 'She tells me her quirk: she carries a small brass bell.' "
        "GOOD: 'So I finally told Mara my name by the hearth, and she laughed because she'd already guessed it from my muddy boots.' "
        "GOOD: 'Then Mara pulled this tiny brass bell out of her coat. \"My grandma rang this when I got lost,\" she said.'\n"
        "- DIALOGUE: include at least three short quoted lines (double quotes, under 14 words) spoken by "
        f"{partner_name} or {third_name}, each attributed by name right next to the speech verb in present or past tense (e.g. {partner_name} laughs, \"You always steal the first sip.\" or \"Relax,\" {third_name} says.). I can also say a short line tagged with I say / I whisper. "
        "Never let another character narrate. Keep each beat filmable in one camera setup.\n"
        "- NEVER use outline or prompt words: 'introduce myself', 'my partner', 'her quirk', 'main prop', 'signature weather', 'premise', 'act arc', 'this story'. "
        "No preachy moral or 'dear friend, remember...' ending, no purple prose, no clichés.\n\n"
        "FIRST PERSON + POV LOCK (critical, checked by an automatic gate):\n"
        "- EVERY beat must be narrated by the main character in first person: outside any quoted speech, every single beat MUST contain 'I/me/my/we/us/our'.\n"
        "- At least 20 of the 22 beats must have 'I' or 'we' actively doing the action. NEVER write a beat that only describes another character or scenery (bad: 'Kira laughed and tossed an umbrella toward me.' good: 'I made Kira laugh and caught the umbrella she tossed me.').\n"
        "- Quoted speech is the ONLY place another character speaks. Never let prose outside quotation marks follow another character's point of view.\n"
        "- NEVER say 'you', 'your' or 'yourself' in narration (only inside quoted dialogue if another character says it). Never end by addressing the viewer.\n"
        "- Use ONLY the three cast names above and no other named people. Never put the hero's name in narration (except saying 'I'm {hero_name}').\n\n"
        "ONLY USE PLACES & OBJECTS OUR 4 REUSABLE 3D WORLDS CAN FILM:\n"
        "1) Bridge town: chain bridge, wooden planks, river below, stone tower archway & balcony, cottage window, park swing, cobblestone square\n"
        "2) Forest trail: pine & oak trees, dirt trail, forest pond, mossy log seat, wooden footbridge\n"
        "3) Cozy room: warm fireplace hearth, checkered tea table, arched window looking at weather, armchair\n"
        "4) Harbor street: wet cobble waterfront lane, wooden pier, bobbing rowboat, calm sea bay, lighthouse\n"
        "Weather: clear, rain, fog, snow, flower petals, falling autumn leaves.\n"
        "Props: letter, umbrella, flower, teacup, bell, key, book, paper_boat, gift_box, lantern, broom, basket, bread, snowball, pinecone, blanket, spare_lamp.\n"
        "Avoid numerals/digits in narration (spell numbers as words).\n"
        "FORBIDDEN: hospital, doctor, classroom, car, truck, bus, train, plane, phone, laptop, office, mall, timer.\n"
        "FILMABLE BEATS (critical): each numbered beat must be ONE concrete moment in ONE of our 4 worlds, naming the place or continuing in the current place, with a clear character doing a visible action and using only listed props. Do NOT mention a place or weather only as a simile (bad: 'like a lighthouse', 'like sunrise over the harbor'); do NOT use abstract ideas, life lessons, or places we cannot film in one scene.\n"
        "STYLE: Short natural modern spoken American English. Contractions everywhere. Real heart, small jokes, specific little details, zero literary narration, zero purple prose."
    )
    hint = f"\nExtra hint: {seed_hint}\n" if seed_hint else ""
    user = f"""Write a completely fresh 22-beat modern spoken first-person story told out loud by 'me', visiting at least 2 or 3 of our 4 worlds naturally:
- REQUIRED CAST (copy exactly): {cast_cue} — hero/narrator = {hero_name}, partner = {partner_name}, third = {third_name}. Do NOT use any other names, and do NOT use banned names.
- The people in my life (reveal them through real moments and talk — never paste these descriptions word for word): {arch_desc} (plus one warm neighbor or kid)
- The emotional shape (guide only — NEVER write these labels): {shape_desc}
- Main visual prop: {prop_key} ({prop_desc})
- Signature weather: {pref_weather}{hint}
- Banned old titles: {banned_titles}
- Banned old names: {banned_names}

How the memories flow (guide, not literal instructions):
- Beats 1-4 (morning/day): A curious daily ritual I stumble on and can't explain.
- Beats 5-8 (day): I show who I am, who I'm close to (one annoying or sweet habit), and how the third person fits in — through small real moments and maybe a line of talk.
- Beats 9-11 (golden/dusk): I get stubborn and mess up; I sit alone with how much it hurt.
- Beats 12-14 (golden): One warm, funny memory together (park swing, forest log, or pier boat).
- Beats 15-17 ({pref_weather}/storm): I'm scared I've lost them; I run across the bridge or harbor to make it right.
- Beats 18-22 (climax -> sunrise): One quiet brave act using {prop_key}, a peaceful moment together, and a warm sunrise ending told in first person — the sunrise ending ALWAYS happens outdoors, never address the viewer as 'you'."""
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
    # Some models put the narrator placeholder ("I") in the hero slot; normalize it.
    if names[0].strip().lower() in ("i", "me", "myself", "narrator", "hero"):
        names[0] = "Me"

    beats = []
    for line in text.splitlines():
        m = re.match(r"^\s*(\d{1,2})[.)]\s+(.+?)\s*$", line)
        if m:
            b = m.group(2).strip().strip('"')
            if len(b.split()) >= 5:
                # Normalize curly quotes and auto-close a stray unbalanced quote rather than rejecting the draft.
                b = b.replace("\u201c", '"').replace("\u201d", '"')
                if b.count('"') % 2:
                    b = b.rstrip() + '"'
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
    if wc < 260 or wc > 560:
        return False, f"Word count {wc} outside 260-560"
    premise = prose.get("premise", "").strip()
    if len(premise.split()) < 6 or not re.search(r"\b(?:I|I'm|I've|we|we're|our|my|me)\b", premise, re.I):
        return False, f"Premise must be a first-person sentence, got: {premise!r}"
    if re.search(r"\b(?:premise|story|theme|moral)\b", premise, re.I):
        return False, f"Premise reads like an outline: {premise!r}"
    joined = " ".join([title, premise] + beats).lower()
    first_person_re = re.compile(r"\b(?:i|i'm|i've|i'd|i'll|my|me|mine|we|we're|we've|we'd|we'll|our|ours|us)\b", re.I)
    active_narrator_re = re.compile(r"\b(?:i|i'm|i've|i'd|i'll|we|we're|we've|we'd|we'll)\b", re.I)
    verb = r"(?:said|says|asked|asks|whispered|whispers|shouted|shouts|murmured|murmurs|replied|replies|called|calls|answered|answers|told|tells|laughed|laughs|cried|cries|yelled|yells|snapped|snaps|added|adds|teased|teases|sighed|sighs|muttered|mutters)"
    side_names = [n.strip().lower() for n in prose["names"][1:3]]
    side_genders = [g.lower() for g in prose["genders"][1:3]]
    side_quote = False
    for b in beats:
        for qs, qe, _ in _quote_spans(b):
            before = b[:qs]
            for cut in re.finditer(r"[.!?]\s+", before):
                before = before[cut.end():]
            before = re.sub(r'"[^"]*"|“[^”]*”', " ", before).lower()[-80:]
            after = b[qe:qe + 55]
            end = re.search(r"[.!?]", after)
            after = (after[:end.start()] if end else after).lower()
            hero_direct = bool(re.search(r"\bi\b(?:\s+[\w']+){0,4}\s+" + verb + r"\s*,?\s*$", before)) or bool(
                re.search(r"^\s*,?\s*(?:and\s+)?(?:i\s+" + verb + r"|" + verb + r"\s+i)\b", after)
            )
            side_strong = False
            for idx, nm in enumerate(side_names):
                g = side_genders[idx] if idx < len(side_genders) else ""
                pro = r"(?:he|she)" if g in ("male", "female") else ""
                idents = [x for x in (re.escape(nm) if nm else "", pro) if x]
                for ident in idents:
                    if re.search(r"\b" + ident + r"\b(?:\s+[a-z']+){0,2}\s+" + verb + r"\b", before):
                        side_strong = True
                    if re.search(r"^\s*,?\s*(?:" + ident + r"\s+(?:[a-z']+\s+){0,2}" + verb + r"|" + verb + r"\s+" + ident + r")\b", after):
                        side_strong = True
            if side_strong and not hero_direct:
                side_quote = True
                break
        if side_quote:
            break
    for i, b in enumerate(beats, 1):
        if len(re.findall(r'["“”]', b)) % 2:
            return False, f"Beat {i} has an unclosed quotation mark"
        narration = re.sub(r'"[^"]*"|“[^”]*”', " ", b)
        if not first_person_re.search(narration):
            return False, f"Beat {i} narration is not first-person POV (missing I/me/my/we/us/our outside quotes)"
    if not side_quote:
        return False, "Include at least one short double-quoted line spoken by PartnerName or ThirdName, attributed by name"
    active_narr = sum(1 for b in beats if active_narrator_re.search(re.sub(r'"[^"]*"|“[^”]*”', " ", b)))
    if active_narr < len(beats) - 2:
        return False, f"Narrator 'I'/'we' must perform the action in at least {len(beats) - 2}/{len(beats)} beats (got {active_narr})"
    for i, b in enumerate(beats, 1):
        sb = b.strip()
        if not re.search(r'[.!?…]["\'”’)\]]*$', sb):
            return False, f"Beat {i} missing ending punctuation"
        sb_core = re.sub(r'[.!?…"\'”’)\]]+\s*$', '', sb).rstrip()
        if re.search(r"\b(a|an|the|and|or|but|of|to|with|for|from|into|onto)$", sb_core, re.I):
            return False, f"Beat {i} ends mid-sentence: ...{sb_core[-28:]!r}"
    cast_names = {n.strip().lower() for n in prose["names"]}
    for i, b in enumerate(beats, 1):
        for m in re.finditer(r"\b(?:Mr|Mrs|Ms|Miss|Dr)\.?\s+([A-Z][a-z]+)\b", b):
            if m.group(1).lower() not in cast_names:
                return False, f"Beat {i} names uncast character {m.group(0)!r}"
    cast_genders = {prose["names"][j].strip().lower(): prose["genders"][j] for j in range(3)}
    rel = r"(?:little\s+|older\s+|younger\s+|big\s+)?(?:brother|sister|son|daughter|mother|father|cousin|aunt|uncle|grandma|grandpa|neighbor|neighbour|friend|partner|wife|husband)"
    for i, b in enumerate(beats, 1):
        low_b = strip_figurative(b).lower()
        for nm, gd in cast_genders.items():
            if gd not in ("male", "female"):
                continue
            wrong_words = r"(?:he|him|his|himself)" if gd == "female" else r"(?:she|her|hers|herself)"
            for m in re.finditer(r"\b" + re.escape(nm) + r"\b", low_b):
                clause = re.split(r"[.!?;]", low_b[m.end() : m.end() + 70])[0]
                if re.search(rf"\b{wrong_words}\b(?!\s+{rel}\b)", clause, re.I):
                    other_name = [n for n, g in cast_genders.items() if g != gd and re.search(r"\b" + re.escape(n) + r"\b", clause)]
                    if not other_name:
                        return False, f"Beat {i} misgenders {nm!r} ({gd})"
    hero_name = prose["names"][0].strip()
    if hero_name and hero_name.lower() not in ("i", "me"):
        hero_pat = re.compile(r"\b" + re.escape(hero_name.lower()) + r"\b", re.I)
        for i, b in enumerate(beats, 1):
            clean_b = strip_figurative(re.sub(r'"[^"]*"', " ", b))
            m = hero_pat.search(clean_b)
            if m and not re.search(
                r"\b(?:i am|i'm|my name is|call me|this is)\s*$", clean_b[max(0, m.start() - 18) : m.start()], re.I
            ):
                return False, f"Beat {i} refers to narrator-hero {hero_name!r} in third person"
    for ph in BANNED_PHRASES:
        if re.search(rf"\b{re.escape(ph)}\b", joined):
            return False, f"Banned phrase: {ph!r}"
    for pat in LITERARY_PATTERNS:
        if re.search(pat, joined, re.I):
            return False, f"Literary narration cliché (must sound like modern speech): {pat}"
    for uw in UNFILMABLE_WORDS:
        if re.search(rf"\b{re.escape(uw)}\b", joined):
            return False, f"Unfilmable word: {uw!r}"
    for pat in PROMPT_PATTERNS:
        if re.search(pat, joined):
            return False, f"Outline/prompt language in narration: {pat}"
    # POV lock: second-person address is forbidden in narration outside quoted dialogue.
    narration_only = re.sub(r'"[^"]*"|“[^”]*”', " ", joined)
    if re.search(r"\d", narration_only):
        return False, "Numerals are not allowed in narration (spell numbers as words)"
    if re.search(r"\b(?:you|your|yours|yourself|yourselves)\b", narration_only, re.I):
        return False, "POV lock: narration addresses the viewer as 'you' (keep first person)"
    return True, ""


def director_prompts(prose: dict, prop_key: str, pref_weather: str) -> tuple[str, str]:
    numbered = "\n".join(f"{i + 1}. {b}" for i, b in enumerate(prose["beats"]))
    system = "You are a film shot director. Return ONLY a valid JSON object matching every spoken beat accurately."
    user = f"""Direct these {len(prose['beats'])} spoken beats for '{prose['title']}'.
Cast: hero={prose['names'][0]} ('I'), partner={prose['names'][1]}, third={prose['names'][2]}.
Main prop={prop_key}. Signature weather={pref_weather}.

Beats:
{numbered}

Allowed values ONLY (closed manifest):
- beat: 1..7 (7-beat arc; acts follow beats 1-3, 4-6, 7-9, 10-12, 13-15, 16-19, 20-22)
- light: morning | day | golden | dusk | storm | snowy | sunrise (chronological: morning -> day -> golden -> dusk -> storm -> sunrise; LAST beat MUST be sunrise)
- weather: clear | rain | fog | snow | petals | leaves
- scene (must match its world):
  bridge_town: bridge_wide | duo_bridge | hero_cu | partner_cu | town_window | partner_alone | swing_park | bridge_run | climax_moment | tower_balcony | river_view | town_square | sunrise_wide
  forest_trail: forest_wide | forest_walk | forest_pond | forest_log | forest_cu
  cozy_room: room_wide | hearth_side | table_tea | room_window | room_cu
  harbor_street: harbor_wide | harbor_walk | pier_boat | lighthouse_view | harbor_cu
- who: duo | hero | partner | third | crowd | hero_third | partner_third
- actor: hero | partner | third (who performs the beat's main action)
- hero_action / partner_action / third_action: idle | walk | run | run_urgent | wave | sit | sit_chair_or_bench | sit_swing | sit_wall_slump | lie_side_by_side | hug_embrace | hand_hold | lean_comfort_or_kiss | push_door_open | walk_stairs | handover | handover_prop | hold_up | shiver | cry_sit | cry_kneel_or_hunch | cheer | look_back | kneel | polish_prop | open_prop
- hero_prop / partner_prop / third_prop: null | letter | umbrella | flower | teacup | bell | key | book | paper_boat | gift_box | lantern | broom | basket | bread | snowball | pinecone | blanket | spare_lamp
- hero_expr / partner_expr / third_expr: neutral | stern | angry | smirk | grin | laugh | nervous | shock | relief | smile | smile_closed | sad | cry | crying_stream | soft_smile | shy | determined
- mood: warm | gentle | sad | joy | tense | climax | hope
- sfx: null | lantern_chime | bell_toll | paper_boat | swing | heartbeat | shatter | birds | thunder | door_creak | door_knock | teacup_clink | hearth_crackle | waves | forest_leaves | footsteps_wood | footsteps_snow | footsteps_stone | whoosh | sparkle | wind_gust | thud | chime | rain
- shot_preset: establishing_wide | tracking_motion | macro_prop_insert | emotional_closeup | two_shot_height_contrast | over_shoulder | door_threshold_reveal | low_angle_sky | high_angle_sunrise_pullback
- speaker: narrator | hero | partner | third (who speaks this line; use partner/third for their quoted dialogue, narrator otherwise)
- pauseAfterMs: integer 250..700 (dramatic pause after this beat)
- diegetic: null | {{"kind":"counter","value":1,"label":"lanterns"}}
Pick actions the rig truly performs (sit_swing on the park swing, sit_chair_or_bench at table/hearth/log, hug_embrace, hand_hold, lean_comfort_or_kiss,
push_door_open, walk_stairs, handover_prop when handing a prop over, polish_prop, open_prop, cry_kneel_or_hunch).

Return ONLY JSON:
{{"shots":[{{"i":1,"beat":1,"act":1,"light":"morning","weather":"clear","scene":"bridge_wide","who":"duo","actor":"hero","hero_action":"idle","partner_action":"wave","third_action":"idle","hero_prop":null,"partner_prop":null,"third_prop":null,"hero_expr":"soft_smile","partner_expr":"smile","third_expr":"soft_smile","mood":"warm","sfx":null,"shot_preset":"establishing_wide","speaker":"narrator","pauseAfterMs":420,"diegetic":null}}]}}"""
    return system, user


PROP_KEYWORDS = [
    ("lantern", r"\blanterns?\b"),
    ("umbrella", r"\bumbrellas?\b"),
    ("letter", r"\b(letters?|postcards?|envelopes?|notes?)\b"),
    ("flower", r"\b(flowers?|tulips?|roses?|daisies|daisy|blossoms?)\b"),
    ("teacup", r"\b(teacups?|mugs?|cups?|tea|coffee|cocoa)\b"),
    ("bell", r"\bbells?\b"),
    ("key", r"\bkeys?\b"),
    ("book", r"\b(books?|notebooks?|journals?|diaries|diary)\b"),
    ("paper_boat", r"\bpaper boats?\b"),
    ("gift_box", r"\b(gifts?|parcels?|packages?)\b"),
    ("broom", r"\bbrooms?\b"),
    ("basket", r"\bbaskets?\b"),
    ("bread", r"\b(bread|loaf|loaves|crust|crusts|buns?|slices?)\b"),
    ("snowball", r"\bsnowballs?\b"),
    ("pinecone", r"\bpinecones?\b"),
    ("blanket", r"\b(blankets?|quilt)\b"),
    ("spare_lamp", r"\b(spare lamp|oil lamp)\b"),
]

HERO_PRO = re.compile(r"\b(?:i|i'm|i've|i'd|i'll|me|my|mine|myself)\b", re.I)
GROUP_PRO = re.compile(r"\b(?:we|us|our|ours|ourselves|each other)\b", re.I)
MALE_PRO = re.compile(r"\b(?:he|him|his|himself)\b", re.I)
FEMALE_PRO = re.compile(r"\b(?:she|her|hers|herself)\b", re.I)
PREP_BEFORE = re.compile(r"(?:\b(?:beside|next to|with|to|toward|towards|at|for|from|behind|near|around|before|after|over|under|into|onto|across|past|by|against)\s+(?:the\s+|a\s+|an\s+)?)$", re.I)

SIMILE_RE = re.compile(
    r"(?:\b(?:like|as if|as though|as when)\b|\b(?:harder|softer|louder|stronger|faster|quieter|brighter|warmer|colder)\s+than\b|\bmore\b[^.,;!?]{0,25}\bthan\b)[^.,;!?]*",
    re.I,
)

LOCATION_RULES = [
    ("cozy_room", "hearth_side", r"\b(fireplace|hearth|fire crackl\w*|warm fire)\b"),
    ("cozy_room", "table_tea", r"\b(tea table|table|cup of tea)\b"),
    ("cozy_room", "room_wide", r"\b(cottage room|living room|parlor|kitchen|armchair|indoors|inside the cottage|inside the room|our room|my room|cozy room|the cozy room)\b"),
    ("harbor_street", "lighthouse_view", r"\blighthouses?\b"),
    ("harbor_street", "pier_boat", r"(?<!paper )\b(pier|rowboats?|boats?|dock|moored|mooring|anchor(?:ed)?)\b"),
    ("harbor_street", "harbor_walk", r"\b(harbor lane|harbor street|waterfront lane|waterfront|harbor path)\b"),
    ("harbor_street", "harbor_wide", r"\b(harbor|harbour|sea wall|the bay|across the bay|calm sea|the sea|harborfront|waterfront)\b"),
    ("forest_trail", "forest_log", r"\b(mossy (?:wooden )?log|fallen log|log seat|the log)\b"),
    ("forest_trail", "forest_pond", r"\b(pond)\b"),
    ("forest_trail", "forest_walk", r"\b(forest trail|forest path|trail|hiking|hiked|path through the (?:woods|forest)|footbridge|wooden footbridge|forest bridge)\b"),
    ("forest_trail", "forest_wide", r"\b(forest|woods|pine trees|oaks|pines|treeline|tree line)\b"),
    ("bridge_town", "tower_balcony", r"\b(tower top|tower balcony|balcony of the tower|on the balcony|the balcony)\b"),
    ("bridge_town", "swing_park", r"\b(park swing|swings?|in the park|the park|playground)\b"),
    ("bridge_town", "town_square", r"\b(town square|market square|fountain|cobblestone square)\b"),
    ("bridge_town", "river_view", r"\b(riverbank|river bank|river's edge|river|water's edge)\b"),
    ("bridge_town", "town_square", r"\b(cobbles?(?!\s+bridge)|cobblestones?(?!\s+bridge)|stone square|town street)\b"),
    ("bridge_town", "bridge_wide", r"\b(bridge town|old bridge|chain bridge|bridge|wooden planks|planks|railing|archway|bridge towers?)\b"),
]

PROP_CUE_RE = re.compile(
    r"\b(clutch\w*|hold(?:s|ing)?|held|carry(?:ing)?|carried|grip(?:s|ping)?|hugg\w*|tuck\w*|kept|keeps?|keeping|"
    r"lift\w*|rais\w*|offer\w*|hand(?:s|ed|ing)?\b|hands?\s+(?:me|him|her|us|them|over|out|back)\b|giv\w*|gave|pass\w*|scoop\w*|wrap\w*|polish\w*|grab\w*|flicker\w*|trembl\w*|"
    r"pick\w*|wav\w*|accepted|shar\w*|sets?|pour\w*|stir\w*|drag\w*|pull(?:s|ed|ing)?|wore|wearing|plac(?:e|es|ed|ing)|read(?:s|ing)?|"
    r"leav(?:e|es|ing)|pocket\w*|bring(?:s|ing)?|slipped|hung|hang(?:s|ing)?|flar(?:e|es|ed|ing)|fit(?:s|ted)?|"
    r"\bey(?:e|es|ed|ing)\s+(?:the|a|an|his|her|my|their|it)\b|glow\w*|rattl\w*|palm\w*|cradl\w*|"
    r"throw\w*|retriev\w*|open\w*|unlock\w*|peek\w*|sticking|poking|lies\s+(?:a|an|the)|toss\w*|shown|showed|flapp\w*|"
    r"insert\w*|float\w*|glid\w*|sail\w*|balanc\w*|sip\w*|drink\w*|eat\w*|took|takes?|taking|broke|break\w*|"
    r"launch\w*|turn(?:s|ed|ing)?\b|"
    r"in\s+(?:(?:my|his|her|their|one|its)\s+)?hands?|hid(?:e|es|ing|den)?|fold\w*|clang\w*|clink\w*|jingl\w*|"
    r"spill\w*|light(?:s|ed|ing)?|slosh\w*)\b",
    re.I,
)
PROP_OFFER_RE = re.compile(
    r"\b(offer\w*|hand(?:s|ed|ing)?\b|hands?\s+(?:me|him|her|us|them|over|out|back)\b|pass(?:ed|ing)\b|held out|gave|given|slipped\b)",
    re.I,
)

ACTION_RULES = [
    ("push_door_open", r"\b(push(?:ed|ing|es)? (?:the |a )?door|pushed it open|opened the door|shov(?:ed|ing) (?:the |a )?door)\b"),
    ("cry_kneel_or_hunch", r"\b(knelt|kneeling|hunch(?:ed|ing)|doubled over|bent over (?:crying|sobbing))\b"),
    ("cry_sit", r"\b(cry|cried|crying|sobbing|tears|weeping)\b"),
    ("handover_prop", r"\b(handed (?:over|back)|passed (?:over|back)|gave back|hand(?:s|ed|ing)? (?:the )?(?:letter|key|bell|book|lantern|gift|box|bread|teacup|flower|boat|parcel|umbrella) (?:to|over to|back to))\b"),
    ("handover", r"\b(hand(?:s|ed|ing)?\b|hands?\s+(?:me|him|her|us|them|over|out|back)\b|hand(?:s|ed|ing)?\s+(?:the\s+)?(?:kid|child|boy|girl|neighbor|friend|[A-Z][a-z]+)\b|offers?|offered|offering|passed|passing|extended|"
                 r"held out|reach(?:ed|ing) out|slipped .{0,30}? (?:toward|to|into))\b|"
                 r"\bgave\b[^.!?]{0,30}\b(?:bread|loaf|crust|letter|flower|teacup|mug|bell|key|book|paper boat|gift|parcel|lantern|basket|umbrella|it|half|that|this)\b"),
    ("hug_embrace", r"\b(hugged (?:him|her|them|me|each other|tight|close)|embraced|wrapped (?:his|her|my|their) arms around|held (?:him|her|them) close)\b"),
    ("hand_hold", r"\b(held hands|held (?:her|his|my|their) hand|took (?:her|his|my) hand|hand in hand|hands? (?:locked|intertwined)|reached for (?:her|his|my) hand)\b"),
    ("lean_comfort_or_kiss", r"\b(leaned (?:her|his|my|their) head|leaned on|leaning on|rested (?:her|his|my|their) head|kissed|kiss on)\b"),
    ("lie_side_by_side", r"\b(lay (?:beside|next to|on the)|lying (?:beside|next to|on)|lain beside|stretched out beside)\b"),
    ("walk_stairs", r"\b(stairs?|staircase|climbed the steps)\b"),
    ("polish_prop", r"\b(polish(?:ed|ing)?|wiped (?:it|the)|rubbed (?:it|the)|shined (?:it|the)|buff(?:ed|ing))\b"),
    ("open_prop", r"\b(opened (?:the )?(?:lid|box|gift|parcel|envelope|letter|book|door)|unwrapped|untied (?:the )?(?:ribbon|string)|lifted the lid)\b"),
    ("kneel", r"\b(knelt|kneeling|bent down|scooping|scooped|picked up|bending down)\b"),
    ("shiver", r"\b(shiver(?:ed|ing|s)?|shaking|shook|shakes?|trembl\w*)\b"),
    ("run", r"\b(run(?:s|ning)?|ran|rush(?:ed|ing)?|raced|sprint(?:ed|ing)?|dash(?:ed|ing)?|hurried|bolted|stormed (?:home|off|away)|burst(?:s|ing)? (?:onto|into|out))\b"),
    ("walk", r"\b(walk(?:ed|ing|s)?|stroll(?:ed|ing)?|strid(?:e|es|ed|ing)|wandered|wandering|hiked|hiking|step(?:s|ped|ping)?|strolling|marched|marching)\b"),
    ("sit", r"\b(sat|sit|sits|sitting|seated)\b"),
    ("hold_up", r"\b(held up|holding up|held it up|lift(?:s|ed|ing)?\s+(?:the|a|an|it|up)\b|rais(?:e|es|ed|ing)?)\b"),
    ("wave", r"\b(wav(?:e|es|ed|ing)|beckon(?:ed|ing)?)\b"),
    ("look_back", r"\b(look(?:ed|ing)? back|glanc(?:ed|ing) back|turn(?:ed|ing) back)\b"),
    ("cheer", r"\b(cheer(?:ed|ing)?|laugh(?:s|ed|ing)?|giggl(?:e|es|ed|ing)|pushed each other|swung|joked)\b"),
]

INTERACTION_VERB_RE = re.compile(
    r"\b(handed|handing|offered|offering|gave|giving|passed|passing|held|holding|hugged|hugging|nudged|pushed|"
    r"showed|showing|told|asked|shared|sharing|waved to|waved at|smiled at|looked at|glanced at|watched|noticed|saw|"
    r"sat beside|stood beside|waited with|walked with|reached for|pulled|took|tossed to|accepted|"
    r"watch(?:es|ed|ing)?|notic(?:e|es|ed|ing)|hands?|offers?|offering|plac(?:e|es|ed|ing)|throws?|throwing|retriev\w*|open\w*|unlock\w*|"
    r"greet(?:s|ed|ing)?|pour(?:s|ed|ing)?|smil(?:e|es|ed|ing) at|nod(?:s|ded|ding)? at|"
    r"grab(?:s|bed|bing)?|reach(?:es|ed|ing)? for|stands? beside|leap(?:s|ed|ing)?|shield(?:s|ed|ing)?|laugh(?:s|ed|ing)? with|"
    r"hand(?:s|ed|ing)?\s+(?:me|him|her|us|them)|gift(?:ed|s|ing)?|ask(?:s|ed|ing)?|join(?:s|ed|ing)?|"
    r"whisper(?:s|ed|ing)?|panic(?:s|ked|king)?|recall(?:s|ed|ing)?|repl(?:y|ies|ied|ying)|answer(?:s|ed|ing)?|"
    r"catch(?:es)?|caught)\b",
    re.I,
)

ROLE_ALIASES = [
    ("partner", r"\bbell[\s-]?keepers?\b|\bbaker\b|\bcarpenter\b|\bbook[\s-]?lover\b"),
]

AMBIGUOUS_WORDS = {"rose", "grace", "hope", "june", "may", "mark", "frank", "max", "ben", "sam", "jack", "charlie", "eli"}


def strip_figurative(text: str) -> str:
    # Spoken dialogue / letter text does not put its props, weather or places on screen.
    text = re.sub(r"‘[^‘]{1,400}?’(?!\w)|“[^”]{1,400}”|\"[^\"]{1,400}\"|(?<!\w)'[^']{1,400}'(?!\w)", " ", text)
    text = (text.replace("\u2011", "-").replace("\u2010", "-").replace("\u2013", "-")
                .replace("\u2014", "-").replace("\u2019", "'").replace("\u2018", "'"))
    out = SIMILE_RE.sub(" ", text)
    # "than the waves against the pier" comparisons without -er adjective
    out = re.sub(r"\bthan\s+(?:the|a|an)\b[^.,;!?]*", " ", out, flags=re.I)
    return out


def _name_re(name: str) -> str:
    nm = name.strip().lower()
    parts = re.findall(r"[A-Z]?[a-z]+|[A-Z]+(?![a-z])", name.strip())
    if len(parts) > 1 and "".join(parts).lower() == nm.replace(" ", ""):
        # CamelCase role names ("CuriousKid") should match "curious kid" and "CuriousKid".
        return r"\b" + r"\s*".join(re.escape(pt.lower()) for pt in parts) + r"\b"
    return rf"\b{re.escape(nm)}\b"


def _role_names(prose: dict) -> dict[str, str]:
    return {role: prose["names"][i].strip() for i, role in enumerate(("hero", "partner", "third"))}


def _mentions(text: str, prose: dict, cast: dict, start_role: str | None = None) -> list[tuple[int, str, int]]:
    """Return ordered character mentions as (pos, role, end_pos), resolving pronouns against gender + nearest prior mention."""
    names = _role_names(prose)
    genders = {role: (cast.get(role) or {}).get("gender", "neutral") for role in ("hero", "partner", "third")}
    raw: list[tuple[int, str, str]] = []  # (pos, kind, payload)
    for role in ("hero", "partner", "third"):
        nm = names[role].lower()
        if not nm:
            continue
        for m in re.finditer(_name_re(nm), text, re.I):
            raw.append((m.start(), "role", role))
    for role, pat in ROLE_ALIASES:
        for m in re.finditer(pat, text, re.I):
            raw.append((m.start(), "role", role))
    for role in ("hero", "partner", "third"):
        nl = names[role].lower().replace(" ", "")
        if any(w in nl for w in ("kid", "child", "boy", "girl")):
            for m in re.finditer(r"\b(?:the\s+|a\s+|little\s+)?(?:kid|child|boy|girl)\b", text, re.I):
                raw.append((m.start(), "role", role))
        if any(w in nl for w in ("neighbor", "neighbour", "friend")):
            for m in re.finditer(r"\b(?:the\s+|a\s+|warm\s+)?(?:neighbor|neighbour|friend)\b", text, re.I):
                raw.append((m.start(), "role", role))
    for m in HERO_PRO.finditer(text):
        raw.append((m.start(), "role", "hero"))
    for m in GROUP_PRO.finditer(text):
        raw.append((m.start(), "group", m.group(0).lower()))
    for m in MALE_PRO.finditer(text):
        raw.append((m.start(), "pron", "male"))
    for m in FEMALE_PRO.finditer(text):
        raw.append((m.start(), "pron", "female"))
    raw.sort(key=lambda x: x[0])

    # nearest previously seen role across segments (start_role) for ambiguous pronouns
    recent = start_role
    mentions: list[tuple[int, str, int]] = []
    last_other: str | None = None
    for pos, kind, payload in raw:
        if kind == "role":
            role = payload
            # ignore "her" being both FEMALE_PRO and inside name? already distinct regex
            mentions.append((pos, role, pos + 1))
            last_other = role
            if role in ("partner", "third"):
                recent = role
        elif kind == "group":
            mentions.append((pos, "hero", pos + 1))
            if payload in ("we", "us", "our", "ours", "ourselves", "each other"):
                mentions.append((pos + 1, "partner", pos + 2))
        else:
            want = payload
            cands = [r for r in ("partner", "third") if genders.get(r) == want]
            if len(cands) == 1:
                role = cands[0]
            elif cands and last_other in cands:
                role = last_other
            elif cands:
                role = cands[0]
            elif last_other:
                role = last_other
            else:
                role = "partner"
            mentions.append((pos, role, pos + 1))
            recent = role
            last_other = role
    mentions.sort(key=lambda x: x[0])
    return mentions


def _subject(text: str, prose: dict, cast: dict, start_role: str | None, fallback: str) -> str:
    mentions = _mentions(text, prose, cast, start_role)
    for pos, role, _ in mentions:
        before = text[max(0, pos - 22) : pos]
        if PREP_BEFORE.search(before):
            continue
        # "My friend Mara arrives" -> the possessive "My" is not the subject.
        if re.match(r"(?:my|our|his|her|its|their|your)\b", text[pos : pos + 7], re.I):
            continue
        return role
    return fallback


def infer_location(clean: str, cur_world: str) -> tuple[str, str] | None:
    """Earliest real (non-simile) location phrase wins; returns (world, scene_base)."""
    low = clean.lower()
    # Job titles like "harbor keeper" are people, not places.
    low = re.sub(r"\bharbor[\s-]*(?:keeper|master|folk|worker|family)\b", "keeper", low)
    hits: list[tuple[int, int, str, str]] = []
    for prio, (world, scene, pat) in enumerate(LOCATION_RULES):
        for m in re.finditer(pat, low):
            hits.append((m.start(), prio, world, scene))
    # window only counts when someone is at/through it, not when thunder rattles the panes
    win_re = re.compile(
        r"\b(?:at|by|beside|from|through|near|against|outside|looking out(?: of)?|staring out(?: of)?|gazing out(?: of)?)\s+"
        r"(?:(?:the|a|an|her|his|my|our|their|its)\s+)?(?:(?:glowing|arched|cottage|little|small|town)\s+)?window\b|"
        r"\bwindow\s+(?:frame|sill|seat)\b",
        re.I,
    )
    if cur_world == "cozy_room" and re.search(r"\bwindow\b", low) and not win_re.search(low):
        hits.append((low.find("window"), 5, "cozy_room", "room_window"))
    for m in win_re.finditer(low):
        if re.search(r"\bcottage window\b|\btown window\b", low[max(0, m.start() - 8) : m.end()]):
            hits.append((m.start(), 5, "bridge_town", "town_window"))
        else:
            w = "cozy_room" if cur_world == "cozy_room" else "bridge_town"
            hits.append((m.start(), 5, w, "room_window" if w == "cozy_room" else "town_window"))
    # cobbles belong to whichever street world is active (harbor stays harbor, otherwise bridge town)
    harbor_ctx = bool(re.search(r"\b(harbor|harbour|waterfront|pier|rowboats?|dock|sea|bay|lighthouse)\b", low))
    for m in re.finditer(r"\b(cobbles?|cobblestones?)(?!\s+bridge)\b", low):
        if cur_world == "harbor_street" or harbor_ctx:
            hits.append((m.start(), 4, "harbor_street", "harbor_walk"))
        else:
            hits.append((m.start(), 4, "bridge_town", "town_square"))
    # "icy water" / "the water" stays in the active water world
    for m in re.finditer(r"\b(icy water|water's edge|the water|water)\b", low):
        if cur_world == "harbor_street":
            hits.append((m.start(), 4, "harbor_street", "harbor_wide"))
        elif cur_world == "bridge_town":
            hits.append((m.start(), 4, "bridge_town", "river_view"))
    if not hits:
        return None
    if re.search(r"\bpond\b", low) and re.search(r"\bfootbridge\b", low):
        hits.append((low.find("pond"), 6, "forest_trail", "forest_pond"))
    hits.sort(key=lambda h: (h[0], h[1]))
    world = hits[0][2]
    same = [h for h in hits if h[2] == world]
    if any(h[3] == "forest_pond" for h in same) and any(h[3] == "forest_walk" for h in same):
        return "forest_trail", "forest_pond"
    generic = {"room_wide", "forest_wide", "harbor_wide", "bridge_wide"}
    specific = [h for h in same if h[3] not in generic]
    pool = specific or same
    pool.sort(key=lambda h: (h[0], h[1]))
    return pool[0][2], pool[0][3]


def _who_for(text: str, clean: str, actor: str, prose: dict, cast: dict, start_role: str | None) -> str:
    names = _role_names(prose)
    txt = " ".join([text, clean])
    mentions = _mentions(txt, prose, cast, start_role)
    present = {role for _, role, _ in mentions}
    # "I" is always the hero, so ignore "her/his" self references if mis-resolved
    gm = GROUP_PRO.search(clean)
    first_actor_m = re.search(
        rf"\b(?:{re.escape(names['hero'].lower())}|{re.escape(names['partner'].lower())}|{re.escape(names['third'].lower())}|"
        r"i|me|my|he|him|his|she|her|hers)\b",
        clean,
        re.I,
    )
    group_leads = bool(gm) and (first_actor_m is None or gm.start() <= first_actor_m.start())
    group_active = group_leads or bool(
        re.search(
            r"(?<!where )(?<!when )(?<!that )(?<!remembering )(?<!reminding )\b(?:we|us|our)\s+"
            r"(?:all\s+)?(?:walked|sat|stood|laughed|shared|share|watched|ran|went|held|hugged|smiled|stayed|waited|talked|joked|pushed|swung|both|step(?:s|ped|ping)?|stroll(?:ed|ing)?|smil(?:e|ed|ing)|laugh(?:ed|ing)?|swing(?:s|ing)?|danc(?:e|ed|ing)|hung|hang(?:s|ing)?|plac(?:e|es|ed|ing)|put(?:s|ting)?)\b",
            clean,
            re.I,
        )
    )
    parts: set[str] = {actor}
    if actor != "hero" and GROUP_PRO.search(clean):
        parts.add("hero")
    for role in ("partner", "third"):
        nm = names[role]
        if nm and re.search(rf"\b{re.escape(nm)}\s+and\s+(?:i|me)\b|\b(?:i|me)\s+and\s+{re.escape(nm)}\b", clean, re.I):
            parts.add(role)
            parts.add("hero")
    if re.search(r"\b(?:between us|for us|with us|to us|at us)\b", clean, re.I):
        parts |= {"hero", "partner"}
    if re.search(r"\b(?:to me|with me|at me|for me)\b", clean, re.I):
        parts.add("hero")
    if actor != "hero" and re.search(r"\b(?:and|but|while|as|then)\s+i\b", clean, re.I):
        parts.add("hero")
    if group_active:
        parts |= {"hero", "partner"}
        if "third" in present and re.search(rf"\b{re.escape(names['third'].lower())}\b", clean, re.I):
            parts.add("third")
    else:
        # direct interaction adds the other participant on screen
        for m in INTERACTION_VERB_RE.finditer(clean):
            tail = clean[m.end() : m.end() + 55]
            tail = re.split(r"[,.;!?]", tail, maxsplit=1)[0]
            for pos, role, _ in _mentions(tail, prose, cast, actor):
                if role != actor and pos <= 45:
                    parts.add(role)
        # "Beside him, little Mara ..." / "with her" adds the companion explicitly
        for m in re.finditer(r"\b(?:beside|next to|with|alongside)\s+(him|her|me|them)\b", clean, re.I):
            pr = m.group(1).lower()
            if pr == "me":
                parts.add("hero")
            elif pr == "him":
                cands = [r for r in ("partner", "third") if (cast.get(r) or {}).get("gender") == "male"]
                parts.add(cands[0] if len(cands) == 1 else "partner")
            elif pr == "her":
                cands = [r for r in ("partner", "third") if (cast.get(r) or {}).get("gender") == "female"]
                parts.add(cands[0] if len(cands) == 1 else "third")
            else:
                parts |= {"partner", "third"}
    for pos0, role0, end0 in _mentions(clean, prose, cast, start_role):
        if role0 == actor or role0 in parts:
            continue
        if clean[end0 : end0 + 2].lower() == "'s":
            continue
        if PREP_BEFORE.search(clean[max(0, pos0 - 14) : pos0]):
            continue
        after = clean[end0 : end0 + 40]
        if re.match(
            r"^\s*(?:,\s*[^,]{1,22},\s*)?(?:[A-Za-z']+\s+){0,3}(?:is|are|was|were|has|have|had|looks?|seems?|smiles?|laughs?|giggles?|nods?|waves?|"
            r"asks?|says?|whispers?|shouts?|panics?|stares?|watches?|steps?|walks?|runs?|stands?|sits?|enters?|joins?|offers?|holds?|carries|catches?|caught|"
            r"brings?|takes?|grabs?|hugs?|pulls?|picks?|turns?|opens?|closes?|kneels?|falls?|comes?|goes?|follows?|waits?|stays?|feels?|"
            r"recalls?|answers?|replies?)\b",
            after,
            re.I,
        ):
            parts.add(role0)
    if re.search(r"\b(?:three of us|all three|the three of us|us three|we all|all of us)\b", clean, re.I):
        parts |= {"hero", "partner", "third"}
    parts = {p for p in parts if p in ("hero", "partner", "third")}
    if actor not in parts:
        parts.add(actor)
    key = tuple(sorted(parts))
    return {
        ("hero",): "hero",
        ("partner",): "partner",
        ("third",): "third",
        ("hero", "partner"): "duo",
        ("hero", "third"): "hero_third",
        ("partner", "third"): "partner_third",
        ("hero", "partner", "third"): "crowd",
    }.get(key, actor)


def _who_from_roles(parts: set[str]) -> str:
    parts = {p for p in parts if p in ("hero", "partner", "third")}
    key = tuple(sorted(parts))
    return {
        ("hero",): "hero",
        ("partner",): "partner",
        ("third",): "third",
        ("hero", "partner"): "duo",
        ("hero", "third"): "hero_third",
        ("partner", "third"): "partner_third",
        ("hero", "partner", "third"): "crowd",
    }.get(key, "hero")


def _action_span(clean: str) -> tuple[str, int | None, int | None]:
    for action, pat in ACTION_RULES:
        m = re.search(pat, clean, re.I)
        if m:
            return action, m.start(), m.end()
    return "idle", None, None


def parse_action(clean: str) -> str:
    return _action_span(clean)[0]


def _prop_owner(prop_text: str, pos: int, prose: dict, cast: dict, actor: str, start_role: str | None) -> tuple[str, bool]:
    window = prop_text[max(0, pos - 55) : pos]
    # In "Lily offers me a fresh loaf" / "hands me a key", the recipient pronoun is not the holder.
    owner_window = re.sub(
        r"\b(?:hand(?:s|ed|ing)?|offer(?:s|ed|ing)?|pass(?:es|ed|ing)?|extend(?:s|ed|ing)?|held out|reaching out)\s+"
        r"(?:me|him|her|us|them|(?:the\s+|a\s+)?(?:kid|child|boy|girl|neighbor|friend))\b[^.,;!?]{0,26}",
        " ",
        window,
        flags=re.I,
    )
    # possessive directly attached to the prop (Mara's lantern / her book / the bell-keeper's lantern)
    pron_poss = bool(re.search(r"\b(?:his|her|my|our|their)\s+(?:\w+\s+){0,2}$", window, re.I))
    name_poss = bool(re.search(r"(?:'s)\s*(?:\w+\s+){0,2}$", window, re.I))
    owner = actor
    possessive = pron_poss or name_poss
    owner_window = re.sub(
        r"\bmy\s+(?:[a-z']+\s+){0,2}(?:neighbor|neighbour|friend|partner|brother|sister|mother|father|grandma|grandpa|cousin|aunt|uncle)\b",
        " ",
        owner_window,
        flags=re.I,
    )
    if possessive:
        mentions = _mentions(owner_window, prose, cast, start_role)
        if mentions:
            owner = mentions[-1][1]
    else:
        wm = _mentions(owner_window, prose, cast, start_role)
        if wm:
            pos_m, role_m, _ = wm[-1]
            if PROP_CUE_RE.search(owner_window[pos_m:]):
                owner = role_m
    return owner, possessive


def _find_props(text: str, prose: dict, cast: dict, actor: str, start_role: str | None, main_prop: str | None = None) -> dict[str, str]:
    """Map role -> prop for props explicitly held/used in this beat."""
    low = text.lower()
    prop_text = re.sub(r"\bbell[\s-]*keepers?\b", "bellkeeper", low)
    prop_text = re.sub(r"\btea[\s-]*table\b", "table", prop_text)
    found: dict[str, list[tuple[int, str]]] = {}
    for prop, pat in PROP_KEYWORDS:
        for m in re.finditer(pat, prop_text):
            if re.search(r"\b(no|never|without|nothing|empty)\s+(?:a\s+|an\s+|the\s+)?$", prop_text[max(0, m.start() - 18) : m.start()]):
                continue
            before_prop = prop_text[max(0, m.start() - 42) : m.start()]
            if re.search(r"\b(?:story|tale|memory|thought|dream|idea|sound)\s+of\b[^.,;!?]{0,31}$", before_prop, re.I):
                continue
            around = prop_text[max(0, m.start() - 42) : min(len(prop_text), m.end() + 28)]
            owner, possessive = _prop_owner(prop_text, m.start(), prose, cast, actor, start_role)
            after = prop_text[m.end() : m.end() + 48]
            am2 = re.match(r"\s*(?:\w+\s+){0,2}(?:from|in|inside|on|of)\s+(?:the\s+)?([^.,;!?]{0,26})", after)
            if am2:
                am = _mentions(am2.group(1), prose, cast, actor)
                if am:
                    owner = am[0][1]
            cue_hit = bool(PROP_CUE_RE.search(around)) or bool(re.search(r"\bslipped\b.{0,25}\b(?:toward|to)\b", around))
            with_cue = bool(
                re.search(
                    r"\bwith\s+(?:a|an|the|his|her|my|our|their)\s+(?:\w+\s+){0,2}$",
                    prop_text[max(0, m.start() - 26) : m.start()],
                    re.I,
                )
            )
            has_cue = cue_hit or possessive or with_cue
            if not has_cue:
                continue
            score = (2 if possessive else 0) + (2 if cue_hit else 0) + (2 if PROP_OFFER_RE.search(around) else 0)
            found.setdefault(owner, []).append((score, prop))
    result: dict[str, str] = {}
    for role, items in found.items():
        items.sort(key=lambda x: (-x[0], 0 if main_prop and x[1] == main_prop else 1))
        result[role] = items[0][1]
    return result


def _choose_scene(clean: str, text_low: str, loc: tuple[str, str] | None, cur_world: str, who: str,
                  actor: str, action: str, prev_scene: str, prev_world: str, prev_had_loc: bool = False) -> tuple[str, str]:
    if loc:
        world, base = loc
        scene = base
        if base == "bridge_wide":
            if action == "run" and actor == "hero":
                scene = "bridge_run"
            else:
                scene = "duo_bridge" if prev_scene in ("bridge_wide", "duo_bridge") else "bridge_wide"
        elif base == "forest_wide" and action in ("walk", "run"):
            scene = "forest_walk"
        return scene_world(scene), scene

    # No explicit new place: stay in the same world and pick a matching shot type.
    single = who in ("hero", "partner", "third")
    if action in ("walk", "run") and cur_world == "forest_trail":
        return cur_world, "forest_walk"
    if action in ("walk", "run") and cur_world == "harbor_street":
        return cur_world, "harbor_walk"
    if action == "run" and cur_world == "bridge_town" and actor == "hero":
        return cur_world, "bridge_run"
    rooted = {"pier_boat", "river_view", "swing_park", "forest_pond", "forest_log", "hearth_side",
              "table_tea", "room_window", "town_window", "tower_balcony", "lighthouse_view", "town_square"}
    if prev_scene in rooted and prev_world == cur_world:
        return cur_world, prev_scene
    if single:
        close = {
            "bridge_town": "hero_cu" if actor == "hero" else "partner_cu",
            "forest_trail": "forest_cu",
            "cozy_room": "room_cu",
            "harbor_street": "harbor_cu",
        }[cur_world]
        return cur_world, close
    wide = {
        "bridge_town": "bridge_wide" if prev_scene != "bridge_wide" else "duo_bridge",
        "forest_trail": "forest_wide",
        "cozy_room": "room_wide",
        "harbor_street": "harbor_wide",
    }[cur_world]
    if cur_world == "bridge_town":
        wide = "duo_bridge" if prev_scene in ("bridge_wide", "duo_bridge") else "bridge_wide"
    return cur_world, wide


WHO_ROLES = {
    "duo": {"hero", "partner"},
    "hero": {"hero"},
    "partner": {"partner"},
    "third": {"third"},
    "crowd": {"hero", "partner", "third"},
    "hero_third": {"hero", "third"},
    "partner_third": {"partner", "third"},
}


def _time_word(txt: str, word_pat: str) -> bool:
    for m in re.finditer(word_pat, txt, re.I):
        before = txt[max(0, m.start() - 12) : m.start()]
        if re.search(r"\b(?:after|before|until|since)\s+$", before):
            continue
        return True
    return False


def apply_consistency(segs: list[dict], prose: dict, pref_weather: str, cast: dict | None = None, main_prop: str | None = None):
    n = len(segs)
    if cast is None:
        cast = {role: {"gender": prose["genders"][i]} for i, role in enumerate(("hero", "partner", "third"))}
    cur_world = "bridge_town"
    cur_weather = "clear"
    recent: str | None = None
    prev_actor, prev_who, prev_scene = "hero", "duo", ""
    prev_had_loc = False
    prev_rooted = False
    prev_light = "morning"
    prev_rank = -1.0
    last_exterior_world = "bridge_town"
    prop_counts: dict[str, int] = {}
    last_props: dict[str, str] = {}

    for i, s in enumerate(segs):
        original = s["text"]
        clean = strip_figurative(original)
        txt = clean.lower()
        recent_before = recent
        mentions = _mentions(clean, prose, cast, recent_before)
        for _, role, _ in mentions:
            if role in ("partner", "third"):
                recent = role

        loc = infer_location(clean, cur_world)
        base_actor = prev_actor
        if mentions:
            actor = _subject(clean, prose, cast, recent_before, prev_actor)
            base_actor = actor
            who = _who_for(original, clean, actor, prose, cast, recent_before)
            if prev_who == "crowd" and re.search(r"\btogether\b", txt, re.I) and who in ("duo", "hero_third", "partner_third"):
                who = "crowd"
        else:
            # Pure atmosphere line: show the hero (or the pair if they were together), never a random third party.
            actor = "hero"
            who = prev_who if prev_who in ("duo", "crowd", "hero_third", "partner_third") else "hero"
        if actor not in WHO_ROLES.get(who, {"hero", "partner"}):
            who = actor
        action, a_start, _ = _action_span(clean)
        if mentions and a_start is not None:
            before = clean[max(0, a_start - 45) : a_start]
            if not GROUP_PRO.search(before):
                cand = [m for m in mentions if m[2] <= a_start and m[0] >= a_start - 45]
                if cand:
                    pos0, role0, _ = cand[-1]
                    snip = clean[pos0 : pos0 + 28]
                    possessive_det = bool(re.match(r"(?:his|her|my|our|their|your)\s+\w+", snip, re.I))
                    if not possessive_det and not PREP_BEFORE.search(clean[max(0, pos0 - 22) : pos0]):
                        actor = role0
        if mentions and actor != base_actor:
            who = _who_for(original, clean, actor, prose, cast, recent_before)
            if prev_who == "crowd" and re.search(r"\btogether\b", txt, re.I) and who in ("duo", "hero_third", "partner_third"):
                who = "crowd"
            if actor not in WHO_ROLES.get(who, {"hero", "partner"}):
                who = actor

        world, scene = _choose_scene(clean, txt, loc, cur_world, who, actor, action, prev_scene, cur_world, prev_had_loc)
        # keep motion continuity for beats describing the run itself ("footsteps splashed...")
        if loc is None and action == "idle" and prev_scene == "bridge_run" and actor == "hero" and re.search(
            r"\b(footsteps?|splash\w*|puddle\w*|pounded|pounding)\b", txt
        ):
            scene, action, world = "bridge_run", "run", "bridge_town"
        if world == "bridge_town" and action == "run" and actor == "hero" and re.search(r"\bbridge\b", txt):
            scene = "bridge_run"
        # Contact-pose refinement based on the location the beat actually happens in.
        if action == "sit":
            if scene == "swing_park":
                action = "sit_swing"
            elif re.search(r"\b(wall|slumped|slump|doorstep|porch|kerb|curb)\b", txt):
                action = "sit_wall_slump"
            elif scene in ("hearth_side", "table_tea", "room_wide", "forest_log") or re.search(r"\b(bench|chair|armchair|couch|sofa|log)\b", txt):
                action = "sit_chair_or_bench"
        if action == "cheer" and scene == "swing_park":
            action = "sit_swing"

        # Sunrise / open sky / open water beats can never be staged inside the cozy room.
        if world == "cozy_room" and (
            _time_word(txt, r"\b(dawn|daybreak|first light|sunrise)\b")
            or re.search(r"\b(open sky|clear sky|sky above|over the water|across the water|across the bay|over the river|above the river)\b", txt)
        ):
            world = last_exterior_world
            if world == "harbor_street":
                scene = "harbor_wide"
            elif world == "forest_trail":
                scene = "forest_wide"
            else:
                scene = "sunrise_wide"
            s["world"], s["scene"] = world, scene
        else:
            s["world"], s["scene"] = world, scene
        cur_world = world
        if world != "cozy_room":
            last_exterior_world = world

        # Light: trust explicit narration cues, otherwise keep the director's time-of-day arc
        light = s.get("light") if s.get("light") in VALID_LIGHTS else "day"
        if _time_word(txt, r"\bmorning\b") and not re.search(r"\b(?:every|each)\s+(?:\w+\s+){0,2}morning\b", txt):
            light = "morning"
        if _time_word(txt, r"\b(?:dusk|evening|twilight|sunset)\b"):
            light = "dusk"
        if _time_word(txt, r"\b(dawn|daybreak|first light)\b") or _time_word(txt, r"\bsunrise\b"):
            light = "sunrise"
        if (
            re.search(r"\b(?:that night|tonight|night|midnight)\b", txt)
            and not _time_word(txt, r"\bmorning\b")
            and not _time_word(txt, r"\b(?:dusk|evening|twilight|sunset)\b")
            and not _time_word(txt, r"\b(dawn|daybreak|first light|sunrise)\b")
        ):
            light = "dusk"
        if re.search(r"\b(thunder|lightning|storm clouds|wind howled|howled|gust|shattered)\b", txt):
            light = "storm"

        # Weather: only show what the narration says/keeps; never flip rain<->snow randomly
        weather = cur_weather
        snow_hit = bool(re.search(r"\b(snow|snowing|snowflakes?|snowstorm|frost)\b", txt)) and not re.search(
            r"\b(melt|melted|melting)\b", txt
        )
        rain_hit = bool(re.search(r"\b(rain|raining|downpour|drenched|soaked|puddles?|drizzle|storm clouds)\b", txt))
        if snow_hit:
            weather = "snow"
        elif rain_hit:
            weather = "rain"
        elif re.search(r"\b(fog|foggy|mist|misty)\b", txt):
            weather = "fog"
        elif re.search(
            r"\b(?:petals?\s+(?:fall|falls|falling|drift|drifts|drifting|swirl|swirls|swirling|flutter\w*|float\w*|blow\w*|danc\w*)|"
            r"(?:falling|drifting|swirling|fluttering|blowing)\s+(?:\w+\s+)?petals?)\b",
            txt,
        ):
            weather = "petals"
        elif re.search(r"\b(autumn leaves|falling leaves|leaves fell|leaves drifting|leaves are falling)\b", txt):
            weather = "leaves"
        if re.search(
            r"\b(storm (?:subsid\w*|fades?|passes|breaks)|rain (?:stops?|fades?|eases?|clears?|dies)|clouds? (?:part|clear|break)|"
            r"sky (?:brightens|clears)|sun(?:light)? (?:breaks|peeks|returns|comes out))\b",
            txt,
        ) and not snow_hit:
            weather = "clear"
            if light == "storm":
                light = "golden"
        if weather == "snow" and light in ("morning", "day") and prev_rank <= TIME_RANK["day"]:
            light = "snowy"
        if re.search(r"\b(thunder|lightning)\b", txt):
            light = "storm"
            weather = "snow" if snow_hit else "rain"
        explicit_beat_wx = (
            snow_hit
            or rain_hit
            or bool(re.search(r"\b(fog|foggy|mist|misty)\b", txt))
            or bool(re.search(r"\b(?:petals?|leaves?)\b", txt))
        )
        if light == "storm" and not explicit_beat_wx and weather in ("clear", "leaves", "petals"):
            weather = "rain"
        if light == "sunrise" and i < n - 1 and not (
            _time_word(txt, r"\b(dawn|daybreak|first light)\b") or _time_word(txt, r"\bsunrise\b")
        ):
            light = "golden"
        explicit_wx = snow_hit or rain_hit or bool(re.search(r"\b(fog|foggy|mist|misty)\b", txt))
        if light == "sunrise" and weather in ("rain", "snow", "fog") and not explicit_wx:
            weather = "clear"
        # Chronological time-of-day guard: never flip back to an earlier time without a flashback prompt.
        explicit_dawn = _time_word(txt, r"\b(dawn|daybreak|first light)\b") or _time_word(txt, r"\bsunrise\b")
        if light == "sunrise" and not explicit_dawn and i < n - 1:
            light = "golden"
        if light == "sunrise" and i < n - 3:
            light = prev_light if prev_rank > TIME_RANK.get("golden", 0.5) else "golden"
        rank = TIME_RANK.get(light, 0.3)
        if prev_rank >= 0 and rank < prev_rank - 1e-9:
            light = prev_light
            rank = TIME_RANK.get(light, prev_rank)
        prev_light, prev_rank = light, rank
        cur_weather = weather
        s["light"], s["weather"] = light, weather
        s["time_of_day"] = "morning" if light == "snowy" else light

        # Props: only what a visible character is actually holding/using in this beat
        props = _find_props(clean, prose, cast, actor, recent_before, main_prop)
        if not props and action in ("handover", "hold_up") and re.search(r"\b(it|its|half|that|this)\b", txt):
            if last_props.get(actor):
                props[actor] = last_props[actor]
        visible_roles = set(WHO_ROLES.get(who, {"hero", "partner"}))
        if props:
            for owner in list(props):
                if owner not in visible_roles:
                    visible_roles.add(owner)
            if action == "handover" and len(props) == 1:
                owner = next(iter(props))
                if owner != actor:
                    actor = owner
            visible_roles.add(actor)
            who = _who_from_roles(visible_roles)
        for role in list(props):
            if role not in visible_roles:
                props.pop(role)
        last_props = dict(props)

        actions = {"hero": "idle", "partner": "idle", "third": "idle"}
        actions[actor] = action
        if scene == "swing_park":
            if actions[actor] in ("idle", "cheer", "sit"):
                actions[actor] = "sit_swing"
            for role in visible_roles:
                if role != actor and actions[role] in ("sit", "sit_swing"):
                    actions[role] = "idle"
        if scene == "forest_log" and actions[actor] == "idle":
            actions[actor] = "sit_chair_or_bench"
        if scene in ("hearth_side", "table_tea") and actions[actor] in ("sit", "idle") and action in ("sit", "sit_chair_or_bench"):
            actions[actor] = "sit_chair_or_bench"

        s["who"], s["actor"] = who, actor
        s["hero_action"], s["partner_action"], s["third_action"] = actions["hero"], actions["partner"], actions["third"]

        # Strict held-prop ownership transfer on handover beats.
        if action in ("handover", "handover_prop") and props:
            receivers = [r for r in visible_roles if r != actor]
            if receivers:
                recv = receivers[0]
                held_by_actor = props.get(actor)
                if held_by_actor and not props.get(recv):
                    props.pop(actor, None)
                    props[recv] = held_by_actor
                    s["prop_transfer"] = {"prop": held_by_actor, "from": actor, "to": recv}
                else:
                    # Receiver already holds the handed item: record the ownership hand-off.
                    handed = props.get(recv) or held_by_actor
                    if handed:
                        if props.get(actor) == handed:
                            props.pop(actor, None)
                        s["prop_transfer"] = {"prop": handed, "from": actor, "to": recv}
        s["hero_prop"] = props.get("hero")
        s["partner_prop"] = props.get("partner")
        s["third_prop"] = props.get("third")
        for role in ("hero", "partner", "third"):
            if props.get(role):
                prop_counts[props[role]] = prop_counts.get(props[role], 0) + 1

        # Tagged multi-voice speaker for this beat (director tag only honored for quoted dialogue).
        direct_speaker = s.get("speaker") if s.get("speaker") in VALID_SPEAKERS else None
        if direct_speaker in ("hero", "partner", "third") and not _quote_spans(original):
            direct_speaker = None
        s["speaker"] = direct_speaker or _detect_speaker(original, actor, prose, prev_actor)

        # Optional diegetic state/counter prop (defaults to a running count of the visible primary prop).
        dieg = s.get("diegetic")
        valid_kinds = ("lantern_lit", "box_open", "note_found", "counter")
        if not (isinstance(dieg, dict) and dieg.get("kind") in valid_kinds and isinstance(dieg.get("value"), (int, float))):
            dieg = None
            visible_props = [p for p in props.values() if p]
            if visible_props:
                primary = visible_props[0]
                if primary == "lantern":
                    dieg = {"kind": "lantern_lit", "value": 1, "label": "lantern"}
                elif primary == "gift_box" and action == "open_prop":
                    dieg = {"kind": "box_open", "value": 1, "label": "box"}
                elif primary == "letter" and action in ("open_prop", "hold_up"):
                    dieg = {"kind": "note_found", "value": 1, "label": "note"}
                else:
                    dieg = {"kind": "counter", "value": prop_counts.get(primary, 1), "label": primary}
        s["diegetic"] = dieg

        # Mood-safe expressions
        if action == "cry_sit" or re.search(r"\b(cry|crying|cried|tears?|alone|sorry|hurt|regret|lost|missed|awful|broke|broken)\b", txt):
            s["mood"] = "sad"
            for role in ("hero", "partner", "third"):
                if s.get(f"{role}_expr") in ("laugh", "grin", "smirk", "smile"):
                    s[f"{role}_expr"] = "sad"
            if actor == "partner" or (s.get("partner_expr") == "smile"):
                pass
        elif re.search(r"\b(storm|thunder|scared|panic|danger|shout|raced|slipped|shattered|warning|pounding)\b", txt) and s.get("mood") not in ("joy", "hope", "climax"):
            s["mood"] = "tense"
            for role in ("hero", "partner", "third"):
                if s.get(f"{role}_expr") in ("laugh", "grin", "smirk"):
                    s[f"{role}_expr"] = "nervous"
        if re.search(r"\b(laugh\w*|giggl\w*|grin\w*)\b", txt) and s.get("mood") != "sad":
            s[f"{actor}_expr"] = "laugh"
            if s.get("mood") in ("sad", "tense"):
                s["mood"] = "joy"
        elif re.search(r"\b(shock\w*|surpris\w*|stunned|startled)\b", txt):
            s[f"{actor}_expr"] = "shock"
        elif re.search(r"\b(stern|grumpy|scowl\w*|frown\w*|strict|guardianship|muttered)\b", txt):
            s[f"{actor}_expr"] = "stern"
        # SFX tied to props, weather and location
        sfx = s.get("sfx") if s.get("sfx") in VALID_SFX else None
        if any(p == "bell" for p in props.values()):
            sfx = "bell_toll"
        elif any(p == "teacup" for p in props.values()):
            sfx = sfx or "teacup_clink"
        elif any(p == "lantern" for p in props.values()):
            sfx = sfx or "lantern_chime"
        elif any(p == "paper_boat" for p in props.values()):
            sfx = sfx or "paper_boat"
        if re.search(r"\bthunder|lightning\b", txt):
            sfx = "thunder"
        if not sfx:
            if scene == "hearth_side":
                sfx = "hearth_crackle"
            elif scene in ("pier_boat", "harbor_wide", "lighthouse_view"):
                sfx = "waves"
            elif scene.startswith("forest_") or scene == "forest_walk":
                sfx = "forest_leaves"
            elif scene == "swing_park":
                sfx = "swing"
            elif action in ("walk", "run"):
                sfx = "footsteps_snow" if weather == "snow" else "footsteps_wood" if world == "bridge_town" else "footsteps_stone"
        s["sfx"] = sfx
        s["thunder"] = bool(re.search(r"\bthunder|lightning\b", txt))
        s["rain"] = weather == "rain"

        # Expressive pacing
        if scene == "bridge_run":
            s["rate"], s["pitch"], s["pause_after"] = "+12%", "-1Hz", 0.30
            s["sfx"] = s["sfx"] or "heartbeat"
        elif scene == "climax_moment":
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
        pause_ms = _clamp_pause_ms(s.get("pauseAfterMs"), s["pause_after"])
        s["pauseAfterMs"] = pause_ms
        s["pause_after"] = round(pause_ms / 1000.0, 3)

        prev_actor, prev_who, prev_scene = actor, who, scene
        prev_had_loc = loc is not None
        rooted_scenes = {"pier_boat", "river_view", "swing_park", "forest_pond", "forest_log", "hearth_side",
                         "table_tea", "room_window", "town_window", "tower_balcony", "lighthouse_view", "town_square"}
        prev_rooted = scene in rooted_scenes and (loc is not None or prev_rooted)

    # Final beat: sunrise in the world the story actually ended in (never teleport worlds)
    last = segs[-1]
    last["light"] = "sunrise"
    last_low = strip_figurative(last["text"]).lower()
    if re.search(r"\b(snow|snowing|snowflakes?|snowstorm)\b", last_low) and not re.search(r"\b(melt|melted|melting)\b", last_low):
        last["weather"] = "snow"
    elif re.search(r"\b(rain|raining|downpour|drizzle)\b", last_low):
        last["weather"] = "rain"
    elif re.search(r"\b(fog|foggy|mist|misty)\b", last_low):
        last["weather"] = "fog"
    else:
        last["weather"] = "clear"
    last["rain"], last["thunder"] = last["weather"] == "rain", False
    if last["weather"] == "clear":
        last["sfx"] = "birds"
    last["mood"] = "hope"
    last["rate"], last["pitch"], last["pause_after"] = "+3%", "-1Hz", 0.70
    last["pauseAfterMs"] = 700
    last["light"] = "sunrise"
    last["time_of_day"] = "sunrise"
    # Sunrise finales always happen outdoors (never clipped against the cozy window).
    if last["world"] == "cozy_room":
        last["world"] = last_exterior_world
    final_world = last["world"]
    last["scene"] = {
        "bridge_town": "sunrise_wide",
        "forest_trail": "forest_wide",
        "cozy_room": "sunrise_wide",
        "harbor_street": "harbor_wide",
    }[final_world]
    if last["who"] not in ("crowd",):
        last["who"] = "duo"
        if last["actor"] == "third":
            last["actor"] = "hero"
        last["third_prop"] = None
    last["hero_action"], last["partner_action"] = "idle", "idle"
    last["third_action"] = "idle"
    last["speaker"] = "narrator"


def _detect_speaker(text: str, actor: str, prose: dict, prev_actor: str) -> str:
    quotes = _quote_spans(text)
    if not quotes:
        return "narrator"
    names = [n.strip().lower() for n in prose["names"]]
    genders = [g.lower() for g in prose["genders"]]
    verb = r"(?:said|asked|whispered|shouted|murmured|replied|called|answered|told|laughed|cried|yelled|snapped|added)"
    for qs, qe, _ in quotes:
        before = text[:qs]
        for cut in re.finditer(r"[.!?]\s+", before):
            before = before[cut.end():]
        before = re.sub(r'"[^"]*"|“[^”]*”', " ", before).lower()[-80:]
        after = text[qe:qe + 55]
        end = re.search(r"[.!?]", after)
        after = (after[:end.start()] if end else after).lower()
        # First-person attribution ('I ... shouted,' / '"..." I said') beats distant side names.
        verbs_b = list(re.finditer(r"\b" + verb + r"\b", before))
        hero_d = (len(before) - verbs_b[-1].end()) if verbs_b and re.search(r"\bi\b", before[:verbs_b[-1].start()]) else None
        m = re.search(r"^\s*,?\s*(?:and\s+)?(?:i\s+" + verb + r"|" + verb + r"\s+i)\b", after)
        if m:
            hero_d = m.start() if hero_d is None else min(hero_d, m.start())
        cands: list[tuple[float, str]] = []
        if hero_d is not None:
            cands.append((hero_d, "narrator"))
        for role_i, role in ((1, "partner"), (2, "third")):
            best = None
            nm = names[role_i]
            if nm:
                for mm in re.finditer(rf"\b{re.escape(nm)}\b", before):
                    d = len(before) - mm.end()
                    best = d if best is None else min(best, d)
                for mm in re.finditer(rf"\b{re.escape(nm)}\b", after):
                    best = mm.start() if best is None else min(best, mm.start())
            g = genders[role_i]
            if g in ("male", "female"):
                pro = r"(?:he|she)"
                for mm in re.finditer(r"\b" + pro + r"\b(?:\s+[a-z']+){0,3}\s+" + verb + r"\b|\b" + verb + r"\b\s+" + pro + r"\b", before):
                    d = len(before) - mm.end()
                    best = d if best is None else min(best, d)
                for mm in re.finditer(r"\b(?:he|she)\b(?:\s+[a-z']+){0,2}\s+" + verb + r"\b|\b" + verb + r"\b\s+(?:he|she)\b", after):
                    best = mm.start() if best is None else min(best, mm.start())
            if best is not None:
                cands.append((best, role))
        if cands:
            cands.sort(key=lambda x: (x[0], 0 if x[1] != "narrator" else 1))
            return cands[0][1]
    if actor in ("partner", "third"):
        return actor
    return "narrator"


def _clamp_pause_ms(v, fallback_s: float) -> int:
    try:
        ms = int(round(float(v)))
    except Exception:
        ms = int(round(fallback_s * 1000))
    return max(250, min(700, ms))


def assemble_story(prose: dict, shots_obj: dict, arch_key: str, prop_key: str, pref_weather: str, rng: random.Random) -> dict:
    raw_shots = shots_obj.get("shots", []) if isinstance(shots_obj, dict) else []
    n = len(prose["beats"])
    segs = []
    for idx, beat in enumerate(prose["beats"]):
        rs = raw_shots[idx] if idx < len(raw_shots) and isinstance(raw_shots[idx], dict) else {}
        arc = scene_arc_beat(idx, n)
        act = arc["id"]
        def_light = arc["time"] if arc["time"] in VALID_LIGHTS else "day"
        light = rs.get("light") if rs.get("light") in VALID_LIGHTS else def_light
        weather = rs.get("weather") if rs.get("weather") in VALID_WEATHERS else "clear"
        scene = rs.get("scene") if rs.get("scene") in VALID_SCENES else ("bridge_wide" if idx in (0, n - 1) else "duo_bridge")
        speaker = rs.get("speaker") if rs.get("speaker") in VALID_SPEAKERS else "narrator"
        preset = rs.get("shot_preset") if rs.get("shot_preset") in VALID_PRESETS else None
        dieg = rs.get("diegetic") if isinstance(rs.get("diegetic"), dict) else None
        pause_ms = _clamp_pause_ms(rs.get("pauseAfterMs"), 0.45)
        segs.append({
            "id": f"s{idx + 1:02d}",
            "act": act,
            "beat": arc["id"],
            "arc_name": arc["name"],
            "time_of_day": def_light,
            "world": SCENE_WORLD.get(scene, scene_world(scene)),
            "light": light,
            "weather": weather,
            "scene": scene,
            "who": rs.get("who") if rs.get("who") in VALID_WHO else "duo",
            "actor": rs.get("actor") if rs.get("actor") in VALID_ACTORS else "hero",
            "hero_action": rs.get("hero_action") if rs.get("hero_action") in VALID_ACTIONS else "idle",
            "partner_action": rs.get("partner_action") if rs.get("partner_action") in VALID_ACTIONS else "idle",
            "third_action": rs.get("third_action") if rs.get("third_action") in VALID_ACTIONS else "idle",
            "hero_prop": rs.get("hero_prop") if rs.get("hero_prop") in VALID_PROPS else None,
            "partner_prop": rs.get("partner_prop") if rs.get("partner_prop") in VALID_PROPS else None,
            "third_prop": rs.get("third_prop") if rs.get("third_prop") in VALID_PROPS else None,
            "hero_expr": rs.get("hero_expr") if rs.get("hero_expr") in VALID_EXPRS else "soft_smile",
            "partner_expr": rs.get("partner_expr") if rs.get("partner_expr") in VALID_EXPRS else "smile",
            "third_expr": rs.get("third_expr") if rs.get("third_expr") in VALID_EXPRS else "soft_smile",
            "mood": rs.get("mood") if rs.get("mood") in VALID_MOODS else "warm",
            "speaker": speaker,
            "shot_preset": preset,
            "diegetic": dieg,
            "pauseAfterMs": pause_ms,
            "pause_after": round(pause_ms / 1000.0, 3),
            "rate": "+5%",
            "pitch": "-1Hz",
            "rain": weather == "rain",
            "thunder": False,
            "sfx": rs.get("sfx") if rs.get("sfx") in VALID_SFX else None,
            "text": beat,
        })
    story_text = " ".join(prose["beats"])
    cast = {
        role: build_character_look(prose["names"][i], prose["genders"][i], role, story_text, rng)
        for i, role in enumerate(("hero", "partner", "third"))
    }
    apply_consistency(segs, prose, pref_weather, cast, prop_key)
    sid = f"{datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%d')}_{slugify(prose['title'])}"
    voices = MANIFEST["voices"]
    narr = voices["narrator"]
    if (cast.get("hero") or {}).get("gender") == "female":
        story_voice = narr.get("edge_female", narr["edge"])
        story_fbs = narr.get("edge_fallbacks_female", narr["edge_fallbacks"])
        story_kokoro = narr.get("kokoro_female", narr["kokoro"])
    else:
        story_voice, story_fbs, story_kokoro = narr["edge"], narr["edge_fallbacks"], narr["kokoro"]
    return {
        "id": sid,
        "title": prose["title"],
        "kicker": "IN THIS TOWN",
        "archetype": arch_key,
        "prop_focus": prop_key,
        "premise": prose["premise"],
        "schema_version": 2,
        "arc_beats": [a["name"] for a in ARC_BEATS],
        "voice": story_voice,
        "voice_fallbacks": story_fbs,
        "kokoro_fallback": story_kokoro,
        "cast": cast,
        "segments": segs,
    }


def validate_visual_match(segs: list[dict], prose: dict, cast: dict | None = None) -> list[str]:
    """Fail loudly if any rendered visual field contradicts the spoken beat."""
    errors: list[str] = []
    cur_world = "bridge_town"
    for i, s in enumerate(segs):
        clean = strip_figurative(s["text"])
        low = clean.lower()
        tag = f"seg {i + 1}"
        actor, who = s.get("actor"), s.get("who")
        if who not in WHO_ROLES:
            errors.append(f"{tag}: bad who={who!r}")
        elif actor not in WHO_ROLES[who]:
            errors.append(f"{tag}: actor {actor} hidden by who={who}")
        loc = infer_location(clean, cur_world)
        if loc and s["world"] != scene_world(loc[1]):
            errors.append(f"{tag}: narration is in {loc[0]}/{loc[1]} but visual is {s['world']}/{s['scene']}")
        if not loc and i > 0 and s["world"] not in VALID_WORLDS:
            errors.append(f"{tag}: invalid world {s['world']!r}")
        cur_world = s["world"]

        prop_text = re.sub(r"\bbell[\s-]*keepers?\b", "bellkeeper", low)
        prop_text = re.sub(r"\btea[\s-]*table\b", "table", prop_text)
        for role in ("hero", "partner", "third"):
            p = s.get(f"{role}_prop")
            if not p:
                continue
            pat = dict(PROP_KEYWORDS).get(p)
            if not pat or not re.search(pat, prop_text):
                if not re.search(r"\b(it|its|half|that|this)\b", low):
                    errors.append(f"{tag}: {role} holds {p} which narration never mentions")
            if role not in WHO_ROLES.get(who, set()):
                errors.append(f"{tag}: prop on hidden {role} ({who})")

        # weather must not contradict explicit words
        snow_hit = bool(re.search(r"\b(snow|snowing|snowflakes?|snowstorm|frost)\b", low)) and not re.search(r"\b(melt|melted|melting)\b", low)
        rain_hit = bool(re.search(r"\b(rain|raining|downpour|drenched|soaked|puddles?|drizzle)\b", low))
        sunrise_clear = s["light"] == "sunrise" and s["weather"] == "clear"
        if snow_hit and s["weather"] != "snow" and not sunrise_clear:
            errors.append(f"{tag}: narration says snow but weather={s['weather']}")
        if rain_hit and not snow_hit and s["weather"] != "rain" and not sunrise_clear:
            errors.append(f"{tag}: narration says rain but weather={s['weather']}")
        if re.search(r"\b(fog|foggy|mist|misty)\b", low) and not (snow_hit or rain_hit) and s["weather"] != "fog" and not sunrise_clear:
            errors.append(f"{tag}: narration says fog/mist but weather={s['weather']}")
        if _time_word(low, r"\b(?:dusk|evening|twilight|sunset)\b") and s["light"] != "dusk":
            errors.append(f"{tag}: narration says dusk/evening but light={s['light']}")
        if _time_word(low, r"\bmorning\b") and not re.search(r"\b(?:every|each)\s+(?:\w+\s+){0,2}morning\b", low) and s["light"] not in ("morning", "snowy", "sunrise"):
            errors.append(f"{tag}: narration says morning but light={s['light']}")
    # POV lock: no second-person address outside quoted dialogue.
    narration = re.sub(r'"[^"]*"|“[^”]*”', " ", " ".join(segs[i]["text"] for i in range(len(segs))))
    if re.search(r"\b(?:you|your|yours|yourself|yourselves)\b", narration, re.I):
        errors.append("POV lock: narration addresses the viewer as 'you'")
    # Chronological time-of-day progression.
    prev_rank = -1.0
    for i, s in enumerate(segs):
        tod = s.get("time_of_day") or s.get("light") or "day"
        rank = TIME_RANK.get(s.get("light", "day"), TIME_RANK.get(tod, 0.3))
        if rank < prev_rank - 1e-9:
            errors.append(f"seg {i + 1}: time-of-day flips backwards ({s.get('light')} rank {rank:.2f} < {prev_rank:.2f})")
        if rank > prev_rank:
            prev_rank = rank
        if s.get("speaker", "narrator") not in VALID_SPEAKERS:
            errors.append(f"seg {i + 1}: bad speaker {s.get('speaker')!r}")
    # Sunrise finales and any sunrise/dawn beat must be exterior.
    last = segs[-1]
    if last.get("light") != "sunrise":
        errors.append("final beat is not sunrise")
    if last.get("world") == "cozy_room" or last.get("scene") in ("room_wide", "room_window", "room_cu", "hearth_side", "table_tea"):
        errors.append(f"finale must be exterior, got {last.get('world')}/{last.get('scene')}")
    for i, s in enumerate(segs):
        low = strip_figurative(s["text"]).lower()
        if s.get("light") == "sunrise" and s.get("world") == "cozy_room":
            errors.append(f"seg {i + 1}: sunrise staged indoors")
    return errors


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
        if nm and nm.lower() not in ("i", "me", "myself", "narrator", "hero") and nm not in history["used_names"]:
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
    ap.add_argument("--self-test-out", default="")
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
                "I used to watch someone set two warm teacups beside the harbor pier lamp every evening before dusk.",
                "I always thought it was a prank until I watched the steam rise over the cold wet cobbles.",
                "I watched people walk past with hoods up. Nobody touched the extra mug, and I never broke the quiet rule.",
                "I'm Owen. I fix loose planks on the old bridge and hate admitting when I feel cold.",
                "I knew Mara from the blue cottage near the lighthouse. She laughed loudly and forgot her scarf every single morning.",
                "Toby, her little brother, waved from the cottage window whenever I clattered down the square in my boots.",
                "One windy afternoon we walked the forest trail together, kicking leaves beside the mossy wooden log.",
                "We sat by the pond and joked about racing paper boats across the whole wide bay.",
                "Then I got stubborn. I snapped at Mara over one tiny broken lantern clasp and stormed home alone.",
                "She sat alone by the bridge planks in the mist, hugging her worn red book against her chest, and I hated it.",
                "Inside the cottage room I stared at the flickering fireplace hearth, feeling awful in the silence.",
                "I couldn't stand how quiet the tea table looked with only one steaming mug sitting on the cloth.",
                "I remembered our laugh on the park swing as Mara shouted, \"Higher!\" and I felt one tight tug right in my chest.",
                "I watched snow start falling over the harbor lane, covering the cobbles while the lighthouse beam swept across the water.",
                "I pulled my coat tight as rain turned thick and storm clouds rolled past the bridge towers. Thunder rattled the window panes.",
                "I grabbed the red umbrella, dashed out into the dark street, and ran across the slick wooden planks.",
                "Every footstep I took splashed through puddles while my heart pounded harder than the waves against the pier.",
                "I saw Mara by the bobbing rowboat, shivering hard while clutching that small brass lantern.",
                "I held the umbrella right over her shoulder and handed her the warm loaf of bread tucked inside my coat.",
                "She blinked up in shock, let out a shaky laugh, and we walked straight home past the glowing window.",
                "At dawn I stand above the river and watch the sunrise light up every tile roof in town.",
                "I hope someone keeps a warm cup waiting tonight, and I sit beside them before sunrise.",
            ],
        }
        ok, err = validate_prose(sample, {})
        if not ok:
            raise SystemExit(f"Self-test failed: {err}")
        bad_meta = {**sample, "beats": list(sample["beats"])}
        bad_meta["beats"][0] = "I introduce myself to Mara at the cozy room while she pours tea."
        assert not validate_prose(bad_meta, {})[0], "outline phrase must be rejected"
        bad_pov = {**sample, "beats": list(sample["beats"])}
        bad_pov["beats"][0] = "The bell rings softly beside the mossy log in the forest trail."
        bad_pov["beats"][1] = "Rain falls hard on the wooden planks of the old bridge."
        bad_pov["beats"][2] = "The lantern glows warmly beside the harbor pier."
        assert not validate_prose(bad_pov, {})[0], "non-first-person beats must be rejected"
        one_pov = {**sample, "beats": list(sample["beats"])}
        one_pov["beats"][0] = "The bell rings softly beside the mossy log in the forest trail."
        assert not validate_prose(one_pov, {})[0], "non-first-person narration beat must be rejected"
        kira_pov = {**sample, "beats": list(sample["beats"])}
        kira_pov["beats"][0] = "Kira laughed and tossed an umbrella toward me."
        kira_pov["beats"][1] = "Finn waved from the cottage window across the square at me."
        kira_pov["beats"][2] = "Mara set two warm teacups on the wooden table beside me."
        assert not validate_prose(kira_pov, {})[0], "beats without active narrator must fail strict POV"
        split_ok = {**sample, "beats": list(sample["beats"])}
        split_ok["beats"][4] = "Kira laughed, \"You think you need it?\" and I tossed a spare umbrella toward her."
        assert validate_prose(split_ok, {})[0], "first-person narration with quoted dialogue must pass"
        bad_you = {**sample, "beats": list(sample["beats"])}
        bad_you["beats"][-1] = "I hope someone keeps a warm cup waiting for you tonight before sunrise."
        assert not validate_prose(bad_you, {})[0], "second-person POV outro must be rejected"
        bad_premise = {**sample, "premise": "A foggy day, a bell, and a secret note."}
        assert not validate_prose(bad_premise, {})[0], "outline-style premise must be rejected"
        bad_lit = {**sample, "beats": list(sample["beats"])}
        bad_lit["beats"][0] = "I felt the sun kiss the river and the day began anew beside the old bridge."
        assert not validate_prose(bad_lit, {})[0], "literary cliché must be rejected"
        bad_quote = {**sample, "beats": list(sample["beats"])}
        bad_quote["beats"][0] = 'I heard Mara say, "We should go home.'
        assert not validate_prose(bad_quote, {})[0], "unbalanced quote must be rejected"
        st = assemble_story(sample, {"shots": []}, "test", "teacup", "snow", random.Random(42))
        assert st["cast"]["partner"]["gender"] == "female"
        assert "moustache" not in st["cast"]["partner"]
        assert st["cast"]["partner"]["hat"] != "tophat"
        worlds = sorted({s["world"] for s in st["segments"]})
        errs = validate_visual_match(st["segments"], sample, st["cast"])
        assert not errs, "visual match errors: " + " | ".join(errs[:6])
        segs = st["segments"]
        assert segs[0]["world"] == "harbor_street" and segs[0]["scene"] == "pier_boat"
        assert segs[0]["light"] == "dusk" and segs[0]["hero_prop"] == "teacup"
        assert segs[1]["world"] == "harbor_street" and segs[1]["scene"] == "harbor_walk"
        assert segs[5]["scene"] == "town_window" and segs[5]["actor"] == "third" and segs[5]["third_action"] == "wave"
        assert segs[6]["world"] == "forest_trail" and segs[6]["scene"] == "forest_walk" and segs[6]["who"] == "duo"
        assert segs[7]["scene"] == "forest_pond" and segs[7]["partner_prop"] is None
        assert segs[8]["hero_prop"] is None, "broken lantern clasp is not a held lantern"
        assert segs[9]["actor"] == "partner" and segs[9]["partner_prop"] == "book" and segs[9]["weather"] == "fog"
        assert segs[10]["scene"] == "hearth_side" and segs[10]["who"] == "hero"
        assert segs[11]["scene"] == "table_tea" and segs[11]["hero_prop"] is None
        assert segs[12]["scene"] == "swing_park" and segs[12]["hero_action"] != "handover"
        assert segs[13]["weather"] == "snow" and segs[13]["world"] == "harbor_street"
        assert segs[14]["weather"] == "rain" and segs[14]["thunder"] is True and segs[14]["world"] == "bridge_town"
        assert segs[15]["scene"] == "bridge_run" and segs[15]["hero_action"] == "run" and segs[15]["hero_prop"] == "umbrella"
        assert segs[16]["world"] == "bridge_town", "comparison 'waves against the pier' must not teleport to harbor"
        assert segs[17]["world"] == "harbor_street" and segs[17]["partner_prop"] == "lantern"
        assert segs[18]["scene"] == "pier_boat" and segs[18]["who"] == "duo" and segs[18]["hero_action"] == "handover"
        assert segs[19]["scene"] == "harbor_walk" and segs[19]["who"] == "duo"
        assert segs[20]["scene"] == "river_view" and segs[20]["light"] == "sunrise"
        assert segs[-1]["light"] == "sunrise" and segs[-1]["world"] == "bridge_town"
        if args.self_test_out:
            Path(args.self_test_out).parent.mkdir(parents=True, exist_ok=True)
            Path(args.self_test_out).write_text(json.dumps(st, indent=2) + "\n", encoding="utf-8")
        print(f"OK self-test '{st['title']}' | {len(st['segments'])} segs | worlds={worlds} | partner={st['cast']['partner']['hat']}/{st['cast']['partner']['outfit']} (no moustache) | visual-match=pass")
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
    cast = pick_fresh_cast(history, rng)
    cast_cue = " | ".join(f"{nm}:{gd}" for nm, gd in cast)
    prop_choices = PROP_FOCUSES
    if re.search(r"\b(?:rain|rainy|storm|puddle|wet|umbrella|drizzle|downpour)\b", args.seed_hint, re.I):
        prop_choices = [p for p in PROP_FOCUSES if p[1] == "rain"] or list(PROP_FOCUSES)

    for attempt in range(8):
        model = models[attempt % len(models)]
        arch_key, arch_desc = rng.choice(avail_archs)
        shape_desc = rng.choice(STORY_SHAPES)
        prop_key, pref_weather, prop_desc = rng.choice(prop_choices)
        try:
            print(f"[Groq Step 1] {attempt + 1}/8 model={model} arch={arch_key} prop={prop_key} cast={cast_cue}")
            sp1, up1 = prose_prompts(history, arch_desc, shape_desc, prop_key, pref_weather, prop_desc, args.seed_hint.strip(), cast)
            if last_err:
                up1 += f"\n\nYour previous draft was rejected for: {last_err}\nKeep the EXACT cast ({cast_cue}), exactly 22 numbered beats of 16-24 words each (2-3 short sentences per beat), modern casual spoken voice, 'I/we' doing the action in every beat outside quotes, at least three named side-character quotes, and NO 'you' in narration."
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
            candidate = assemble_story(prose, shots_obj, arch_key, prop_key, pref_weather, rng)
            match_errs = validate_visual_match(candidate["segments"], prose, candidate["cast"])
            if match_errs:
                raise ValueError("visual match check failed: " + "; ".join(match_errs[:3]))
            chosen = candidate
            source = f"groq:{model}"
            break
        except urllib.error.HTTPError as exc:
            last_err = f"HTTP {exc.code}"
            if exc.code == 429:
                time.sleep(3.0)
        except Exception as exc:
            last_err = str(exc)

    if not chosen:
        raise SystemExit(f"All 8 Groq attempts failed (last: {last_err}). Skipping cleanly — ZERO fallback stories used.")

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
