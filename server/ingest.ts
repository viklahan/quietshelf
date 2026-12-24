import JSZip from 'jszip';
import path from 'node:path';

export class UnsupportedFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsupportedFormatError';
  }
}

export interface SourceParagraph {
  text: string;
  headingLevel?: 1 | 2;
  pageBreakBefore: boolean;
  styleHint?: 'title' | 'subtitle' | 'normal';
}

export interface ExtractedDocument {
  paragraphs: SourceParagraph[];
  footnotes: Record<string, string>;
  rawPlainText: string;
  sourceFormat: 'docx' | 'rtf' | 'txt' | 'md';
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function extractInlineRuns(pXml: string): string {
  const tokens: string[] = [];
  const runRe = /<w:r\b[^>]*>([\s\S]*?)<\/w:r>/g;
  let match: RegExpExecArray | null;
  while ((match = runRe.exec(pXml)) !== null) {
    const rXml = match[1];
    const fnRef = /<w:footnoteReference\b[^>]*w:id="(\d+)"/i.exec(rXml);
    if (fnRef && Number(fnRef[1]) > 0) {
      tokens.push(`[^${fnRef[1]}]`);
      continue;
    }

    const rPr = /<w:rPr\b[^>]*>([\s\S]*?)<\/w:rPr>/.exec(rXml)?.[1] || '';
    const isItalic =
      /<w:i(?:\s+w:val="(?:1|true)"|\s*\/>|>)/i.test(rPr) &&
      !/<w:i\s+w:val="(?:0|false)"/i.test(rPr);
    const isBold =
      /<w:b(?:\s+w:val="(?:1|true)"|\s*\/>|>)/i.test(rPr) &&
      !/<w:b\s+w:val="(?:0|false)"/i.test(rPr);

    const textParts: string[] = [];
    const innerRe = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>/g;
    let m2: RegExpExecArray | null;
    while ((m2 = innerRe.exec(rXml)) !== null) {
      if (m2[0].startsWith('<w:tab')) textParts.push('\t');
      else if (m2[0].startsWith('<w:br')) textParts.push('\n');
      else textParts.push(decodeXmlEntities(m2[1]));
    }

    const raw = textParts.join('');
    if (!raw) continue;
    if (!raw.trim()) {
      tokens.push(raw);
      continue;
    }

    const lead = raw.match(/^\s*/)?.[0] || '';
    const trail = raw.match(/\s*$/)?.[0] || '';
    const core = raw.trim();
    if (isBold && isItalic) tokens.push(`${lead}***${core}***${trail}`);
    else if (isBold) tokens.push(`${lead}**${core}**${trail}`);
    else if (isItalic) tokens.push(`${lead}*${core}*${trail}`);
    else tokens.push(raw);
  }
  return tokens.join('').replace(/\*\*\s*\*\*/g, '').replace(/\*\s*\*/g, '');
}

async function parseDocxRich(buf: Buffer): Promise<ExtractedDocument> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buf);
  } catch {
    throw new UnsupportedFormatError(
      'That .docx file could not be read — it may be corrupt or not really a Word file.',
    );
  }

  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new UnsupportedFormatError(
      'That .docx file is missing word/document.xml and could not be read.',
    );
  }

  const xml = await docFile.async('string');
  const footnotes: Record<string, string> = {};
  const fnFile = zip.file('word/footnotes.xml');
  if (fnFile) {
    const fnXml = await fnFile.async('string');
    const fnRe = /<w:footnote\b[^>]*w:id="(\d+)"[^>]*>([\s\S]*?)<\/w:footnote>/g;
    let fm: RegExpExecArray | null;
    while ((fm = fnRe.exec(fnXml)) !== null) {
      const id = fm[1];
      if (Number(id) <= 0) continue;
      const body = fm[2];
      const parts: string[] = [];
      const pRe = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
      let pm: RegExpExecArray | null;
      while ((pm = pRe.exec(body)) !== null) {
        const line = extractInlineRuns(pm[1]).trim();
        if (line) parts.push(line);
      }
      if (parts.length > 0) footnotes[id] = parts.join(' ');
    }
  }

  const paragraphs: SourceParagraph[] = [];
  const pRe = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
  let pendingPageBreak = false;
  let m: RegExpExecArray | null;

  while ((m = pRe.exec(xml)) !== null) {
    const pXml = m[1];
    const hasPageBreakBefore =
      /<w:pageBreakBefore(?:\s+w:val="(?:1|true)"|\s*\/>|>)/i.test(pXml) ||
      /<w:br\b[^>]*w:type="page"/i.test(pXml);

    const styleMatch = /<w:pStyle\b[^>]*w:val="([^"]+)"/i.exec(pXml);
    const styleVal = (styleMatch?.[1] || '').toLowerCase();
    let headingLevel: 1 | 2 | undefined;
    let styleHint: 'title' | 'subtitle' | 'normal' = 'normal';

    if (/^(?:heading\s*1|h1|chaptertitle|chapter)$/.test(styleVal)) headingLevel = 1;
    else if (/^(?:heading\s*2|h2|subheading)$/.test(styleVal)) headingLevel = 2;
    else if (styleVal === 'title') styleHint = 'title';
    else if (styleVal === 'subtitle') styleHint = 'subtitle';

    const text = extractInlineRuns(pXml).replace(/\r\n/g, '\n');
    if (!text.trim()) {
      if (hasPageBreakBefore) pendingPageBreak = true;
      paragraphs.push({ text: '', pageBreakBefore: false, styleHint: 'normal' });
      continue;
    }

    const lines = text.split('\n');
    lines.forEach((line, idx) => {
      paragraphs.push({
        text: line.trimEnd(),
        headingLevel: idx === 0 ? headingLevel : undefined,
        pageBreakBefore: idx === 0 ? hasPageBreakBefore || pendingPageBreak : false,
        styleHint: idx === 0 ? styleHint : 'normal',
      });
    });
    pendingPageBreak = false;
  }

  const rawPlainText = [
    ...paragraphs.map((p) => p.text),
    ...Object.values(footnotes),
  ]
    .filter((l) => l.trim().length > 0)
    .join('\n');

  return { paragraphs, footnotes, rawPlainText, sourceFormat: 'docx' };
}

