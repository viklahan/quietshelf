import JSZip from 'jszip';
import path from 'path';

export class UnsupportedFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsupportedFormatError';
  }
}

export interface ExtractedChapter {
  title: string;
  paragraphs: string[];
}

export interface SourceParagraph {
  /** Raw text with inline emphasis (*italic*, **bold**) and footnote markers ([^1]) when present in source */
  text: string;
  /** Heading level detected directly from native document styles (DOCX Heading1/2 or Markdown #/##) */
  headingLevel?: 1 | 2;
  /** Whether a hard page break preceded this paragraph in the source document */
  pageBreakBefore?: boolean;
  /** Whether the paragraph was explicitly styled as Title or Subtitle in DOCX */
  styleHint?: 'title' | 'subtitle' | 'normal';
}

export interface ExtractedDocument {
  paragraphs: SourceParagraph[];
  /** Footnotes extracted from DOCX word/footnotes.xml or inline Markdown [^id]: definitions */
  footnotes: Record<string, string>;
  /** Raw plain text (before structural cleanup) for word-count integrity verification */
  rawPlainText: string;
  /** Source file extension */
  sourceFormat: 'docx' | 'rtf' | 'txt' | 'md';
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function wrapEmphasis(text: string, bold: boolean, italic: boolean): string {
  if (!text) return '';
  if (!bold && !italic) return text;
  // Preserve leading/trailing whitespace outside emphasis markers so Markdown stays valid
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
  if (!match || !match[2]) return text;
  const [, lead, core, trail] = match;
  if (bold && italic) return `${lead}***${core}***${trail}`;
  if (bold) return `${lead}**${core}**${trail}`;
  return `${lead}*${core}*${trail}`;
}

/**
 * Extract plain text from a DOCX XML fragment (used for footnotes).
 */
function extractRunsPlainText(xmlFragment: string): string {
  let out = '';
  const tokenRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\b[^>]*\/>/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRegex.exec(xmlFragment)) !== null) {
    if (m[1] !== undefined) out += decodeXmlEntities(m[1]);
    else if (m[0].startsWith('<w:tab')) out += ' ';
    else out += ' ';
  }
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Parse DOCX style map so custom or localized Heading 1 / Heading 2 styles are recognized.
 */
function parseDocxStyleMap(stylesXml: string): Map<string, { headingLevel?: 1 | 2; styleHint?: 'title' | 'subtitle' }> {
  const map = new Map<string, { headingLevel?: 1 | 2; styleHint?: 'title' | 'subtitle' }>();
  const styleRegex = /<w:style\b[^>]*w:styleId="([^"]+)"[^>]*>([\s\S]*?)<\/w:style>/g;
  let m: RegExpExecArray | null;
  while ((m = styleRegex.exec(stylesXml)) !== null) {
    const id = m[1];
    const body = m[2];
    const nameMatch = /<w:name\b[^>]*w:val="([^"]+)"/i.exec(body);
    const name = (nameMatch?.[1] || id).toLowerCase();
    const outlineMatch = /<w:outlineLvl\b[^>]*w:val="(\d+)"/i.exec(body);
    const outlineLvl = outlineMatch ? Number(outlineMatch[1]) : null;

    if (name === 'title' || id.toLowerCase() === 'title') {
      map.set(id, { styleHint: 'title' });
    } else if (name === 'subtitle' || id.toLowerCase() === 'subtitle') {
      map.set(id, { styleHint: 'subtitle' });
    } else if (
      /^heading\s*1\b|^chapter\b|^part\b/.test(name) ||
      /^heading1$/i.test(id) ||
      outlineLvl === 0
    ) {
      map.set(id, { headingLevel: 1 });
    } else if (
      /^heading\s*[2-4]\b|^subheading\b/.test(name) ||
      /^heading[2-4]$/i.test(id) ||
      (outlineLvl !== null && outlineLvl >= 1 && outlineLvl <= 3)
    ) {
      map.set(id, { headingLevel: 2 });
    }
  }
  return map;
}

/**
 * Rich DOCX extractor: preserves native Heading 1/2 styles, Title/Subtitle hints,
 * explicit page breaks, inline bold/italic runs, and real footnotes from word/footnotes.xml.
 */
