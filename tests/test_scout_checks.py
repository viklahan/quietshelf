"""The script checks: each rule has a draft that must fail it."""
from pathlib import Path

import pytest

from app.services.scout import checks


def script(words=900, per_line=6, extra=()):
    """A clean draft: every word distinct, so nothing matches by accident."""
    pool = [f"w{chr(97 + i // 676)}{chr(97 + i // 26 % 26)}{chr(97 + i % 26)}" for i in range(words)]
    lines = [" ".join(pool[i:i + per_line]) for i in range(0, words, per_line)]
    return "\n".join([*lines, *extra])


@pytest.mark.parametrize("n", [800, 900, 1000])
def test_the_edges_pass(n):
    assert checks.check(script(n), [], []) == []


@pytest.mark.parametrize("draft,says", [
    (script(799), "799 words"),
    (script(1001), "1001 words"),
    (script(extra=["Half of us, 48 percent, agree"]), "number"),
    (script(extra=["You saw it on Reddit"]), "source"),
    (script(extra=["According to people who know"]), "source"),
    (script(extra=["A recent study found it"]), "source"),
    (script(per_line=14), "too long"),
    (script(extra=[" ".join(["word"] * 25)]), "25 words"),
    (script(extra=["Not this."] * 25), 'open with "Not"'),
    (script(extra=["Why?"] * 5), "5 questions"),
    (script(extra=[f"You notice {chr(97 + i) * 3}" for i in range(14)]), '14 lines open with "You notice"'),
    (script(extra=["who are you keeping it all for"] * 2), "same line 2 times"),
])
def test_each_rule_catches_its_draft(draft, says):
    problems = checks.check(draft, [], [])
    assert len(problems) == 1 and says in problems[0]


def test_a_copied_post_is_caught_through_case_and_punctuation():
    draft = script(extra=["I miss her voice, every single morning."])
    assert "post" in checks.check(draft, ["lol i miss her voice every single morning"], [])[0]
    assert checks.check(draft, ["i miss her voice every day"], []) == []


def test_a_copied_voice_line_is_caught():
    line = "the kettle is on before anyone wakes"
    assert "voice sample" in checks.check(script(extra=[line]), [], ["So " + line + " up"])[0]


def test_empty_script_does_not_crash():
    assert "0 words" in checks.check("", [], [])[0]


SAMPLES = Path(__file__).resolve().parents[1] / "data" / "scout" / "voice"


@pytest.mark.skipif(not any(SAMPLES.glob("*.txt")) if SAMPLES.is_dir() else True,
                    reason="voice samples are local only, never committed")
def test_the_writers_own_scripts_pass():
    for f in SAMPLES.glob("*.txt"):
        assert checks.check(f.read_text(encoding="utf-8"), [], []) == [], f.name


@pytest.mark.parametrize("feeling,line,ok", [
    ("trust", "You trusted him with the keys.", True), ("loss", "You lost her in March.", True),
    ("anger", "You are angry at a kettle.", True), ("anger", "There is danger here.", False),
    ("sadness", "It makes you sad.", True), ("being left out", "You are left out again.", True),
    ("lonely", "It is a long, slow day.", False), ("joy", "You sit down to eat.", False)])
def test_the_first_paragraph_names_the_feeling(feeling, line, ok):
    later = f"\n\n{script(900)}\n\nJoy, anger, loneliness, trust."
    assert checks.names_feeling(f"{line} You put the bag down and the others go on talking.{later}", feeling) is ok


def test_a_lone_first_line_does_not_count_as_the_whole_paragraph():
    assert checks.names_feeling("The kettle clicks.\n\nYou hope he calls.\n\nMore.", "hope")


def test_the_script_comes_back_to_its_title():
    title = "Setting the Table for Two"
    assert checks.returns_to_title(script(600) + "\nThe table is still laid.", title)
    assert not checks.returns_to_title("The table is laid.\n" + script(600), title)
    assert "comes back to its title" in checks.check(script(900), [], [], "", title)[0]


def test_the_middle_keeps_coming_back_to_the_subject():
    scene, title = script(300), "Who Holds the Spare Key"
    adrift = f"You trust him.\n{scene}\n{scene}\n{scene}\nThe spare key, and trust."
    held = f"You trust him.\n{scene}\nBecause trust asks for more.\n{scene}\nThe spare key was never the point.\n{scene}\nYou trust him still."
    assert not checks.keeps_returning(adrift, "trust", title) and checks.keeps_returning(held, "trust", title)
    only_title = f"You trust him.\n{scene}\nThe spare key.\n{scene}\nThe spare key again.\n{scene}\nTrust."
    assert not checks.keeps_returning(only_title, "trust", title)  # an object in the title is not the feeling
    assert any("leaves the feeling behind" in p for p in checks.check(adrift, [], [], "trust", title))
    assert checks.keeps_returning(adrift, "", "") and checks.keeps_returning("Too short to say.", "trust", title)


def test_a_script_where_every_line_opens_on_a_person_drones():
    flat = "\n".join(["You lift the box again now.", "He holds the door for you.", "Because the day was long."] * 20)
    mixed = "\n".join(["You lift the box again now.", "Until the door gives way.", "Because the day was long."] * 20)
    assert any("drones" in p for p in checks.check(flat, [], []))
    assert not any("drones" in p for p in checks.check(mixed, [], []))


@pytest.mark.parametrize("line,word", [
    ("You do not have to open it all today.", "advice"), ("Maybe next time you pause.", "advice"),
    ("You don\u2019t have to say it all.", "advice"), ("The contradiction is very quiet.", "talks about itself"),
    ("You build a wall, a fortress, brick by brick.", "stock images")])
def test_the_greeting_card_habits_are_caught(line, word):
    assert any(word in p for p in checks.check(f"{script(900)}\n{line}", [], []))
    assert not any(word in p for p in checks.check(script(900) + "\nYou will live through that quiet too.", [], []))


def test_advice_only_counts_at_the_end_and_one_image_is_fine():
    early = f"You do not have to answer.\nIt is just a wall.\n{script(900)}"
    assert not any("advice" in p or "stock" in p for p in checks.check(early, [], []))


def test_questions_people_say_aloud_are_not_the_voices_questions():
    said = script(extra=[f'"{w} was it?" they ask.' for w in ("How", "Where", "When", "Who", "Which", "Why")])
    assert checks.check(said, [], []) == []
