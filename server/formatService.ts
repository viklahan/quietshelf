import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import JSZip from 'jszip';
import { extractRichDocumentFromUpload } from './ingest.ts';

export type ThemeId = 'classic' | 'cozy' | 'modern' | 'children';

export interface ThemeSpec {
  id: ThemeId;
  display_name: string;
  description: string;
  cssFile: string;
  fonts: string[];
  accentDefault: string;
  bgDefault: string;
}

const ASSETS_DIR = path.resolve(process.cwd(), 'server', 'theme_assets');
const CSS_DIR = path.join(ASSETS_DIR, 'css');
const FONT_DIR = path.join(ASSETS_DIR, 'fonts');

export const THEMES: Record<ThemeId, ThemeSpec> = {
  classic: {
    id: 'classic',
    display_name: 'Classic Literary',
    description: 'Warm, timeless serif. The look of a hardback novel.',
    cssFile: 'classic.css',
    fonts: ['EBGaramond-Regular.ttf', 'EBGaramond-Italic.ttf'],
    accentDefault: '#c7a46b',
    bgDefault: '#1e1915',
  },
  cozy: {
    id: 'cozy',
    display_name: 'Cozy',
    description: 'Soft, gentle serif for mellow and emotional stories.',
    cssFile: 'cozy.css',
    fonts: ['Newsreader-Regular.ttf', 'Newsreader-Italic.ttf'],
    accentDefault: '#c98863',
    bgDefault: '#231c18',
  },
  modern: {
    id: 'modern',
    display_name: 'Modern Clean',
    description: 'Crisp, humanist serif. Clean and contemporary.',
    cssFile: 'modern.css',
    fonts: ['SourceSerif4-Regular.ttf', 'SourceSerif4-Italic.ttf'],
    accentDefault: '#9bb0c1',
    bgDefault: '#161b20',
  },
  children: {
    id: 'children',
    display_name: "Children's",
    description: 'Rounded, friendly face for younger readers.',
    cssFile: 'children.css',
    fonts: ['Quicksand-Regular.ttf', 'Quicksand-Bold.ttf'],
    accentDefault: '#e8a849',
    bgDefault: '#1f2b3a',
  },
};

const COVER_ACCENTS: Record<string, { bg: string; accent: string; ink: string }> = {
  ink: { bg: '#191714', accent: '#c9a66b', ink: '#f4efe6' },
  sage: { bg: '#1d2722', accent: '#9bb89f', ink: '#f1f4ee' },
  clay: { bg: '#2c1d18', accent: '#d88b68', ink: '#f8f0ea' },
  slate: { bg: '#1a222b', accent: '#8fa9bf', ink: '#eff3f7' },
  plum: { bg: '#261a24', accent: '#c795b4', ink: '#f6eff4' },
  linen: { bg: '#f2eadc', accent: '#7c5c3e', ink: '#241c15' },
};

/* ── Manuscript structuring for clean EPUB 3 chapters ─────────────────── */

