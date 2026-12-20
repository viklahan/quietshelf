import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import JSZip from 'jszip';
import { extractRichDocumentFromUpload } from './ingest.ts';
import {
  cleanAndStructureManuscript,
  type ManuscriptSection,
  type SemanticPageRole,
  type StructuredManuscript,
} from './manuscriptEngine.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS_DIR = path.resolve(__dirname, 'theme_assets');
const CSS_DIR = path.join(ASSETS_DIR, 'css');
const FONT_DIR = path.join(ASSETS_DIR, 'fonts');

export type ThemeId = 'classic' | 'cozy' | 'modern' | 'children';

export interface ThemeSpec {
  id: ThemeId;
  display_name: string;
  description: string;
  cssFile: string;
  fontFiles: string[];
  palette: { bg: string; ink: string; accent: string };
}

export const THEMES: Record<ThemeId, ThemeSpec> = {
  classic: {
    id: 'classic',
    display_name: 'Classic Literary',
    description: 'Warm, timeless serif with drop caps and justified pages.',
    cssFile: 'classic.css',
    fontFiles: ['EBGaramond-Regular.ttf', 'EBGaramond-Italic.ttf'],
    palette: { bg: '#f4f0e8', ink: '#28221c', accent: '#8a5a2b' },
  },
  cozy: {
    id: 'cozy',
    display_name: 'Cozy',
    description: 'Soft, roomy leading for mellow and emotional stories.',
    cssFile: 'cozy.css',
    fontFiles: ['Newsreader-Regular.ttf', 'Newsreader-Italic.ttf'],
    palette: { bg: '#f7f1ee', ink: '#3c2e2e', accent: '#a86442' },
  },
  modern: {
    id: 'modern',
    display_name: 'Modern Clean',
    description: 'Crisp humanist serif with quiet left-aligned headings.',
    cssFile: 'modern.css',
    fontFiles: ['SourceSerif4-Regular.ttf', 'SourceSerif4-Italic.ttf'],
    palette: { bg: '#fafafa', ink: '#18181c', accent: '#52525b' },
  },
  children: {
    id: 'children',
    display_name: "Children's",
    description: 'Rounded, friendly face with generous open spacing.',
    cssFile: 'children.css',
    fontFiles: ['Quicksand-Regular.ttf', 'Quicksand-Bold.ttf'],
    palette: { bg: '#fff8e6', ink: '#2c3e50', accent: '#d98a2b' },
  },
};

