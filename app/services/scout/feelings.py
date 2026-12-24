"""The seven feelings Scout offers, and how people actually say them.

Searching the bare word returns junk: JOY brings back Joy Behar, TRUST brings
back trust banks. People in the middle of a feeling rarely name it - they
describe it. So each feeling is searched through lived phrases instead."""
from __future__ import annotations

LIVED_PHRASES: dict[str, list[str]] = {
    "trust": ["hard to trust", "broke my trust", "trust anyone anymore",
              "learning to trust", "trust myself again"],
    "loss": ["I still miss", "since I lost", "the grief", "never got to say goodbye",
             "first Christmas without"],
    "faith": ["lost my faith", "losing faith in", "stopped praying", "trying to believe",
              "restored my faith"],
    "hope": ["losing hope", "afraid to hope", "still holding on", "gave up hoping",
             "a little hope"],
    "sadness": ["sad for no reason", "I feel so empty", "can't stop crying",
                "pretending I'm fine", "so tired of being sad"],
    "joy": ["I forgot what joy", "happy for the first time", "can't enjoy anything",
            "small joys", "felt like myself again"],
    "anger": ["so angry at", "still angry about", "tired of being angry",
              "angry at myself", "I snapped at"],
}

# Where the feeling's own word is not the best-read Wikipedia article for it.
ARTICLES = {"loss": "Grief", "trust": "Trust (social science)"}


def lived_phrases(feeling: str) -> list[str] | None:
    """Hand-written phrases for a known feeling, or None for the writer's own."""
    return LIVED_PHRASES.get(feeling.strip().lower())


def article_for(feeling: str) -> str:
    f = feeling.strip()
    return ARTICLES.get(f.lower()) or f[:1].upper() + f[1:].lower()