const SCENE_BREAK_RE =
  /^(?:\*\s*\*\s*\*+|\*{3,}|#\s*#*\s*#|#|~+|~\s*~\s*~|-\s*-\s*-|—\s*—\s*—|•\s*•\s*•|[*❖✦✧§♦◆●◦·]{1,5}(?:\s+[*❖✦✧§♦◆●◦·]){0,4})$/;
const PAGE_NUMBER_RE =
  /^(?:page\s+\d+\s+of\s+\d+|page\s+\d+|p\.?\s*\d+|-\s*\d+\s*-|—\s*\d+\s*—|\[\s*\d+\s*\]|\d{1,4})$/i;
const CHAPTER_HEADING_RE =
  /^(?:prologue|epilogue|dedication|epigraph|foreword|preface|acknowledgements?|acknowledgments?|about\s+the\s+author|afterword|introduction|part\s+(?:[ivxlcdm]+|\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b.*|chapter\s+(?:[ivxlcdm]+|\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b.*|chapter\b)$/i;

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInlineXhtml(text: string): string {
  let out = escapeXml(text);
  out = out.replace(/\[\^([^\]]+)\]/g, (_, id) => {
    const safeId = escapeXml(id);
    return `<sup><a epub:type="noteref" id="fnref-${safeId}" href="#fn-${safeId}">${safeId}</a></sup>`;
  });
  out = out.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return out;
}

function buildGeneratedCoverSvg(
  title: string,
  author: string,
  theme: ThemeSpec,
  coverStyle?: string,
  coverAccent?: string,
): string {
  const palette = (coverAccent && COVER_ACCENTS[coverAccent.toLowerCase()]) || {
    bg: theme.bgDefault,
    accent: theme.accentDefault,
    ink: '#f4efe6',
  };
  const style = (coverStyle || 'quiet').toLowerCase();
  const safeTitle = escapeXml(title || 'Untitled Book');
  const safeAuthor = escapeXml(author || 'Unknown Author');

  // Split title cleanly across up to 3 lines for handsome cover typography
  const words = safeTitle.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > 18 && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = (cur + ' ' + w).trim();
    }
  }
  if (cur) lines.push(cur);
  const titleLines = lines.slice(0, 4);

  const frameSvg =
    style === 'framed'
      ? `<rect x="76" y="76" width="1048" height="1648" fill="none" stroke="${palette.accent}" stroke-width="2" opacity="0.55"/>
         <rect x="96" y="96" width="1008" height="1608" fill="none" stroke="${palette.accent}" stroke-width="1" opacity="0.3"/>`
      : style === 'bold'
        ? `<rect x="0" y="0" width="1200" height="560" fill="${palette.accent}" opacity="0.16"/>
           <line x1="120" y1="560" x2="1080" y2="560" stroke="${palette.accent}" stroke-width="3"/>`
        : `<line x1="480" y1="610" x2="720" y2="610" stroke="${palette.accent}" stroke-width="2" opacity="0.7"/>`;

  const titleYStart = style === 'bold' ? 760 : 720;
  const titleSvg = titleLines
    .map(
      (line, idx) =>
        `<text x="600" y="${titleYStart + idx * 96}" text-anchor="middle" font-family="Georgia, serif" font-size="76" font-weight="400" fill="${palette.ink}">${line}</text>`,
    )
    .join('\n  ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1800" width="1200" height="1800">
  <rect width="1200" height="1800" fill="${palette.bg}"/>
  ${frameSvg}
  ${titleSvg}
  <line x1="520" y1="1380" x2="680" y2="1380" stroke="${palette.accent}" stroke-width="1.5" opacity="0.6"/>
  <text x="600" y="1475" text-anchor="middle" font-family="Georgia, serif" font-size="36" letter-spacing="4" fill="${palette.accent}">${safeAuthor.toUpperCase()}</text>
</svg>`;
}

interface BuiltSection {
  id: string;
  fileName: string;
  title: string;
  epubType: string;
  blocks: Array<{ type: 'paragraph' | 'subheading' | 'scene-break'; text: string }>;
  footnotes: Array<{ id: string; text: string }>;
}

export async function buildEpubBuffer(params: {
  fileBuffer: Buffer;
  filename: string;
  title: string;
  author: string;
  theme: ThemeId;
  coverBuffer?: Buffer;
  coverMime?: string;
  coverStyle?: string;
  coverAccent?: string;
}): Promise<Buffer> {
  const theme = THEMES[params.theme] || THEMES.classic;
  const doc = await extractRichDocumentFromUpload(params.fileBuffer, params.filename);

  // Build intact word vocabulary for safe hyphen-split joining
  const intactWords = new Set<string>();
  for (const p of doc.paragraphs) {
    for (const w of p.text.toLowerCase().match(/[a-z']{3,}/g) || []) {
      intactWords.add(w);
    }
  }

  // Strip standalone page numbers & join hard-wrapped hyphenated lines without changing writer words
  const cleanedParas = doc.paragraphs.filter((p) => {
    const t = p.text.trim();
    if (!t) return false;
    if (!p.headingLevel && PAGE_NUMBER_RE.test(t) && !/^(?:1[789]\d{2}|20\d{2})$/.test(t)) {
      return false;
    }
    return true;
  });

  const sections: BuiltSection[] = [];
  let current: BuiltSection | null = null;
  const ensureSection = (fallbackTitle = params.title) => {
    if (!current) {
      const idx = sections.length + 1;
      current = {
        id: `sec-${String(idx).padStart(2, '0')}`,
        fileName: `sec-${String(idx).padStart(2, '0')}.xhtml`,
        title: fallbackTitle,
        epubType: 'bodymatter chapter',
        blocks: [],
        footnotes: [],
      };
      sections.push(current);
    }
    return current;
  };

  for (const p of cleanedParas) {
    const t = p.text.trim();
    if (!t) continue;

    if (!p.headingLevel && SCENE_BREAK_RE.test(t)) {
      ensureSection().blocks.push({ type: 'scene-break', text: '***' });
      continue;
    }

    const isLevel1 =
      p.headingLevel === 1 ||
      (!p.headingLevel && CHAPTER_HEADING_RE.test(t)) ||
      (!p.headingLevel && p.pageBreakBefore && t.length <= 72 && !/[.!?]$/.test(t));

    if (isLevel1) {
      const idx = sections.length + 1;
      const lower = t.toLowerCase();
      const epubType = /^dedication$/.test(lower)
        ? 'frontmatter dedication'
        : /^(?:foreword|preface|epigraph)$/.test(lower)
          ? `frontmatter ${lower}`
          : /^(?:acknowledgements?|acknowledgments?)$/.test(lower)
            ? 'backmatter acknowledgments'
            : /^epilogue$/.test(lower)
              ? 'bodymatter epilogue'
              : /^prologue$/.test(lower)
                ? 'bodymatter prologue'
                : 'bodymatter chapter';

      current = {
        id: `sec-${String(idx).padStart(2, '0')}`,
        fileName: `sec-${String(idx).padStart(2, '0')}.xhtml`,
        title: t,
        epubType,
        blocks: [],
        footnotes: [],
      };
      sections.push(current);
      continue;
    }

    if (p.headingLevel === 2) {
      ensureSection().blocks.push({ type: 'subheading', text: t });
      continue;
    }

    const sec = ensureSection();
    const last = sec.blocks[sec.blocks.length - 1];
    if (last && last.type === 'paragraph') {
      const hyphenEnd = /([A-Za-z]{2,})-$/.exec(last.text);
      const nextStart = /^([A-Za-z]{2,})/.exec(t);
      if (hyphenEnd && nextStart) {
        const merged = (hyphenEnd[1] + nextStart[1]).toLowerCase();
        last.text = intactWords.has(merged)
          ? last.text.slice(0, -1) + t
          : `${last.text}${t}`;
        continue;
      }
    }
    sec.blocks.push({ type: 'paragraph', text: t });
  }

  if (sections.length === 0) {
    ensureSection(params.title).blocks.push({
      type: 'paragraph',
      text: doc.rawPlainText.trim() || params.title,
    });
  }

  // Attach footnotes referenced inside each section
  const placedFns = new Set<string>();
  for (const sec of sections) {
    const refs = new Set<string>();
    for (const blk of sec.blocks) {
      for (const m of blk.text.matchAll(/\[\^([^\]]+)\]/g)) refs.add(m[1]);
    }
    for (const fid of refs) {
      if (doc.footnotes[fid]) {
        sec.footnotes.push({ id: fid, text: doc.footnotes[fid] });
        placedFns.add(fid);
      }
    }
  }
  const strayFns = Object.entries(doc.footnotes).filter(([id]) => !placedFns.has(id));
  if (strayFns.length > 0) {
    const lastSec = sections[sections.length - 1];
    for (const [id, text] of strayFns) lastSec.footnotes.push({ id, text });
  }

  // Assemble EPUB 3 ZIP
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>
`,
  );

  // Load theme CSS + extra EPUB layout polish
  const rawCssPath = path.join(CSS_DIR, theme.cssFile);
  let themeCss = fs.existsSync(rawCssPath) ? fs.readFileSync(rawCssPath, 'utf8') : '';
  themeCss += `
/* Quiet Shelf EPUB 3 structural helpers */
body { margin: 5% 7%; }
.titlepage { text-align: center; margin-top: 24%; }
.titlepage h1 { font-size: 2.1em; margin: 0 0 0.5em; font-weight: normal; }
.titlepage .author { font-size: 1.05em; letter-spacing: 0.08em; margin-top: 2.2em; }
.coverpage { margin: 0; padding: 0; text-align: center; }
.coverpage img, .coverpage svg { max-width: 100%; max-height: 98vh; height: auto; }
hr.scene-break { border: 0; text-align: center; margin: 1.8em auto; }
hr.scene-break::after { content: "✦"; letter-spacing: 0.6em; opacity: 0.55; }
aside.footnotes { margin-top: 2.4em; padding-top: 0.9em; border-top: 1px solid rgba(128,128,128,0.3); font-size: 0.88em; }
`;
  zip.file('OEBPS/styles/theme.css', themeCss);

  const manifestItems: string[] = [
    `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
    `<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>`,
    `<item id="css" href="styles/theme.css" media-type="text/css"/>`,
  ];

  // Embed vendored OFL fonts
  for (const fontFile of theme.fonts) {
    const absFont = path.join(FONT_DIR, fontFile);
    if (fs.existsSync(absFont)) {
      zip.file(`OEBPS/fonts/${fontFile}`, fs.readFileSync(absFont));
      const fid = `font-${fontFile.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase()}`;
      manifestItems.push(
        `<item id="${fid}" href="fonts/${fontFile}" media-type="font/ttf"/>`,
      );
    }
  }

  // Cover asset (uploaded image or generated SVG)
  let coverHref = 'images/cover.svg';
  let coverMediaType = 'image/svg+xml';
  if (params.coverBuffer && params.coverBuffer.length > 0) {
    const mime = (params.coverMime || 'image/jpeg').toLowerCase();
    const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
    coverHref = `images/cover.${ext}`;
    coverMediaType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    zip.file(`OEBPS/${coverHref}`, params.coverBuffer);
  } else {
    const svg = buildGeneratedCoverSvg(
      params.title,
      params.author,
      theme,
      params.coverStyle,
      params.coverAccent,
    );
    zip.file(`OEBPS/${coverHref}`, svg);
  }
  manifestItems.push(
    `<item id="cover-image" href="${coverHref}" media-type="${coverMediaType}" properties="cover-image"/>`,
  );

  // Cover XHTML & Title Page XHTML
  zip.file(
    'OEBPS/cover.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en">
<head>
  <meta charset="utf-8"/>
  <title>Cover</title>
  <link rel="stylesheet" type="text/css" href="styles/theme.css"/>
</head>
<body class="coverpage" epub:type="cover">
  <img src="${coverHref}" alt="${escapeXml(params.title)} cover"/>
</body>
</html>
`,
  );
  zip.file(
    'OEBPS/titlepage.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en">
<head>
  <meta charset="utf-8"/>
  <title>${escapeXml(params.title)}</title>
  <link rel="stylesheet" type="text/css" href="styles/theme.css"/>
</head>
<body epub:type="frontmatter titlepage">
  <section class="titlepage">
    <h1>${escapeXml(params.title)}</h1>
    <p class="author">${escapeXml(params.author)}</p>
  </section>
</body>
</html>
`,
  );

  manifestItems.push(
    `<item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>`,
    `<item id="titlepage" href="titlepage.xhtml" media-type="application/xhtml+xml"/>`,
  );

  const spineItems: string[] = [
    `<itemref idref="cover" linear="yes"/>`,
    `<itemref idref="titlepage" linear="yes"/>`,
  ];

  const navTocLi: string[] = [];
  const ncxPoints: string[] = [];

  sections.forEach((sec, idx) => {
    let firstParaUsed = false;
    const blocksHtml = sec.blocks
      .map((blk) => {
        if (blk.type === 'subheading') {
          firstParaUsed = false;
          return `<h2>${renderInlineXhtml(blk.text)}</h2>`;
        }
        if (blk.type === 'scene-break') {
          firstParaUsed = false;
          return `<hr class="scene-break"/>`;
        }
        const cls = !firstParaUsed ? ' class="first"' : '';
        firstParaUsed = true;
        return `<p${cls}>${renderInlineXhtml(blk.text)}</p>`;
      })
      .join('\n    ');

    const fnHtml =
      sec.footnotes.length > 0
        ? `\n    <aside class="footnotes" epub:type="footnotes">\n${sec.footnotes
            .map(
              (fn) =>
                `      <p id="fn-${escapeXml(fn.id)}"><a href="#fnref-${escapeXml(fn.id)}">${escapeXml(fn.id)}.</a> ${renderInlineXhtml(fn.text)}</p>`,
            )
            .join('\n')}\n    </aside>`
        : '';

    const xhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en">
<head>
  <meta charset="utf-8"/>
  <title>${escapeXml(sec.title)}</title>
  <link rel="stylesheet" type="text/css" href="styles/theme.css"/>
</head>
<body>
  <section class="chapter" epub:type="${sec.epubType}">
    <h1>${escapeXml(sec.title)}</h1>
    ${blocksHtml}${fnHtml}
  </section>
</body>
</html>
`;
    zip.file(`OEBPS/${sec.fileName}`, xhtml);
    manifestItems.push(
      `<item id="${sec.id}" href="${sec.fileName}" media-type="application/xhtml+xml"/>`,
    );
    spineItems.push(`<itemref idref="${sec.id}"/>`);
    navTocLi.push(`<li><a href="${sec.fileName}">${escapeXml(sec.title)}</a></li>`);
    ncxPoints.push(
      `<navPoint id="navPoint-${idx + 1}" playOrder="${idx + 1}"><navLabel><text>${escapeXml(sec.title)}</text></navLabel><content src="${sec.fileName}"/></navPoint>`,
    );
  });

  const firstBody = sections[0]?.fileName || 'titlepage.xhtml';
  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en">
