"""Promote service: validation, parsing, and endpoint shape."""
from __future__ import annotations

import json

import pytest

from app.providers.json_engine import JSONParseError


@pytest.fixture()
def _ok(monkeypatch, valid_shot_list):
    """Patch the mapper's generate_json to return a valid shot list."""
    from app.services.promote import mapper
    from app.services.promote.models import ShotList

    monkeypatch.setattr(
        mapper, "generate_json",
        lambda system, user, model: ShotList.model_validate(valid_shot_list),
    )


def test_map_script_happy_path(_ok, valid_script):
    from app.services.promote.mapper import map_script
    result = map_script(valid_script)
    assert result.video_title_suggestion == "A Test Title"
    assert len(result.segments) == 1


def test_endpoint_returns_validated_shape(client, _ok, valid_script):
    response = client.post("/api/promote", json={"script": valid_script})
    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"video_title_suggestion", "estimated_runtime_seconds", "segments"}
    segment = body["segments"][0]
    assert set(segment) == {
        "id", "script_text", "start_time", "end_time",
        "search_terms", "clip_duration_seconds", "mood", "cast",
        "needs_remap",  # added: silent-fallback flag (regression R4)
    }


def test_endpoint_parse_failure_degrades_to_local_fallback(client, valid_script, monkeypatch):
    """A chunk the model can't map drops to the local coarse mapping — the
    writer still gets a complete, editable shot list, never a 502."""
    from app.services.promote import mapper

    def boom(system, user, model):
        raise JSONParseError("nope")

    monkeypatch.setattr(mapper, "generate_json", boom)
    response = client.post("/api/promote", json={"script": valid_script})
    assert response.status_code == 200
    body = response.json()
    assert body["segments"], "fallback must still cover the script"
    for segment in body["segments"]:
        assert segment["mood"] == "neutral"
        assert len(segment["search_terms"]) >= 3
    covered = " ".join(s["script_text"] for s in body["segments"])
    assert covered.split() == valid_script.split()


def test_endpoint_429_on_rate_limit(client, valid_script, monkeypatch):
    """Infrastructure failures still propagate honestly — a throttled provider
    is a 429, never a silently keyword-degraded map."""
    from app.providers import ProviderRateLimited
    from app.services.promote import mapper

    def throttled(system, user, model):
        raise ProviderRateLimited("slow down")

    monkeypatch.setattr(mapper, "generate_json", throttled)
    monkeypatch.setattr(mapper.time, "sleep", lambda _s: None)
    response = client.post("/api/promote", json={"script": valid_script})
    assert response.status_code == 429
    assert response.json()["error"] == "rate_limited"


def _valid_chunk_result():
    from app.services.promote.models import ChunkResult, ChunkSegment

    return ChunkResult(
        video_title_suggestion="A Test Title",
        segments=[
            ChunkSegment(
                script_text="the quick brown fox jumps over the lazy dog.",
                search_terms=["fox running field", "dog sleeping grass", "forest light"],
                clip_duration_seconds=5,
                mood="calm",
            )
        ],
    )


def test_transient_upstream_error_retried_once(client, valid_script, monkeypatch):
    """One flaky 5xx among many chunks must not tank the whole map - the
    chunk gets exactly one retry. A second consecutive failure still
    propagates honestly as 502."""
    from app.providers import ProviderError
    from app.services.promote import mapper

    calls = {"n": 0}

    def flaky_then_fine(system, user, model):
        calls["n"] += 1
        if calls["n"] == 1:
            raise ProviderError("upstream 500")
        return _valid_chunk_result()

    monkeypatch.setattr(mapper, "generate_json", flaky_then_fine)
    monkeypatch.setattr(mapper.time, "sleep", lambda _s: None)
    response = client.post("/api/promote", json={"script": valid_script})
    assert response.status_code == 200
    assert response.json()["segments"]


def test_persistent_upstream_error_is_502(client, valid_script, monkeypatch):
    from app.providers import ProviderError
    from app.services.promote import mapper

    def always_down(system, user, model):
        raise ProviderError("upstream 500")

    monkeypatch.setattr(mapper, "generate_json", always_down)
    monkeypatch.setattr(mapper.time, "sleep", lambda _s: None)
    response = client.post("/api/promote", json={"script": valid_script})
    assert response.status_code == 502


