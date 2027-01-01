"""Blurb engine: a baked-in system prompt that infers genre/tone/audience and
writes marketing copy grounded strictly in the manuscript - never inventing
plot, spoilers, quotes, or reviews. One generate_json call."""
from __future__ import annotations

from app.providers import generate_json
from app.services.blurb.extract import sample_text
from app.services.blurb.models import BlurbResult, Length, Tone

# What each sound means, as instructions about sentences. The bare word was not enough:
# on the same story, "literary", "punchy" and "mysterious" came back interchangeable.
TONES = {
    Tone.warm: """WARM. A friend pressing the book into the reader's hands. Plain, kind words and medium
  sentences that talk to the reader as "you" at least once. Dwell on the people and what they are to each
  other, and on small comforts that are on the page. No menace, no cliffhanger; end on belonging.""",
    Tone.literary: """LITERARY. Unhurried. At least one long sentence that turns partway through. Choose one
  concrete object or image from the page and let it carry the meaning. Exact, uncommon verbs. Never sell:
  no rhetorical questions, no "must decide", no cliffhanger; end on an image.""",
    Tone.punchy: """PUNCHY. Most sentences under eight words. Fragments welcome. Present tense, hard verbs,
  almost no adjectives. One fact per sentence, each raising the stakes. Full stops, not commas. End on the
  shortest line of all.""",
    Tone.mysterious: """MYSTERIOUS. Hold back. Point at what is missing, unsaid or does not add up on the page,
  and never explain it. Calm, watchful sentences. Put the strangest true detail first. Never use the words
  "secret" or "mystery". End on an unanswered question or a detail that does not fit.""",
    Tone.playful: """PLAYFUL. Dry, affectionate humour from the narrator, never jokes the characters did not make.
  Understatement, a list whose last item is the odd one out, an aside in brackets. Use the small absurd
  details that are really on the page; every object you mention must come from it. Never explain a joke, never announce one, no emoji. Laugh with the
  people, never at their pain. End on the driest line.""",
    Tone.romantic: """ROMANTIC. Stay close to longing: glances, hands, distance, who waits and who leaves. Flowing
  sentences, senses before plot. Use only bonds that are on the page; if no love story is there, write about
  love of a person, a place or a life, and never invent a couple. End on a breath held.""",
    Tone.hopeful: """HOPEFUL. Begin with what is hard, said plainly, and turn towards what could still be mended.
  Sentences that open outward. Ordinary courage, small first steps. No slogans and no promise of a happy
  ending. End looking forward.""",
    Tone.dark: """DARK. Unsparing. Begin with what has been lost or what it will cost. Cold, exact words, heavy
  nouns, no comfort and no uplift. Only the darkness that is on the page: never add violence, death or crime.
  End on the price.""",
}

_SYSTEM = """\
You are a book marketing copywriter. You are given an excerpt from a manuscript
(its opening and a passage from the middle). Infer the genre, tone, and intended
audience from what is actually on the page.

Write marketing copy GROUNDED ONLY in the supplied text. Do NOT invent plot
points, twists, character names, settings, spoilers, quotes, or reviews that are
not present. If the excerpt is thin, stay evocative and general rather than
fabricating specifics.

How it must sound, in every field you write except keywords and comps:
  {tone}
The sound changes the sentences, never the facts. Someone who reads only the first line should be able to
tell which sound was asked for.

Desired length of the back-cover copy: {length} (short ~80 words, medium ~130
words, full ~200 words).

The writer supplied ~{word_count} words of text. This may be an excerpt, not
the whole manuscript - never state it as the book's word count.

Produce a JSON object with exactly these fields:
- "back_cover_variants": an array of exactly 3 genuinely distinct takes on the
  back-cover copy, all in the sound described above and at the desired length. Each take must come at
  the book from a different angle (e.g. character-led / mood-led / hook-led) -
  not paraphrases of each other.
- "taglines": an array of exactly 3 taglines, each under 12 words and in that same sound
- "short_description": a ~50-word store-listing description
- "keywords": an array of genre/category/keyword suggestions for store listings
- "query_paragraph": ONE paragraph for a query letter to a literary agent:
  the title if the text gives one, the hook, and the comp titles. Only state a
  word count if the writer's text states one - never invent numbers.
- "comps": an array of 2-3 comparable published titles, each as a single
  string formatted "Title - Author". Use real, well-known published books that
  genuinely match the genre and mood on the page; if you cannot name real
  comps confidently, give fewer rather than inventing any.

Respond with ONLY the JSON object. No markdown fences, no commentary.
"""

# Appended when the writer attaches their Story Map: the cast sheet is
# consistency ground truth, never new material to reveal or embellish.
_CAST_ADDENDUM = """

The writer also attached a cast sheet from their story map. It is ground truth
for names, roles, and relationships - keep the copy consistent with it. It is
NOT new plot to reveal and NOT license to invent scenes around those names.

{cast}
"""


def generate_blurb(
    text: str,
    *,
    tone: Tone = Tone.literary,
    length: Length = Length.medium,
    cast_context: str = "",
) -> BlurbResult:
    system = _SYSTEM.format(
        tone=TONES[tone], length=length.value, word_count=len(text.split())
    )
    if cast_context:
        system += _CAST_ADDENDUM.format(cast=cast_context)
    user = sample_text(text)
    return generate_json(system, user, BlurbResult)
