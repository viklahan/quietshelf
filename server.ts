import express from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { extractTextFromUpload, UnsupportedFormatError } from './server/ingest.ts';
import {
  buildEpubBuffer,
  fetchTrustedCoverImage,
  getCoverSuggestions,
  isTrustedCoverUrl,
  THEMES,
  type ThemeId,
} from './server/formatService.ts';
import {
  chunkScript,
  cleanTranscript,
  generateBlurbOffline,
  harvestScoutHybrid,
  imagineStoryOffline,
  mapChunkOffline,
  mapFullScriptOffline,
  mapStoryOffline,
  mmss,
  NARRATION_WPM,
  parseStoryMapInput,
  scanStoryEntitiesOffline,
  synthesizeScoutOffline,
  type BlurbLength,
  type BlurbTone,
  type ImagineMode,
  type StoryMapPayload,
} from './server/editorialEngine.ts';
import { FootageUnavailableError, hasPexelsKey, searchClips } from './server/footageService.ts';
import { researchFeeling, reviseScoutScript, writeScoutScript } from './server/scoutDeskService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_DIST_DIR = path.join(__dirname, 'web', 'dist');
const LEGACY_STATIC_DIR = path.join(__dirname, 'static');
const FEEDBACK_FILE = path.join(__dirname, 'feedback.jsonl');

function readBuildInfo() {
  let version = '1.8.0';
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')) as {
      version?: string;
    };
    if (pkg.version) version = pkg.version;
  } catch {
    /* keep default */
  }

  let commit = (process.env.QS_BUILD_COMMIT || process.env.APP_BUILD || '').trim();
  let commitDate: string | null = null;
  let dirty = false;
  if (!commit) {
    try {
      commit = execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], {
        cwd: __dirname,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      const status = execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], {
        cwd: __dirname,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      dirty = status.length > 0;
      commitDate =
        execFileSync('git', ['log', '-1', '--format=%cI'], {
          cwd: __dirname,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
        }).trim() || null;
    } catch {
      commit = 'local';
    }
  }

  const build = `${version}+${commit}${dirty ? '-dirty' : ''}`;
  return { version, commit, build, commit_date: commitDate };
}

const BUILD_INFO = readBuildInfo();
const PORT = Number(process.env.PORT || 3000);
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB || 25);
const MIN_PROMOTE_WORDS = 100;
const MAX_PROMOTE_WORDS = 12000;
const MIN_STORYMAP_WORDS = 10;
const MAX_STORYMAP_WORDS = 3000;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024 },
});

function safeStem(title: string): string {
  const keep = (title || '')
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 60);
  return keep || 'book';
}

const app = express();
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

/* ── Access code guard (optional when ACCESS_CODE is set) ─────────────── */
app.use('/api', (req, res, next) => {
  const required = (process.env.ACCESS_CODE || '').trim();
  if (required && req.path !== '/health') {
    const provided = String(req.headers['x-access-code'] || '').trim();
    if (provided !== required) {
      res.status(401).json({ detail: 'Invalid or missing access code.' });
      return;
    }
  }
  next();
});

/* ── Health & Feedback ────────────────────────────────────────────────── */
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    provider: process.env.LLM_PROVIDER || 'local-editorial',
    services: ['format', 'blurb', 'promote', 'storymap', 'scout'],
    version: BUILD_INFO.version,
    commit: BUILD_INFO.commit,
    build: BUILD_INFO.build,
    commit_date: BUILD_INFO.commit_date,
  });
});

app.post('/api/feedback', (req, res) => {
  const message = String(req.body?.message || '').trim();
  if (!message || message.length > 4000) {
    res.status(422).json({ detail: 'Please include a short message (1–4000 characters).' });
    return;
  }
  try {
    const entry = JSON.stringify({ ts: new Date().toISOString(), message }) + '\n';
    fs.appendFileSync(FEEDBACK_FILE, entry, 'utf8');
    res.json({ ok: true });
  } catch {
    res.status(500).json({ detail: "Couldn't save that just now." });
  }
});

/* ── Format Service ───────────────────────────────────────────────────── */
app.get('/api/format/themes', (_req, res) => {
  res.json({
    themes: Object.values(THEMES).map((t) => ({
      id: t.id,
      display_name: t.display_name,
      description: t.description,
    })),
  });
});

app.post('/api/format/cover-suggestions', upload.none(), async (req, res) => {
  const title = String(req.body?.title || '').trim();
  const passage = String(req.body?.passage || '').trim();
  const n = Math.max(1, Math.min(12, Number(req.body?.n || 3) || 3));
  const exact = String(req.body?.exact || '').toLowerCase() === 'true';
  try {
    const suggestions = await getCoverSuggestions({ title, passage, n, exact });
    res.json({ suggestions });
  } catch {
    res.json({ suggestions: [] });
  }
});