def test_stream_emits_heartbeats_during_slow_chunks(monkeypatch, client):
    """nginx kills silent SSE at proxy_read_timeout; slow provider waits must
    produce ': hb' comment lines so the pipe never goes silent. Regression for
    ERR_INCOMPLETE_CHUNKED_ENCODING seen in production 2026-08-07."""
    import time as _time
    from app.services.promote import router as pr
    from app.services.promote import mapper

    monkeypatch.setattr(pr, "SSE_HEARTBEAT_SECONDS", 0.05)
    monkeypatch.setattr(pr, "SSE_WAIT_TIMEOUT", 5.0)

    def slow_generate(system, user, model):
        _time.sleep(0.3)  # several heartbeat intervals of silence
        return _valid_chunk_result()
    monkeypatch.setattr(mapper, "generate_json", slow_generate)

    with client.stream("POST", "/api/promote/stream",
                       json={"script": "A quiet morning. " * 40}) as r:
        assert r.status_code == 200
        raw = "".join(chunk for chunk in r.iter_text())
    assert ": hb" in raw, "no heartbeat comments during slow chunk waits"
    assert '"type": "done"' in raw or '"type":"done"' in raw.replace(" ", ""), "stream did not complete"


def test_empty_script_rejected(client):
    response = client.post("/api/promote", json={"script": ""})
    assert response.status_code == 422
    assert "empty" in response.json()["detail"].lower()


def test_short_script_rejected(client):
    response = client.post("/api/promote", json={"script": "only a few words here"})
    assert response.status_code == 422
    assert "100 words" in response.json()["detail"]


# ── Regression: pasted prose must chunk (2026-08-20) ─────────────────────────
def test_pasted_prose_without_line_breaks_still_chunks():
    """A stranger pastes an essay out of a Google Doc: one paragraph, no line
    breaks. _beats() makes that ONE beat, and a lone beat cannot be split by
    the group loop — so the whole script went to the model in a single call.
    That is how a 5,000-word story became one request: thin output at best,
    400 json_validate_failed at worst, which then poisoned the entire Groq leg
    for 600s. Every chunk must respect the word target regardless of how the
    writer formatted their text."""
    from app.services.promote.mapper import _chunk_script

    sentence = "The lighthouse had been dark for eleven years when Mara came home. "
    prose = (sentence * 60).strip()          # ~720 words, ZERO line breaks
    chunks = _chunk_script(prose, 400)

    assert len(chunks) > 1, "single-paragraph prose was not chunked"
    assert max(len(c.split()) for c in chunks) <= 400


def test_chunking_loses_no_words_from_pasted_prose():
    """The writer's word count is the contract - chunking may regroup text but
    must never drop or duplicate it."""
    from app.services.promote.mapper import _chunk_script, _clean_transcript

    sentence = "She climbed the hill through wet grass past the old cottage. "
    prose = (sentence * 50).strip()
    expected = len(_clean_transcript(prose)[0].split())
    got = sum(len(c.split()) for c in _chunk_script(prose, 400))
    assert got == expected, f"chunking changed word count: {got} != {expected}"


def test_line_broken_scripts_still_honor_the_writers_beats():
    """The 2026-08-07 behaviour must survive: when the writer DID break lines,
    those breaks remain the pacing and are not re-split on sentences."""
    from app.services.promote.mapper import _chunk_script

    script = "\n".join(f"Beat number {i} lands here." for i in range(1, 21))
    chunks = _chunk_script(script, 400)
    assert len(chunks) == 1
    assert chunks[0].count("\n") == 19, "line breaks were not preserved as beats"


