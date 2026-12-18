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

/**
 * Lightweight RTF to plain text converter preserving paragraph breaks.
 */
export function rtfToText(rtf: string): string {
  // Remove header groups like fonttbl, colortbl, stylesheet, info, pict
  let cleaned = rtf
    .replace(/\{\\\*?[a-z]+[^}]*\}/gi, (match) => {
      if (/^\{(\\\*|\\fonttbl|\\colortbl|\\stylesheet|\\info|\\pict|\\header|\\footer)/i.test(match)) {
        return '';
      }
      return match;
    });

  // Replace common paragraph / line break controls
  cleaned = cleaned
    .replace(/\\par\b\s?/g, '\n')
    .replace(/\\line\b\s?/g, '\n')
    .replace(/\\tab\b\s?/g, '\t')
    .replace(/\\emdash\b\s?/g, '—')
    .replace(/\\endash\b\s?/g, '–')
    .replace(/\\lquote\b\s?/g, '‘')
    .replace(/\\rquote\b\s?/g, '’')
    .replace(/\\ldblquote\b\s?/g, '“')
    .replace(/\\rdblquote\b\s?/g, '”')
    .replace(/\\~+/g, ' ')
    .replace(/\\([\\{}])/g, '$1')
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\u(-?\d+)\??/g, (_, code) => {
      const n = Number(code);
      return String.fromCharCode(n < 0 ? n + 65536 : n);
    })
    .replace(/\\[a-z]+-?\d*\s?/gi, '')
    .replace(/[{}]/g, '');

  return cleaned.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Extract plain text from a DOCX buffer by reading word/document.xml.
 * Preserves blank paragraphs so thought-group chunking works identically to python-docx.
 */
export async function docxToText(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new UnsupportedFormatError('That DOCX file appears empty or corrupted.');
  }
  const xml = await docFile.async('string');
  const paragraphs: string[] = [];
  const pRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
  let pMatch: RegExpExecArray | null;

  while ((pMatch = pRegex.exec(xml)) !== null) {
    const pContent = pMatch[1];
    let line = '';
    const tokenRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\b[^>]*\/>/g;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tokenRegex.exec(pContent)) !== null) {
      if (tMatch[1] !== undefined) {
        line += decodeXmlEntities(tMatch[1]);
      } else if (tMatch[0].startsWith('<w:tab')) {
        line += '\t';
      } else {
        line += '\n';
      }
    }
    paragraphs.push(line);
  }

  return paragraphs.join('\n').replace(/\r\n/g, '\n');
}

export async function extractTextFromUpload(buffer: Buffer, filename: string): Promise<string> {
  const ext = path.extname(filename || '').toLowerCase();
  if (ext === '.txt') {
    return buffer.toString('utf-8').replace(/\r\n/g, '\n');
  }
  if (ext === '.rtf') {
    return rtfToText(buffer.toString('utf-8'));
  }
  if (ext === '.docx') {
    return docxToText(buffer);
  }
  throw new UnsupportedFormatError(
    `Unsupported file type '${ext || 'unknown'}'. Upload a Word (.docx), RTF, or plain text (.txt) file.`,
  );
}

/**
 * Split extracted manuscript text into structured chapters for EPUB typesetting.
 */
export function splitIntoChapters(rawText: string, fallbackTitle: string): ExtractedChapter[] {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const chapters: ExtractedChapter[] = [];
  let current: ExtractedChapter | null = null;

  const headingPattern = /^(#{1,3}\s+.+|(?:chapter|part|prologue|epilogue|section|act)\s+[a-z0-9ivxlcdm]+.*|(?:chapter|part|prologue|epilogue)\b)$/i;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const isHeading = headingPattern.test(trimmed) && trimmed.length <= 90;
    if (isHeading) {
      if (current && current.paragraphs.length > 0) {
        chapters.push(current);
      }
      current = {
        title: trimmed.replace(/^#{1,3}\s+/, '').trim(),
        paragraphs: [],
      };
    } else {
      if (!current) {
        current = { title: 'Chapter One', paragraphs: [] };
      }
      current.paragraphs.push(trimmed);
    }
  }

  if (current && current.paragraphs.length > 0) {
    chapters.push(current);
  }

  if (chapters.length === 0) {
    return [
      {
        title: fallbackTitle || 'Chapter One',
        paragraphs: ['No text paragraphs were found in the uploaded file.'],
      },
    ];
  }

  return chapters;
}