app.post('/api/format/fetch-cover-image', upload.none(), async (req, res) => {
  const url = String(req.body?.url || '').trim();
  if (!isTrustedCoverUrl(url)) {
    res.status(422).json({ detail: 'Image URL is not from a trusted source.' });
    return;
  }
  try {
    const { buffer, contentType } = await fetchTrustedCoverImage(url);
    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  } catch {
    res.status(502).json({ detail: 'Could not fetch the image.' });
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
      const author = String(req.body?.author || '').trim() || 'Unknown Author';
      const themeRaw = String(req.body?.theme || 'classic').toLowerCase() as ThemeId;
      const theme: ThemeId = themeRaw in THEMES ? themeRaw : 'classic';
      const coverStyle = req.body?.cover_style ? String(req.body.cover_style) : undefined;
      const coverAccent = req.body?.cover_accent ? String(req.body.cover_accent) : undefined;

      const epubBuf = await buildEpubBuffer({
        fileBuffer: manuscriptFile.buffer,
        filename: manuscriptFile.originalname,
        title,
        author,
        theme,
        coverBuffer: coverFile?.buffer,
        coverMime: coverFile?.mimetype,
        coverStyle,
        coverAccent,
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
        message: 'Something went wrong converting that file. Try a DOCX export.',
      });
    }
  },
);

/* ── Blurb Service ────────────────────────────────────────────────────── */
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

    const manuscript = req.file
      ? await extractTextFromUpload(req.file.buffer, req.file.originalname)
      : String(req.body?.text || '');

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

    res.json(generateBlurbOffline({ manuscript, tone, length, storyMap }));
  } catch (err) {
    if (err instanceof UnsupportedFormatError) {
      res.status(415).json({ error: 'unsupported_format', message: err.message });
      return;
    }
    res.status(500).json({ detail: 'Could not generate blurb right now.' });
  }
});

/* ── Promote & Video Maker Service ────────────────────────────────────── */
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

