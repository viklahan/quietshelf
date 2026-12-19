# Quiet Shelf

> **Your story, made real.** A calm, lamplit editorial workbench for independent authors—combining five manuscript-centered studios, an interactive 360° antique parchment and brass Service Globe, a guided multi-page tour, and live Firebase Firestore usage analytics.

![Quiet Shelf — Live 360° Antique Service Globe](docs/assets/qs_shot_home.png)

---

## Interactive 360° Antique Service Globe

Quiet Shelf opens on a turnable **Three.js / WebGL antique library globe** mounted in a brushed-brass meridian ring and turned walnut stand, offered in Parchment, Sage Atlas, and Midnight Folio finishes. Five fluttering cloth flags are pinned across all 360°—**Format** (Edinburgh), **Blurb** (Kyoto), **Scout** (New York), **Promote** (Buenos Aires), and **Story Map** (Cape Town)—rotating smoothly with the world and launching each studio on click (or via keyboard shortcuts `1`–`5`).

---

## Five Studios & Application Screenshots

| # | Studio | What Goes In | What Comes Out |
| :- | :----- | :----------- | :------------- |
| **01** | **Format** | `.txt`, `.rtf`, or `.docx` manuscript + optional cover | Validated **EPUB 3** archive with bundled OFL fonts, 3D book preview & in-browser **OpenBook** reader |
| **02** | **Blurb** | Chapter excerpt (50+ words) + optional Story Map grounding | Three distinct back-cover takes, taglines, query paragraph, comps, keywords & live jacket mockup |
| **03** | **Promote** | Trailer script (100+ words) or uploaded document | Streamed SSE shot list, **Thumbnail Studio** (1280×720 PNG), **Narrate Studio** (local WAV cadence tracks) |
| **04** | **Story Map** | Excerpt (10+ words) or saved JSON | Draggable SVG-threaded **Corkboard**, character drawer, Notion export & **Imagine** door |
| **05** | **Scout** | Up to 4 topic seeds + persistent custom editorial prompt | Structured reader-question research brief + synthesized editorial findings (Markdown export) |

<table>
  <tr>
    <td><img src="docs/assets/qs_shot_format.png" alt="Format Studio live screenshot" /><br /><sub><strong>01. Format Studio</strong> — EPUB 3 manuscript builder &amp; literary typography themes</sub></td>
    <td><img src="docs/assets/qs_shot_blurb.png" alt="Blurb Studio live screenshot" /><br /><sub><strong>02. Blurb Studio</strong> — Back-cover copy takes &amp; live paperback jacket preview</sub></td>
  </tr>
  <tr>
    <td><img src="docs/assets/qs_shot_promote.png" alt="Promote Studio live screenshot" /><br /><sub><strong>03. Promote Studio</strong> — Streamed trailer shot list, stock search chips &amp; Thumbnail/Narrate studios</sub></td>
    <td><img src="docs/assets/qs_shot_storymap.png" alt="Story Map live screenshot" /><br /><sub><strong>04. Story Map</strong> — Draggable character corkboard &amp; live SVG relationship threads</sub></td>
  </tr>
  <tr>
    <td><img src="docs/assets/qs_shot_scout.png" alt="Scout Studio live screenshot" /><br /><sub><strong>05. Scout Studio</strong> — Reader-question seed harvest &amp; editorial synthesis prompt</sub></td>
    <td><img src="docs/assets/qs_shot_help.png" alt="Help Page live screenshot" /><br /><sub><strong>Help &amp; Studio Handbook</strong> — Visual walkthrough, studio guides, typefaces &amp; API reference</sub></td>
  </tr>
</table>

---

## Guided Tour, Help Showcase & Live Usage Insights

- **Interactive Multi-Page Spotlight Tour**: Launch from Home or Help to step automatically across the 360° Service Globe, all five studios, Help, and Insights with illuminated target frames and keyboard controls (`←`, `→`, `Esc`).
- **In-App Help & Standalone GitHub Pages Site**: Browse full-screen editorial plates, typeface specimens, and copyable cURL commands inside Quiet Shelf’s **Help** tab—or publish [`docs/index.html`](docs/index.html) directly via GitHub Pages.
- **Firebase Firestore Cloud Analytics + Express Request Ledger**: Open **Insights** to verify live API calls, per-service breakdowns, response latencies, and recent traffic across both real-time Express server logs and persistent Firebase Firestore cloud storage (with Google Sign-In owner gating and CSV export).

---

## Typography & Color System

Quiet Shelf self-hosts all fonts in `public/assets/fonts/` for zero external font latency:

| Role | Typeface | Usage |
| :--- | :------- | :---- |
| **Display Serif** | `Newsreader` | Page titles, studio headings, jacket titles, globe pins |
| **Body Prose** | `Source Serif 4` | Manuscripts, blurbs, studio instructions, reading proofs |
| **Tabular Mono** | `IBM Plex Mono` | API endpoints, timestamps, latencies, coordinates & KPIs (`tabular-nums`) |

| Swatch | Hex | Role |
| :----- | :-- | :--- |
| Desk Ground | `#15110D` | Primary writing-room canvas (60%) |
| Writing Sheet | `#1D1812` | Elevated studio surfaces & panels (30%) |
| Parchment Ink | `#EDE4D3` | Primary reading typography |
| Lamp Amber | `#C5893B` | Active controls, brass meridian & focal actions (10%) |
| Wax Seal | `#7E2B23` | Semantic error accents & editorial seals |

---

## API Reference

Every API request is automatically timed and recorded in the server usage ledger (`GET /api/analytics/summary`) and synced to Firebase Firestore when signed in.

| Service | Method | Endpoint | Purpose |
| :------ | :----- | :------- | :------ |
| Health | `GET` | `/api/health` | Server health, offline mode status & active services |
| Format | `POST` | `/api/format` | Build validated EPUB 3 archive from manuscript upload |
| Blurb | `POST` | `/api/blurb` | Draft back-cover takes, taglines, comps & store keywords |
| Promote | `POST` | `/api/promote/stream` | Stream Server-Sent Events (SSE) scene shot lists |
| Story Map | `POST` | `/api/storymap/map` | Extract characters, arcs & relationship links |
| Scout | `POST` | `/api/scout/harvest` | Harvest structured reader-question research briefs |
| Analytics | `GET` | `/api/analytics/summary` | Inspect live API call counts, per-service totals & recent requests |

---

## Quick Start

All five studios run locally with deterministic, manuscript-grounded processing—no third-party AI keys required.

```bash
npm install
npm run dev      # Express + Vite middleware on http://localhost:3000
npm run build    # Production Vite bundle to dist/
npm start        # Production Express server on http://localhost:3000
```

## GitHub Pages Publishing

The standalone showcase site lives in [`docs/index.html`](docs/index.html) alongside its assets in [`docs/assets/`](docs/assets/). In your GitHub repository settings under **Pages**, choose **Deploy from a branch** and select the **`/docs`** folder to publish immediately.

## License

MIT — see [`LICENSE`](LICENSE).