# ── Regression: the model silently skipping the writer's words (2026-08-20) ──
def test_coverage_repair_recovers_lines_the_model_skipped():
    """"Cover EVERY line" is an instruction to the model, not a guarantee. On a
    549-word essay the model returned 14 good segments and silently dropped 97
    words in the middle - the writer's text, gone, with nothing on screen
    saying so. Coverage is the writer's contract: what they pasted is what gets
    mapped. Skipped runs come back as segments flagged needs_remap, in their
    original position, never hidden and never faked."""
    from app.services.promote.mapper import _repair_coverage
    from app.services.promote.models import ChunkResult, ChunkSegment

    chunk = "\n".join([
        "The first line opens the passage.",
        "The second line is the one the model dropped.",
        "The third line was also dropped.",
        "The fourth line closes the passage.",
    ])
    partial = ChunkResult(video_title_suggestion="t", segments=[
        ChunkSegment(script_text="The first line opens the passage.",
                     search_terms=["a b", "c d", "e f"],
                     clip_duration_seconds=3, mood="quiet"),
        ChunkSegment(script_text="The fourth line closes the passage.",
                     search_terms=["a b", "c d", "e f"],
                     clip_duration_seconds=3, mood="hopeful"),
    ])

    repaired = _repair_coverage(chunk, partial)
    blob = " ".join(s.script_text for s in repaired.segments)
    assert "second line" in blob, "dropped line was not recovered"
    assert "third line" in blob, "dropped line was not recovered"
    # recovered text is flagged, and the model's own segments are left alone
    recovered = [s for s in repaired.segments if s.needs_remap]
    assert recovered and all(not s.needs_remap for s in repaired.segments
                             if "first line" in s.script_text)
    # original order preserved
    texts = [s.script_text for s in repaired.segments]
    assert texts.index([t for t in texts if "first" in t][0]) < \
           texts.index([t for t in texts if "fourth" in t][0])


def test_coverage_repair_is_a_no_op_when_the_model_covered_everything():
    """A good run must not gain phantom segments."""
    from app.services.promote.mapper import _repair_coverage
    from app.services.promote.models import ChunkResult, ChunkSegment

    chunk = "Only line here."
    full = ChunkResult(video_title_suggestion="t", segments=[
        ChunkSegment(script_text="Only line here.", search_terms=["a b", "c d", "e f"],
                     clip_duration_seconds=3, mood="quiet"),
    ])
    repaired = _repair_coverage(chunk, full)
    assert len(repaired.segments) == 1
    assert not repaired.segments[0].needs_remap


def test_chunk_target_is_small_enough_for_reliable_json():
    """Measured 2026-08-20 against openai/gpt-oss-120b on Groq, same essay,
    same prompt - the ONLY variable was chunk size:

        150 words -> 8/8  valid JSON (100%)
        250 words -> 4/6  (67%)
        400 words -> 2/4  (50%)

    A 400-word chunk asks for ~12 segments x 6 search terms = 70+ constrained
    fields in one response, and the longer the model generates the likelier
    Groq's validator rejects the whole thing with 400 json_validate_failed.
    Commit 223fcb0 raised this 200 -> 400 to halve API calls and made every
    mapping call a coin flip. Reliability beats call count: a failed chunk
    costs a retry, a fallback, or the whole run."""
    from app.services.promote import mapper

    assert mapper.CHUNK_TARGET_WORDS <= 200, (
        f"chunk target {mapper.CHUNK_TARGET_WORDS} is in the coin-flip range"
    )


def test_one_stalled_chunk_does_not_discard_the_rest_of_the_script(monkeypatch, client):
    """2026-08-20 prod: a writer got 1/3 of their script mapped. SSE_WAIT_TIMEOUT
    is a PER-WAIT ceiling and the generator `return`s when it fires - so one slow
    chunk threw away every chunk after it, including ones that would have
    succeeded. The writer's script is the contract: a stalled chunk costs THAT
    chunk (keyword fallback, flagged needs_remap), never the remainder."""
    import threading
    from app.services.promote import mapper
    from app.services.promote import router as pr

    monkeypatch.setattr(pr, "SSE_HEARTBEAT_SECONDS", 0.05)
    monkeypatch.setattr(pr, "SSE_WAIT_TIMEOUT", 1.0)

    calls = {"n": 0}
    lock = threading.Lock()
    # Released in `finally` so stalled worker threads exit WITH the test. Left
    # running, they outlive monkeypatch teardown, fall through to the real
    # provider, and fire live API calls on every test run.
    release = threading.Event()

    def first_fast_rest_stall(system, user, model):
        with lock:
            calls["n"] += 1
            n = calls["n"]
        if n == 1:
            return _valid_chunk_result()
        # Event.wait, not time.sleep: mapper.time IS the global time module, so
        # patching its sleep elsewhere would silently neuter this stall.
        release.wait(5)
        return _valid_chunk_result()

    monkeypatch.setattr(mapper, "generate_json", first_fast_rest_stall)

    script = "A quiet morning by the still water. " * 120
    try:
        with client.stream("POST", "/api/promote/stream", json={"script": script}) as r:
            assert r.status_code == 200
            raw = "".join(part for part in r.iter_text())
    finally:
        release.set()

    events = []
    for line in raw.splitlines():
        if line.startswith("data:"):
            payload = line[5:].strip()
            if payload and payload != "[DONE]":
                try:
                    events.append(json.loads(payload))
                except json.JSONDecodeError:
                    pass
    total = next(e["total_chunks"] for e in events if e.get("type") == "meta")
    delivered = [e for e in events if e.get("type") == "chunk"]

    assert total > 1, "test needs a multi-chunk script"
    assert len(delivered) == total, (
        f"only {len(delivered)}/{total} chunks reached the writer - the rest were discarded"
    )
    assert any(e.get("type") == "done" for e in events), "stream ended without 'done'"


