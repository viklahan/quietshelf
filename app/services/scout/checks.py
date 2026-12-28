"""What code can prove about a script. Taste is the writer's; this is the floor.

Limits are set around V's own hand-written script (828 words, 5.7 words a line,
longest line 15, 10% of lines opening on "Not/No/Nothing", one question)."""
from __future__ import annotations

import re
from collections import Counter

MIN_WORDS = 800
MAX_WORDS = 1000
MAX_AVG_LINE = 7.5  # the aim is 5 to 7
MAX_LINE = 24
MAX_NOT_SHARE = 0.13
MAX_QUESTIONS = 4
MAX_SAME_OPENING = 0.07  # V's most repeated opening is 3%; a dull AI draft reached 28%
MAX_SUBJECT_LINES = 0.42  # the writer's own scripts: 25 to 39%; the droning ones: 42 to 55%
POST_RUN = 6    # words in a row shared with someone's post
VOICE_RUN = 7   # words in a row shared with a voice sample

_NOT = re.compile(r"(not|no|nothing|never)\b", re.I)
_SUBJECT = re.compile(r"(?:you|he|she|they|it|i|we)\b", re.I)
# An ending that hands out homework. Read only in the last sixth.
_ADVICE = re.compile(
    r"\b(?:you (?:do not|don't) have to|you (?:can|could|might) (?:start|begin|try|choose|let)|(?:maybe|perhaps) (?:next time|tomorrow|today)|"
    r"next time (?:you|they|someone|somebody)|(?:so|just) try|try to|let yourself|give yourself|allow yourself|all you have to do)\b", re.I)
# Pictures every weak draft reaches for. One is fine; a pile is a greeting card.
_STOCK = {"wall": "walls?", "fortress": "fortress", "brick": "bricks?", "bridge": "bridges?", "armor": "armou?r", "cage": "caged?",
          "shield": "shields?", "mask": "masks?", "rust": "rust(?:y|ed|s)?", "tide": "tides?", "anchor": "anchors?", "storm": "storms?",
          "thread": "threads?", "whisper": "whisper(?:s|ed|ing)?", "ember": "embers?", "echo": "echo(?:es|ed)?", "curtain": "curtains?"}
MAX_STOCK = 2
_BRIEF = re.compile(r"\b(?:the|this|a) (?:contradiction|title|listener|script|narrator)\b", re.I)
_NUMBER = re.compile(r"\d|\bper ?cent\b|%", re.I)
_SOURCES = re.compile(
    r"\b(bluesky|wikipedia|google|youtube|reddit|twitter|facebook|instagram|tiktok|"
    r"according to|studies|researchers?|scientists?|psychologists?|statistics?|survey|"
    r"headlines?|hashtag|new york times|guardian|bbc)\b|\ba (?:recent )?study\b", re.I)


def count_words(text: str) -> int:
    return len(text.split())


def _tokens(text: str) -> list[str]:
    return re.findall(r"[^\W_]+(?:'[^\W_]+)?", text.lower().replace("\u2019", "'"))


def _shared_run(script: list[str], others: list[str], n: int) -> str | None:
    """The first run of n words the script shares with any of the other texts."""
    runs = {tuple(t[i:i + n]) for t in map(_tokens, others) for i in range(len(t) - n + 1)}
    for i in range(len(script) - n + 1):
        if tuple(script[i:i + n]) in runs:
            return " ".join(script[i:i + n])
    return None


# How each offered feeling is said aloud. Any other feeling is matched on its own stem.
_SAID = {"trust": "trust", "loss": "loss|lost|los(?:e|es|ing)", "faith": "faith", "hope": "hop(?:e|es|ed|ing|eful|eless)",
         "sadness": "sad", "joy": "joy", "anger": "ang(?:er|ry)"}
_SMALL = set("about after again always because been being from have into just like more never only over some than "
             "that their them then there they this what when where which while with without would your youre".split())


def _stems(text: str) -> list[str]:
    words = [w for w in _tokens(text) if len(w) > 2 and w not in _SMALL]
    return [re.escape(w[:max(4, len(w) - 2)]) for w in words]


def _opening(script: str) -> str:
    """The first paragraph; a lone short line (a title, a hook) takes the next one with it."""
    blocks = [b for b in re.split(r"\n\s*\n", script.strip()) if b.strip()]
    if not blocks:
        return ""
    first = blocks[0] if count_words(blocks[0]) >= 12 else "\n".join(blocks[:2])
    return "\n".join(first.splitlines()[:12])


def names_feeling(script: str, feeling: str) -> bool:
    stems = _SAID.get(feeling.strip().lower()) or "|".join(_stems(feeling))
    return not stems or bool(re.search(rf"\b(?:{stems})", _opening(script), re.I))


