"""Posts from blogs, Lemmy and Mastodon. No network: every place is replaced."""
import datetime
import time

import httpx
import pytest

from app.services.scout import research, topics, voices

TOPIC = {"name": "Silence", "article": "Silence", "phrases": ["the quiet after"]}
ABOUT = voices.about(TOPIC)
FELT = "I sat in my chair in silence for two hours, and I felt my heart go numb."


@pytest.fixture(autouse=True)
def _today(monkeypatch):
    monkeypatch.setattr(research, "_now", lambda: datetime.datetime(2026, 12, 29, tzinfo=datetime.timezone.utc))
    monkeypatch.setattr(voices, "PAUSE", 0)


def test_the_passage_is_where_the_writer_felt_it_word_for_word():
    text = ("Welcome back to the blog, everyone. Silence is a word with many meanings and a long history in most of the languages we know of. "
            "Scholars have written whole shelves about it, and there is a museum too. " + FELT + " Thanks for reading, and do subscribe to the newsletter for more of these every single week of the coming year.")
    got = voices.passage(text, ABOUT)
    assert got.startswith("\u2026") and FELT in got and got.lstrip("\u2026") in text and len(got) <= voices.PASSAGE + 1


@pytest.mark.parametrize("text", [
    "Silence is golden, and everybody ought to try a little more of it in life.",  # nobody in it
    "I miss my dog and I wish I had told my brother how I felt about it all.",  # another subject
    "He wrote: \u201cI will hold my tongue, and I will keep my silence among the ungodly around me.\u201d",  # quoted
    "I will hold my tongue near them.\u2019 But as I stood there in silence, the turmoil within me grew worse.",  # speech that began earlier
    "I believe with all my heart, and I sat in silence, that God works for the good of those I love.",  # scripture, retold
])
def test_what_is_not_the_writers_own_about_the_topic_is_left(text):
    assert voices.passage(text, ABOUT) == ""


@pytest.mark.parametrize("extra,date,url", [
    ("I'm 15 and nobody knows.", "2026-12-20", "https://a.b/1"), ("It started in high school today.", "2026-12-20", "https://a.b/1"),
    ("", "2026-10-01", "https://a.b/1"), ("", "2026-12-20", "javascript:alert(1)")])
def test_children_old_posts_and_odd_links_are_left_alone(extra, date, url):
    assert _kept(FELT)
    assert _kept(f"{FELT} {extra}", url=url, date=date) is None


def _kept(text, title="", url="https://a.b/1", date="2026-12-20"):
    return voices._item("blog", {"title": title, "text": text, "url": url, "date": date}, ABOUT, "2026-10-30")


@pytest.mark.parametrize("post", [
    {"text": f"<p>{FELT}</p><p>That was the year of the abuse.</p>"}, {"text": f"<blockquote>He was abusive.</blockquote>{FELT}"},
    {"text": FELT, "title": "After the assault"},
    {"text": f"{FELT} I was _abused_."}, {"text": f"{FELT} I'm **15**."}, {"text": f"{FELT} I was ab*us*ed."},
    {"text": f"{FELT} I was [ab](https://x.co)used."}, {"text": FELT, "title": "After the <em>_assault_</em>"}, {"text": FELT + "<p>.</p>" * 20_000}])
def test_the_whole_post_is_judged_not_the_excerpt(post):
    assert _kept(**post) is None


def test_a_name_or_link_split_by_tags_still_goes():
    link = '<a href="https://x.co/deep"><span class="invisible">https://</span><span class="ellipsis">x.co/deep</span><span class="invisible">er</span></a>'
    name = '<span class="h-card"><a href="https://m.s/@ann" class="u-url mention">@<span>ann</span></a></span>'
    said = _kept(f"<p>{name} I sat in silence for two hours and I felt my heart go numb {link} today</p>")["text"]
    assert topics._tidy(said) == "I sat in silence for two hours and I felt my heart go numb today"


@pytest.mark.parametrize("bit", ["[", "<blockquote>", "\n", "[a](", "<", "&", "!["])
def test_hostile_markup_is_quick(bit):
    started = time.perf_counter()
    voices.read(bit * (voices.LONGEST // len(bit)))
    assert time.perf_counter() - started < 3


def _client(broken=""):
    def answer(r):
        if broken and broken in r.url.host:
            return httpx.Response(500)
        if "wordpress" in r.url.host:
            return httpx.Response(200, json={"posts": [
                {"content": f"<p>{FELT}</p><script>x</script>", "URL": f"https://one.blog/{n}", "date": "2026-12-20T00:00:00"} for n in (1, 2)]})
        post = {"content": f"<p>{FELT}</p>", "url": "https://m.social/@a/1", "created_at": "2026-12-20", "language": "en", "account": {"bot": False}}
        return httpx.Response(200, json=[post, {**post, "url": "https://m.social/@b/1", "account": {"bot": True}}])
    return httpx.Client(transport=httpx.MockTransport(answer))


TALK = [{"text": f"> I felt your silence too, I did\n\n{FELT}", "url": "https://l.world/1", "date": "2026-12-20"}]


def test_one_from_each_blog_and_no_bots():
    got = voices.gather(_client(), TOPIC, TALK)
    assert [(p["source"], p["text"]) for p in got] == [("blog", FELT), ("mastodon", FELT), ("lemmy", FELT)]


def test_adopted_means_people():
    topic = {"name": "Being adopted", "article": "Adoption", "phrases": []}
    said = "I was adopted at birth, and I still feel my heart jump when the phone rings."
    talk = [{"text": said + more, "url": f"https://l.world/{i}", "date": "2026-12-20"} for i, more in enumerate(("", " Our dog Rosa came later."))]
    assert [p["url"] for p in voices.gather(_client(), topic, talk) if p["source"] == "lemmy"] == ["https://l.world/0"]


def test_a_place_that_fails_is_only_missing():
    assert [p["source"] for p in voices.gather(_client("wordpress"), TOPIC, TALK)] == ["mastodon", "lemmy"]


def test_the_forum_leaves_out_what_was_removed():
    def answer(r):
        kind = "post" if "/post/" in r.url.path else "comment"
        x = {"body" if kind == "post" else "content": "words", "ap_id": "https://l.world/1", "published": "2026-12-20"}
        return httpx.Response(200, json={f"{kind}s": [{kind: x}, {kind: {**x, "deleted": True}}, {kind: {**x, "nsfw": True}}]})
    got = voices.forum(httpx.Client(transport=httpx.MockTransport(answer)))
    assert len(got) == 2 * len(voices.COMMUNITIES) and got[0]["text"] == "words"
