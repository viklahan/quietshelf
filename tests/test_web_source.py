"""Static guards on the React UI source in web/.

The React UI came from an AI Studio export that tracked every click in
Firestore and faked its "AI" with templates. These tests keep both out.
"""
import re
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"

BANNED = [
    "firebase",
    "recordCloudUsageEvent",
    "X-QS-Session",
    "getSessionId",
    "/api/analytics",
    "offline-art",
    "offlineAi",
    "signInWithGoogle",
]


def _web_text_files():
    files = [WEB / "index.html", WEB / "package.json"]
    files += [p for p in (WEB / "src").rglob("*") if p.is_file()
              and p.suffix in {".ts", ".tsx", ".css", ".html", ".json"}]
    return files


def test_no_tracking_or_offline_ai_in_web_source():
    assert (WEB / "src").is_dir(), "web/src missing"
    hits = []
    for f in _web_text_files():
        text = f.read_text(encoding="utf-8")
        low = text.lower()
        for needle in BANNED:
            if needle.lower() in low:
                hits.append(f"{f.relative_to(ROOT).as_posix()}: {needle}")
    assert hits == []


def test_web_package_has_no_server_deps():
    pkg = json.loads((WEB / "package.json").read_text(encoding="utf-8"))
    deps = pkg.get("dependencies", {})
    dev = pkg.get("devDependencies", {})
    assert not {"express", "multer", "tsx", "firebase"} & set(deps)
    assert not {"@types/express", "@types/multer"} & set(dev)


def test_no_firebase_config_files():
    names = ["firebase-applet-config.json", "firebase-blueprint.json",
             "firestore.rules", "firestore.rules.test.ts"]
    present = [str(d / n) for d in (ROOT, WEB) for n in names if (d / n).exists()]
    assert present == []


def test_format_page_has_no_inspect_flow():
    # Python's Format does not perform the cleaning the inspect report
    # describes, so the report would misstate what the EPUB contains.
    page = (WEB / "src" / "pages" / "FormatPage.tsx").read_text(encoding="utf-8")
    for needle in ["inspectManuscript", "ManuscriptInspectResult",
                   "cleanMarkdown", "Inspect structure"]:
        assert needle not in page, needle
    callers = [p.relative_to(ROOT).as_posix() for p in _web_text_files()
               if "/api/format/inspect" in p.read_text(encoding="utf-8")]
    assert callers == []


def test_casting_links_pass_through_safe_url():
    # Castings come from localStorage and loaded map files: untrusted.
    promote = (WEB / "src" / "pages" / "PromotePage.tsx").read_text(encoding="utf-8")
    storymap = (WEB / "src" / "pages" / "StoryMapPage.tsx").read_text(encoding="utf-8")
    assert "href={castings[n].url}" not in promote
    assert "cleanCastings(" in promote and "safeHttpUrl(" in promote
    assert "JSON.stringify(m.castings)" not in storymap
    assert "cleanCastings(m.castings)" in storymap


def test_blurb_grounding_reads_uploaded_file_text():
    # Review Focus 1: an uploaded file must be judged by its extracted text.
    blurb = (WEB / "src" / "pages" / "BlurbPage.tsx").read_text(encoding="utf-8")
    assert "file ? '' : text" not in blurb
    assert blurb.count("mapFitsSource(") >= 2  # the run and the toggle
    assert "promoteExtract(" in blurb


def _narration_source() -> str:
    # The studio and the voice engine it shares with the video studio.
    return "\n".join((WEB / "src" / f).read_text(encoding="utf-8")
                     for f in ("pages/NarrateStudio.tsx", "narration.ts", "components/ReadAlong.tsx"))


def test_narrate_speaks_instead_of_faking_audio():
    # The AI Studio port shipped sine-wave tones labelled as narration.
    src = _narration_source()
    for fake in ["synthesizeOfflineSegment", "offline cadence", "baseHz"]:
        assert fake not in src, fake
    assert "KokoroTTS.from_pretrained" in src
    assert "new Worker(" in src  # ONNX on the main thread freezes the tab


def test_help_and_tour_cover_every_page_and_nothing_that_is_gone():
    src = WEB / "src"
    help_src = (src / "pages" / "HelpPage.tsx").read_text(encoding="utf-8")
    tour = (src / "components" / "SpotlightTour.tsx").read_text(encoding="utf-8")
    for tab in ["format", "blurb", "promote", "storymap", "scout", "make"]:
        assert f"tab: '{tab}'" in tour, tab
        assert help_src.count(f"id: '{tab}'") == 2, tab  # a guide and a picture
    for shot in re.findall(r"src: '/(assets/showcase/[^']+)'", help_src):
        assert (WEB / "public" / shot).is_file(), shot
    for gone in ["Research and write", "Any length", "Different angle", "house style", "Finalize", "Revise", "Insights"]:
        assert gone.lower() not in (help_src + tour).lower(), gone


def test_help_curl_examples_match_the_python_api():
    help_src = (WEB / "src" / "pages" / "HelpPage.tsx").read_text(encoding="utf-8")
    assert "localhost:3000" not in help_src  # the Express dev server is gone
    assert "length=standard" not in help_src  # Python: short | medium | full
    assert '"text=@' not in help_src  # files go in the `file` field


def test_ui_copy_does_not_claim_offline_ai():
    # Blurb, Promote, Story Map and Scout send text to the provider waterfall.
    for f in _web_text_files():
        text = f.read_text(encoding="utf-8").lower()
        for claim in ["runs completely offline", "offline studio mode",
                      "without sending your manuscript", "offline engine mode"]:
            assert claim not in text, f"{f.name}: {claim}"


def test_react_footer_reads_health_build():
    # Versioning habit: v{version} · {commit}, from /api/health, never invented.
    app_src = (WEB / "src" / "App.tsx").read_text(encoding="utf-8")
    api_src = (WEB / "src" / "api.ts").read_text(encoding="utf-8")
    assert "qs-build" in app_src
    assert ".build" in app_src and ".health()" in app_src
    assert "commit_date" in api_src and "build: string" in api_src


def test_promote_keeps_received_cards_when_the_stream_fails():
    # Review Focus 2 (transport): a dropped stream must not throw away the
    # segments already on screen, and the shot-list view must show the error.
    page = (WEB / "src" / "pages" / "PromotePage.tsx").read_text(encoding="utf-8")
    on_error = page[page.index("onError(msg) {"):page.index("streamCleanupRef.current = cleanup;")]
    assert "chunkBufferRef.current" in on_error
    done_view = page[page.index("if (phase === 'done') {"):]
    done_view = done_view[:done_view.index("\n  }\n")]
    assert "{error ? (" in done_view


def test_promote_new_piece_clears_the_error():
    page = (WEB / "src" / "pages" / "PromotePage.tsx").read_text(encoding="utf-8")
    clear_all = page[page.index("function clearAll"):]
    clear_all = clear_all[:clear_all.index("\n  }\n")]
    assert "setError('')" in clear_all


def test_narrate_shows_the_story_and_follows_the_voice():
    src = _narration_source()
    assert "TextSplitterStream" in src      # sentence-by-sentence: measured boundaries
    assert "buildTimeline(" in src and "wordAt(" in src
    assert "qs-readalong" in src