def test_rate_limited_chunk_waits_for_a_window_instead_of_degrading(monkeypatch, client):
    """Groq's free tier is 8,000 tokens/MINUTE and one chunk is ~3,000, so a
    burst throttles BY DESIGN. The old backoff was 3s then 6s - both land in
    the same dead window, burn all three attempts, and hand the writer keyword
    garbage for a chunk that only needed to wait. A rate limit is a queue, not
    a failure. Someone's original writing must never be degraded because we
    were impatient."""
    from app.providers import ProviderRateLimited
    from app.services.promote import mapper
    from app.services.promote import router as pr

    monkeypatch.setattr(pr, "SSE_HEARTBEAT_SECONDS", 0.05)
    # A sentinel value, and ONE sleep patch: pr.time and mapper.time are the
    # same module object, so patching both means the second silently replaces
    # the first and the recorder never fires.
    monkeypatch.setattr(pr, "RATE_LIMIT_WINDOW_SECONDS", 0.123)
    slept: list[float] = []
    monkeypatch.setattr(pr.time, "sleep", lambda s: slept.append(s))

    calls = {"n": 0}

    def throttled_then_fine(system, user, model):
        # Echoes the chunk back so _repair_coverage is a genuine no-op here -
        # a canned result covering none of the input would be flagged
        # needs_remap for the right reason and mask what this test measures.
        from app.services.promote.models import ChunkResult, ChunkSegment

        calls["n"] += 1
        # 3 failures exhausts _map_chunk's own RATE_LIMIT_RETRIES (2), so the
        # 4th call only happens if the ROUTER waited for a fresh window rather
        # than dumping the chunk to keyword fallback. That is what is measured.
        if calls["n"] <= 3:
            raise ProviderRateLimited("All Groq models rate-limited")
        return ChunkResult(video_title_suggestion="t", segments=[
            ChunkSegment(script_text=user, search_terms=["quiet water dawn",
                         "still lake morning", "mist over reeds"],
                         clip_duration_seconds=5, mood="calm")])

    monkeypatch.setattr(mapper, "generate_json", throttled_then_fine)

    with client.stream("POST", "/api/promote/stream",
                       json={"script": "A quiet morning by the water. " * 20}) as r:
        raw = "".join(part for part in r.iter_text())

    segs = []
    for line in raw.splitlines():
        if line.startswith("data:"):
            payload = line[5:].strip()
            if payload and payload != "[DONE]":
                try:
                    ev = json.loads(payload)
                except json.JSONDecodeError:
                    continue
                if ev.get("type") == "chunk":
                    segs.extend(ev["segments"])

    assert segs, "no segments emitted"
    assert not any(s["needs_remap"] for s in segs), (
        "a merely THROTTLED chunk was degraded to keyword fallback"
    )
    assert 0.123 in slept, (
        f"router never waited for a fresh rate-limit window (sleeps: {slept})"
    )
    assert calls["n"] >= 4, "gave up before retrying past the throttle"