export function listThemes() {
  return Object.values(THEMES).map((t) => ({
    id: t.id,
    display_name: t.display_name,
    description: t.description,
  }));
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Optional writer-controlled Auto-Typography (curls straight quotes, converts -- to — and ... to …).
 * Off by default so the writer's exact punctuation stays untouched unless they opt in.
 */
function applySmartTypography(text: string): string {
  return text
    .replace(/---/g, '—')
    .replace(/--/g, '—')
    .replace(/\.\.\./g, '…')
    .replace(/(^|[\s(\[—–])"/g, '$1“')
    .replace(/"/g, '”')
    .replace(/(^|[\s(\[—–])'/g, '$1‘')
    .replace(/'/g, '’');
}

/**
 * Render inline Markdown emphasis (*italic*, **bold**, ***bold italic***) and footnote markers ([^n])
 * into valid XHTML 1.1 / EPUB 3 markup while preserving every single character of the writer's text.
 */
function renderInlineXhtml(
  rawText: string,
  sectionFileId: string,
  autoTypography: boolean,
): string {
  const input = autoTypography ? applySmartTypography(rawText) : rawText;

  // Tokenize footnote markers first so we never escape their anchor markup
  const parts = input.split(/(\[\^[^\]]+\])/g);
  return parts
    .map((part) => {
      const fnMatch = /^\[\^([^\]]+)\]$/.exec(part);
      if (fnMatch) {
        const fid = fnMatch[1];
        const safeId = fid.replace(/[^a-zA-Z0-9_-]/g, '');
        return `<a class="noteref" epub:type="noteref" id="fnref-${sectionFileId}-${safeId}" href="#fn-${sectionFileId}-${safeId}">${escapeXml(fid)}</a>`;
      }
      // Escape XML first, then safely apply inline emphasis spans
      let escaped = escapeXml(part);
      escaped = escaped.replace(/\*\*\*([^\s*](?:[^*]*[^\s*])?)\*\*\*/g, '<strong><em>$1</em></strong>');
      escaped = escaped.replace(/\*\*([^\s*](?:[^*]*[^\s*])?)\*\*/g, '<strong>$1</strong>');
      escaped = escaped.replace(/\*([^\s*](?:[^*]*[^\s*])?)\*/g, '<em>$1</em>');
      return escaped;
    })
    .join('');
}

function wrapLines(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= maxChars) cur += ' ' + w;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 4);
}

function buildTypographicCoverSvg(
  title: string,
  subtitle: string,
  author: string,
  spec: ThemeSpec,
): string {
  const titleLines = wrapLines(title || 'Untitled Book', 18);
  const startY = 470 - (titleLines.length - 1) * 44;
  const titleTspans = titleLines
    .map(
      (line, idx) =>
        `<text x="600" y="${startY + idx * 96}" text-anchor="middle" font-family="Georgia, serif" font-size="82" font-weight="500" fill="${spec.palette.ink}">${escapeXml(line)}</text>`,
    )
    .join('\n  ');

  const subtitleY = startY + titleLines.length * 96 + 24;
  const subtitleSvg = subtitle
    ? `<text x="600" y="${subtitleY}" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="38" fill="${spec.palette.ink}" opacity="0.72">${escapeXml(subtitle.slice(0, 56))}</text>`
    : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1800" viewBox="0 0 1200 1800">
  <rect width="1200" height="1800" fill="${spec.palette.bg}"/>
  <rect x="64" y="64" width="1072" height="1672" fill="none" stroke="${spec.palette.accent}" stroke-width="3" opacity="0.45"/>
  <rect x="84" y="84" width="1032" height="1632" fill="none" stroke="${spec.palette.accent}" stroke-width="1" opacity="0.25"/>
  <line x1="510" y1="260" x2="690" y2="260" stroke="${spec.palette.accent}" stroke-width="4"/>
  ${titleTspans}
  ${subtitleSvg}
  <line x1="550" y1="1380" x2="650" y2="1380" stroke="${spec.palette.accent}" stroke-width="2" opacity="0.6"/>
  <text x="600" y="1480" text-anchor="middle" font-family="monospace" font-size="34" letter-spacing="8" fill="${spec.palette.ink}" opacity="0.78">${escapeXml((author || 'Unknown Author').toUpperCase())}</text>
</svg>`;
}

function epubTypeForRole(role: SemanticPageRole): string {
  switch (role) {
    case 'dedication':
      return 'frontmatter dedication';
    case 'epigraph':
      return 'frontmatter epigraph';
    case 'foreword':
      return 'frontmatter foreword';
    case 'preface':
      return 'frontmatter preface';
    case 'copyright':
      return 'frontmatter copyright-page';
    case 'part':
      return 'bodymatter part';
    case 'prologue':
      return 'bodymatter prologue';
    case 'epilogue':
      return 'bodymatter epilogue';
    case 'acknowledgements':
      return 'backmatter acknowledgments';
    case 'about-author':
      return 'backmatter contributors';
    case 'also-by':
      return 'backmatter other-credits';
    case 'appendix':
      return 'backmatter appendix';
    case 'colophon':
      return 'backmatter colophon';
    default:
      return 'bodymatter chapter';
  }
}

function sectionClassForSection(sec: ManuscriptSection): string {
  if (sec.semanticRole === 'part') return 'part-page';
  if (sec.semanticRole === 'dedication') return 'frontmatter dedication-page';
  if (sec.semanticRole === 'epigraph') return 'frontmatter epigraph-page';
  if (sec.category === 'frontmatter') return 'frontmatter';
  if (sec.category === 'backmatter') return 'backmatter';
  return 'chapter';
}

export async function inspectManuscriptBuffer(
  fileBuffer: Buffer,
  filename: string,
  fallbackMeta?: { title?: string; author?: string },
): Promise<StructuredManuscript> {
  const extracted = await extractRichDocumentFromUpload(fileBuffer, filename);
  return cleanAndStructureManuscript(extracted, fallbackMeta);
}

export interface BuildEpubOptions {
  fileBuffer: Buffer;
  filename: string;
  title: string;
  subtitle?: string;
  author: string;
  theme: ThemeId;
  autoTypography?: boolean;
  coverBuffer?: Buffer;
  coverMime?: string;
}

export async function buildEpubBuffer(opts: BuildEpubOptions): Promise<Buffer> {
  const spec = THEMES[opts.theme] || THEMES.classic;
  const structured = await inspectManuscriptBuffer(opts.fileBuffer, opts.filename, {
    title: opts.title,
    author: opts.author,
  });

  const title = (opts.title || structured.titlePage.title || 'Untitled Book').trim();
  const subtitle = (opts.subtitle ?? structured.titlePage.subtitle ?? '').trim();
  const author = (opts.author || structured.titlePage.author || 'Unknown Author').trim() || 'Unknown Author';
  const autoTypo = !!opts.autoTypography;

  const bookId = `urn:uuid:quietshelf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const modifiedIso = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

  const zip = new JSZip();
  // EPUB 3 requires mimetype first & uncompressed (STORE)
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
  );

  // Stylesheet + embedded fonts
  let cssContent = 'body { font-family: Georgia, serif; line-height: 1.6; margin: 1.5em; }';
  const cssPath = path.join(CSS_DIR, spec.cssFile);
  if (fs.existsSync(cssPath)) {
    cssContent = fs.readFileSync(cssPath, 'utf-8');
  }
  zip.file('OEBPS/styles/theme.css', cssContent);

  const fontManifestItems: string[] = [];
  for (let i = 0; i < spec.fontFiles.length; i++) {
    const fName = spec.fontFiles[i];
    const fPath = path.join(FONT_DIR, fName);
    if (fs.existsSync(fPath)) {
      zip.file(`OEBPS/fonts/${fName}`, fs.readFileSync(fPath));
      fontManifestItems.push(
        `    <item id="font-${i}" href="fonts/${fName}" media-type="font/ttf"/>`,
      );
    }
  }

  // Cover asset + dedicated cover.xhtml page
  let coverHref = 'images/cover.svg';
  let coverMediaType = 'image/svg+xml';
  if (opts.coverBuffer && opts.coverBuffer.length > 0) {
    const mime = (opts.coverMime || '').toLowerCase();
    if (mime.includes('png')) {
      coverHref = 'images/cover.png';
      coverMediaType = 'image/png';
    } else if (mime.includes('svg')) {
      coverHref = 'images/cover.svg';
      coverMediaType = 'image/svg+xml';
    } else if (mime.includes('webp')) {
      coverHref = 'images/cover.webp';
      coverMediaType = 'image/webp';
    } else {
      coverHref = 'images/cover.jpg';
      coverMediaType = 'image/jpeg';
    }
    zip.file(`OEBPS/${coverHref}`, opts.coverBuffer);
  } else {
    const svg = buildTypographicCoverSvg(title, subtitle, author, spec);
    zip.file(`OEBPS/${coverHref}`, svg);
  }

  zip.file(
    'OEBPS/cover.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en">
<head>
  <meta charset="utf-8"/>
  <title>Cover</title>
  <link rel="stylesheet" type="text/css" href="styles/theme.css"/>
</head>
<body class="coverpage" epub:type="cover">
  <img src="${coverHref}" alt="${escapeXml(title)} cover"/>
</body>
</html>`,
  );

  // Title page XHTML
  zip.file(
    'OEBPS/titlepage.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en">
<head>
  <meta charset="utf-8"/>
  <title>${escapeXml(title)}</title>
  <link rel="stylesheet" type="text/css" href="styles/theme.css"/>
</head>
<body class="titlepage" epub:type="frontmatter titlepage">
  <div class="titlepage-wrap">
    <hr class="titlepage-rule"/>
    <h1 class="titlepage-title">${escapeXml(autoTypo ? applySmartTypography(title) : title)}</h1>
    ${subtitle ? `<p class="titlepage-subtitle">${escapeXml(autoTypo ? applySmartTypography(subtitle) : subtitle)}</p>` : ''}
    <hr class="titlepage-rule"/>
    <p class="titlepage-author">${escapeXml(author)}</p>
  </div>
</body>
</html>`,
  );

  const manifestItems: string[] = [];
  const spineItems: string[] = [];
  const navItems: string[] = [];
  const ncxPoints: string[] = [];
  let playOrder = 2;
  let firstBodymatterHref = '';

  // Optional unheaded dedication page right after title page (exact Beuk behavior)
  if (structured.titlePage.dedication) {
    const dedParas = structured.titlePage.dedication
      .split(/\n\n+/)
      .map((p) => `<p>${renderInlineXhtml(p, 'dedication', autoTypo)}</p>`)
      .join('\n    ');
    zip.file(
      'OEBPS/dedication.xhtml',
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en">
<head>
  <meta charset="utf-8"/>
  <title>Dedication</title>
  <link rel="stylesheet" type="text/css" href="styles/theme.css"/>
</head>
<body>
  <section class="frontmatter dedication-page" epub:type="frontmatter dedication">
    ${dedParas}
  </section>
</body>
</html>`,
    );
    manifestItems.push('    <item id="dedication" href="dedication.xhtml" media-type="application/xhtml+xml"/>');
    spineItems.push('    <itemref idref="dedication"/>');
    navItems.push('      <li><a href="dedication.xhtml">Dedication</a></li>');
    ncxPoints.push(`    <navPoint id="nav-dedication" playOrder="${playOrder++}">
      <navLabel><text>Dedication</text></navLabel>
      <content src="dedication.xhtml"/>
    </navPoint>`);
  }

  // Render every section in the book's exact original order
  const sectionsToEmit: ManuscriptSection[] =
    structured.sections.length > 0
      ? structured.sections
      : [
          {
            id: 'sec-01',
            title: '',
            level: 1,
            foundBy: 'implicit-body',
            category: 'body',
            semanticRole: 'chapter',
            blocks: [{ type: 'paragraph', text: 'No text paragraphs were found in the uploaded file.' }],
            footnotes: [],
          },
        ];

  sectionsToEmit.forEach((sec, index) => {
    const num = String(index + 1).padStart(2, '0');
    const id = `ch${num}`;
    const href = `${id}.xhtml`;
    const epubType = epubTypeForRole(sec.semanticRole);
    const secClass = sectionClassForSection(sec);
    const displayLabel = sec.title || title;

    if (!firstBodymatterHref && (sec.category === 'body' || sec.category === 'part')) {
      firstBodymatterHref = href;
    }

    let isFirstParaAfterHeading = true;
    const subNavLinks: string[] = [];
    let subIdx = 0;

    const blocksHtml = sec.blocks
      .map((blk) => {
        if (blk.type === 'scene-break') {
          isFirstParaAfterHeading = true;
          return '<hr class="scene-break"/>';
        }
        if (blk.type === 'subheading') {
          subIdx += 1;
          const subId = `${id}-sub-${subIdx}`;
          isFirstParaAfterHeading = true;
          subNavLinks.push(`          <li><a href="${href}#${subId}">${escapeXml(blk.text)}</a></li>`);
          return `<h2 id="${subId}">${renderInlineXhtml(blk.text, id, autoTypo)}</h2>`;
        }
        const cls = isFirstParaAfterHeading ? ' class="first"' : '';
        isFirstParaAfterHeading = false;
        return `<p${cls}>${renderInlineXhtml(blk.text, id, autoTypo)}</p>`;
      })
      .join('\n    ');

    const footnotesHtml =
      sec.footnotes.length > 0
        ? `\n    <section class="footnotes" epub:type="footnotes">\n${sec.footnotes
            .map((fn) => {
              const safeId = fn.id.replace(/[^a-zA-Z0-9_-]/g, '');
              return `      <aside class="footnote" epub:type="footnote" id="fn-${id}-${safeId}"><a class="fn-back" href="#fnref-${id}-${safeId}">${escapeXml(fn.id)}.</a> ${renderInlineXhtml(fn.text, id, autoTypo)}</aside>`;
            })
            .join('\n')}\n    </section>`
        : '';

    const headingMarkup = sec.title
      ? `<h1>${renderInlineXhtml(sec.title, id, autoTypo)}</h1>\n    `
      : '';

    zip.file(
      `OEBPS/${href}`,
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en">
<head>
  <meta charset="utf-8"/>
  <title>${escapeXml(displayLabel)}</title>
  <link rel="stylesheet" type="text/css" href="styles/theme.css"/>
</head>
<body>
  <section class="${secClass}" epub:type="${epubType}">
    ${headingMarkup}${blocksHtml}${footnotesHtml}
  </section>
</body>
</html>`,
    );

    manifestItems.push(`    <item id="${id}" href="${href}" media-type="application/xhtml+xml"/>`);
    spineItems.push(`    <itemref idref="${id}"/>`);

    if (sec.title || index === 0) {
      if (subNavLinks.length > 0) {
        navItems.push(
          `      <li><a href="${href}">${escapeXml(displayLabel)}</a>\n        <ol>\n${subNavLinks.join('\n')}\n        </ol>\n      </li>`,
        );
      } else {
        navItems.push(`      <li><a href="${href}">${escapeXml(displayLabel)}</a></li>`);
      }
      ncxPoints.push(`    <navPoint id="nav-${id}" playOrder="${playOrder++}">
      <navLabel><text>${escapeXml(displayLabel)}</text></navLabel>
      <content src="${href}"/>
    </navPoint>`);
    }
  });

  // EPUB 3 Nav with both TOC and Landmarks
  const startHref = firstBodymatterHref || 'ch01.xhtml';
  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en">
<head>
  <meta charset="utf-8"/>
  <title>Contents</title>
  <link rel="stylesheet" type="text/css" href="styles/theme.css"/>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Contents</h1>
    <ol>
      <li><a href="titlepage.xhtml">${escapeXml(title)}</a></li>
${navItems.join('\n')}
    </ol>
  </nav>
  <nav epub:type="landmarks" id="landmarks" hidden="hidden">
    <h2>Landmarks</h2>
    <ol>
      <li><a epub:type="cover" href="cover.xhtml">Cover</a></li>
      <li><a epub:type="titlepage" href="titlepage.xhtml">Title Page</a></li>
      <li><a epub:type="toc" href="nav.xhtml">Table of Contents</a></li>
      <li><a epub:type="bodymatter" href="${startHref}">Start of Reading</a></li>
    </ol>
  </nav>
</body>
</html>`,
  );

  // EPUB 2 NCX for Kindle / older readers / epub.js compatibility
  zip.file(
    'OEBPS/toc.ncx',
    `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${bookId}"/>
    <meta name="dtb:depth" content="1"/>
  </head>
  <docTitle><text>${escapeXml(title)}</text></docTitle>
  <navMap>
    <navPoint id="nav-title" playOrder="1">
      <navLabel><text>${escapeXml(title)}</text></navLabel>
      <content src="titlepage.xhtml"/>
    </navPoint>
${ncxPoints.join('\n')}
  </navMap>
</ncx>`,
  );

  // Package Document (content.opf)
  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/opf" version="3.0" unique-identifier="bookid" xml:lang="en">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">${bookId}</dc:identifier>
    <dc:title>${escapeXml(title)}</dc:title>
    <dc:creator>${escapeXml(author)}</dc:creator>
    <dc:language>en</dc:language>
    <meta property="dcterms:modified">${modifiedIso}</meta>
    <meta name="cover" content="cover-image"/>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="css" href="styles/theme.css" media-type="text/css"/>
    <item id="cover-image" href="${coverHref}" media-type="${coverMediaType}" properties="cover-image"/>
    <item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>
    <item id="titlepage" href="titlepage.xhtml" media-type="application/xhtml+xml"/>
${fontManifestItems.join('\n')}
${manifestItems.join('\n')}
  </manifest>
  <spine toc="ncx">
    <itemref idref="cover"/>
    <itemref idref="titlepage"/>
${spineItems.join('\n')}
  </spine>
</package>`,
  );

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

/* ── Offline atmospheric cover & thumbnail portrait artwork ──────────── */

interface ArtPreset {
  id: string;
  label: string;
  photographer: string;
  source: string;
  bg1: string;
  bg2: string;
  accent: string;
  motif: 'horizon' | 'lantern' | 'forest' | 'portrait-warm' | 'portrait-moody' | 'portrait-quiet';
}

const COVER_PRESETS: ArtPreset[] = [
  { id: 'dusk-harbor', label: 'Quiet harbour at dusk', photographer: 'Quiet Shelf Studio', source: 'Offline Plate', bg1: '#1a202c', bg2: '#3b2e26', accent: '#d9a458', motif: 'horizon' },
  { id: 'lamplit-desk', label: 'Amber lamp over warm paper', photographer: 'Quiet Shelf Studio', source: 'Offline Plate', bg1: '#18120c', bg2: '#3a2414', accent: '#e4b363', motif: 'lantern' },
  { id: 'mist-pines', label: 'Misty ridge after rain', photographer: 'Quiet Shelf Studio', source: 'Offline Plate', bg1: '#16211d', bg2: '#2d3b34', accent: '#c9b79c', motif: 'forest' },
  { id: 'crimson-dusk', label: 'Late evening amber sky', photographer: 'Quiet Shelf Studio', source: 'Offline Plate', bg1: '#231414', bg2: '#4e2722', accent: '#d9a458', motif: 'horizon' },
  { id: 'slate-coast', label: 'Winter sea mist', photographer: 'Quiet Shelf Studio', source: 'Offline Plate', bg1: '#1b2228', bg2: '#39464f', accent: '#ded4c1', motif: 'forest' },
  { id: 'study-glow', label: 'Candlelit library shadow', photographer: 'Quiet Shelf Studio', source: 'Offline Plate', bg1: '#14100d', bg2: '#2e2217', accent: '#c5893b', motif: 'lantern' },
];

const PORTRAIT_PRESETS: ArtPreset[] = [
  { id: 'face-window', label: 'Window light silhouette', photographer: 'Quiet Shelf Studio', source: 'Offline Plate', bg1: '#191410', bg2: '#3c2a1a', accent: '#d9a458', motif: 'portrait-warm' },
  { id: 'face-shadow', label: 'Dramatic shadow profile', photographer: 'Quiet Shelf Studio', source: 'Offline Plate', bg1: '#0f0e11', bg2: '#2c1818', accent: '#c0392b', motif: 'portrait-moody' },
  { id: 'face-mist', label: 'Contemplative muted study', photographer: 'Quiet Shelf Studio', source: 'Offline Plate', bg1: '#14191e', bg2: '#2c353d', accent: '#c9bba3', motif: 'portrait-quiet' },
  { id: 'face-amber', label: 'Golden hour profile', photographer: 'Quiet Shelf Studio', source: 'Offline Plate', bg1: '#1f160e', bg2: '#4d3219', accent: '#e8b666', motif: 'portrait-warm' },
  { id: 'face-noir', label: 'Low-key editorial silhouette', photographer: 'Quiet Shelf Studio', source: 'Offline Plate', bg1: '#111012', bg2: '#242126', accent: '#c5893b', motif: 'portrait-moody' },
  { id: 'face-slate', label: 'Quiet studio portrait', photographer: 'Quiet Shelf Studio', source: 'Offline Plate', bg1: '#181c1a', bg2: '#2d3733', accent: '#d6cbb8', motif: 'portrait-quiet' },
];

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function getOfflineCoverSuggestions(title: string, passage: string, n: number, exact: boolean) {
  const pool = exact ? PORTRAIT_PRESETS : COVER_PRESETS;
  const seed = hashString(`${title}|${passage.slice(0, 120)}|${Date.now().toString().slice(0, -3)}`);
  const count = Math.max(1, Math.min(pool.length, n));
  const out = [];
  for (let i = 0; i < count; i++) {
    const preset = pool[(seed + i) % pool.length];
    const url = `/api/format/offline-art?id=${encodeURIComponent(preset.id)}&kind=${exact ? 'thumb' : 'cover'}&q=${encodeURIComponent(title.slice(0, 40))}`;
    out.push({
      url,
      thumb_url: url,
      photographer: preset.photographer,
      source: preset.source,
      search_term: exact ? title : `${preset.label} (${title || 'story'})`,
    });
  }
  return out;
}

export function renderOfflineArtSvg(id: string, kind: string): string {
  const all = [...COVER_PRESETS, ...PORTRAIT_PRESETS];
  const p = all.find((x) => x.id === id) || COVER_PRESETS[0];
  const isThumb = kind === 'thumb';
  const W = isThumb ? 1280 : 900;
  const H = isThumb ? 720 : 1350;

  let artwork = '';
  if (p.motif === 'horizon') {
    artwork = `
      <circle cx="${Math.round(W * 0.56)}" cy="${Math.round(H * 0.44)}" r="${Math.round(W * 0.14)}" fill="${p.accent}" opacity="0.22"/>
      <circle cx="${Math.round(W * 0.56)}" cy="${Math.round(H * 0.44)}" r="${Math.round(W * 0.08)}" fill="${p.accent}" opacity="0.48"/>
      <path d="M 0 ${Math.round(H * 0.62)} Q ${Math.round(W * 0.28)} ${Math.round(H * 0.55)} ${Math.round(W * 0.55)} ${Math.round(H * 0.61)} T ${W} ${Math.round(H * 0.59)} L ${W} ${H} L 0 ${H} Z" fill="#0d0b09" opacity="0.58"/>
      <path d="M 0 ${Math.round(H * 0.72)} Q ${Math.round(W * 0.35)} ${Math.round(H * 0.67)} ${Math.round(W * 0.7)} ${Math.round(H * 0.73)} T ${W} ${Math.round(H * 0.7)} L ${W} ${H} L 0 ${H} Z" fill="#0a0807" opacity="0.82"/>`;
  } else if (p.motif === 'lantern') {
    artwork = `
      <radialGradient id="lamp" cx="50%" cy="46%" r="48%">
        <stop offset="0%" stop-color="${p.accent}" stop-opacity="0.55"/>
        <stop offset="55%" stop-color="${p.accent}" stop-opacity="0.12"/>
        <stop offset="100%" stop-color="${p.bg1}" stop-opacity="0"/>
      </radialGradient>
      <rect width="${W}" height="${H}" fill="url(#lamp)"/>
      <circle cx="${Math.round(W * 0.5)}" cy="${Math.round(H * 0.46)}" r="${Math.round(W * 0.045)}" fill="#fff3d1" opacity="0.85"/>
      <rect x="${Math.round(W * 0.12)}" y="${Math.round(H * 0.74)}" width="${Math.round(W * 0.76)}" height="4" fill="${p.accent}" opacity="0.35"/>`;
  } else if (p.motif === 'forest') {
    artwork = `
      <ellipse cx="${Math.round(W * 0.5)}" cy="${Math.round(H * 0.34)}" rx="${Math.round(W * 0.46)}" ry="${Math.round(H * 0.22)}" fill="${p.accent}" opacity="0.14"/>
      <path d="M 0 ${Math.round(H * 0.58)} L ${Math.round(W * 0.2)} ${Math.round(H * 0.45)} L ${Math.round(W * 0.42)} ${Math.round(H * 0.56)} L ${Math.round(W * 0.68)} ${Math.round(H * 0.42)} L ${W} ${Math.round(H * 0.57)} L ${W} ${H} L 0 ${H} Z" fill="#0d1210" opacity="0.55"/>
      <path d="M 0 ${Math.round(H * 0.70)} L ${Math.round(W * 0.3)} ${Math.round(H * 0.58)} L ${Math.round(W * 0.58)} ${Math.round(H * 0.68)} L ${Math.round(W * 0.85)} ${Math.round(H * 0.54)} L ${W} ${Math.round(H * 0.66)} L ${W} ${H} L 0 ${H} Z" fill="#080b0a" opacity="0.85"/>`;
  } else {
    const cx = Math.round(W * 0.72);
    const cy = Math.round(H * 0.41);
    artwork = `
      <radialGradient id="rim" cx="72%" cy="38%" r="44%">
        <stop offset="0%" stop-color="${p.accent}" stop-opacity="0.42"/>
        <stop offset="60%" stop-color="${p.accent}" stop-opacity="0.08"/>
        <stop offset="100%" stop-color="${p.bg1}" stop-opacity="0"/>
      </radialGradient>
      <rect width="${W}" height="${H}" fill="url(#rim)"/>
      <circle cx="${cx}" cy="${cy}" r="${Math.round(H * 0.155)}" fill="#120f0d" stroke="${p.accent}" stroke-opacity="0.42" stroke-width="4"/>
      <path d="M ${cx - Math.round(H * 0.30)} ${H} C ${cx - Math.round(H * 0.28)} ${Math.round(H * 0.64)}, ${cx + Math.round(H * 0.28)} ${Math.round(H * 0.64)}, ${cx + Math.round(H * 0.32)} ${H} Z" fill="#120f0d" stroke="${p.accent}" stroke-opacity="0.32" stroke-width="3"/>`;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${p.bg1}"/>
      <stop offset="100%" stop-color="${p.bg2}"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  ${artwork}
  <rect x="28" y="28" width="${W - 56}" height="${H - 56}" fill="none" stroke="${p.accent}" stroke-opacity="0.14" stroke-width="1"/>
</svg>`;
}
