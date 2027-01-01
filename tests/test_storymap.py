"""Story Map: sanitizer, two-pass engine, endpoints, and robustness.

Every test mocks the model at the generate_json / engine seam, so the suite is
deterministic and makes no network calls. The robustness assertions encode the
spec's hard guarantees: no test ever produces a 502, an unhandled exception, or
a fabricated character not present in the source.
"""
from __future__ import annotations

import json

import pytest

from app.providers.json_engine import JSONParseError
from app.services.storymap.models import (
    Character,
    EntityScan,
    ImagineMode,
    Relationship,
    StoryMap,
    StoryPrompt,
    StoryPrompts,
    Texture,
)
from app.services.storymap.sanitize import sanitize


# --------------------------------------------------------------------------
# Sanitizer: strip STRUCTURE, preserve PROSE byte-for-byte.
# --------------------------------------------------------------------------
def test_sanitize_preserves_em_dash_and_smart_quotes():
    line = "She paused — then ran. “Don’t,” he said."
    assert line in sanitize(line)


def test_sanitize_preserves_apostrophes_and_contractions():
    line = "Don't, he said. That was Jack's coat."
    assert line in sanitize(line)


def test_sanitize_preserves_accented_names():
    line = "José met Zoë near the café."
    assert line in sanitize(line)


def test_sanitize_preserves_numbers_currency_and_timestamps():
    line = "It was 2:47 a.m. when the $50,000 changed hands — 40% of it gone."
    assert line in sanitize(line)


def test_sanitize_strips_divider_and_box_lines():
    text = "Real prose here.\n=======\n+--------+\n~~~~~~~~\nMore prose."
    cleaned = sanitize(text)
    assert "Real prose here." in cleaned
    assert "More prose." in cleaned
    assert "=======" not in cleaned
    assert "+--------+" not in cleaned
    assert "~~~~~~~~" not in cleaned


def test_sanitize_strips_symbol_only_table_rows():
    text = "Story begins.\n| a | b | c |\nStory continues."
    cleaned = sanitize(text)
    assert "Story begins." in cleaned
    assert "Story continues." in cleaned
    assert "| a | b | c |" not in cleaned


def test_sanitize_strips_fenced_code_blocks():
    text = "Before the code.\n```python\nprint('hello world')\n```\nAfter the code."
    cleaned = sanitize(text)
    assert "Before the code." in cleaned
    assert "After the code." in cleaned
    assert "print('hello world')" not in cleaned


def test_sanitize_keeps_lone_chapter_number():
    # A bare number is not structure - when in doubt, keep.
    assert "47" in sanitize("47").split()


def test_sanitize_keeps_table_row_that_contains_real_words():
    # False-keep is acceptable; we never mangle a line that holds real prose.
    line = "| He waited by the door |"
    assert "He waited by the door" in sanitize(line)


# --------------------------------------------------------------------------
# Engine: normalization + anti-fabrication.
# --------------------------------------------------------------------------
def _patch_map(monkeypatch, story: StoryMap):
    from app.services.storymap import engine

    monkeypatch.setattr(engine, "generate_json", lambda system, user, model: story)


def test_map_story_clamps_importance_and_backfills_ids(monkeypatch):
    from app.services.storymap.engine import map_story

    raw = StoryMap(
        story_detected=True,
        confidence="high",
        characters=[
            Character(id="", name="Jack", importance=9),
            Character(id="c1", name="Mara", importance=0),
            Character(id="c1", name="Duplicate Id", importance=3),  # dup id
        ],
    )
    _patch_map(monkeypatch, raw)
    result = map_story("some story text with enough words to be a story here")

    assert result.story_detected is True
    assert result.characters[0].importance == 5  # clamped down from 9
    assert result.characters[1].importance == 1  # clamped up from 0
    ids = [c.id for c in result.characters]
    assert len(ids) == len(set(ids))  # ids are unique after backfill


def test_map_story_drops_nameless_characters(monkeypatch):
    from app.services.storymap.engine import map_story

    raw = StoryMap(
        story_detected=True,
        confidence="medium",
        characters=[
            Character(id="c1", name="Real Person"),
            Character(id="c2", name="   "),  # nameless noise
        ],
    )
    _patch_map(monkeypatch, raw)
    result = map_story("a story with enough words present to map a character")
    assert [c.name for c in result.characters] == ["Real Person"]