export function rtfToText(raw: string): string {
  let text = raw.replace(/\r\n/g, '\n');
  text = text.replace(/\{\\\*(?:[^{}]|\{[^{}]*\})*\}/g, '');
  text = text.replace(/\{\\(?:fonttbl|colortbl|stylesheet|info|pict|header|footer)[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g, '');
  text = text.replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  text = text.replace(/\\u(-?\d+)\??/g, (_, code) => {
    const n = parseInt(code, 10);
    return String.fromCharCode(n < 0 ? n + 65536 : n);
  });
  text = text.replace(/\\page\b\s?/g, '\n\f\n');
  text = text.replace(/\\(?:par|line)\b\s?/g, '\n');
  text = text.replace(/\\tab\b\s?/g, '\t');
  text = text.replace(/\\~|\u00a0/g, ' ');
  text = text.replace(/\\emdash\b\s?/g, '—');
  text = text.replace(/\\endash\b\s?/g, '–');
  text = text.replace(/\\lquote\b\s?/g, '‘');
  text = text.replace(/\\rquote\b\s?/g, '’');
  text = text.replace(/\\ldblquote\b\s?/g, '“');
  text = text.replace(/\\rdblquote\b\s?/g, '”');
  text = text.replace(/\\[a-zA-Z]+-?\d*\s?/g, '');
  text = text.replace(/[{}]/g, '');
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

function parsePlainOrMarkdown(raw: string, format: 'txt' | 'md' | 'rtf'): ExtractedDocument {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');
  const paragraphs: SourceParagraph[] = [];
  const footnotes: Record<string, string> = {};
  let pendingPageBreak = false;

  for (const line of lines) {
    if (line.includes('\f')) {
      pendingPageBreak = true;
      const cleaned = line.replace(/\f/g, '').trim();
      if (!cleaned) continue;
      paragraphs.push({ text: cleaned, pageBreakBefore: true, styleHint: 'normal' });
      pendingPageBreak = false;
      continue;
    }

    if (format === 'md') {
      const fnDef = /^\[\^([^\]]+)\]:\s*(.+)$/.exec(line.trim());
      if (fnDef) {
        footnotes[fnDef[1]] = fnDef[2].trim();
        continue;
      }
      const h1 = /^#\s+(.+)$/.exec(line.trim());
      if (h1) {
        paragraphs.push({
          text: h1[1].trim(),
          headingLevel: 1,
          pageBreakBefore: pendingPageBreak,
          styleHint: 'normal',
        });
        pendingPageBreak = false;
        continue;
      }
      const h2 = /^##\s+(.+)$/.exec(line.trim());
      if (h2) {
        paragraphs.push({
          text: h2[1].trim(),
          headingLevel: 2,
          pageBreakBefore: pendingPageBreak,
          styleHint: 'normal',
        });
        pendingPageBreak = false;
        continue;
      }
    }

    paragraphs.push({
      text: line.trimEnd(),
      pageBreakBefore: line.trim() ? pendingPageBreak : false,
      styleHint: 'normal',
    });
    if (line.trim()) pendingPageBreak = false;
  }

  return {
    paragraphs,
    footnotes,
    rawPlainText: normalized,
    sourceFormat: format,
  };
}

export async function extractRichDocumentFromUpload(
  buf: Buffer,
  filename: string,
): Promise<ExtractedDocument> {
  const ext = path.extname(filename || '').toLowerCase();
  if (ext === '.docx') return parseDocxRich(buf);
  if (ext === '.rtf') return parsePlainOrMarkdown(rtfToText(buf.toString('utf8')), 'rtf');
  if (ext === '.txt' || ext === '') return parsePlainOrMarkdown(buf.toString('utf8'), 'txt');
  if (ext === '.md' || ext === '.markdown') return parsePlainOrMarkdown(buf.toString('utf8'), 'md');
  throw new UnsupportedFormatError(
    `Unsupported file type '${ext}'. Upload a DOCX, RTF, TXT, or Markdown file.`,
  );
}

export async function extractTextFromUpload(buf: Buffer, filename: string): Promise<string> {
  const doc = await extractRichDocumentFromUpload(buf, filename);
  return doc.paragraphs.map((p) => p.text).join('\n').trim();
}