def test_timeline_never_runs_backwards(client, monkeypatch):
    """2026-08-21: a writer's timeline read 5:51-6:15 then 4:50-5:04. Segment
    durations came from the MODEL; when its estimates overran the chunk's real
    narration time, the last segment spilled past the next chunk's start offset
    and the timeline jumped backwards at every chunk boundary. Promote exists to
    give a writer a running order - one that goes back in time is unusable.

    Duration is arithmetic the prompt already defines ("from the line length at
    ~150 wpm") over script_text we hold verbatim. Computed, not estimated, the
    timeline is continuous by construction."""
    from app.services.promote import mapper

    def four_long_segments(system, user, model):
        from app.services.promote.models import ChunkResult, ChunkSegment
        lines = [ln for ln in user.split("\n") if ln.strip()] or [user]
        return ChunkResult(video_title_suggestion="t", segments=[
            ChunkSegment(script_text=ln,
                         search_terms=["quiet water dawn", "still lake", "mist reeds"],
                         # Wildly inflated - exactly the failure being guarded
                         clip_duration_seconds=90, mood="calm")
            for ln in lines
        ])

    monkeypatch.setattr(mapper, "generate_json", four_long_segments)
    # The STREAM path specifically: /api/promote keeps one running cumulative
    # across chunks and is monotonic by construction, but the stream emits in
    # ARRIVAL order and so seeds each chunk from its own precomputed offset -
    # which is where an overrun spills past the next chunk's start. The UI uses
    # the stream, so this is the path the writer actually sees.
    with client.stream("POST", "/api/promote/stream",
                       json={"script": "A quiet morning by the still water. " * 120}) as r:
        assert r.status_code == 200
        raw = "".join(part for part in r.iter_text())
    buf = {}
    for line in raw.splitlines():
        if not line.startswith("data:"):
            continue
        payload = line[5:].strip()
        if not payload or payload == "[DONE]":
            continue
        try:
            ev = json.loads(payload)
        except json.JSONDecodeError:
            continue
        if ev.get("type") == "chunk":
            buf[ev["chunk_index"]] = ev["segments"]
    segs = [seg for idx in sorted(buf) for seg in buf[idx]]   # reading order, as the UI renders
    assert len(segs) > 1, "test needs a multi-chunk script"

    def secs(mmss):
        m, s = mmss.split(":")
        return int(m) * 60 + int(s)

    previous_end = -1
    for seg in segs:
        start, end = secs(seg["start_time"]), secs(seg["end_time"])
        assert start >= previous_end, (
            f"segment {seg['id']} starts at {seg['start_time']} but the previous "
            f"segment already ran to {previous_end}s - the timeline went backwards"
        )
        assert end >= start
        previous_end = end


def test_segment_text_is_snapped_back_to_the_writers_exact_words():
    """2026-08-21, live output: the model returned "I wanted to call him and
    tell it happened" for a source line reading "...and tell HIM it happened."
    One dropped word, silently, in the writer's own prose.

    The model is asked for two things - where a segment breaks, and the text
    itself. Only the first needs judgement; the second is a lookup, because we
    hold the chunk. Boundaries come from the model, words come from the source."""
    from app.services.promote.mapper import _snap_to_source
    from app.services.promote.models import ChunkResult, ChunkSegment

    chunk = ("I wanted to call him and tell him it happened.\n"
             "My mother asked if I was excited and I said yes.\n"
             "She told everyone at church that weekend.")
    drifted = ChunkResult(video_title_suggestion="t", segments=[
        ChunkSegment(script_text="I wanted to call him and tell it happened.",  # dropped "him"
                     search_terms=["quiet kitchen morning", "hand holding phone", "cold tea mug"],
                     clip_duration_seconds=5, mood="quiet"),
        ChunkSegment(script_text="My mother asked if I was excited and I said yes",  # lost the period
                     search_terms=["woman on telephone", "sunlit hallway", "framed photographs"],
                     clip_duration_seconds=5, mood="tender"),
    ])

    snapped = _snap_to_source(chunk, drifted)
    assert "tell him it happened" in snapped.segments[0].script_text, (
        "the writer's dropped word was not restored"
    )
    for seg in snapped.segments:
        assert seg.script_text in chunk, (
            f"script_text is not an exact span of the source: {seg.script_text!r}"
        )


