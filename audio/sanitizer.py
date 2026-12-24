#!/usr/bin/env python3
"""Pre-TTS sanitizer shared by build_audio and QA.

Fixes stutters ("you, you"), numbers/punctuation artifacts and English homographs
that free TTS voices misread in past-tense story narration (read -> red, tear, wind, live).
"""
import re

_DIGITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
           "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
           "seventeen", "eighteen", "nineteen"]
_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"]


def number_to_words(n: int) -> str:
    if n < 0:
        return "minus " + number_to_words(-n)
    if n < 20:
        return _DIGITS[n]
    if n < 100:
        t, r = divmod(n, 10)
        return _TENS[t] + (("-" + _DIGITS[r]) if r else "")
    if n < 1000:
        h, r = divmod(n, 100)
        return _DIGITS[h] + " hundred" + ((" " + number_to_words(r)) if r else "")
    if n < 1000000:
        th, r = divmod(n, 1000)
        if 1100 <= n <= 2099 and 10 <= r < 100:
            return _DIGITS[th] + " " + number_to_words(r)
        return number_to_words(th) + " thousand" + ((" " + number_to_words(r)) if r else "")
    return " ".join(_DIGITS[int(d)] for d in str(n))


def _num_repl(m: re.Match) -> str:
    raw = m.group(0)
    if "." in raw:
        a, b = raw.split(".", 1)
        return number_to_words(int(a)) + " point " + " ".join(_DIGITS[int(d)] for d in b)
    return number_to_words(int(raw))


def sanitize_for_tts(text: str) -> str:
    s = (text or "").replace("\u2019", "'").replace("\u2018", "'").replace("\u201c", '"').replace("\u201d", '"')
    s = s.replace("\u2014", ", ").replace("\u2013", ", ").replace("\u2011", "-").replace("\u2010", "-")
    s = re.sub(r"[\[\]{}*#_|<>^~`]", " ", s)
    # Numbers and ordinals/percent
    s = re.sub(r"(\d+(?:\.\d+)?)\s*%", lambda m: _num_repl(m) + " percent", s)
    s = re.sub(r"\$\s*(\d+(?:\.\d+)?)", lambda m: _num_repl(m) + " dollars", s)
    s = re.sub(r"\b\d+(?:\.\d+)?\b", _num_repl, s)
    # Strip quote marks (some voices insert odd pauses); keep apostrophes and sentence punctuation.
    s = s.replace('"', " ")
    # Collapse repeated punctuation and ellipses
    s = re.sub(r"\.{2,}", ", ", s)
    s = re.sub(r"[,;:]{2,}", ", ", s)
    s = re.sub(r"([!?])\1+", r"\1", s)
    s = re.sub(r"\s*,\s*,+", ", ", s)
    s = s.replace(";", ",")
    # Adjacent duplicate words / stutters, including comma separated ("you, you")
    prev = None
    while prev != s:
        prev = s
        s = re.sub(r"\b([A-Za-z']+)\b(?:\s*,?\s+\1\b)+", r"\1", s, flags=re.I)
    # Homographs (context-guarded respellings)
    # Past-tense "read" -> "red" unless infinitive/present cue.
    def _cap(orig: str, repl: str) -> str:
        return repl[0].upper() + repl[1:] if orig[:1].isupper() else repl

    def _read_repl(m: re.Match) -> str:
        before = s[max(0, m.start() - 24):m.start()].lower()
        after = s[m.end():m.end() + 22].lower()
        if re.search(r"\b(?:to|will|would|can|could|should|does|do|don't|didn't|please|learn(?:ing)?|loves?|likes?)\s+$", before):
            return _cap(m.group(0), "read")
        if re.match(r"\s+(?:to|every|books?|aloud|quietly|again|and|or)\b", after) and re.search(r"\b(?:like|love|wants?|learns?|learned|teach|taught|trying|try)\b", before):
            return _cap(m.group(0), "read")
        return _cap(m.group(0), "red")
    s = re.sub(r"\bread\b(?!ing)", _read_repl, s, flags=re.I)
    # "wind" verb (twist) vs air noun
    def _wind_repl(m: re.Match) -> str:
        before = s[max(0, m.start() - 22):m.start()].lower()
        after = s[m.end():m.end() + 22].lower()
        if re.search(r"\bto\s+$", before) or re.match(r"\s+(?:up|around|through|tight|tighter|down|its way)\b", after):
            return _cap(m.group(0), "wynd")
        return _cap(m.group(0), "wind")
    s = re.sub(r"\bwind\b(?!ing|y|swept|sock|mill|chime|bell)", _wind_repl, s, flags=re.I)
    # "live" adjective (/laɪv/) vs verb (/lɪv/)
    def _live_repl(m: re.Match) -> str:
        after = s[m.end():m.end() + 24].lower()
        before = s[max(0, m.start() - 16):m.start()].lower()
        if re.match(r"\s+(?:music|band|show|performance|audience|concert|stream|broadcast|laugh|wire)\b", after):
            return _cap(m.group(0), "lyve")
        if re.search(r"\b(?:we|i|they|you|who|to|will|still|always)\s+$", before) or re.match(r"\s+(?:in|at|on|with|near|here|there|alone|for)\b", after):
            return _cap(m.group(0), "liv")
        return _cap(m.group(0), "live")
    s = re.sub(r"\blive\b(?!d|ly|s|stock)", _live_repl, s, flags=re.I)
    # "tear" (/tɪər/ drop) vs verb (/tɛər/ rip)
    def _tear_repl(m: re.Match) -> str:
        before = s[max(0, m.start() - 20):m.start()].lower()
        after = s[m.end():m.end() + 22].lower()
        if re.match(r"\s+(?:apart|in two|open|from|down|through)\b", after) or re.search(r"\b(?:to|would|could|might|don't|didn't|never)\s+$", before):
            return _cap(m.group(0), "tare")
        if re.match(r"\s+(?:rolled|fell|slid|ran|traced|formed|shone|gleamed|dropped|escaped)\b", after) or re.search(r"\b(?:a|one|single|the|my|his|her)\s+$", before):
            return _cap(m.group(0), "teer")
        return _cap(m.group(0), "tear")
    s = re.sub(r"\btear\b(?!s|ing|ful)", _tear_repl, s, flags=re.I)
    # Final cleanup
    s = re.sub(r"\s+", " ", s)
    s = re.sub(r"\s+([,.!?])", r"\1", s)
    s = re.sub(r"([,.!?])(?=[A-Za-z])", r"\1 ", s)
    return s.strip()


def self_test() -> None:
    out = sanitize_for_tts("You, you know the 2 lanterns! I read the letter. I had read it before.")
    assert "you, you" not in out.lower(), out
    assert "two lanterns" in out and "2" not in out, out
    assert "red the letter" in out and "red it before" in out, out
    assert sanitize_for_tts("We love to read books. Live music played. We live near the bay.") == \
        "We love to read books. Lyve music played. We liv near the bay."
    assert "wynd" in sanitize_for_tts("I tried to wind the rope."), sanitize_for_tts("I tried to wind the rope.")
    assert "tare" in sanitize_for_tts("He would tear it apart."), sanitize_for_tts("He would tear it apart.")
    assert sanitize_for_tts("A tear rolled down her cheek.").startswith("A teer"), sanitize_for_tts("A tear rolled down her cheek.")
    print("sanitizer self-test OK")


if __name__ == "__main__":
    self_test()