export async function docxToRichDocument(buffer: Buffer): Promise<ExtractedDocument> {
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new UnsupportedFormatError('That DOCX file appears empty or corrupted.');
  }

  const xml = await docFile.async('string');

  // Optional styles.xml for heading detection
  let styleMap = new Map<string, { headingLevel?: 1 | 2; styleHint?: 'title' | 'subtitle' }>();
  const stylesFile = zip.file('word/styles.xml');
  if (stylesFile) {
    try {
      styleMap = parseDocxStyleMap(await stylesFile.async('string'));
    } catch {
      /* fallback to direct pStyle matching */
    }
  }

  // Optional footnotes.xml
  const rawFootnotes: Record<string, string> = {};
  const fnFile = zip.file('word/footnotes.xml');
  if (fnFile) {
    try {
      const fnXml = await fnFile.async('string');
      const fnRegex = /<w:footnote\b[^>]*w:id="(\d+)"[^>]*>([\s\S]*?)<\/w:footnote>/g;
      let fnMatch: RegExpExecArray | null;
      while ((fnMatch = fnRegex.exec(fnXml)) !== null) {
        const fid = fnMatch[1];
        if (fid === '0' || fid === '-1') continue; // Word separator/continuation footnotes
        const txt = extractRunsPlainText(fnMatch[2]);
        if (txt) rawFootnotes[fid] = txt;
      }
    } catch {
      /* ignore malformed footnotes */
    }
  }

  const paragraphs: SourceParagraph[] = [];
  const plainLines: string[] = [];
  const footnotes: Record<string, string> = {};
  let nextFnNum = 1;
  const fnIdToNum = new Map<string, string>();
  let carryPageBreak = false;

  const pRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
  let pMatch: RegExpExecArray | null;

  while ((pMatch = pRegex.exec(xml)) !== null) {
    const pContent = pMatch[1];
    const pPrMatch = /<w:pPr\b[^>]*>([\s\S]*?)<\/w:pPr>/.exec(pContent);
    const pPr = pPrMatch ? pPrMatch[1] : '';

    let pageBreakBefore = carryPageBreak || /<w:pageBreakBefore(?:\s+w:val="(?:true|1)")?\s*\/>/i.test(pPr);
    carryPageBreak = false;

    let headingLevel: 1 | 2 | undefined;
    let styleHint: 'title' | 'subtitle' | 'normal' = 'normal';

    const pStyleMatch = /<w:pStyle\b[^>]*w:val="([^"]+)"/i.exec(pPr);
    if (pStyleMatch) {
      const styleId = pStyleMatch[1];
      const mapped = styleMap.get(styleId);
      if (mapped?.headingLevel) headingLevel = mapped.headingLevel;
      if (mapped?.styleHint) styleHint = mapped.styleHint;
      if (!headingLevel && styleHint === 'normal') {
        if (/^(?:heading\s*1|h1|chapter|part)$/i.test(styleId)) headingLevel = 1;
        else if (/^(?:heading\s*[2-4]|h[2-4])$/i.test(styleId)) headingLevel = 2;
        else if (/^title$/i.test(styleId)) styleHint = 'title';
        else if (/^subtitle$/i.test(styleId)) styleHint = 'subtitle';
      }
    }

    // Walk runs to preserve bold/italic, page breaks, line breaks, and footnote refs
    interface RunSegment {
      text: string;
      plain: string;
      bold: boolean;
      italic: boolean;
      isRawToken?: boolean;
    }
    const segs: RunSegment[] = [];
    const runRegex = /<w:r\b[^>]*>([\s\S]*?)<\/w:r>/g;
    let rMatch: RegExpExecArray | null;
    while ((rMatch = runRegex.exec(pContent)) !== null) {
      const rBody = rMatch[1];
      const rPrMatch = /<w:rPr\b[^>]*>([\s\S]*?)<\/w:rPr>/.exec(rBody);
      const rPr = rPrMatch ? rPrMatch[1] : '';

      const isBold =
        /<w:b(?:\s+w:val="(?:true|1)")?\s*\/>/i.test(rPr) &&
        !/<w:b\s+w:val="(?:false|0)"/i.test(rPr);
      const isItalic =
        /<w:i(?:\s+w:val="(?:true|1)")?\s*\/>/i.test(rPr) &&
        !/<w:i\s+w:val="(?:false|0)"/i.test(rPr);

      const tokenRegex =
        /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\b([^>]*)\/>|<w:footnoteReference\b[^>]*w:id="(\d+)"[^>]*\/>/g;
      let tMatch: RegExpExecArray | null;
      while ((tMatch = tokenRegex.exec(rBody)) !== null) {
        if (tMatch[1] !== undefined) {
          const decoded = decodeXmlEntities(tMatch[1]);
          segs.push({ text: decoded, plain: decoded, bold: isBold, italic: isItalic });
        } else if (tMatch[0].startsWith('<w:tab')) {
          segs.push({ text: '\t', plain: '\t', bold: false, italic: false });
        } else if (tMatch[0].startsWith('<w:br')) {
          const attrs = tMatch[2] || '';
          if (/w:type="page"/i.test(attrs)) {
            if (segs.length === 0) pageBreakBefore = true;
            else carryPageBreak = true;
          } else {
            segs.push({ text: '\n', plain: '\n', bold: false, italic: false, isRawToken: true });
          }
        } else if (tMatch[3] !== undefined) {
          const origId = tMatch[3];
          if (rawFootnotes[origId]) {
            let num = fnIdToNum.get(origId);
            if (!num) {
              num = String(nextFnNum++);
              fnIdToNum.set(origId, num);
              footnotes[num] = rawFootnotes[origId];
            }
            segs.push({ text: `[^${num}]`, plain: '', bold: false, italic: false, isRawToken: true });
          }
        }
      }
    }

    // Merge consecutive runs with identical emphasis so "*word* *word*" becomes "*word word*"
    let richLine = '';
    let plainLine = '';
    let curBold = false;
    let curItalic = false;
    let curBuf = '';

    const flushBuf = () => {
      if (!curBuf) return;
      // Don't wrap heading styles in redundant bold/italic markers
      if (headingLevel) {
        richLine += curBuf;
      } else {
        richLine += wrapEmphasis(curBuf, curBold, curItalic);
      }
      curBuf = '';
    };

    for (const seg of segs) {
      plainLine += seg.plain;
      if (seg.isRawToken) {
        flushBuf();
        richLine += seg.text;
        continue;
      }
      if (seg.bold === curBold && seg.italic === curItalic) {
        curBuf += seg.text;
      } else {
        flushBuf();
        curBold = seg.bold;
        curItalic = seg.italic;
        curBuf = seg.text;
      }
    }
    flushBuf();

    // If a soft line break (\n) appeared inside a paragraph, preserve it as separate lines for downstream handling
    if (richLine.includes('\n')) {
      const richParts = richLine.split('\n');
      const plainParts = plainLine.split('\n');
      richParts.forEach((part, idx) => {
        paragraphs.push({
          text: part,
          headingLevel: idx === 0 ? headingLevel : undefined,
          pageBreakBefore: idx === 0 ? pageBreakBefore : false,
          styleHint: idx === 0 ? styleHint : 'normal',
        });
        plainLines.push(plainParts[idx] ?? part);
      });
    } else {
      paragraphs.push({
        text: richLine,
        headingLevel,
        pageBreakBefore,
        styleHint,
      });
      plainLines.push(plainLine);
    }
  }

  // Append footnote bodies to rawPlainText so word-check accounts for footnotes cleanly
  const fnBodies = Object.values(footnotes);
  const rawPlainText = [plainLines.join('\n'), ...fnBodies].filter(Boolean).join('\n\n');

  return {
    paragraphs,
    footnotes,
    rawPlainText,
    sourceFormat: 'docx',
  };
}