def test_snapping_leaves_a_faithful_transcription_untouched():
    """A model that copied correctly must not be 'corrected' into something else."""
    from app.services.promote.mapper import _snap_to_source
    from app.services.promote.models import ChunkResult, ChunkSegment

    chunk = "The lighthouse had been dark for eleven years.\nShe carried her father's logbook."
    good = ChunkResult(video_title_suggestion="t", segments=[
        ChunkSegment(script_text="The lighthouse had been dark for eleven years.",
                     search_terms=["dark lighthouse dusk", "storm clouds coast", "cold stone tower"],
                     clip_duration_seconds=5, mood="quiet"),
    ])
    out = _snap_to_source(chunk, good)
    assert out.segments[0].script_text == "The lighthouse had been dark for eleven years."


def test_search_terms_are_trimmed_to_the_five_word_rule():
    """The prompt says every term must be 2-5 words; live output had 8 of 185 at
    6-7 words. _pad_short_terms only ever fixed the SHORT side. A 7-word query is
    the same failure as the Coverr phrases - too specific to match stock search."""
    from app.services.promote.mapper import _normalise_terms

    terms = _normalise_terms([
        "medium card with cartoon ladder on desk",      # 7 -> must shrink
        "oil can and rusty tools on bench",             # 7 -> must shrink
        "group of people standing in silence",          # 6 -> must shrink
        "still lake morning",                           # 3 -> untouched
        "lighthouse",                                   # 1 -> padded by the caller
    ], context="A card with a cartoon ladder sat on the desk by the oil can.")
    for t in terms:
        assert len(t.split()) <= 5, f"term still over the limit: {t!r}"
    assert "still lake morning" in terms, "a legal term was modified"


def test_framing_words_are_stripped_from_every_term():
    """Framing words are camera directions, not things a stock library indexes.
    "wide shot of empty office hallway" makes a search engine match on "wide" and
    "shot"; "empty office hallway" finds the clip. Stripped from EVERY term, not
    only over-long ones - but the subject must survive intact, because losing a
    content word is losing the writer's scene."""
    from app.services.promote.mapper import _normalise_terms

    cases = {
        "wide shot of empty office hallway": "empty office hallway",
        "close-up of hands passing bread": "hands passing bread",
        "medium hands oiling rusted gear": "hands oiling rusted gear",
        "still lake morning": "still lake morning",          # nothing to strip
        "lighthouse beam cutting through dusk": "lighthouse beam cutting through dusk",
    }
    got = _normalise_terms(list(cases), context="An empty office hallway at dawn.")
    for (src, want), actual in zip(cases.items(), got):
        assert actual == want, f"{src!r} -> {actual!r}, expected {want!r}"


def test_a_term_made_only_of_framing_words_survives():
    """Stripping must never empty a term - something searchable has to remain."""
    from app.services.promote.mapper import _normalise_terms

    got = _normalise_terms(["wide shot", "close-up of"],
                           context="The lighthouse beam swung across the water.")
    for t in got:
        assert len(t.split()) >= 2, f"term was reduced to nothing: {t!r}"


# ── Promote video flow: about-1,000-word cap, clips streamed with scenes ───────────
def _sse_events(raw: str) -> list[dict]:
    events = []
    for line in raw.splitlines():
        if line.startswith("data:"):
            payload = line[5:].strip()
            if payload:
                events.append(json.loads(payload))
    return events


def _stream_events(client, script: str, **extra) -> list[dict]:
    with client.stream("POST", "/api/promote/stream", json={"script": script, **extra}) as r:
        assert r.status_code == 200
        raw = "".join(part for part in r.iter_text())
    return _sse_events(raw)


@pytest.mark.parametrize("path", ["/api/promote", "/api/promote/stream"])
def test_promote_refuses_far_over_1000_words(client, path):
    response = client.post(path, json={"script": "word " * 1121})
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert "1,000 words" in detail
    assert "1,121" in detail


def test_promote_accepts_exactly_1000_words(client, monkeypatch):
    from app.services.promote import mapper
    monkeypatch.setattr(mapper, "generate_json", lambda s, u, m: _valid_chunk_result())
    response = client.post("/api/promote", json={"script": "word " * 1000})
    assert response.status_code == 200