def test_map_story_drops_dangling_relationships_and_resolves_names(monkeypatch):
    """Pointer check: a "with" naming another kept character (by id OR name)
    stays; a pointer to nobody on the map, or to the character itself, is model
    noise and is dropped — never shown to the writer as a raw id."""
    from app.services.storymap.engine import map_story
    from app.services.storymap.models import Relationship

    raw = StoryMap(
        story_detected=True,
        confidence="high",
        characters=[
            Character(
                id="c1", name="Mara",
                relationships=[
                    Relationship(**{"with": "c2", "type": "sibling"}),   # valid id
                    Relationship(**{"with": "Jack", "type": "family"}),  # name -> id
                    Relationship(**{"with": "c9", "type": "other"}),     # dangling
                    Relationship(**{"with": "c1", "type": "self"}),      # self-ref
                    Relationship(**{"with": "  ", "type": "other"}),     # blank
                ],
            ),
            Character(id="c2", name="Jack"),
        ],
    )
    _patch_map(monkeypatch, raw)
    result = map_story("a story with enough words present to map two characters")

    rels = result.characters[0].relationships
    assert [r.with_ for r in rels] == ["c2", "c2"]


def test_imagine_map_keeps_relationships_to_existing_cast(monkeypatch):
    """The imagine engine building around an existing cast may point at those
    characters by name; the pointer survives as the name. Pointers to nobody
    (an id the model dreamed up) still drop."""
    from app.services.storymap import engine
    from app.services.storymap.models import ImagineMode, Relationship

    raw = StoryMap(
        characters=[
            Character(
                id="c1", name="Elara",
                relationships=[
                    Relationship(**{"with": "mara", "type": "confidant"}),  # existing, case-insensitive
                    Relationship(**{"with": "c3", "type": "other"}),        # dangling
                ],
            ),
        ],
    )
    monkeypatch.setattr(engine, "generate_json", lambda system, user, model: raw)
    result = engine.imagine_map(
        "a few lines of material", ImagineMode.seed, existing=["Mara", "Jack"]
    )

    assert result.fabricated is True
    rels = result.characters[0].relationships
    assert [r.with_ for r in rels] == ["Mara"]


def test_map_story_forces_no_story_when_no_usable_characters(monkeypatch):
    """Anti-fabrication: a model claiming a story but giving no real characters
    is overruled - we never surface an invented map."""
    from app.services.storymap.engine import map_story

    raw = StoryMap(story_detected=True, confidence="high", characters=[])
    _patch_map(monkeypatch, raw)
    result = map_story("a block of words that the model wrongly thought was a story")
    assert result.story_detected is False
    assert result.note  # an honest explanation is filled in


# --------------------------------------------------------------------------
# Endpoints.
# --------------------------------------------------------------------------
@pytest.fixture()
def sample_map() -> StoryMap:
    return StoryMap(
        story_detected=True,
        confidence="high",
        note="",
        characters=[
            Character(
                id="c1",
                name="José",
                role="protagonist",
                importance=5,
                personality="Quietly stubborn — carries an old grief.",
                arc="Learns to ask for help.",
                texture=Texture(appearance="tall, greying"),  # other fields None
                relationships=[Relationship(with_="c2", type="sibling", note="raised together")],
            ),
            Character(id="c2", name="Mara", role="supporting", importance=3),
        ],
    )


def test_map_endpoint_returns_validated_shape(client, monkeypatch, sample_map):
    from app.services.storymap import router as router_mod

    monkeypatch.setattr(router_mod, "map_story", lambda text: sample_map)
    response = client.post("/api/storymap/map", data={"text": "word " * 60})
    assert response.status_code == 200
    body = response.json()
    assert body["story_detected"] is True
    assert {c["name"] for c in body["characters"]} == {"José", "Mara"}
    # relationship uses the "with" key (alias), and texture omits unknown fields
    rel = body["characters"][0]["relationships"][0]
    assert rel["with"] == "c2"
    assert set(body["characters"][0]["texture"]) == {"appearance"}


def test_map_endpoint_non_narrative_returns_honest_empty(client, monkeypatch):
    from app.services.storymap import router as router_mod

    empty = StoryMap(story_detected=False, confidence="low", note="Not a narrative.")
    monkeypatch.setattr(router_mod, "map_story", lambda text: empty)
    response = client.post("/api/storymap/map", data={"text": "spec section 4.2 " * 20})
    assert response.status_code == 200
    body = response.json()
    assert body["story_detected"] is False
    assert body["characters"] == []


