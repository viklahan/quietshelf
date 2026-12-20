import type { ExtractedDocument, SourceParagraph } from './ingest.ts';

export type HeadingMethod = 'style' | 'contents' | 'new-page' | 'page-name';

export type SectionCategory =
  | 'frontmatter'
  | 'part'
  | 'body'
  | 'backmatter'
  | 'uncategorized';

export type SemanticPageRole =
  | 'dedication'
  | 'epigraph'
  | 'foreword'
  | 'preface'
  | 'copyright'
  | 'part'
  | 'prologue'
  | 'chapter'
  | 'epilogue'
  | 'acknowledgements'
  | 'about-author'
  | 'also-by'
  | 'appendix'
  | 'colophon'
  | 'uncategorized';

export interface ManuscriptBlock {
  type: 'paragraph' | 'subheading' | 'scene-break';
  text: string;
}

export interface ManuscriptSection {
  id: string;
  /** Exact title as the writer typed it (or empty string if body opened without a heading) */
  title: string;
  level: 1 | 2;
  foundBy: HeadingMethod | 'implicit-body';
  category: SectionCategory;
  semanticRole: SemanticPageRole;
  blocks: ManuscriptBlock[];
  footnotes: Array<{ id: string; text: string }>;
}

export interface TitlePageInfo {
  title: string;
  subtitle: string;
  byLine: string;
  author: string;
  dedication: string;
  rawLines: string[];
}

export interface RemovedKindSummary {
  kind:
    | 'page_numbers'
    | 'running_headers_footers'
    | 'table_of_contents'
    | 'draft_notes'
    | 'contact_lines';
  label: string;
  count: number;
  /** Never populated for contact_lines to protect writer privacy */
  firstExample?: string;
}

export interface WordIntegrityCheck {
  originalWords: number;
  outputWords: number;
  removedWords: number;
  hyphenMerges: number;
  difference: number;
  unexplainedDelta: number;
  verified: boolean;
  summary: string;
}

export interface ManuscriptReport {
  titlePage: TitlePageInfo;
  headingsFound: Array<{
    title: string;
    level: 1 | 2;
    foundBy: HeadingMethod;
    category: SectionCategory;
    semanticRole: SemanticPageRole;
  }>;
  removed: RemovedKindSummary[];
  leftForWriter: {
    unfoundTocTitles: string[];
    uncertainHyphens: string[];
    uncategorizedPages: string[];
    ambiguousLines: string[];
  };
  wordCheck: WordIntegrityCheck;
}

export interface StructuredManuscript {
  titlePage: TitlePageInfo;
  sections: ManuscriptSection[];
  cleanMarkdown: string;
  report: ManuscriptReport;
}

/* ── Pattern tables matching the Beuk specification ────────────────────── */

const FRONT_MATTER_MAP: Array<[RegExp, SemanticPageRole]> = [
  [/^dedication$/i, 'dedication'],
  [/^epigraph$/i, 'epigraph'],
  [/^foreword$/i, 'foreword'],
  [/^preface$/i, 'preface'],
  [/^copyright(?:\s+(?:page|notice))?$/i, 'copyright'],
];

const BACK_MATTER_MAP: Array<[RegExp, SemanticPageRole]> = [
  [/^acknowledgements?$|^acknowledgments?$/i, 'acknowledgements'],
  [/^about\s+the\s+author$/i, 'about-author'],
  [/^also\s+by\b/i, 'also-by'],
  [/^appendix\b/i, 'appendix'],
  [/^colophon$/i, 'colophon'],
];