<head>
  <meta charset="utf-8"/>
  <title>Contents</title>
  <link rel="stylesheet" type="text/css" href="styles/theme.css"/>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Contents</h1>
    <ol>
      ${navTocLi.join('\n      ')}
    </ol>
  </nav>
  <nav epub:type="landmarks" hidden="">
    <h2>Landmarks</h2>
    <ol>
      <li><a epub:type="cover" href="cover.xhtml">Cover</a></li>
      <li><a epub:type="titlepage" href="titlepage.xhtml">Title Page</a></li>
      <li><a epub:type="bodymatter" href="${firstBody}">Start of Content</a></li>
    </ol>
  </nav>
</body>
</html>
`,
  );

  const bookUuid = `urn:uuid:${crypto.randomUUID()}`;
  const modified = new Date().toISOString().replace(/\.\d+Z$/, 'Z');

  zip.file(
    'OEBPS/toc.ncx',
    `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${bookUuid}"/>
    <meta name="dtb:depth" content="1"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
  </head>
  <docTitle><text>${escapeXml(params.title)}</text></docTitle>
  <navMap>
    ${ncxPoints.join('\n    ')}
  </navMap>
</ncx>
`,
  );

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">${bookUuid}</dc:identifier>
    <dc:title>${escapeXml(params.title)}</dc:title>
    <dc:creator>${escapeXml(params.author)}</dc:creator>
    <dc:language>en</dc:language>
    <meta property="dcterms:modified">${modified}</meta>
    <meta name="cover" content="cover-image"/>
  </metadata>
  <manifest>
    ${manifestItems.join('\n    ')}
  </manifest>
  <spine toc="ncx">
    ${spineItems.join('\n    ')}
  </spine>
</package>
`,
  );

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