app.post('/api/promote/footage', async (req, res) => {
  const term = String(req.body?.term || '').trim();
  const orientation = String(req.body?.orientation || '').trim();
  const page = Number(req.body?.page || 1) || 1;
  if (!term) {
    res.status(422).json({ detail: 'Provide a search term for footage clips.' });
    return;
  }
  try {
    const result = await searchClips(term, orientation, page);
    res.json(result);
  } catch (err) {
    if (err instanceof FootageUnavailableError) {
      res.status(503).json({ detail: err.message });
      return;
    }
    res.status(503).json({ detail: "Couldn't load clips just now." });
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
    res.status(422).json({
      detail: `Script too short — needs at least ${MIN_PROMOTE_WORDS} words (got ${wordCount}).`,
    });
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
  const orientation = String(req.body?.orientation || '').trim();
  const prefetchClips = Boolean(req.body?.prefetch_clips) && hasPexelsKey();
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
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const { detectedTitle } = cleanTranscript(script);
  const chunks = chunkScript(script, 260);
  const total = chunks.length;
  const mappableWords = chunks.reduce((acc, c) => acc + c.split(/\s+/).filter(Boolean).length, 0);

  const send = (payload: unknown) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  send({ type: 'meta', total_chunks: total, mappable_words: mappableWords, title: detectedTitle });

  let cumulativeWords = 0;
  let segId = 0;
  let suggestedTitle = detectedTitle;

  for (let idx = 0; idx < total; idx++) {
    await new Promise((r) => setTimeout(r, 140));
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

    send({
      type: 'chunk',
      chunk_index: idx,
      segments: segmentsOut,
      chunks_done: idx + 1,
      total_chunks: total,
    });

    if (prefetchClips) {
      for (const seg of segmentsOut) {
        const term = seg.search_terms[0];
        if (!term || res.writableEnded) continue;
        try {
          const found = await searchClips(term, orientation, 1);
          send({
            type: 'clips',
            segment_id: seg.id,
            term,
            clips: found.clips,
            has_more: found.has_more,
          });
        } catch {
          /* non-fatal prefetch */
        }
      }
    }
  }

  send({
    type: 'done',
    title: detectedTitle || suggestedTitle || 'Your video',
    estimated_runtime_seconds: Math.max(1, Math.round((cumulativeWords / NARRATION_WPM) * 60)),
  });
  res.end();
});

/* ── Story Map Service ────────────────────────────────────────────────── */
async function readStoryInput(req: express.Request): Promise<string> {
  if (req.file) return extractTextFromUpload(req.file.buffer, req.file.originalname);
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

/* ── Scout Script Desk SSE Endpoints (v1.8.0) ─────────────────────────── */
function runScoutSse(
  res: express.Response,
  job: (onProgress: (msg: string) => void) => Promise<unknown>,
) {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const send = (payload: unknown) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  job((message) => send({ type: 'progress', message }))
    .then((result) => {
      send({ type: 'done', result });
      if (!res.writableEnded) res.end();
    })
    .catch((err) => {
      send({
        type: 'error',
        message: err instanceof Error ? err.message : 'Something went wrong on our side. Your work is safe; try again.',
      });
      if (!res.writableEnded) res.end();
    });
}

app.post('/api/scout/research', (req, res) => {
  const feeling = String(req.body?.feeling || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!/[a-zA-Z]/.test(feeling)) {
    res.status(422).json({ detail: 'Give Scout a feeling to look for.' });
    return;
  }
  runScoutSse(res, (onProgress) => researchFeeling(feeling, onProgress));
});

app.post('/api/scout/script', (req, res) => {
  const feeling = String(req.body?.feeling || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const evidence = Array.isArray(req.body?.evidence) ? req.body.evidence : [];
  const avoid = Array.isArray(req.body?.avoid) ? req.body.avoid.map(String) : [];
  const house_style = String(req.body?.house_style || '');
  if (!/[a-zA-Z]/.test(feeling)) {
    res.status(422).json({ detail: 'Give Scout a feeling to look for.' });
    return;
  }
  if (evidence.length === 0) {
    res.status(422).json({ detail: 'Research a feeling first so Scout has evidence to work from.' });
    return;
  }
  runScoutSse(res, (onProgress) =>
    writeScoutScript({ feeling, evidence, avoid, house_style }, onProgress),
  );
});

app.post('/api/scout/revise', (req, res) => {
  const feeling = String(req.body?.feeling || 'life').replace(/\s+/g, ' ').trim().slice(0, 60);
  const before = String(req.body?.before || '');
  const passage = String(req.body?.passage || '');
  const after = String(req.body?.after || '');
  const instruction = String(req.body?.instruction || '').trim();
  const angle = req.body?.angle && typeof req.body.angle === 'object' ? req.body.angle : {};
  const evidence = Array.isArray(req.body?.evidence) ? req.body.evidence : [];
  const house_style = String(req.body?.house_style || '');

  if (!passage.trim()) {
    res.status(422).json({ detail: 'There is no passage to revise.' });
    return;
  }
  if (instruction.length < 2) {
    res.status(422).json({ detail: 'Tell Scout how to revise this passage.' });
    return;
  }
  runScoutSse(res, (onProgress) =>
    reviseScoutScript(
      { feeling, before, passage, after, instruction, angle, evidence, house_style },
      onProgress,
    ),
  );
});

/* ── Legacy Scout endpoints (kept for compatibility) ──────────────────── */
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

/* ── Frontend Serving (React Vite build in web/dist, fallback static/) ── */
if (fs.existsSync(WEB_DIST_DIR)) {
  app.use(
    '/assets',
    express.static(path.join(WEB_DIST_DIR, 'assets'), {
      maxAge: '1y',
      immutable: true,
    }),
  );
  app.use(
    express.static(WEB_DIST_DIR, {
      index: false,
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );
}

if (fs.existsSync(LEGACY_STATIC_DIR)) {
  app.use(
    '/static',
    express.static(LEGACY_STATIC_DIR, {
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );
}

app.get('/{*splat}', (req, res, next) => {
  if (req.path.startsWith('/api/')) {
    res.status(404).json({ detail: 'Not found.' });
    return;
  }
  const distIndex = path.join(WEB_DIST_DIR, 'index.html');
  if (fs.existsSync(distIndex)) {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(distIndex);
    return;
  }
  const legacyIndex = path.join(LEGACY_STATIC_DIR, 'index.html');
  if (fs.existsSync(legacyIndex)) {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(legacyIndex);
    return;
  }
  next();
});

/* ── Global Error Handler ─────────────────────────────────────────────── */
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({ detail: `File is larger than the ${MAX_UPLOAD_MB} MB limit.` });
    return;
  }
  res.status(500).json({ detail: 'An unexpected server error occurred.' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Quiet Shelf v${BUILD_INFO.version} (${BUILD_INFO.build}) running on http://0.0.0.0:${PORT}`);
});