def test_promote_stream_accepts_exactly_1000_words(client, monkeypatch):
    from app.services.promote import mapper
    monkeypatch.setattr(mapper, "generate_json", lambda s, u, m: _valid_chunk_result())
    events = _stream_events(client, "word " * 1000)
    assert any(e.get("type") == "done" for e in events)


def test_stream_sends_clips_after_each_scene(client, monkeypatch):
    from app.services.promote import footage, mapper
    monkeypatch.setattr(mapper, "generate_json", lambda s, u, m: _valid_chunk_result())
    monkeypatch.setattr(footage, "budget_left", lambda: 100)
    monkeypatch.setattr(
        footage, "search_clips",
        lambda term, orientation="", page=1, max_seconds=0: {"clips": [{"id": 1}], "has_more": True},
    )
    events = _stream_events(client, "A quiet morning by the still water. " * 120, prefetch_clips=True)

    seen_chunk_ids: set[int] = set()
    terms: dict[int, str] = {}
    clips_events = [e for e in events if e.get("type") == "clips"]
    for e in events:
        if e.get("type") == "chunk":
            for seg in e["segments"]:
                seen_chunk_ids.add(seg["id"])
                terms[seg["id"]] = seg["search_terms"][0]
        elif e.get("type") == "clips":
            assert e["segment_id"] in seen_chunk_ids, "clips arrived before their chunk"
            assert e["term"] == terms[e["segment_id"]]
            assert e["clips"] == [{"id": 1}]
            assert e["has_more"] is True
    assert len(seen_chunk_ids) > 1
    assert sorted(e["segment_id"] for e in clips_events) == sorted(seen_chunk_ids)
    assert events[-1]["type"] == "done"


def test_stream_survives_footage_failure(client, monkeypatch):
    from app.services.promote import footage, mapper
    monkeypatch.setattr(mapper, "generate_json", lambda s, u, m: _valid_chunk_result())
    monkeypatch.setattr(footage, "budget_left", lambda: 100)

    def down(term, orientation="", page=1, max_seconds=0):
        raise footage.FootageUnavailable("nope")
    monkeypatch.setattr(footage, "search_clips", down)

    events = _stream_events(client, "A quiet morning. " * 40, prefetch_clips=True)
    assert events[-1]["type"] == "done"
    assert not [e for e in events if e.get("type") in ("clips", "error")]


def test_stream_skips_clips_when_budget_low(client, monkeypatch):
    from app.services.promote import footage, mapper
    from app.services.promote.models import ChunkResult, ChunkSegment

    six = ChunkResult(
        video_title_suggestion="T",
        segments=[
            ChunkSegment(script_text=f"scene number {i} unfolds.",
                         search_terms=["a thing", "another thing", "third thing"],
                         clip_duration_seconds=5, mood="calm")
            for i in range(6)
        ],
    )
    calls = []
    monkeypatch.setattr(mapper, "generate_json", lambda s, u, m: six)
    monkeypatch.setattr(footage, "budget_left", lambda: 5)
    monkeypatch.setattr(footage, "search_clips", lambda *a, **k: calls.append(a) or {"clips": [], "has_more": False})

    events = _stream_events(client, "A quiet morning. " * 40, prefetch_clips=True)
    assert sum(len(e["segments"]) for e in events if e.get("type") == "chunk") >= 6
    assert not [e for e in events if e.get("type") == "clips"]
    assert calls == []


def test_stream_passes_orientation_to_clip_search(client, monkeypatch):
    from app.services.promote import footage, mapper
    monkeypatch.setattr(mapper, "generate_json", lambda s, u, m: _valid_chunk_result())
    monkeypatch.setattr(footage, "budget_left", lambda: 100)
    seen = []
    monkeypatch.setattr(
        footage, "search_clips",
        lambda term, orientation="", page=1, max_seconds=0: seen.append((orientation, page)) or {"clips": [], "has_more": False},
    )
    _stream_events(client, "A quiet morning. " * 40, orientation="portrait", prefetch_clips=True)
    assert seen and all(o == "portrait" and p == 1 for o, p in seen)


def test_promote_request_rejects_unknown_orientation(client):
    response = client.post("/api/promote/stream", json={"script": "word " * 150, "orientation": "diagonal"})
    assert response.status_code == 422