/* ── Cover Suggestions Waterfall (Unsplash -> Pexels -> Pixabay) ──────── */

export interface CoverSuggestion {
  url: string;
  thumb_url: string;
  photographer: string;
  source: string;
  search_term: string;
}

const COVER_STOP = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'but', 'by', 'for', 'from', 'has', 'he',
  'her', 'his', 'in', 'is', 'it', 'its', 'my', 'of', 'on', 'or', 'our', 'she', 'so',
  'that', 'the', 'their', 'they', 'this', 'to', 'was', 'we', 'were', 'what', 'when',
  'where', 'who', 'will', 'with', 'you', 'your',
]);

function extractCoverTerms(title: string, passage: string, exact: boolean): string[] {
  if (exact) return [title.trim() || 'portrait'];
  const source = `${title} ${passage.slice(0, 600)}`.toLowerCase();
  const words = (source.match(/[a-z]{4,}/g) || []).filter((w) => !COVER_STOP.has(w));
  const counts = new Map<string, number>();
  for (const w of words) counts.set(w, (counts.get(w) || 0) + 1);
  const top = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([w]) => w);
  const terms: string[] = [];
  if (top.length >= 2) terms.push(`${top[0]} ${top[1]}`);
  else if (top.length === 1) terms.push(top[0]);
  terms.push('moody landscape', 'morning light window');
  return terms.slice(0, 3);
}

