"""One visitor's long request must not hold up everybody else.

Each slow function is replaced by one that waits until the test says go. The
test only says go after /api/health has answered, so if the slow work runs on
the event loop, health can't answer and the wait times out.
"""
from __future__ import annotations

import asyncio
import threading

import httpx
import pytest

from app import deps
from app.main import app
from app.services.blurb import router as blurb
from app.services.format import router as fmt
from app.services.promote import router as promote
from app.services.storymap import router as storymap

STORY = "Mara walked to the harbour and waited for the boat to come home. " * 8
FILE = {"file": ("a.txt", STORY.encode())}
JOBS = {
    "map": (storymap, "map_story", "/api/storymap/map", {"data": {"text": STORY}}),
    "scan": (storymap, "scan_entities", "/api/storymap/scan", {"data": {"text": STORY}}),
    "imagine": (storymap, "imagine_map", "/api/storymap/imagine", {"data": {"text": STORY}}),
    "prompts": (storymap, "imagine_prompts", "/api/storymap/imagine",
                {"data": {"text": STORY, "mode": "prompts"}}),
    "map-file": (storymap, "extract_text", "/api/storymap/map", {"files": FILE}),
    "blurb": (blurb, "generate_blurb", "/api/blurb", {"data": {"text": STORY}}),
    "blurb-file": (blurb, "extract_text", "/api/blurb", {"files": FILE}),
    "format": (fmt, "convert_to_epub", "/api/format",
               {"files": FILE, "data": {"title": "T", "theme": "classic"}}),
    "covers": (fmt, "get_cover_suggestions", "/api/format/cover-suggestions", {"data": {"title": "T"}}),
    "extract": (promote, "_extract_text_from_file", "/api/promote/extract", {"files": FILE}),
}


@pytest.fixture(autouse=True)
def no_rate_limit(monkeypatch):
    app.dependency_overrides[deps.guard] = lambda: None
    yield
    app.dependency_overrides.pop(deps.guard, None)


@pytest.mark.parametrize("job", JOBS)
def test_health_answers_during_a_long_request(monkeypatch, job):
    module, slow_name, url, request = JOBS[job]
    started, go = threading.Event(), threading.Event()
    outcome = {}

    def slow(*args, **kwargs):
        started.set()
        outcome["released"] = go.wait(1.5)
        raise RuntimeError("stop here")

    monkeypatch.setattr(module, slow_name, slow)

    async def scenario():
        transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            long_request = asyncio.create_task(client.post(url, **request))
            while not started.is_set() and not long_request.done():
                await asyncio.sleep(0.01)
            health = await client.get("/api/health")
            go.set()
            await long_request
            return health

    assert asyncio.run(scenario()).status_code == 200
    assert outcome.get("released") is True, "the long request held up the site"


def test_a_cooldown_ending_under_two_threads_is_not_an_error(monkeypatch):
    from app.providers import waterfall

    class RacingDict(dict):
        def get(self, key, default=None):
            value = super().get(key, default)
            super().pop(key, None)  # the other thread got there first
            return value

    monkeypatch.setattr(waterfall, "_dead", RacingDict(groq=(0.0, "old")))
    assert waterfall._dead_reason("groq") is None
