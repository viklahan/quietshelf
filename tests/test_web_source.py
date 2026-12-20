"""Static guards on the React UI source in web/.

The React UI came from an AI Studio export that tracked every click in
Firestore and faked its "AI" with templates. These tests keep both out.
"""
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