/**
 * Rich RTF extractor: strips header groups, preserves \page breaks, italic (\i), bold (\b),
 * quotes/dashes, and Unicode escapes.
 */
export function rtfToRichDocument(rtf: string): ExtractedDocument {
  // Strip known non-body destination groups cleanly (handles nested braces)
  const skipDestinations = new Set([
    'fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'header', 'headerl',
    'headerr', 'headerf', 'footer', 'footerl', 'footerr', 'footerf',
    'listtable', 'listoverridetable', 'revtbl', 'rsidtbl', 'generator', 'xmlnstbl',
  ]);

  interface RtfState {
    bold: boolean;
    italic: boolean;
    skip: boolean;
  }

  const stack: RtfState[] = [{ bold: false, italic: false, skip: false }];
  const current = () => stack[stack.length - 1];

  const paragraphs: SourceParagraph[] = [];
  const plainLines: string[] = [];
  let richBuf = '';
  let plainBuf = '';
  let runBuf = '';
  let runBold = false;
  let runItalic = false;
  let nextPageBreak = false;

  const flushRun = () => {
    if (!runBuf) return;
    richBuf += wrapEmphasis(runBuf, runBold, runItalic);
    plainBuf += runBuf;
    runBuf = '';
  };

  const pushChar = (ch: string) => {
    const st = current();
    if (st.skip) return;
    if (st.bold !== runBold || st.italic !== runItalic) {
      flushRun();
      runBold = st.bold;
      runItalic = st.italic;
    }
    runBuf += ch;
  };

  const flushParagraph = () => {
    flushRun();
    paragraphs.push({
      text: richBuf,
      pageBreakBefore: nextPageBreak,
      styleHint: 'normal',
    });
    plainLines.push(plainBuf);
    richBuf = '';
    plainBuf = '';
    nextPageBreak = false;
  };

  let i = 0;
  const len = rtf.length;
  while (i < len) {
    const ch = rtf[i];
    if (ch === '{') {
      const top = current();
      stack.push({ ...top });
      i++;
      // Check for \* ignorable destination right after {
      if (rtf[i] === '\\' && rtf[i + 1] === '*') {
        current().skip = true;
        i += 2;
      }
      continue;
    }
    if (ch === '}') {
      if (stack.length > 1) stack.pop();
      i++;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      i++;
      continue;
    }
    if (ch === '\\') {
      i++;
      if (i >= len) break;
      const next = rtf[i];
      if (next === '\\' || next === '{' || next === '}') {
        pushChar(next);
        i++;
        continue;
      }
      if (next === '~') {
        pushChar(' ');
        i++;
        continue;
      }
      if (next === '_' || next === '-') {
        pushChar('-');
        i++;
        continue;
      }
      if (next === '\n' || next === '\r') {
        flushParagraph();
        i++;
        continue;
      }
      if (next === "'") {
        const hex = rtf.slice(i + 1, i + 3);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          const code = parseInt(hex, 16);
          // Common Windows-1252 punctuation mappings
          const cp1252: Record<number, string> = {
            0x85: '…', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x96: '–', 0x97: '—',
          };
          pushChar(cp1252[code] || String.fromCharCode(code));
          i += 3;
          continue;
        }
      }
      // Control word
      const wordMatch = /^([a-zA-Z]+)(-?\d+)?\s?/.exec(rtf.slice(i));
      if (wordMatch) {
        const word = wordMatch[1].toLowerCase();
        const param = wordMatch[2] !== undefined ? Number(wordMatch[2]) : null;
        i += wordMatch[0].length;

        if (skipDestinations.has(word)) {
          current().skip = true;
          continue;
        }
        if (current().skip) continue;

        if (word === 'par' || word === 'line') {
          flushParagraph();
        } else if (word === 'page') {
          flushParagraph();
          nextPageBreak = true;
        } else if (word === 'tab') {
          pushChar('\t');
        } else if (word === 'b') {
          current().bold = param !== 0;
        } else if (word === 'i') {
          current().italic = param !== 0;
        } else if (word === 'plain') {
          current().bold = false;
          current().italic = false;
        } else if (word === 'emdash') {
          pushChar('—');
        } else if (word === 'endash') {
          pushChar('–');
        } else if (word === 'lquote') {
          pushChar('‘');
        } else if (word === 'rquote') {
          pushChar('’');
        } else if (word === 'ldblquote') {
          pushChar('“');
        } else if (word === 'rdblquote') {
          pushChar('”');
        } else if (word === 'u' && param !== null) {
          const code = param < 0 ? param + 65536 : param;
          pushChar(String.fromCharCode(code));
          // Skip replacement char (usually '?')
          if (rtf[i] === '?') i++;
        }
        continue;
      }
      i++;
      continue;
    }
    pushChar(ch);
    i++;
  }

  if (runBuf || richBuf) {
    flushParagraph();
  }

  return {
    paragraphs,
    footnotes: {},
    rawPlainText: plainLines.join('\n').replace(/\n{3,}/g, '\n\n').trim(),
    sourceFormat: 'rtf',
  };
}

