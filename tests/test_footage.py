"""Pexels clips under each Promote scene. No test here touches the network."""
import httpx
import pytest

from app.services.promote import footage


def _file(w, h, **over):
    return {"file_type": "video/mp4", "width": w, "height": h, "size": 9,
            "link": f"https://videos.pexels.com/{w}x{h}-{over.get('size', 9)}.mp4", **over}


def _video(i, **over):
    return {"id": i, "url": f"https://www.pexels.com/video/rainy-nights-{i}/", "duration": 10,
            "image": f"https://images.pexels.com/videos/{i}/a.jpeg?auto=compress&h=630&w=1200",
            "video_files": [_file(1080, 1920), _file(360, 640), _file(720, 1280), _file(720, 1280, size=1)],
            "user": {"name": "Imeel"}, **over}


@pytest.fixture()
def pexels(monkeypatch):
    """Fake Pexels: set .status/.body; every request lands in .requests."""
    class Fake:
        status = 200
        body = {"videos": [_video(1)], "next_page": "https://api.pexels.com/v1/v1/broken"}
        requests: list = []
    fake = Fake()
    fake.requests = []

    def handle(request):
        fake.requests.append(request)
        return httpx.Response(fake.status, json=fake.body)

    monkeypatch.setenv("PEXELS_API_KEY", "secret-key")
    monkeypatch.setattr(footage, "_client", lambda: httpx.Client(transport=httpx.MockTransport(handle)))
    monkeypatch.setattr(footage, "_site_limiter", footage.RateLimiter(limit=180))
    footage._cache.clear()
    yield fake
    footage._cache.clear()


def test_returns_clips(client, pexels):
    r = client.post("/api/promote/footage", json={"term": "rain window", "orientation": "portrait", "page": 2})
    assert r.status_code == 200
    assert r.json() == {"has_more": True, "clips": [{
        "id": 1, "url": "https://www.pexels.com/video/rainy-nights-1/", "title": "rainy nights",
        "thumb_url": f"https://images.pexels.com/videos/1/a.jpeg?{footage.THUMB_QUERY}",
        "video_url": "https://videos.pexels.com/720x1280-1.mp4",
        "preview_url": "https://videos.pexels.com/360x640-9.mp4",
        "duration": 10, "photographer": "Imeel"}]}
    sent = pexels.requests[0]
    assert dict(sent.url.params) == {"query": "rain window", "per_page": "15", "page": "2", "orientation": "portrait"}
    assert sent.headers["authorization"] == "secret-key"
    assert "secret-key" not in r.text


def test_repeat_search_is_served_from_cache(client, pexels):
    for term in ("rain window", " Rain  window "):
        assert client.post("/api/promote/footage", json={"term": term}).status_code == 200
    assert len(pexels.requests) == 1
    client.post("/api/promote/footage", json={"term": "rain window", "page": 2})
    assert len(pexels.requests) == 2


def test_drops_clips_with_untrusted_links(client, pexels):
    pexels.body = {"videos": [_video(1, url="javascript:alert(1)"), _video(2, image="https://evil.example/x.jpg"),
                              _video(3, url="https://pexels.com.evil.example/"),
                              _video(5, video_files=[_file(720, 1280, link="https://evil.example/v.mp4")]), _video(4)]}
    data = client.post("/api/promote/footage", json={"term": "x"}).json()
    assert [c["id"] for c in data["clips"]] == [4]
    assert data["has_more"] is False


@pytest.mark.parametrize("status", [401, 429, 500])
def test_pexels_trouble_is_an_error_not_an_empty_result(client, pexels, status):
    pexels.status = status
    r = client.post("/api/promote/footage", json={"term": "x"})
    assert r.status_code == 503 and r.json()["detail"]
    pexels.status = 200  # and the failure was not cached
    assert client.post("/api/promote/footage", json={"term": "x"}).status_code == 200


def test_missing_key_is_reported(client, pexels, monkeypatch):
    monkeypatch.setenv("PEXELS_API_KEY", "")
    assert client.post("/api/promote/footage", json={"term": "x"}).status_code == 503
    assert pexels.requests == []


@pytest.mark.parametrize("params", [{}, {"term": "  "}, {"term": "x" * 101}, {"term": "x", "page": 0},
                                    {"term": "x", "orientation": "sideways"}])
def test_bad_input_never_reaches_pexels(client, pexels, params):
    assert client.post("/api/promote/footage", json=params).status_code == 422
    assert pexels.requests == []


def test_browsing_clips_does_not_spend_the_ai_allowance(client, pexels, monkeypatch):
    from app import deps
    from app.ratelimit import RateLimiter
    ai = RateLimiter(limit=1)
    monkeypatch.setattr(deps, "_rate_limiter", ai)
    monkeypatch.setattr(deps, "_footage_limiter", RateLimiter(limit=2))
    codes = [client.post("/api/promote/footage", json={"term": "x"}).status_code for _ in range(3)]
    assert codes == [200, 200, 429]
    assert ai.allow("testclient")


def test_access_code_still_applies(client, pexels, monkeypatch):
    monkeypatch.setenv("ACCESS_CODE", "sesame")
    assert client.post("/api/promote/footage", json={"term": "x"}).status_code == 401


def test_small_only_clip_uses_its_largest_file():
    files = [_file(240, 426), _file(540, 960), _file(1080, 1920, file_type="application/x-mpegURL")]
    assert footage._rendition(files, 720) == "https://videos.pexels.com/540x960-9.mp4"


def test_whole_site_stays_under_the_pexels_allowance(client, pexels, monkeypatch):
    monkeypatch.setattr(footage, "_site_limiter", footage.RateLimiter(limit=1))
    post = lambda term: client.post("/api/promote/footage", json={"term": term}).status_code
    assert [post("a"), post("b"), post("a")] == [200, 503, 200]  # cached answers stay free
    assert len(pexels.requests) == 1


def test_a_length_limit_is_asked_of_pexels_and_enforced_here(client, pexels):
    # Pexels honours max_duration on search but only documents it for "popular".
    pexels.body = {"videos": [_video(1, duration=30), _video(2, duration=31), _video(3, duration=0)]}
    data = client.post("/api/promote/footage", json={"term": "x", "max_seconds": 30}).json()
    assert [c["id"] for c in data["clips"]] == [1]
    assert pexels.requests[0].url.params["max_duration"] == "30"


def test_each_length_has_its_own_cached_answer(client, pexels):
    pexels.body = {"videos": [_video(1, duration=90)]}
    got = [len(client.post("/api/promote/footage", json={"term": "x", "max_seconds": s}).json()["clips"]) for s in (30, 0, 30)]
    assert got == [0, 1, 0] and len(pexels.requests) == 2
    assert "max_duration" not in pexels.requests[1].url.params


def test_only_offered_lengths_are_accepted(client, pexels):
    assert client.post("/api/promote/footage", json={"term": "x", "max_seconds": 7}).status_code == 422