def test_ratelimiter_remaining_counts_window():
    from app.ratelimit import RateLimiter
    rl = RateLimiter(limit=3)
    assert rl.remaining("k") == 3
    rl.allow("k"); rl.allow("k")
    assert rl.remaining("k") == 1
    rl.allow("k"); rl.allow("k")
    assert rl.remaining("k") == 0


def test_tests_never_hold_a_real_pexels_key():
    """An unmocked stream test must not reach live Pexels via prefetch."""
    from app import config
    assert config.pexels_api_key() == ""


def test_stream_prefetch_respects_per_ip_footage_limiter(client, monkeypatch):
    from app import deps
    from app.ratelimit import RateLimiter
    from app.services.promote import footage, mapper
    calls = []
    monkeypatch.setattr(mapper, "generate_json", lambda s, u, m: _valid_chunk_result())
    monkeypatch.setattr(footage, "budget_left", lambda: 1000)
    monkeypatch.setattr(footage, "search_clips", lambda *a, **k: calls.append(a) or {"clips": [], "has_more": False})
    monkeypatch.setattr(deps, "_footage_limiter", RateLimiter(limit=0))
    events = _stream_events(client, "A quiet morning. " * 40, prefetch_clips=True)
    assert events[-1]["type"] == "done"
    assert not [e for e in events if e.get("type") == "clips"]
    assert calls == []


def test_stream_prefetch_counts_its_own_queued_searches_against_reserve(client, monkeypatch):
    from app.services.promote import footage, mapper
    calls = []
    monkeypatch.setattr(mapper, "generate_json", lambda s, u, m: _valid_chunk_result())
    # The limiter's count never moves here, so only the request's own queued
    # tally can stop later chunks: 24 leaves room for ~4 searches, not all.
    monkeypatch.setattr(footage, "budget_left", lambda: 24)
    monkeypatch.setattr(footage, "search_clips", lambda *a, **k: calls.append(a) or {"clips": [], "has_more": False})
    events = _stream_events(client, "A quiet morning by the still water. " * 120, prefetch_clips=True)
    segments = sum(len(e["segments"]) for e in events if e.get("type") == "chunk")
    assert segments > 6
    assert 1 <= len(calls) <= 4 < segments


def test_stream_without_prefetch_flag_searches_no_clips(client, monkeypatch):
    """The old Promote page never asks for clips; it must not pay for them."""
    from app.services.promote import footage, mapper
    calls = []
    monkeypatch.setattr(mapper, "generate_json", lambda s, u, m: _valid_chunk_result())
    monkeypatch.setattr(footage, "budget_left", lambda: 1000)
    monkeypatch.setattr(footage, "search_clips", lambda *a, **k: calls.append(a) or {"clips": [{"id": 1}], "has_more": False})
    events = _stream_events(client, "A quiet morning by the still water. " * 120, orientation="portrait")
    assert events[-1]["type"] == "done"
    assert not [e for e in events if e.get("type") == "clips"]
    assert calls == []


def test_search_clips_truncates_long_terms(monkeypatch):
    from app.services.promote import footage
    monkeypatch.setenv("PEXELS_API_KEY", "k")
    monkeypatch.setattr(footage, "_cache", footage.OrderedDict())
    seen = {}

    class _Resp:
        status_code = 200
        def raise_for_status(self): pass
        def json(self): return {"videos": []}

    class _Client:
        def __enter__(self): return self
        def __exit__(self, *a): pass
        def get(self, url, params, headers):
            seen.update(params)
            return _Resp()

    monkeypatch.setattr(footage, "_client", lambda: _Client())
    footage.search_clips("x" * 500)
    assert len(seen["query"]) == 100


def test_stream_searches_first_clips_at_the_chosen_length(client, monkeypatch):
    from app.services.promote import footage
    seen = []
    monkeypatch.setenv("PEXELS_API_KEY", "k")
    monkeypatch.setattr(
        footage, "search_clips",
        lambda term, orientation="", page=1, max_seconds=0: seen.append(max_seconds) or {"clips": [], "has_more": False})
    _stream_events(client, "A quiet morning. " * 40, prefetch_clips=True, max_seconds=30)
    assert seen and set(seen) == {30}