def returns_to_title(script: str, title: str) -> bool:
    """Some word that matters in the title is said again after the first third."""
    stems = _stems(title)
    later = " ".join(_tokens(script)[count_words(script) // 3:])
    return not stems or bool(re.search(rf"\b(?:{'|'.join(stems)})", later))


def _keeps_naming(script: str, said: str) -> bool:
    """The feeling's own name, in three fifths of the script and once near the end. Title words
    used to count, so a script called "Checking The Latch" passed by mentioning the latch."""
    words = _tokens(script)
    if len(words) < MIN_WORDS:
        return True  # still being lengthened
    fifths = [" ".join(words[i * len(words) // 5:(i + 1) * len(words) // 5]) for i in range(5)]
    named = [bool(re.search(rf"\b(?:{said})", part)) for part in fifths]
    return sum(named) >= 3 and any(named[3:])


def keeps_returning(script: str, feeling: str, title: str) -> bool:
    """The middle of the script, in three parts: two of them must touch the subject again."""
    if said := _SAID.get(feeling.strip().lower()):
        return _keeps_naming(script, said)
    stems = [s for s in ["|".join(_stems(feeling)), *_stems(title)] if s]
    words = _tokens(script)
    if not stems or len(words) < MIN_WORDS:
        return True  # still being lengthened; judging it now would refuse the longer version
    a, b = len(words) // 4, len(words) * 17 // 20
    step = (b - a) // 3
    parts = [" ".join(words[a + i * step:a + (i + 1) * step]) for i in range(3)]
    return sum(bool(re.search(rf"\b(?:{'|'.join(stems)})", p)) for p in parts) >= 2


def check(script: str, evidence_texts: list[str], voice_texts: list[str],
          feeling: str = "", title: str = "") -> list[str]:
    """Problems in plain English, empty when the script is clean."""
    problems: list[str] = []
    lines = [ln.strip() for ln in script.splitlines() if ln.strip()]
    n = count_words(script)
    if not MIN_WORDS <= n <= MAX_WORDS:
        problems.append(f"It is {n} words. Keep it between 800 and 1,000.")
    if script.strip() and not names_feeling(script, feeling):
        problems.append(f"The first paragraph never names the feeling ({feeling.strip().lower()}).")
    if script.strip() and not returns_to_title(script, title):
        problems.append(f'It never comes back to its title, "{title.strip()[:80]}".')
    elif script.strip() and not keeps_returning(script, feeling, title):
        problems.append("It leaves the feeling behind. Name it again through the middle and near the end, "
                        "and say something new about it each time.")
    flat = script.replace("\u2019", "'")
    ending = " ".join(flat.split()[-max(60, n // 6):])
    if n >= MIN_WORDS and (m := _ADVICE.search(ending)):
        problems.append(f'It ends on advice: "{m.group()}\u2026". End on what is true of the feeling, not on what to do.')
    if len(used := [w for w, form in _STOCK.items() if re.search(rf"\b{form}\b", flat, re.I)]) > MAX_STOCK:
        problems.append(f"It piles up stock images ({', '.join(used)}). Say plainly what people do or think instead.")
    if m := _BRIEF.search(flat):
        problems.append(f'It talks about itself: "{m.group()}". Say the thing, not what it is called.')
    if m := _NUMBER.search(script):
        line = next((ln for ln in lines if _NUMBER.search(ln)), m.group())
        problems.append(f'It uses a number or statistic: "{line[:80]}"')
    if m := _SOURCES.search(script):
        problems.append(f'It mentions a source or a study: "{m.group()}"')
    tokens = _tokens(script)
    if run := _shared_run(tokens, evidence_texts, POST_RUN):
        problems.append(f'It repeats someone\'s post or search word for word: "{run}"')
    if run := _shared_run(tokens, voice_texts, VOICE_RUN):
        problems.append(f'It copies a line from a voice sample: "{run}"')
    if lines:
        if n / len(lines) > MAX_AVG_LINE:
            problems.append(f"Its lines are too long: {n / len(lines):.0f} words on average, "
                            "and the voice runs at about 6.")
        long = max(lines, key=count_words)
        if count_words(long) > MAX_LINE:
            problems.append(f'One line runs to {count_words(long)} words: "{long[:60]}\u2026"')
        nots = sum(bool(_NOT.match(ln)) for ln in lines)
        if nots / len(lines) > MAX_NOT_SHARE:
            problems.append(f'{nots} of its {len(lines)} lines open with "Not", "No", "Never" or "Nothing". '
                            "Most should say what is there instead.")
        openings = Counter(" ".join(t[:2]) for ln in lines if len(t := _tokens(ln)) > 2)
        same, times = openings.most_common(1)[0] if openings else ("", 0)
        if times > max(3, MAX_SAME_OPENING * len(lines)):
            problems.append(f'{times} lines open with "{same.capitalize()}". It reads like a list.')
        subjects = sum(bool(_SUBJECT.match(ln)) for ln in lines)
        if len(lines) > 40 and subjects / len(lines) > MAX_SUBJECT_LINES:
            problems.append(f'{subjects} of its {len(lines)} lines open with "You", "He", "She" or "It", so it drones. '
                            "Let some sentences run across lines, and open others another way.")
        whole = Counter(" ".join(t) for ln in lines if len(t := _tokens(ln)) > 5)
        line, times = whole.most_common(1)[0] if whole else ("", 0)
        if times > 1:
            problems.append(f'It says the same line {times} times: "{line[:80]}"')
    if (q := re.sub(r'["\u201c][^"\u201c\u201d\n]*["\u201d]', "", script).count("?")) > MAX_QUESTIONS:  # what people say aloud doesn't count
        problems.append(f"It asks {q} questions. The voice turns on one.")
    return problems