async function searchUnsplash(term: string, n: number): Promise<CoverSuggestion[]> {
  const key = process.env.UNSPLASH_ACCESS_KEY;
  if (!key) return [];
  const url = `https://api.unsplash.com/search/photos?query=${encodeURIComponent(term)}&per_page=${n}&orientation=portrait&content_filter=high`;
  const resp = await fetch(url, {
    headers: { Authorization: `Client-ID ${key}`, 'Accept-Version': 'v1' },
    signal: AbortSignal.timeout(6000),
  });
  if (!resp.ok) return [];
  const data = (await resp.json()) as { results?: Array<Record<string, any>> };
  return (data.results || [])
    .filter((p) => p?.urls?.regular)
    .map((p) => ({
      url: p.urls.regular,
      thumb_url: p.urls.small || p.urls.regular,
      photographer: p.user?.name || 'Unknown',
      source: 'Unsplash',
      search_term: term,
    }));
}

async function searchPexels(term: string, n: number): Promise<CoverSuggestion[]> {
  const key = process.env.PEXELS_API_KEY;
  if (!key) return [];
  const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(term)}&per_page=${n}&orientation=portrait`;
  const resp = await fetch(url, {
    headers: { Authorization: key },
    signal: AbortSignal.timeout(6000),
  });
  if (!resp.ok) return [];
  const data = (await resp.json()) as { photos?: Array<Record<string, any>> };
  return (data.photos || [])
    .filter((p) => p?.src)
    .map((p) => ({
      url: p.src.portrait || p.src.large,
      thumb_url: p.src.medium || p.src.small || p.src.portrait,
      photographer: p.photographer || 'Unknown',
      source: 'Pexels',
      search_term: term,
    }));
}

async function searchPixabay(term: string, n: number): Promise<CoverSuggestion[]> {
  const key = process.env.PIXABAY_API_KEY;
  if (!key) return [];
  const url = `https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(term)}&per_page=${Math.max(3, n)}&orientation=vertical&image_type=photo&safesearch=true`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!resp.ok) return [];
  const data = (await resp.json()) as { hits?: Array<Record<string, any>> };
  return (data.hits || [])
    .filter((p) => p.largeImageURL || p.webformatURL)
    .map((p) => ({
      url: p.largeImageURL || p.webformatURL,
      thumb_url: p.webformatURL || p.previewURL,
      photographer: p.user || 'Unknown',
      source: 'Pixabay',
      search_term: term,
    }));
}

export async function getCoverSuggestions(params: {
  title: string;
  passage?: string;
  n?: number;
  exact?: boolean;
}): Promise<CoverSuggestion[]> {
  const n = Math.max(1, Math.min(12, params.n ?? 3));
  const terms = extractCoverTerms(params.title || 'untitled story', params.passage || '', Boolean(params.exact));
  const pools: CoverSuggestion[][] = [];

  for (const term of terms) {
    for (const searcher of [searchUnsplash, searchPexels, searchPixabay]) {
      try {
        const res = await searcher(term, n);
        if (res.length > 0) {
          pools.push(res);
          break;
        }
      } catch {
        // non-fatal, fall through
      }
    }
  }

  const out: CoverSuggestion[] = [];
  const seen = new Set<string>();
  let rank = 0;
  while (out.length < n && pools.some((p) => rank < p.length)) {
    for (const pool of pools) {
      if (rank < pool.length && out.length < n) {
        const item = pool[rank];
        if (!seen.has(item.url)) {
          seen.add(item.url);
          out.push(item);
        }
      }
    }
    rank += 1;
  }
  return out;
}

/* ── SSRF-Hardened Cover Image Proxy ──────────────────────────────────── */

const TRUSTED_COVER_HOSTS = [
  'images.unsplash.com',
  'plus.unsplash.com',
  'images.pexels.com',
  'cdn.pixabay.com',
  'pixabay.com',
];
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_COVER_BYTES = 15 * 1024 * 1024;

export function isTrustedCoverUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== '443') return false;
    const host = parsed.hostname.toLowerCase();
    return TRUSTED_COVER_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

export async function fetchTrustedCoverImage(
  rawUrl: string,
): Promise<{ buffer: Buffer; contentType: string }> {
  let current = rawUrl;
  for (let hop = 0; hop <= 3; hop++) {
    if (!isTrustedCoverUrl(current)) {
      throw new Error('Image URL is not from a trusted source.');
    }
    const resp = await fetch(current, {
      redirect: 'manual',
      signal: AbortSignal.timeout(15000),
    });
    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get('location');
      if (!loc) throw new Error('Redirect without location.');
      current = new URL(loc, current).toString();
      continue;
    }
    if (!resp.ok) throw new Error(`Upstream status ${resp.status}`);
    const ct = (resp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_IMAGE_TYPES.has(ct)) throw new Error(`Unsupported content-type ${ct}`);
    const ab = await resp.arrayBuffer();
    if (ab.byteLength > MAX_COVER_BYTES) throw new Error('Image exceeds size limit.');
    return { buffer: Buffer.from(ab), contentType: ct };
  }
  throw new Error('Too many redirects.');
}
