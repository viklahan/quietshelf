import express from 'express';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { extractTextFromUpload, UnsupportedFormatError } from './server/ingest.ts';
import {
  buildEpubBuffer,
  getOfflineCoverSuggestions,
  inspectManuscriptBuffer,
  listThemes,
  renderOfflineArtSvg,
  THEMES,
  type ThemeId,
} from './server/formatService.ts';
import {
  chunkScript,
  cleanTranscript,
  generateOfflineBlurb,
  harvestScoutHybrid,
  imagineStoryOffline,
  mapChunkOffline,
  mapFullScriptOffline,
  mapStoryOffline,
  NARRATION_WPM,
  scanStoryEntitiesOffline,
  synthesizeScoutOffline,
  type BlurbLength,
  type BlurbTone,
  type ImagineMode,
  type StoryMapPayload,
} from './server/offlineAi.ts';
import {
  analyticsMiddleware,
  getServerAnalyticsSummary,
} from './server/analyticsLedger.ts';
import { resolveRequestGeoAsync } from './server/geoLookup.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB || 15);
const MIN_PROMOTE_WORDS = 100;
const MAX_PROMOTE_WORDS = 25000;
const MIN_STORYMAP_WORDS = 10;
const MAX_STORYMAP_WORDS = 3000;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024 },
});

const feedbackStore: Array<{ ts: string; message: string }> = [];

function safeStem(title: string): string {
  const cleaned = (title || 'book').replace(/[^a-zA-Z0-9 _-]/g, '').trim();
  return (cleaned || 'book').replace(/\s+/g, '_').slice(0, 60);
}

