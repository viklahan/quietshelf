# Quiet Shelf

A calm, lamplit writing-room workbench for independent authors. Quiet Shelf brings five manuscript-centered studios into a single offline-ready Node.js, Express, Vite, and React TypeScript application.

## Studios

1. **Format** — Turns `.txt`, `.rtf`, or `.docx` manuscripts into validated EPUB 3 files with bundled classic, cozy, modern, and children's typography themes, atmospheric SVG covers, and an in-browser book reader.
2. **Blurb** — Drafts three distinct back-cover blurb takes, taglines, query paragraphs, store descriptions, comps, and keywords grounded directly in your manuscript.
3. **Promote** — Streams scene-by-scene visual shot lists for book trailers and short-form video, complete with editable search chips, casting memory, Thumbnail Studio (interactive 1280×720 canvas export), and Narrate Studio (local WAV cadence synthesis).
4. **Story Map** — Scans manuscripts into an interactive draggable corkboard of characters, relationships, and scene threads, plus an Imagine door for visual portrait and setting direction.
5. **Scout** — Harvests structured reader-question research briefs and synthesizes actionable editorial findings using your customizable prompt.

## Offline Mode

All five studios run entirely locally using deterministic, manuscript-grounded analysis and generation—no external API keys or third-party AI services are required.

## Development & Production

```bash
npm install
npm run dev      # Express + Vite middleware on http://localhost:3000
npm run build    # Production Vite bundle to dist/
npm start        # Production Express server on http://localhost:3000
```