/**
 * Plain text / Markdown extractor preserving form-feed (\f) page breaks,
 * Markdown headings (# / ##), and Markdown footnote definitions ([^id]: text).
 */
export function textOrMarkdownToRichDocument(
  raw: string,
  format: 'txt' | 'md',
): ExtractedDocument {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');
  const paragraphs: SourceParagraph[] = [];
  const footnotes: Record<string, string> = {};
  let nextPageBreak = false;

  for (const rawLine of lines) {
    if (rawLine.includes('\f')) {
      const parts = rawLine.split('\f');
      parts.forEach((part, idx) => {
        if (idx > 0) nextPageBreak = true;
        const fnDef = /^\[\^([^\]]+)\]:\s+(.+)$/.exec(part.trim());
        if (fnDef) {
          footnotes[fnDef[1]] = fnDef[2].trim();
          return;
        }
        const hMatch = /^(#{1,2})\s+(.+)$/.exec(part.trim());
        if (hMatch) {
          paragraphs.push({
            text: hMatch[2].trim(),
            headingLevel: hMatch[1].length === 1 ? 1 : 2,
            pageBreakBefore: nextPageBreak,
            styleHint: 'normal',
          });
          nextPageBreak = false;
        } else {
          paragraphs.push({
            text: part,
            pageBreakBefore: nextPageBreak,
            styleHint: 'normal',
          });
          nextPageBreak = false;
        }
      });
      continue;
    }

    const trimmed = rawLine.trim();
    const fnDef = /^\[\^([^\]]+)\]:\s+(.+)$/.exec(trimmed);
    if (fnDef) {
      footnotes[fnDef[1]] = fnDef[2].trim();
      continue;
    }

    const hMatch = /^(#{1,2})\s+(.+)$/.exec(trimmed);
    if (hMatch) {
      paragraphs.push({
        text: hMatch[2].trim(),
        headingLevel: hMatch[1].length === 1 ? 1 : 2,
        pageBreakBefore: nextPageBreak,
        styleHint: 'normal',
      });
      nextPageBreak = false;
    } else {
      paragraphs.push({
        text: rawLine,
        pageBreakBefore: nextPageBreak,
        styleHint: 'normal',
      });
      nextPageBreak = false;
    }
  }

  return {
    paragraphs,
    footnotes,
    rawPlainText: normalized,
    sourceFormat: format,
  };
}