def test_map_endpoint_parse_failure_is_clean_500_never_502(client, monkeypatch):
    from app.services.storymap import router as router_mod

    def boom(text):
        raise JSONParseError("unreadable")

    monkeypatch.setattr(router_mod, "map_story", boom)
    response = client.post("/api/storymap/map", data={"text": "word " * 60})
    assert response.status_code == 500
    assert response.status_code != 502
    assert response.json()["error"] == "unreadable_map"


def test_scan_endpoint_returns_entities(client, monkeypatch):
    from app.services.storymap import router as router_mod

    monkeypatch.setattr(
        router_mod, "scan_entities",
        lambda text: EntityScan(characters=["Jack"], places=["the harbor"]),
    )
    response = client.post("/api/storymap/scan", data={"text": "word " * 60})
    assert response.status_code == 200
    body = response.json()
    assert body["characters"] == ["Jack"]
    assert body["places"] == ["the harbor"]


def test_scan_endpoint_parse_failure_degrades_to_empty(client, monkeypatch):
    from app.services.storymap import router as router_mod

    def boom(text):
        raise JSONParseError("unreadable")

    monkeypatch.setattr(router_mod, "scan_entities", boom)
    response = client.post("/api/storymap/scan", data={"text": "word " * 60})
    assert response.status_code == 200  # loader never blocks the real map
    assert response.json() == {"characters": [], "places": []}


def test_map_endpoint_empty_input_rejected(client):
    response = client.post("/api/storymap/map", data={"text": ""})
    assert response.status_code == 422


def test_map_endpoint_near_empty_input_rejected(client):
    response = client.post("/api/storymap/map", data={"text": "just three words"})
    assert response.status_code == 422


def test_a_file_has_the_same_limit_as_pasted_text(client):
    response = client.post("/api/storymap/map", files={"file": ("a.txt", b"word " * 3001, "text/plain")})
    assert response.status_code == 422


def test_map_endpoint_unsupported_file_rejected(client):
    files = {"file": ("manuscript.pdf", b"%PDF-1.4 not a real pdf", "application/pdf")}
    response = client.post("/api/storymap/map", files=files)
    assert response.status_code == 415