const UNCATEGORIZED_PAGES_RE = /^(?:introduction|afterword|glossary|notes|author['’]?s\s+note|endnotes)$/i;

const PART_RE =
  /^(?:part|book|volume)\s+(?:[ivxlcdm]+|\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b(?:\s*[:.\-—–]\s*.+)?$/i;

const CHAPTER_NAME_RE =
  /^(?:prologue|epilogue|chapter\s+(?:[ivxlcdm]+|\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty(?:[\s-]\w+)?)(?:\s*[:.\-—–]\s*.+)?|chapter\b)$/i;

const SCENE_BREAK_RE =
  /^(?:\*\s*\*\s*\*+|\*{3,}|#\s*#*\s*#|#|~+|~\s*~\s*~|-\s*-\s*-|—\s*—\s*—|•\s*•\s*•|[*❖✦✧§♦◆●◦·]{1,5}(?:\s+[*❖✦✧§♦◆●◦·]){0,4})$/;

const PAGE_NUMBER_RE =
  /^(?:page\s+\d+\s+of\s+\d+|page\s+\d+|p\.?\s*\d+|-\s*\d+\s*-|—\s*\d+\s*—|\[\s*\d+\s*\]|\d{1,4})$/i;

const DRAFT_NOTE_RE =
  /^(?:(?:draft|revision|version|v\.?)\s*\d+(?:\.\d+)?(?:\s*[,—–\-·|]\s*.*)?|(?:approx\.?|about|~)?\s*\d[\d,]*\s+words(?:\s*[,—–\-·|].*)?|word\s+count\s*[:\-]\s*[\d,]+.*)$/i;

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]\d{3}[\s.-]\d{4}\b/;
const STREET_RE =
  /^\d{1,6}\s+[A-Z0-9][A-Za-z0-9.'\-\s]{2,40}\b(?:st\.?|street|ave\.?|avenue|rd\.?|road|ln\.?|lane|dr\.?|drive|blvd\.?|boulevard|ct\.?|court|way|pl\.?|place|terrace|apt\.?|suite|unit)\b/i;
const CITY_ZIP_RE =
  /^[A-Z][a-zA-Z.'\-\s]{1,30},\s*(?:[A-Z]{2}|[A-Z][a-zA-Z\s]{2,20})\s+\d{4,6}(?:-\d{4})?$|^[A-Z][a-zA-Z.'\-\s]{1,30},\s*[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/;
const CONTACT_LABEL_RE =
  /^(?:email|e-mail|phone|tel|telephone|mobile|cell|address|agent|represented\s+by|contact)\s*:/i;

function classifyHeading(title: string): {
  category: SectionCategory;
  semanticRole: SemanticPageRole;
} {
  const clean = title.trim();
  for (const [re, role] of FRONT_MATTER_MAP) {
    if (re.test(clean)) return { category: 'frontmatter', semanticRole: role };
  }
  for (const [re, role] of BACK_MATTER_MAP) {
    if (re.test(clean)) return { category: 'backmatter', semanticRole: role };
  }
  if (UNCATEGORIZED_PAGES_RE.test(clean)) {
    return { category: 'uncategorized', semanticRole: 'uncategorized' };
  }
  if (PART_RE.test(clean)) {
    return { category: 'part', semanticRole: 'part' };
  }
  if (/^prologue$/i.test(clean)) {
    return { category: 'body', semanticRole: 'prologue' };
  }
  if (/^epilogue$/i.test(clean)) {
    return { category: 'body', semanticRole: 'epilogue' };
  }
  return { category: 'body', semanticRole: 'chapter' };
}

function isKnownPageNameHeading(line: string): boolean {
  const t = line.trim();
  if (!t || t.length > 90) return false;
  for (const [re] of FRONT_MATTER_MAP) if (re.test(t)) return true;
  for (const [re] of BACK_MATTER_MAP) if (re.test(t)) return true;
  if (UNCATEGORIZED_PAGES_RE.test(t)) return true;
  if (PART_RE.test(t)) return true;
  if (CHAPTER_NAME_RE.test(t)) return true;
  return false;
}

function stripMarkdownForWordCheck(text: string, isMd: boolean): string[] {
  let t = text;
  if (isMd) {
    t = t.replace(/^#{1,6}\s+/gm, '');
    t = t.replace(/^\*\*\*$/gm, '');
  }
  // Emphasis marks on either side (matching check.py)
  t = t.replace(/\*{1,3}(?=\S)|(?<=\S)\*{1,3}/g, '');
  // Footnote markers on either side (matching check.py)
  t = t.replace(/\[\^[^\]]+\]:?/g, '');
  return t.match(/\S+/g) || [];
}

function normalizeForMatch(s: string): string {
  return s
    .replace(/\*{1,3}/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function countWordsRaw(line: string): number {
  const stripped = line
    .replace(/\*{1,3}(?=\S)|(?<=\S)\*{1,3}/g, '')
    .replace(/\[\^[^\]]+\]:?/g, '');
  return (stripped.match(/\S+/g) || []).length;
}

/**
 * Check if a line in a typed Table of Contents looks like a TOC entry (dotted leaders or trailing page number).
 */
function parseTocEntry(line: string): string | null {
  const t = line.trim();
  if (!t || t.length > 120) return null;
  // Pattern 1: "Chapter One ...... 12" or "Preface . . . iv"
  const dotted = /^(.+?)\s*(?:\.{2,}|(?:\.\s+){2,}|…+)\s*(?:[ivxlcdm]+|\d+)\s*$/i.exec(t);
  if (dotted && dotted[1].trim().length >= 2) {
    return dotted[1].trim();
  }
  // Pattern 2: "Chapter One    12" or "Chapter One\t12"
  const spaced = /^(.+?)(?:\t+|\s{2,})(?:[ivxlcdm]+|\d+)\s*$/i.exec(t);
  if (spaced && spaced[1].trim().length >= 2) {
    return spaced[1].trim();
  }
  return null;
}

/**
 * Analyze and structurally clean a writer's manuscript according to the Beuk specification
 * without changing, rewording, or inventing a single word of the book.
 */
export function cleanAndStructureManuscript(
  doc: ExtractedDocument,
  fallbackMeta?: { title?: string; author?: string },
): StructuredManuscript {
  const rawParagraphs = doc.paragraphs.map((p) => ({ ...p }));

  // Build vocabulary of intact words across the entire book for safe hyphen-split joining
  const intactWords = new Set<string>();
  for (const p of rawParagraphs) {
    const tokens = p.text.toLowerCase().match(/[a-z']{3,}/g) || [];
    for (const tok of tokens) intactWords.add(tok);
  }

  // Tracking removed non-book artifacts
  const removedCounts = {
    page_numbers: { count: 0, words: 0, first: '' },
    running_headers_footers: { count: 0, words: 0, first: '' },
    table_of_contents: { count: 0, words: 0, first: '' },
    draft_notes: { count: 0, words: 0, first: '' },
    contact_lines: { count: 0, words: 0 },
  };
  const recordRemoved = (
    kind: keyof typeof removedCounts,
    line: string,
  ) => {
    const entry = removedCounts[kind];
    entry.count += 1;
    entry.words += countWordsRaw(line);
    if ('first' in entry && !entry.first) {
      entry.first = line.trim().slice(0, 90);
    }
  };

  // Pass 1: Detect repeated running headers/footers (short exact lines appearing repeatedly
  // near page breaks or page numbers throughout the manuscript).
  const lineFreq = new Map<string, number>();
  const lineNearPageMarker = new Map<string, number>();
  for (let i = 0; i < rawParagraphs.length; i++) {
    const t = rawParagraphs[i].text.trim();
    if (!t || t.length > 72 || SCENE_BREAK_RE.test(t) || PAGE_NUMBER_RE.test(t)) continue;
    // Never treat dialogue or chapter words as running headers
    if (/[“”"]/.test(t) || isKnownPageNameHeading(t)) continue;
    lineFreq.set(t, (lineFreq.get(t) || 0) + 1);
    const prev = rawParagraphs[i - 1];
    const next = rawParagraphs[i + 1];
    const next2 = rawParagraphs[i + 2];
    const nearBreak = Boolean(rawParagraphs[i].pageBreakBefore || next?.pageBreakBefore);
    const nearPageNum = Boolean(
      (prev && PAGE_NUMBER_RE.test(prev.text.trim())) ||
        (next && PAGE_NUMBER_RE.test(next.text.trim())) ||
        (next2 && PAGE_NUMBER_RE.test(next2.text.trim())),
    );
    if (nearBreak || nearPageNum) {
      lineNearPageMarker.set(t, (lineNearPageMarker.get(t) || 0) + 1);
    }
  }
  const runningHeaderSet = new Set<string>();
  for (const [text, freq] of lineFreq.entries()) {
    const nearMark = lineNearPageMarker.get(text) || 0;
    const wc = countWordsRaw(text);
    // Repeated at least 3 times with page-break/page-number context, or >= 5 times total
    if (wc <= 10 && !/[.!?]$/.test(text) && ((freq >= 3 && nearMark >= 1) || freq >= 5)) {
      runningHeaderSet.add(text);
    }
  }

  // Pass 2: Detect and extract a typed Table of Contents block (if present),
  // collecting its listed titles before stripping the TOC lines.
  const tocTitles: string[] = [];
  const tocIndices = new Set<number>();
  for (let i = 0; i < rawParagraphs.length; i++) {
    const t = rawParagraphs[i].text.trim();
    if (/^(?:table\s+of\s+contents|contents)$/i.test(t)) {
      // Look ahead for at least 2 TOC-like entries (with page numbers / dots) within next 60 lines
      const candidateIdx: number[] = [i];
      const candidateTitles: string[] = [];
      let blanks = 0;
      let nonTocStreak = 0;
      for (let j = i + 1; j < rawParagraphs.length && j < i + 120; j++) {
        const lt = rawParagraphs[j].text.trim();
        if (!lt) {
          blanks++;
          if (blanks > 2 && candidateTitles.length >= 2) break;
          continue;
        }
        blanks = 0;
        const parsed = parseTocEntry(lt);
        if (parsed) {
          candidateIdx.push(j);
          candidateTitles.push(parsed);
          nonTocStreak = 0;
        } else if (PAGE_NUMBER_RE.test(lt)) {
          candidateIdx.push(j);
        } else {
          nonTocStreak++;
          if (nonTocStreak >= 2 || rawParagraphs[j].pageBreakBefore) break;
        }
      }
      if (candidateTitles.length >= 2) {
        candidateIdx.forEach((idx) => tocIndices.add(idx));
        candidateTitles.forEach((title) => tocTitles.push(title));
        break;
      }
    }
  }

  // Pass 3: Strip non-book artifacts (submission contact block near top, TOC, page numbers,
  // running headers/footers, draft/word-count notes) while preserving pageBreakBefore flags!
  const keptLines: SourceParagraph[] = [];
  let pendingPageBreak = false;
  let seenSubstantialProse = false;

  for (let i = 0; i < rawParagraphs.length; i++) {
    const item = rawParagraphs[i];
    const trimmed = item.text.trim();
    if (item.pageBreakBefore) pendingPageBreak = true;

    if (!trimmed) {
      keptLines.push({ text: '', pageBreakBefore: false, styleHint: 'normal' });
      continue;
    }

    if (tocIndices.has(i)) {
      recordRemoved('table_of_contents', trimmed);
      continue;
    }

    // Running header / footer (keep first occurrence if it's the very first title line on page 1)
    if (runningHeaderSet.has(trimmed) && i > 4) {
      recordRemoved('running_headers_footers', trimmed);
      continue;
    }

    // Page numbers ("Page 3 of 200", "42", "- 42 -") — don't strip standalone chapter numbers if styled as heading
    if (!item.headingLevel && PAGE_NUMBER_RE.test(trimmed)) {
      // Guard against stripping a short year like "1984" if styled or immediately followed by prose?
      // Lone 4-digit years 1800-2099 at top of section could be a date/chapter; keep years >= 1700 unless prefixed with Page/p./dashes
      const isPlainFourDigitYear = /^(?:1[789]\d{2}|20\d{2})$/.test(trimmed);
      if (!isPlainFourDigitYear) {
        recordRemoved('page_numbers', trimmed);
        continue;
      }
    }

    // Draft / word count notes (only outside dialogue/long prose)
    if (!item.headingLevel && trimmed.length <= 70 && DRAFT_NOTE_RE.test(trimmed)) {
      recordRemoved('draft_notes', trimmed);
      continue;
    }

    // Submission contact block near top of manuscript (before substantial prose begins)
    if (!seenSubstantialProse && i < 28 && !item.headingLevel) {
      if (
        EMAIL_RE.test(trimmed) ||
        PHONE_RE.test(trimmed) ||
        STREET_RE.test(trimmed) ||
        CITY_ZIP_RE.test(trimmed) ||
        CONTACT_LABEL_RE.test(trimmed)
      ) {
        recordRemoved('contact_lines', trimmed);
        continue;
      }
    }

    if (countWordsRaw(trimmed) >= 18) {
      seenSubstantialProse = true;
    }

    keptLines.push({
      ...item,
      text: item.text,
      pageBreakBefore: pendingPageBreak,
    });
    pendingPageBreak = false;
  }

  // Pass 4: Join broken lines inside paragraphs (PDF/email line wraps) & safely heal line-end hyphens.
  // Only join consecutive non-blank plain lines when neither is a heading, scene break, page break,
  // title-page line, or explicit Markdown bullet/footnote.
  const tocNormSet = new Set(tocTitles.map(normalizeForMatch));
  const uncertainHyphens: string[] = [];
  let hyphenMerges = 0;

  // Determine whether the document contains hard-wrapped prose lines
  let consecutiveProsePairs = 0;
  for (let i = 0; i < keptLines.length - 1; i++) {
    const a = keptLines[i].text.trim();
    const b = keptLines[i + 1].text.trim();
    if (
      a.length >= 34 &&
      b.length >= 10 &&
      !keptLines[i].headingLevel &&
      !keptLines[i + 1].headingLevel &&
      !keptLines[i + 1].pageBreakBefore &&
      !/[.!?:…"'”’]$/.test(a) &&
      (/^[a-z0-9(*“"']/.test(b) || /[A-Za-z]{2,}-$/.test(a))
    ) {
      consecutiveProsePairs++;
    }
  }
  const hasHardWraps = consecutiveProsePairs >= 1;

  const isStructuralBoundary = (p: SourceParagraph): boolean => {
    const t = p.text.trim();
    if (!t) return true;
    if (p.headingLevel) return true;
    if (p.styleHint && p.styleHint !== 'normal') return true;
    if (p.pageBreakBefore) return true;
    if (SCENE_BREAK_RE.test(t)) return true;
    if (isKnownPageNameHeading(t)) return true;
    if (tocNormSet.has(normalizeForMatch(t))) return true;
    return false;
  };

  const mergedParagraphs: SourceParagraph[] = [];
  for (let i = 0; i < keptLines.length; i++) {
    const cur = keptLines[i];
    const curTrim = cur.text.trim();
    if (!curTrim) continue;

    if (
      mergedParagraphs.length > 0 &&
      !isStructuralBoundary(cur) &&
      keptLines[i - 1] &&
      keptLines[i - 1].text.trim() !== ''
    ) {
      const prev = mergedParagraphs[mergedParagraphs.length - 1];
      const prevTrim = prev.text.trim();
      const prevNotBoundary = !isStructuralBoundary(prev);

      // 1. Always heal explicit line-end hyphen splits ("candle-" + "light")
      const hyphenEnd = /([A-Za-z]{2,})-$/.exec(prevTrim);
      const nextWordMatch = /^([A-Za-z]{2,})/.exec(curTrim);
      if (prevNotBoundary && hyphenEnd && nextWordMatch) {
        const joinedWord = (hyphenEnd[1] + nextWordMatch[1]).toLowerCase();
        if (intactWords.has(joinedWord)) {
          prev.text = prevTrim.slice(0, -1) + curTrim;
          hyphenMerges += 1;
          continue;
        } else {
          const pair = `${hyphenEnd[1]}-${nextWordMatch[1]}`;
          if (!uncertainHyphens.includes(pair)) uncertainHyphens.push(pair);
          prev.text = `${prevTrim}${curTrim}`;
          hyphenMerges += 1; // joined across whitespace so word count reduces by 1
          continue;
        }
      }

      // 2. Join hard-wrapped prose lines mid-sentence
      const prevIsLongish = prevTrim.length >= 34 && prevNotBoundary;
      const prevLooksUnfinished = !/[.!?:…"'”’]$/.test(prevTrim);
      const curStartsLower = /^[a-z0-9(]/.test(curTrim);

      if (hasHardWraps && prevIsLongish && prevLooksUnfinished && curStartsLower) {
        prev.text = `${prevTrim} ${curTrim}`;
        continue;
      }
    }

    mergedParagraphs.push({ ...cur, text: curTrim });
  }

  // Pass 5: 4-tier heading classification (style -> contents -> new-page -> page-name)
  const foundTocNorms = new Set<string>();
  const annotated: Array<{
    p: SourceParagraph;
    isHeading: boolean;
    level: 1 | 2;
    foundBy?: HeadingMethod;
    isSceneBreak: boolean;
  }> = mergedParagraphs.map((p) => ({
    p,
    isHeading: false,
    level: 1,
    isSceneBreak: false,
  }));

  for (let i = 0; i < annotated.length; i++) {
    const item = annotated[i];
    const t = item.p.text;

    if (!item.p.headingLevel && SCENE_BREAK_RE.test(t)) {
      item.isSceneBreak = true;
      continue;
    }

    // Tier 1: Source heading style (DOCX Heading1/2 or Markdown #/##)
    if (item.p.headingLevel) {
      item.isHeading = true;
      item.level = item.p.headingLevel;
      item.foundBy = 'style';
      if (tocNormSet.has(normalizeForMatch(t))) {
        foundTocNorms.add(normalizeForMatch(t));
      }
      continue;
    }

    // Tier 2: Listed in typed Table of Contents
    const norm = normalizeForMatch(t);
    if (tocNormSet.has(norm) && t.length <= 100) {
      item.isHeading = true;
      item.level = 1;
      item.foundBy = 'contents';
      foundTocNorms.add(norm);
      continue;
    }

    // Tier 4 check before Tier 3 so named pages get accurate 'page-name' attribution when not preceded by break
    const knownPageName = isKnownPageNameHeading(t);
    if (knownPageName && item.p.styleHint === 'normal') {
      item.isHeading = true;
      item.level = 1;
      item.foundBy = 'page-name';
      continue;
    }

    // Tier 3: Short standalone line starting a new page, no closing full stop, followed by prose
    const nextItem = annotated[i + 1];
    const nextIsProse =
      nextItem &&
      !SCENE_BREAK_RE.test(nextItem.p.text) &&
      countWordsRaw(nextItem.p.text) >= 6;
    if (
      item.p.pageBreakBefore &&
      i > 0 &&
      t.length >= 2 &&
      t.length <= 75 &&
      countWordsRaw(t) <= 12 &&
      !/[.!?…]$/.test(t) &&
      !/^[“"']/.test(t) &&
      nextIsProse
    ) {
      item.isHeading = true;
      item.level = 1;
      item.foundBy = 'new-page';
      continue;
    }
  }

  // Pass 6: Separate Title Page (plain lines before the first `#` heading) + unheaded dedication
  const firstHeadingIdx = annotated.findIndex((a) => a.isHeading && a.level === 1);
  const titlePage: TitlePageInfo = {
    title: '',
    subtitle: '',
    byLine: '',
    author: '',
    dedication: '',
    rawLines: [],
  };

  let bodyStartIdx = 0;

  if (firstHeadingIdx > 0) {
    // Everything before the first # heading is inspected as title page + optional unheaded dedication,
    // UNLESS it contains long body prose (meaning the manuscript opened directly into prose without a heading).
    const preSlice = annotated.slice(0, firstHeadingIdx);
    const totalPreWords = preSlice.reduce((s, x) => s + countWordsRaw(x.p.text), 0);
    const maxLineWords = Math.max(...preSlice.map((x) => countWordsRaw(x.p.text)), 0);

    if (preSlice.length <= 8 && totalPreWords <= 95 && maxLineWords <= 45) {
      bodyStartIdx = firstHeadingIdx;
      const preLines = preSlice.filter((x) => !x.isSceneBreak).map((x) => x.p.text);
      titlePage.rawLines = preLines;

      let remaining = [...preLines];
      // Extract By-line
      const byIdx = remaining.findIndex((l) => /^by\s+.+$/i.test(l));
      if (byIdx >= 0) {
        titlePage.byLine = remaining[byIdx];
        titlePage.author = remaining[byIdx].replace(/^by\s+/i, '').trim();
        if (byIdx >= 1) titlePage.title = remaining[0];
        if (byIdx >= 2) titlePage.subtitle = remaining.slice(1, byIdx).join(' — ');
        const afterBy = remaining.slice(byIdx + 1);
        if (afterBy.length > 0) {
          titlePage.dedication = afterBy.join('\n\n');
        }
        remaining = [];
      } else if (remaining.length > 0) {
        // Use explicit DOCX styleHint if present, otherwise first short line is title
        const styledTitle = preSlice.find((x) => x.p.styleHint === 'title');
        const styledSub = preSlice.find((x) => x.p.styleHint === 'subtitle');
        titlePage.title = styledTitle ? styledTitle.p.text : remaining[0];
        if (styledSub) {
          titlePage.subtitle = styledSub.p.text;
        }
        const rest = remaining.filter((l) => l !== titlePage.title && l !== titlePage.subtitle);
        if (rest.length === 1 && countWordsRaw(rest[0]) <= 35 && /^for\s+/i.test(rest[0])) {
          titlePage.dedication = rest[0];
        } else if (rest.length === 1 && !titlePage.subtitle && countWordsRaw(rest[0]) <= 12) {
          titlePage.subtitle = rest[0];
        } else if (rest.length >= 1) {
          titlePage.dedication = rest.join('\n\n');
        }
      }
    }
  } else if (firstHeadingIdx === -1 && annotated.length > 0) {
    // Manuscript has no # headings at all — check if lines 0..2 are clearly a title + By line
    const l0 = annotated[0]?.p.text || '';
    const l1 = annotated[1]?.p.text || '';
    const l2 = annotated[2]?.p.text || '';
    if (l0 && countWordsRaw(l0) <= 12 && !/[.!?]$/.test(l0) && /^by\s+.+$/i.test(l1)) {
      titlePage.title = l0;
      titlePage.byLine = l1;
      titlePage.author = l1.replace(/^by\s+/i, '').trim();
      titlePage.rawLines = [l0, l1];
      bodyStartIdx = 2;
      if (l2 && /^for\s+/i.test(l2) && countWordsRaw(l2) <= 30) {
        titlePage.dedication = l2;
        titlePage.rawLines.push(l2);
        bodyStartIdx = 3;
      }
    }
  }

  // Pass 7: Assemble sections strictly in the manuscript's original order
  const sections: ManuscriptSection[] = [];
  const headingsFound: ManuscriptReport['headingsFound'] = [];
  const uncategorizedPages: string[] = [];
  const ambiguousLines: string[] = [];
  let current: ManuscriptSection | null = null;

  const ensureSection = () => {
    if (!current) {
      current = {
        id: `sec-${String(sections.length + 1).padStart(2, '0')}`,
        title: '',
        level: 1,
        foundBy: 'implicit-body',
        category: 'body',
        semanticRole: 'chapter',
        blocks: [],
        footnotes: [],
      };
      sections.push(current);
    }
    return current;
  };

  for (let i = bodyStartIdx; i < annotated.length; i++) {
    const item = annotated[i];

    if (item.isHeading && item.level === 1) {
      const cls = classifyHeading(item.p.text);
      const foundBy = item.foundBy || 'page-name';
      headingsFound.push({
        title: item.p.text,
        level: 1,
        foundBy,
        category: cls.category,
        semanticRole: cls.semanticRole,
      });
      if (cls.category === 'uncategorized') {
        uncategorizedPages.push(item.p.text);
      }
      current = {
        id: `sec-${String(sections.length + 1).padStart(2, '0')}`,
        title: item.p.text,
        level: 1,
        foundBy,
        category: cls.category,
        semanticRole: cls.semanticRole,
        blocks: [],
        footnotes: [],
      };
      sections.push(current);
      continue;
    }

    if (item.isHeading && item.level === 2) {
      const sec = ensureSection();
      headingsFound.push({
        title: item.p.text,
        level: 2,
        foundBy: item.foundBy || 'style',
        category: sec.category,
        semanticRole: sec.semanticRole,
      });
      sec.blocks.push({ type: 'subheading', text: item.p.text });
      continue;
    }

    if (item.isSceneBreak) {
      const sec = ensureSection();
      sec.blocks.push({ type: 'scene-break', text: '***' });
      continue;
    }

    // Flag suspicious short lines in all-caps or bracketed editor notes as ambiguous (kept intact!)
    const txt = item.p.text;
    if (/^\[(?:note|todo|fix|editor|tbd)[^\]]*\]$/i.test(txt)) {
      ambiguousLines.push(txt.slice(0, 90));
    }

    const sec = ensureSection();
    sec.blocks.push({ type: 'paragraph', text: txt });
  }

  // Attach referenced footnotes to the end of their chapter
  const placedFnIds = new Set<string>();
  for (const sec of sections) {
    const refs = new Set<string>();
    const scan = (s: string) => {
      const m = s.matchAll(/\[\^([^\]]+)\]/g);
      for (const hit of m) refs.add(hit[1]);
    };
    scan(sec.title);
    sec.blocks.forEach((b) => scan(b.text));
    for (const fid of refs) {
      if (doc.footnotes[fid]) {
        sec.footnotes.push({ id: fid, text: doc.footnotes[fid] });
        placedFnIds.add(fid);
      }
    }
  }
  // Any unreferenced footnotes still extracted are preserved on the last section so zero words are lost
  const strayFns = Object.entries(doc.footnotes).filter(([id]) => !placedFnIds.has(id));
  if (strayFns.length > 0 && sections.length > 0) {
    const lastSec = sections[sections.length - 1];
    for (const [id, text] of strayFns) {
      lastSec.footnotes.push({ id, text });
    }
  }

  // Unfound TOC titles (never invented or placed — reported cleanly)
  const unfoundTocTitles = tocTitles.filter((t) => !foundTocNorms.has(normalizeForMatch(t)));

  // Build Beuk-ready clean Markdown
  const mdParts: string[] = [];
  if (titlePage.rawLines.length > 0) {
    const headLines: string[] = [];
    if (titlePage.title) headLines.push(titlePage.title);
    if (titlePage.subtitle) headLines.push(titlePage.subtitle);
    if (titlePage.byLine) headLines.push(titlePage.byLine);
    if (headLines.length > 0) mdParts.push(headLines.join('\n'));
    if (titlePage.dedication) mdParts.push(titlePage.dedication);
  }

  for (const sec of sections) {
    if (sec.title) {
      mdParts.push(`# ${sec.title}`);
    }
    for (const blk of sec.blocks) {
      if (blk.type === 'subheading') mdParts.push(`## ${blk.text}`);
      else if (blk.type === 'scene-break') mdParts.push('***');
      else mdParts.push(blk.text);
    }
    if (sec.footnotes.length > 0) {
      mdParts.push(sec.footnotes.map((fn) => `[^${fn.id}]: ${fn.text}`).join('\n'));
    }
  }

  const cleanMarkdown = mdParts.join('\n\n').trim() + '\n';

  // Exact Word-Integrity Verification (matching check.py)
  const origWordsArr = stripMarkdownForWordCheck(doc.rawPlainText, doc.sourceFormat === 'md');
  const outWordsArr = stripMarkdownForWordCheck(cleanMarkdown, true);
  const removedWordsTotal =
    removedCounts.page_numbers.words +
    removedCounts.running_headers_footers.words +
    removedCounts.table_of_contents.words +
    removedCounts.draft_notes.words +
    removedCounts.contact_lines.words;

  const actualDiff = origWordsArr.length - outWordsArr.length;
  const explainedDiff = removedWordsTotal + hyphenMerges;
  // Also account for scene-break ornament tokens that became *** (stripped by md word check)
  let sceneBreakTokensRemoved = 0;
  for (const a of annotated) {
    if (a.isSceneBreak) {
      sceneBreakTokensRemoved += countWordsRaw(a.p.text);
    }
  }
  const unexplainedDelta = Math.abs(actualDiff - (explainedDiff + sceneBreakTokensRemoved));
  const verified = unexplainedDelta <= 2;

  const removed: RemovedKindSummary[] = [];
  if (removedCounts.page_numbers.count > 0) {
    removed.push({
      kind: 'page_numbers',
      label: 'Page numbers',
      count: removedCounts.page_numbers.count,
      firstExample: removedCounts.page_numbers.first,
    });
  }
  if (removedCounts.running_headers_footers.count > 0) {
    removed.push({
      kind: 'running_headers_footers',
      label: 'Running headers & footers',
      count: removedCounts.running_headers_footers.count,
      firstExample: removedCounts.running_headers_footers.first,
    });
  }
  if (removedCounts.table_of_contents.count > 0) {
    removed.push({
      kind: 'table_of_contents',
      label: 'Typed table of contents lines',
      count: removedCounts.table_of_contents.count,
      firstExample: removedCounts.table_of_contents.first,
    });
  }
  if (removedCounts.draft_notes.count > 0) {
    removed.push({
      kind: 'draft_notes',
      label: 'Draft / word-count notes',
      count: removedCounts.draft_notes.count,
      firstExample: removedCounts.draft_notes.first,
    });
  }
  if (removedCounts.contact_lines.count > 0) {
    removed.push({
      kind: 'contact_lines',
      label: 'Private submission contact lines (redacted)',
      count: removedCounts.contact_lines.count,
    });
  }

  // Fill fallback metadata ONLY for UI display / EPUB package metadata if manuscript had none
  const effectiveTitlePage: TitlePageInfo = {
    ...titlePage,
    title: titlePage.title || fallbackMeta?.title || '',
    author: titlePage.author || fallbackMeta?.author || '',
  };

  const wordCheck: WordIntegrityCheck = {
    originalWords: origWordsArr.length,
    outputWords: outWordsArr.length,
    removedWords: removedWordsTotal,
    hyphenMerges,
    difference: actualDiff,
    unexplainedDelta,
    verified,
    summary: verified
      ? actualDiff === 0
        ? `All ${outWordsArr.length.toLocaleString()} words preserved verbatim.`
        : `${outWordsArr.length.toLocaleString()} words kept verbatim (${actualDiff.toLocaleString()} non-book/ornament tokens cleanly removed).`
      : `Word count differs by ${unexplainedDelta} unexplained token(s) — review the report before publishing.`,
  };

  return {
    titlePage: effectiveTitlePage,
    sections,
    cleanMarkdown,
    report: {
      titlePage,
      headingsFound,
      removed,
      leftForWriter: {
        unfoundTocTitles,
        uncertainHyphens,
        uncategorizedPages,
        ambiguousLines,
      },
      wordCheck,
    },
  };
}