function mmss(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function parseStoryMapInput(raw: unknown): StoryMapPayload | null {
  if (!raw) return null;
  let obj = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      throw new Error('Could not parse that Story Map JSON.');
    }
  }
  if (!obj || typeof obj !== 'object' || !Array.isArray((obj as StoryMapPayload).characters)) {
    throw new Error('That does not look like a valid Story Map.');
  }
  return obj as StoryMapPayload;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));
  app.use(analyticsMiddleware);

  /* ── Health, Analytics & Feedback ───────────────────────────────── */
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      provider: 'offline',
      services: ['format', 'blurb', 'promote', 'storymap', 'scout'],
    });
  });

  app.get('/api/analytics/summary', (_req, res) => {
    res.json(getServerAnalyticsSummary());
  });

  app.get('/api/analytics/geo-me', async (req, res) => {
    try {
      const geo = await resolveRequestGeoAsync(req);
      res.json({ geo });
    } catch {
      res.json({ geo: null });
    }
  });

  app.post('/api/feedback', (req, res) => {
    const message = String(req.body?.message || '').trim();
    if (!message || message.length > 4000) {
      res.status(422).json({ detail: 'Please include a short feedback note.' });
      return;
    }
    feedbackStore.push({ ts: new Date().toISOString(), message });
    res.json({ ok: true });
  });

  /* ── Format Service (Real EPUB 3 + Offline Cover Art) ───────────── */
  app.get('/api/format/themes', (_req, res) => {
    res.json({ themes: listThemes() });
  });

  app.get('/api/format/offline-art', (req, res) => {
    const id = String(req.query.id || 'dusk-harbor');
    const kind = String(req.query.kind || 'cover');
    const svg = renderOfflineArtSvg(id, kind);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(svg);
  });

  app.post('/api/format/cover-suggestions', upload.none(), (req, res) => {
    const title = String(req.body?.title || '');
    const passage = String(req.body?.passage || '');
    const n = Math.max(1, Math.min(12, Number(req.body?.n || 3)));
    const exact = String(req.body?.exact || '').toLowerCase() === 'true';
    const suggestions = getOfflineCoverSuggestions(title, passage, n, exact);
    res.json({ suggestions });
  });

  app.post('/api/format/fetch-cover-image', upload.none(), async (req, res) => {
    const rawUrl = String(req.body?.url || '').trim();
    if (!rawUrl) {
      res.status(422).json({ detail: 'Image URL is required.' });
      return;
    }

    // Handle same-origin offline art URLs directly without network calls
    if (rawUrl.startsWith('/api/format/offline-art')) {
      const parsed = new URL(rawUrl, 'http://localhost');
      const id = parsed.searchParams.get('id') || 'dusk-harbor';
      const kind = parsed.searchParams.get('kind') || 'cover';
      const svg = renderOfflineArtSvg(id, kind);
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      res.send(svg);
      return;
    }

    res.status(422).json({ detail: 'Offline mode only fetches built-in cover artwork.' });
  });

  app.post('/api/format/inspect', upload.single('file'), async (req, res) => {
    try {
      const manuscriptFile = req.file;
      if (!manuscriptFile) {
        res.status(422).json({ detail: 'Upload a manuscript file (.docx, .rtf, .txt, or .md).' });
        return;
      }
      const structured = await inspectManuscriptBuffer(
        manuscriptFile.buffer,
        manuscriptFile.originalname,
      );
      res.json({
        titlePage: structured.titlePage,
        sectionCount: structured.sections.length,
        cleanMarkdown: structured.cleanMarkdown,
        report: structured.report,
      });
    } catch (err) {
      if (err instanceof UnsupportedFormatError) {
        res.status(415).json({ error: 'unsupported_format', message: err.message });
        return;
      }
      res.status(502).json({
        error: 'inspect_failed',
        message: 'Could not inspect that manuscript. Try a DOCX, RTF, TXT, or Markdown file.',
      });
    }
  });

  app.post(
    '/api/format',
    upload.fields([
      { name: 'file', maxCount: 1 },
      { name: 'cover_image', maxCount: 1 },
    ]),
    async (req, res) => {
      try {
        const files = req.files as Record<string, Express.Multer.File[]> | undefined;
        const manuscriptFile = files?.file?.[0];
        if (!manuscriptFile) {
          res.status(422).json({ detail: 'Upload a manuscript file (.docx, .rtf, .txt, or .md).' });
          return;
        }
        const coverFile = files?.cover_image?.[0];
        const title = String(req.body?.title || '').trim() || 'Untitled Book';
        const subtitle = String(req.body?.subtitle || '').trim();
        const author = String(req.body?.author || '').trim() || 'Unknown Author';
        const autoTypography = String(req.body?.auto_typography || '').toLowerCase() === 'true';
        const themeInput = String(req.body?.theme || 'classic').toLowerCase() as ThemeId;
        const theme: ThemeId = themeInput in THEMES ? themeInput : 'classic';

        const epubBuf = await buildEpubBuffer({
          fileBuffer: manuscriptFile.buffer,
          filename: manuscriptFile.originalname,
          title,
          subtitle,
          author,
          theme,
          autoTypography,
          coverBuffer: coverFile?.buffer,
          coverMime: coverFile?.mimetype,
        });

        const outName = `${safeStem(title)}.epub`;
        res.setHeader('Content-Type', 'application/epub+zip');
        res.setHeader('Content-Disposition', `attachment; filename="${outName}"`);
        res.send(epubBuf);
      } catch (err) {
        if (err instanceof UnsupportedFormatError) {
          res.status(415).json({ error: 'unsupported_format', message: err.message });
          return;
        }
        res.status(502).json({
          error: 'conversion_failed',
          message: 'Something went wrong converting that file. Try a DOCX, RTF, TXT, or Markdown export.',
        });
      }
    },
  );

  /* ── Blurb Service ──────────────────────────────────────────────── */
  app.post('/api/blurb', upload.single('file'), async (req, res) => {
    try {
      let storyMap: StoryMapPayload | null = null;
      if (req.body?.map_json) {
        try {
          storyMap = parseStoryMapInput(req.body.map_json);
        } catch (err) {
          res.status(422).json({ detail: (err as Error).message });
          return;
        }
      }

      let manuscript = '';
      if (req.file) {
        manuscript = await extractTextFromUpload(req.file.buffer, req.file.originalname);
      } else {
        manuscript = String(req.body?.text || '');
      }

      const words = manuscript.trim().split(/\s+/).filter(Boolean).length;
      if (words < 50) {
        res.status(422).json({
          detail: 'Need more text to work with — paste at least a few paragraphs (50+ words).',
        });
        return;
      }

      const tone = (['literary', 'punchy', 'warm', 'mysterious'].includes(req.body?.tone)
        ? req.body.tone
        : 'literary') as BlurbTone;
      const length = (['short', 'medium', 'full'].includes(req.body?.length)
        ? req.body.length
        : 'medium') as BlurbLength;

      res.json(generateOfflineBlurb({ manuscript, tone, length, storyMap }));
    } catch (err) {
      if (err instanceof UnsupportedFormatError) {
        res.status(415).json({ error: 'unsupported_format', message: err.message });
        return;
      }
      res.status(500).json({ detail: 'Could not generate blurb right now.' });
    }
  });

  /* ── Promote Service (Extract, Full, Progressive SSE Stream) ────── */
  app.post('/api/promote/extract', upload.single('file'), async (req, res) => {
    try {
      if (!req.file) {
        res.status(422).json({ detail: 'Upload a file to extract.' });
        return;
      }
      const text = (await extractTextFromUpload(req.file.buffer, req.file.originalname)).trim();
      const word_count = text ? text.split(/\s+/).length : 0;
      res.json({ text, word_count });
    } catch (err) {
      if (err instanceof UnsupportedFormatError) {
        res.status(415).json({ detail: err.message });
        return;
      }
      res.status(500).json({ detail: 'Could not read that file.' });
    }
  });

  app.post('/api/promote', (req, res) => {
    const script = String(req.body?.script || '');
    const wordCount = script.trim().split(/\s+/).filter(Boolean).length;
    if (wordCount === 0) {
      res.status(422).json({ detail: 'Script is empty. Paste your script text and try again.' });
      return;
    }
    if (wordCount < MIN_PROMOTE_WORDS) {
      res.status(422).json({ detail: `Script too short — needs at least ${MIN_PROMOTE_WORDS} words (got ${wordCount}).` });
      return;
    }
    if (wordCount > MAX_PROMOTE_WORDS) {
      res.status(422).json({ detail: 'Script too long — split it into parts.' });
      return;
    }
    let storyMap: StoryMapPayload | null = null;
    if (req.body?.story_map) {
      try {
        storyMap = parseStoryMapInput(req.body.story_map);
      } catch (err) {
        res.status(422).json({ detail: (err as Error).message });
        return;
      }
    }
    res.json(mapFullScriptOffline(script, storyMap));
  });

  app.post('/api/promote/stream', async (req, res) => {
    const script = String(req.body?.script || '');
    const wordCount = script.trim().split(/\s+/).filter(Boolean).length;
    if (wordCount === 0) {
      res.status(422).json({ detail: 'Script is empty.' });
      return;
    }
    if (wordCount < MIN_PROMOTE_WORDS) {
      res.status(422).json({ detail: `Script too short — needs at least ${MIN_PROMOTE_WORDS} words.` });
      return;
    }
    if (wordCount > MAX_PROMOTE_WORDS) {
      res.status(422).json({ detail: 'Script too long — split it into parts.' });
      return;
    }

    let storyMap: StoryMapPayload | null = null;
    if (req.body?.story_map) {
      try {
        storyMap = parseStoryMapInput(req.body.story_map);
      } catch (err) {
        res.status(422).json({ detail: (err as Error).message });
        return;
      }
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const { detectedTitle } = cleanTranscript(script);
    const chunks = chunkScript(script, 260);
    const total = chunks.length;
    const mappableWords = chunks.reduce((acc, c) => acc + c.split(/\s+/).filter(Boolean).length, 0);

    const sendEvent = (payload: unknown) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    sendEvent({
      type: 'meta',
      total_chunks: total,
      mappable_words: mappableWords,
      title: detectedTitle,
    });

    let cumulativeWords = 0;
    let segId = 0;
    let suggestedTitle = detectedTitle;

    for (let idx = 0; idx < total; idx++) {
      // Short gentle stagger so the progressive shot list choreography is visible
      await new Promise((r) => setTimeout(r, 240));
      if (res.writableEnded) return;

      const mapped = mapChunkOffline(chunks[idx], storyMap);
      if (!suggestedTitle && mapped.video_title_suggestion) {
        suggestedTitle = mapped.video_title_suggestion;
      }

      const segmentsOut = mapped.segments.map((draft) => {
        const segWords = Math.max(1, draft.script_text.split(/\s+/).length);
        const startAt = Math.round((cumulativeWords / NARRATION_WPM) * 60);
        const endAt = Math.round(((cumulativeWords + segWords) / NARRATION_WPM) * 60);
        const duration = Math.max(2, endAt - startAt);
        cumulativeWords += segWords;
        segId += 1;
        return {
          id: segId,
          script_text: draft.script_text,
          start_time: mmss(startAt),
          end_time: mmss(startAt + duration),
          search_terms: draft.search_terms,
          clip_duration_seconds: duration,
          mood: draft.mood,
          cast: draft.cast,
          needs_remap: false,
        };
      });

      sendEvent({
        type: 'chunk',
        chunk_index: idx,
        segments: segmentsOut,
        chunks_done: idx + 1,
        total_chunks: total,
      });
    }

    sendEvent({
      type: 'done',
      title: detectedTitle || suggestedTitle || 'Your video',
      estimated_runtime_seconds: Math.max(1, Math.round((cumulativeWords / NARRATION_WPM) * 60)),
    });
    res.end();
  });

  /* ── Story Map Service (Scan, Mirror Map, Imagine Door) ─────────── */
  async function readStoryInput(req: express.Request): Promise<string> {
    if (req.file) {
      return extractTextFromUpload(req.file.buffer, req.file.originalname);
    }
    return String(req.body?.text || '');
  }

  app.post('/api/storymap/scan', upload.single('file'), async (req, res) => {
    try {
      const manuscript = await readStoryInput(req);
      const words = manuscript.trim().split(/\s+/).filter(Boolean).length;
      if (words < MIN_STORYMAP_WORDS || words > MAX_STORYMAP_WORDS) {
        res.json({ characters: [], places: [] });
        return;
      }
      res.json(scanStoryEntitiesOffline(manuscript));
    } catch {
      res.json({ characters: [], places: [] });
    }
  });

  app.post('/api/storymap/map', upload.single('file'), async (req, res) => {
    try {
      const manuscript = await readStoryInput(req);
      const words = manuscript.trim().split(/\s+/).filter(Boolean).length;
      if (words === 0) {
        res.status(422).json({ detail: 'No text to map. Paste your story or upload a file.' });
        return;
      }
      if (words < MIN_STORYMAP_WORDS) {
        res.status(422).json({ detail: 'Need a bit more text to map — paste a few sentences of story.' });
        return;
      }
      if (words > MAX_STORYMAP_WORDS) {
        res.status(422).json({ detail: 'Story Map v1 maps up to 3,000 words — try a chapter or excerpt.' });
        return;
      }
      res.json(mapStoryOffline(manuscript));
    } catch (err) {
      if (err instanceof UnsupportedFormatError) {
        res.status(415).json({ detail: err.message });
        return;
      }
      res.status(500).json({ error: 'unreadable_map', message: "Couldn't read the story map — try again." });
    }
  });

  app.post('/api/storymap/imagine', upload.single('file'), async (req, res) => {
    try {
      const manuscript = await readStoryInput(req);
      const words = manuscript.trim().split(/\s+/).filter(Boolean).length;
      if (words === 0) {
        res.status(422).json({
          detail: 'Give me a little material to imagine from — a few lines, notes, even a mood.',
        });
        return;
      }
      if (words > MAX_STORYMAP_WORDS) {
        res.status(422).json({ detail: 'Story Map v1 maps up to 3,000 words — try a chapter or excerpt.' });
        return;
      }
      const modeInput = String(req.body?.mode || 'seed');
      const mode = (['seed', 'full', 'prompts'].includes(modeInput) ? modeInput : 'seed') as ImagineMode;
      const nudge = String(req.body?.nudge || '');
      const existing = String(req.body?.existing || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const reroll = String(req.body?.reroll || '').toLowerCase() === 'true';

      res.json(imagineStoryOffline({ manuscript, mode, nudge, existing, reroll }));
    } catch (err) {
      if (err instanceof UnsupportedFormatError) {
        res.status(415).json({ detail: err.message });
        return;
      }
      res.status(500).json({ error: 'imagine_failed', message: "Couldn't imagine a story this time — try again." });
    }
  });

  /* ── Scout Service (Hybrid Live Autocomplete & Topic-Adaptive Synthesis) ── */
  app.post('/api/scout/harvest', async (req, res) => {
    try {
      const seeds = Array.isArray(req.body?.seeds) ? req.body.seeds.map(String) : [];
      const sources = Array.isArray(req.body?.sources) ? req.body.sources.map(String) : [];
      if (seeds.length === 0 && sources.length === 0) {
        res.status(422).json({ detail: 'Give me at least one source or seed phrase.' });
        return;
      }
      const harvested = await harvestScoutHybrid(seeds, sources);
      res.json(harvested);
    } catch {
      res.status(500).json({ detail: 'Harvest failed. Please try again.' });
    }
  });

  app.post('/api/scout/synthesize', (req, res) => {
    const material = String(req.body?.material || '').trim();
    const prompt = String(req.body?.prompt || '').trim();
    if (material.length < 40) {
      res.status(422).json({ detail: 'Harvest some material first before synthesizing.' });
      return;
    }
    if (prompt.length < 20) {
      res.status(422).json({ detail: 'Write or load an editorial prompt (at least 20 characters).' });
      return;
    }
    res.json(synthesizeScoutOffline(material, prompt));
  });

  /* ── Vite Dev Middleware / Production Static Serving ────────────── */
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Quiet Shelf listening on http://${HOST}:${PORT} (offline mode)`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Quiet Shelf server:', err);
  process.exit(1);
});