export async function extractRichDocumentFromUpload(
  buffer: Buffer,
  filename: string,
): Promise<ExtractedDocument> {
  const ext = path.extname(filename || '').toLowerCase();
  if (ext === '.txt') {
    return textOrMarkdownToRichDocument(buffer.toString('utf-8'), 'txt');
  }
  if (ext === '.md' || ext === '.markdown') {
    return textOrMarkdownToRichDocument(buffer.toString('utf-8'), 'md');
  }
  if (ext === '.rtf') {
    return rtfToRichDocument(buffer.toString('utf-8'));
  }
  if (ext === '.docx') {
    return docxToRichDocument(buffer);
  }
  throw new UnsupportedFormatError(
    `Unsupported file type '${ext || 'unknown'}'. Upload a Word (.docx), RTF, Markdown (.md), or plain text (.txt) file.`,
  );
}

/**
 * Plain-text convenience wrappers preserved for Blurb, Promote, and Story Map.
 */
export function rtfToText(rtf: string): string {
  return rtfToRichDocument(rtf).rawPlainText;
}

export async function docxToText(buffer: Buffer): Promise<string> {
  return (await docxToRichDocument(buffer)).rawPlainText;
}

export async function extractTextFromUpload(buffer: Buffer, filename: string): Promise<string> {
  return (await extractRichDocumentFromUpload(buffer, filename)).rawPlainText;
}

export function splitIntoChapters(rawText: string, fallbackTitle: string): ExtractedChapter[] {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const chapters: ExtractedChapter[] = [];
  let current: ExtractedChapter | null = null;
  const headingPattern =
    /^(#{1,3}\s+.+|(?:chapter|part|prologue|epilogue|section|act)\s+[a-z0-9ivxlcdm]+.*|(?:chapter|part|prologue|epilogue)\b)$/i;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const isHeading = headingPattern.test(trimmed) && trimmed.length <= 90;
    if (isHeading) {
      if (current && current.paragraphs.length > 0) chapters.push(current);
      current = { title: trimmed.replace(/^#{1,3}\s+/, '').trim(), paragraphs: [] };
    } else {
      if (!current) current = { title: fallbackTitle || 'Chapter One', paragraphs: [] };
      current.paragraphs.push(trimmed);
    }
  }
  if (current && current.paragraphs.length > 0) chapters.push(current);
  if (chapters.length === 0) {
    return [{ title: fallbackTitle || 'Untitled', paragraphs: [] }];
  }
  return chapters;
}