def test_health_lists_storymap(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert "storymap" in response.json()["services"]


# --------------------------------------------------------------------------
# Fabrication engine ("imagine") - the opt-in escape from a dead end.
# --------------------------------------------------------------------------
def test_map_is_never_fabricated(monkeypatch):
    """The mirror path must always report fabricated=false."""
    from app.services.storymap.engine import map_story

    raw = StoryMap(story_detected=True, confidence="high",
                   characters=[Character(id="c1", name="Real")])
    _patch_map(monkeypatch, raw)
    result = map_story("a real story with enough words to map a character here")
    assert result.fabricated is False


def test_imagine_map_stamps_fabricated_true(monkeypatch):
    from app.services.storymap import engine

    invented = StoryMap(
        story_detected=False,  # model forgot to set it; engine must force true
        confidence="medium",
        fabricated=False,      # model lied; engine must force true
        characters=[Character(id="c1", name="Invented Hero", importance=9)],
    )
    monkeypatch.setattr(engine, "generate_json", lambda s, u, m: invented)
    result = engine.imagine_map("a mood, a place, a feeling", ImagineMode.seed)
    assert result.fabricated is True
    assert result.story_detected is True       # has characters -> a story
    assert result.characters[0].importance == 5  # still normalized/clamped


def test_imagine_prompts_returns_questions(monkeypatch):
    from app.services.storymap import engine

    fake = StoryPrompts(
        note="Some doors to try.",
        prompts=[StoryPrompt(question="Who wants something badly here?", angle="desire drives plot")],
    )
    monkeypatch.setattr(engine, "generate_json", lambda s, u, m: fake)
    result = engine.imagine_prompts("a sparse paragraph of notes")
    assert result.fabricated is True
    assert result.prompts[0].question


def test_imagine_endpoint_seed_mode(client, monkeypatch):
    from app.services.storymap import router as router_mod

    invented = StoryMap(
        story_detected=True, confidence="medium", fabricated=True,
        characters=[Character(id="c1", name="Imagined", role="protagonist", importance=4)],
    )
    monkeypatch.setattr(router_mod, "imagine_map", lambda *a, **k: invented)
    response = client.post("/api/storymap/imagine", data={"text": "a quiet town by the sea", "mode": "seed"})
    assert response.status_code == 200
    body = response.json()
    assert body["fabricated"] is True
    assert body["characters"][0]["name"] == "Imagined"


def test_imagine_endpoint_prompts_mode(client, monkeypatch):
    from app.services.storymap import router as router_mod

    fake = StoryPrompts(note="Try these.", prompts=[StoryPrompt(question="What goes wrong first?")])
    monkeypatch.setattr(router_mod, "imagine_prompts", lambda *a, **k: fake)
    response = client.post("/api/storymap/imagine", data={"text": "notes and a mood", "mode": "prompts"})
    assert response.status_code == 200
    body = response.json()
    assert body["fabricated"] is True
    assert body["prompts"][0]["question"] == "What goes wrong first?"


def test_imagine_endpoint_empty_input_rejected(client):
    response = client.post("/api/storymap/imagine", data={"text": "", "mode": "seed"})
    assert response.status_code == 422


def test_imagine_endpoint_allows_short_input(client, monkeypatch):
    """Imagine is lenient on the low end - it exists to break a dead end - so a
    few words that /map would reject must be accepted here."""
    from app.services.storymap import router as router_mod

    invented = StoryMap(story_detected=True, fabricated=True,
                        characters=[Character(id="c1", name="Spark")])
    monkeypatch.setattr(router_mod, "imagine_map", lambda *a, **k: invented)
    response = client.post("/api/storymap/imagine", data={"text": "rain on tin", "mode": "seed"})
    assert response.status_code == 200


def test_imagine_endpoint_too_long_rejected(client, monkeypatch):
    # Same deliberate uncapping as map — test the mechanism, not the old cap.
    from app import config
    monkeypatch.setattr(config, "STORYMAP_MAX_WORDS", 5000)
    response = client.post("/api/storymap/imagine", data={"text": "word " * 5001, "mode": "full"})
    assert response.status_code == 422


def test_imagine_endpoint_parse_failure_is_clean_500(client, monkeypatch):
    from app.services.storymap import router as router_mod

    def boom(*a, **k):
        raise JSONParseError("nope")

    monkeypatch.setattr(router_mod, "imagine_map", boom)
    response = client.post("/api/storymap/imagine", data={"text": "a seed of an idea", "mode": "seed"})
    assert response.status_code == 500
    assert response.status_code != 502
    assert response.json()["error"] == "imagine_failed"


# --------------------------------------------------------------------------
# Relationship labels (Story Map revival, 2026-12-23).
# --------------------------------------------------------------------------
def test_relationship_label_defaults_blank():
    assert Relationship.model_validate({"with": "c2"}).label == ""


def test_map_story_trims_label_to_three_words(monkeypatch):
    from app.services.storymap.engine import map_story

    raw = StoryMap(
        story_detected=True,
        confidence="high",
        characters=[
            Character(
                id="c1",
                name="Wren",
                relationships=[
                    Relationship.model_validate(
                        {"with": "c2", "type": "lover", "label": "the man she once loved"}
                    )
                ],
            ),
            Character(id="c2", name="Elias"),
        ],
    )
    _patch_map(monkeypatch, raw)
    result = map_story("Wren had once been engaged to Elias, years before the wreck.")
    assert result.characters[0].relationships[0].label == "the man she"


def test_map_prompt_asks_for_label_and_forbids_third_party_links():
    from app.services.storymap.engine import _FAB_MAP_SHAPE, MAP_SYSTEM_PROMPT

    assert "directly between" in MAP_SYSTEM_PROMPT
    assert '"label"' in MAP_SYSTEM_PROMPT
    assert '"label"' in _FAB_MAP_SHAPE


def test_map_story_label_never_ends_on_a_joining_word(monkeypatch):
    from app.services.storymap.engine import map_story

    raw = StoryMap(
        story_detected=True,
        confidence="high",
        characters=[
            Character(
                id="c1",
                name="Wren",
                relationships=[
                    Relationship.model_validate({"with": "c2", "label": "former fiancée of Elias"})
                ],
            ),
            Character(id="c2", name="Mara"),
        ],
    )
    _patch_map(monkeypatch, raw)
    result = map_story("Wren had once been engaged to Elias and later told Mara the truth.")
    assert result.characters[0].relationships[0].label == "former fiancée"


def test_map_prompt_label_example_is_pairwise():
    from app.services.storymap.engine import MAP_SYSTEM_PROMPT

    assert "is Mara's father" in MAP_SYSTEM_PROMPT
    assert "never what they are to someone else" in MAP_SYSTEM_PROMPT


def _imagined_cast(**changes):
    cast = {"fabricated": True, "story_detected": True, "characters": [{"id": "c1", "name": "Ines", "role": "protagonist"}]}
    return {**cast, **changes}


def _writer(monkeypatch, *answers):
    """A stand-in writer that gives these answers in turn, and keeps what it was asked."""
    from types import SimpleNamespace

    from app.services.storymap import engine

    asked, left = [], list(answers)

    def generate(system, user, json_mode=False):
        asked.append(user)
        answer = left.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer

    monkeypatch.setattr(engine, "get_provider", lambda: SimpleNamespace(generate=generate))
    return asked


SCENE = "Ines counted the coins again. " * 70


def test_opening_is_written_from_the_cast_and_always_stamped(client, monkeypatch):
    asked = _writer(monkeypatch, "**The Tin Key**\n\n" + SCENE)
    r = client.post("/api/storymap/opening", json={"story_map": _imagined_cast(), "nudge": "a ghost story"})
    assert r.status_code == 200, r.text
    assert r.json() == {"fabricated": True, "title": "The Tin Key", "text": SCENE.strip()}
    assert len(asked) == 1 and "Ines" in asked[0] and "a ghost story" in asked[0] and "IMAGINED" in asked[0]


def test_stock_phrases_are_sent_back_once(client, monkeypatch):
    bad = SCENE + 'Ines spoke, her voice sharp.'
    asked = _writer(monkeypatch, "Key\n\n" + bad, "Key\n\n" + SCENE + "Ines said no.")
    r = client.post("/api/storymap/opening", json={"story_map": _imagined_cast()})
    assert r.json()["text"].endswith("Ines said no.") and "her voice sharp" in asked[1]


def test_a_failed_mend_keeps_the_first_scene(client, monkeypatch):
    from app.providers import ProviderError

    _writer(monkeypatch, "Key\n\n" + SCENE + "Her eyes wide.", ProviderError("busy"))
    r = client.post("/api/storymap/opening", json={"story_map": _imagined_cast()})
    assert r.status_code == 200 and r.json()["text"].endswith("Her eyes wide.")


def test_an_opening_that_never_comes_is_a_clean_error(client, monkeypatch, caplog, capsys):
    _writer(monkeypatch, "I can't help with that.", "")
    caplog.set_level("DEBUG")
    r = client.post("/api/storymap/opening", json={"story_map": _imagined_cast()})
    assert r.status_code == 500 and r.json()["error"] == "opening_failed"
    assert "help with that" not in caplog.text + "".join(capsys.readouterr())


def test_one_comparison_is_allowed():
    from app.services.storymap.engine import opening_faults

    assert opening_faults("It rang like a bell. She left.") == []
    assert opening_faults("It rang like a bell. He sat as if asleep.") == ["He sat as if asleep."]


@pytest.mark.parametrize("story", [_imagined_cast(fabricated=False), _imagined_cast(characters=[]),
                                   _imagined_cast(characters=[{"id": "c1", "name": "A", "arc": "x" * 31_000}]),
                                   _imagined_cast(note="x" * 2001),
                                   _imagined_cast(characters=[{"id": "c1", "name": "A" * 201}])])
def test_opening_is_refused_for_a_real_empty_or_huge_cast(client, story):
    assert client.post("/api/storymap/opening", json={"story_map": story}).status_code == 422


def test_a_one_line_opening_is_not_accepted():
    from pydantic import ValidationError

    from app.services.storymap.models import Opening

    with pytest.raises(ValidationError):
        Opening(text="She waited.")


_TIES = [{"with": "c1", "type": "friend"}] * 1001


@pytest.mark.parametrize("person", [{"arc": "x" * 31_000}, {"name": "A" * 201}, {"relationships": _TIES}])
def test_every_door_refuses_a_map_that_is_too_big(client, person):
    """Blurb, Promote and the opening share one limit, and no AI is asked."""
    story = _imagined_cast(characters=[{"id": "c1", "name": "Ines", **person}])
    script = "She waited by the door. " * 20
    assert client.post("/api/storymap/opening", json={"story_map": story}).status_code == 422
    for path in ("/api/promote", "/api/promote/stream"):
        r = client.post(path, json={"script": script, "story_map": story})
        assert r.status_code == 422 and "too big" in r.text, (path, r.status_code, r.text[:200])
    from app.services.storymap.grounding import MapParseError, parse_map_json  # Blurb's way in

    with pytest.raises(MapParseError, match="too big"):
        parse_map_json(json.dumps(story))
