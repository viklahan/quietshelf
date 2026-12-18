/* Quiet Shelf — Offline, manuscript-grounded mock intelligence for Blurb,
   Promote, Story Map (Scan, Map, Imagine), and Scout. Every output reads
   actual names, phrases, and beats from the writer's own text without any
   live AI API keys or external network requirements. */

export type BlurbTone = 'literary' | 'punchy' | 'warm' | 'mysterious';
export type BlurbLength = 'short' | 'medium' | 'full';
export type ImagineMode = 'seed' | 'full' | 'prompts';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'have', 'were', 'they',
  'their', 'there', 'what', 'when', 'where', 'which', 'while', 'about', 'after',
  'before', 'into', 'over', 'under', 'through', 'between', 'would', 'could',
  'should', 'never', 'always', 'still', 'just', 'like', 'been', 'being', 'more',
  'most', 'some', 'such', 'only', 'then', 'than', 'them', 'these', 'those',
  'your', 'ours', 'hers', 'himself', 'herself', 'itself', 'very', 'much', 'even',
  'back', 'down', 'away', 'around', 'again', 'once', 'every', 'each', 'many',
  'said', 'asked', 'told', 'looked', 'turned', 'walked', 'stood', 'knew', 'felt',
  'thought', 'made', 'came', 'went', 'took', 'gave', 'left', 'kept', 'found',
  'because', 'though', 'without', 'against', 'until', 'across', 'behind', 'inside',
  'outside', 'nothing', 'something', 'everything', 'someone', 'anyone', 'everyone',
]);

const NAME_STOP = new Set([
  'The', 'This', 'That', 'They', 'Then', 'There', 'When', 'What', 'Where', 'Which',
  'While', 'With', 'Without', 'After', 'Before', 'Inside', 'Outside', 'Under', 'Over',
  'Into', 'From', 'About', 'Because', 'Though', 'Although', 'However', 'Meanwhile',
  'Suddenly', 'Finally', 'Perhaps', 'Maybe', 'Never', 'Always', 'Still', 'Even',
  'Every', 'Each', 'Some', 'Many', 'Most', 'Both', 'Neither', 'Either', 'Another',
  'Other', 'First', 'Second', 'Third', 'Last', 'Next', 'Chapter', 'Part', 'Prologue',
  'Epilogue', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
  'Sunday', 'January', 'February', 'March', 'April', 'June', 'July', 'August',
  'September', 'October', 'November', 'December', 'Morning', 'Evening', 'Night',
  'Winter', 'Summer', 'Spring', 'Autumn', 'Here', 'Now', 'Today', 'Tomorrow',
  'Yesterday', 'Once', 'Upon', 'Just', 'Only', 'Very', 'Well', 'Yes', 'No', 'Not',
  'She', 'Her', 'Hers', 'His', 'Him', 'You', 'Your', 'Our', 'But', 'And', 'For',
  'Yet', 'Nor', 'Still', 'Soon', 'Later', 'Above', 'Below', 'Across', 'Along',
  'Around', 'Behind', 'Beside', 'Between', 'Beyond', 'During', 'Through', 'Toward',
  'Towards', 'Until', 'Within', 'Someone', 'Something', 'Nothing', 'Everything',
  'Nobody', 'Everybody', 'Anyone', 'Everyone',
]);

function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12);
}

function extractTopKeywords(text: string, limit = 8): string[] {
  const counts = new Map<string, number>();
  const words = text.toLowerCase().match(/[a-z]{4,}/g) || [];
  for (const w of words) {
    if (STOP_WORDS.has(w)) continue;
    counts.set(w, (counts.get(w) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([w]) => w);
}

function extractCandidateNames(text: string): Array<{ name: string; count: number }> {
  // Count proper-noun tokens, preferring mid-sentence occurrences so sentence-initial words don't dominate
  const counts = new Map<string, number>();
  const sentences = splitSentences(text);

  for (const sent of sentences) {
    // Capture multi-word or single capitalized names
    const matches = sent.matchAll(/\b([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)\b/g);
    let idx = 0;
    for (const m of matches) {
      const raw = m[1].trim();
      const first = raw.split(/\s+/)[0];
      const isStart = m.index === 0 && idx === 0;
      idx += 1;
      if (NAME_STOP.has(raw) || NAME_STOP.has(first)) continue;
      // Weight mid-sentence appearances higher
      const weight = isStart ? 1 : 3;
      counts.set(raw, (counts.get(raw) || 0) + weight);
    }
  }

  // Merge single first names into full names if full name exists
  const entries = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  const merged = new Map<string, number>();
  for (const [name, score] of entries) {
    if (score < 2 && entries.length > 4) continue;
    const existingFull = Array.from(merged.keys()).find(
      (k) => k.includes(' ') && k.split(' ')[0] === name,
    );
    if (existingFull) {
      merged.set(existingFull, (merged.get(existingFull) || 0) + score);
    } else {
      merged.set(name, (merged.get(name) || 0) + score);
    }
  }

  return Array.from(merged.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);
}

function detectMoodFromText(text: string): string {
  const lower = text.toLowerCase();
  if (/(storm|blood|shadow|fear|danger|scream|weapon|panic|trap|betray|anger|darkness|threat|knife|gun)/.test(lower)) {
    return 'tense';
  }
  if (/(grief|loss|funeral|empty|tears|silence|goodbye|grave|cold|winter|rain|alone|mourn)/.test(lower)) {
    return 'somber';
  }
  if (/(warm|laugh|home|kettle|sunlight|morning|smile|gentle|hearth|garden|hope|tender|kind)/.test(lower)) {
    return 'warm';
  }
  if (/(secret|whisper|locked|letter|stranger|disappear|fog|midnight|clue|window|door)/.test(lower)) {
    return 'mysterious';
  }
  if (/(memory|remember|years|ago|quiet|still|window|harbor|harbour|sea|watch|letter)/.test(lower)) {
    return 'reflective';
  }
  return 'contemplative';
}

/* ── Story Map grounding helper ───────────────────────────────────────── */

export interface StoryMapCharacter {
  id: string;
  name: string;
  role: string;
  importance: number;
  personality: string;
  arc: string;
  texture?: {
    appearance?: string;
    clothing?: string;
    habits?: string;
    routines?: string;
    notable_objects?: string;
    associated_places?: string;
  };
  relationships?: Array<{ with: string; type: string; note: string }>;
}

export interface StoryMapPayload {
  story_detected: boolean;
  confidence: 'high' | 'medium' | 'low';
  note: string;
  fabricated: boolean;
  characters: StoryMapCharacter[];
}

export function extractCastNames(storyMap?: StoryMapPayload | null): string[] {
  if (!storyMap || !Array.isArray(storyMap.characters)) return [];
  return storyMap.characters
    .map((c) => (c && typeof c.name === 'string' ? c.name.trim() : ''))
    .filter(Boolean);
}

/* ── 1. Blurb Offline Generator ───────────────────────────────────────── */

export function generateOfflineBlurb(params: {
  manuscript: string;
  tone: BlurbTone;
  length: BlurbLength;
  storyMap?: StoryMapPayload | null;
}) {
  const { manuscript, tone, length, storyMap } = params;
  const sentences = splitSentences(manuscript);
  const topWords = extractTopKeywords(manuscript, 10);
  const groundedNames = extractCastNames(storyMap);
  const detectedNames = extractCandidateNames(manuscript).map((c) => c.name);
  const cast = groundedNames.length ? groundedNames : detectedNames;

  const lead = cast[0] || 'a quiet observer';
  const second = cast[1] || 'someone they never expected to face again';
  const hookSentence = sentences[0] || 'Everything changes in the space between one quiet hour and the next.';
  const turnSentence =
    sentences[Math.floor(sentences.length / 2)] ||
    'What begins as an ordinary return soon uncovers a truth no one was ready to name.';
  const themePair = topWords.slice(0, 2).join(' and ') || 'memory and belonging';
  const themeList = topWords.slice(0, 5);

  const toneOpeners: Record<BlurbTone, [string, string, string]> = {
    warm: [
      `Some stories wait until the house grows quiet to ask who we really are. For ${lead}, a chapter shaped by ${themePair} becomes an unexpected invitation home.`,
      `When ${lead} crosses paths with ${second}, the small, ordinary rituals of the days ahead begin to stitch together what time had quietly unraveled.`,
      `Tender, grounded, and deeply human, this is a story about what stays with us — and the people who steady our hands when the tide turns.`,
    ],
    literary: [
      `In the hush between what is spoken and what is withheld, ${lead} stands at the edge of an old reckoning — where ${themePair} refuse to stay buried.`,
      `Rendered with luminous restraint, this work traces ${lead} through an intimate landscape of ${themePair}, asking what survives when certainty falls away.`,
      `Every detail carries weight: the unspoken debt between ${lead} and ${second}, the quiet persistence of the past, and the fragile grace of beginning again.`,
    ],
    punchy: [
      `One turning point. No clean exit. When ${lead} is pulled back into a world defined by ${themePair}, staying silent stops being an option.`,
      `${lead} thought the hardest part was over. Then ${second} stepped back into the frame — and every rule changed overnight.`,
      `Fast, sharp, and stripped of illusions: ${lead} has one chance to confront what happened before the choice is taken away for good.`,
    ],
    mysterious: [
      `Something lingered long after the door closed. When ${lead} looks closer at the traces of ${themePair}, every answer opens a darker question.`,
      `No one talks about what happened between ${lead} and ${second} — not anymore. Yet the clues are still hiding in plain sight.`,
      `Quiet on the surface, unsettling underneath: follow ${lead} into a corridor of half-remembered truths where nothing is quite what it promised to be.`,
    ],
  };

  const middleByLength: Record<BlurbLength, string> = {
    short: `Drawing directly from a world of ${themePair}, it asks what ${lead} is willing to risk to see the truth clearly.`,
    medium: `As the distance closes between ${lead} and ${second}, long-kept loyalties are tested against the quiet reality of the present.\n\n“${hookSentence.slice(0, 140)}”`,
    full: `Caught between the life already built and the unfinished business calling from the margins, ${lead} must decide what belongs on the shelf and what still demands to be lived.\n\nFrom the opening beat (“${hookSentence.slice(0, 130)}”) to the turning point (“${turnSentence.slice(0, 130)}”), every scene pulls tighter around ${themePair}.\n\nFor readers who love character-driven storytelling that lingers long after the final page.`,
  };

  const [o1, o2, o3] = toneOpeners[tone] || toneOpeners.literary;
  const mid = middleByLength[length] || middleByLength.medium;

  const variants = [
    `${o1}\n\n${mid}`,
    `${o2}\n\n${mid}`,
    `${o3}\n\n${mid}`,
  ];

  const taglines: [string, string, string] = [
    `What stays unsaid eventually asks to be heard.`,
    `${lead.charAt(0).toUpperCase() + lead.slice(1)} — caught between ${themePair}.`,
    tone === 'punchy'
      ? `One quiet decision. Everything on the line.`
      : tone === 'mysterious'
        ? `Every quiet room keeps a secret.`
        : `A story about holding on, letting go, and finding steady ground.`,
  ];

  const short_description = `${o1} Crafted for readers drawn to ${tone} storytelling centered on ${themePair}.`;
  const query_paragraph = `Complete and character-focused, this ${tone} story follows ${lead}${cast[1] ? ` alongside ${second}` : ''} through an exploration of ${themePair}. Grounded in concrete observation and emotional stakes, it balances quiet atmosphere with an undeniable narrative pull.`;

  const compsByTone: Record<BlurbTone, string[]> = {
    warm: ['A Man Called Ove — Fredrik Backman', 'The House in the Cerulean Sea — TJ Klune', 'Remarkably Bright Creatures — Shelby Van Pelt'],
    literary: ['The Remains of the Day — Kazuo Ishiguro', 'Gilead — Marilynne Robinson', 'Small Things Like These — Claire Keegan'],
    punchy: ['Dark Matter — Blake Crouch', 'The Silent Patient — Alex Michaelides', 'Gone Girl — Gillian Flynn'],
    mysterious: ['The Shadow of the Wind — Carlos Ruiz Zafón', 'Piranesi — Susanna Clarke', 'Rebecca — Daphne du Maurier'],
  };

  const keywords = Array.from(
    new Set([
      `${tone} fiction`,
      'character-driven story',
      ...themeList.map((w) => `${w} story`),
      'indie ebook',
      'book club read',
    ]),
  ).slice(0, 7);

  return {
    back_cover: variants[0],
    back_cover_variants: variants,
    taglines,
    short_description,
    keywords,
    query_paragraph,
    comps: compsByTone[tone] || compsByTone.literary,
  };
}

/* ── 2. Promote Offline Mapper & Chunked Streamer ─────────────────────── */

export const NARRATION_WPM = 150;

export function cleanTranscript(raw: string): { cleaned: string; detectedTitle: string } {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  let detectedTitle = '';
  const kept: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    // Drop pure timestamp or stage cues like [music], 00:12
    if (/^\[(?:music|pause|sfx|intro|outro).*?\]$/i.test(trimmed)) continue;
    if (/^\d{1,2}:\d{2}(?::\d{2})?$/.test(trimmed)) continue;

    // First short standalone line followed by a blank line is treated as title
    if (!detectedTitle && kept.length === 0 && trimmed.length > 0 && trimmed.length <= 75 && !/[.!?]$/.test(trimmed)) {
      const next = (lines[i + 1] || '').trim();
      if (next === '' && trimmed.split(/\s+/).length <= 12) {
        detectedTitle = trimmed.replace(/^#+\s*/, '');
        continue;
      }
    }
    kept.push(lines[i]);
  }

  return { cleaned: kept.join('\n').trim(), detectedTitle };
}

export function chunkScript(raw: string, targetWords = 260): string[] {
  const { cleaned } = cleanTranscript(raw);
  const paragraphs = cleaned
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) return [cleaned];

  const chunks: string[] = [];
  let buf: string[] = [];
  let bufWords = 0;

  for (const para of paragraphs) {
    const pw = para.split(/\s+/).length;
    if (bufWords > 0 && bufWords + pw > targetWords) {
      chunks.push(buf.join('\n\n'));
      buf = [para];
      bufWords = pw;
    } else {
      buf.push(para);
      bufWords += pw;
    }
  }
  if (buf.length > 0) chunks.push(buf.join('\n\n'));
  return chunks;
}

function mmss(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function buildVisualTermsForExcerpt(excerpt: string, mood: string, matchedCast: string[]): string[] {
  const kws = extractTopKeywords(excerpt, 6);
  const moodVisual: Record<string, string> = {
    tense: 'dramatic low light shadow',
    somber: 'rainy window quiet room',
    warm: 'warm morning sunlight window',
    mysterious: 'foggy street dusk silhouette',
    reflective: 'person looking out window dusk',
    contemplative: 'quiet desk lamplight evening',
  };

  const terms: string[] = [];
  if (matchedCast.length > 0) {
    terms.push(`person ${mood === 'warm' ? 'warm portrait soft light' : 'pensive moody portrait'}`);
  }
  if (kws.length >= 2) {
    terms.push(`${kws[0]} ${kws[1]} cinematic slow motion`);
  }
  if (kws.length >= 1) {
    terms.push(`${kws[0]} atmospheric close up`);
  }
  terms.push(moodVisual[mood] || 'quiet cinematic b-roll light');
  if (kws.length >= 3) {
    terms.push(`${kws[2]} moody editorial shot`);
  } else {
    terms.push('empty room afternoon shadows');
  }

  return Array.from(new Set(terms)).slice(0, 4);
}

export interface MappedChunkSegment {
  script_text: string;
  search_terms: string[];
  clip_duration_seconds: number;
  mood: string;
  cast: string[];
  needs_remap: boolean;
}

export function mapChunkOffline(chunk: string, storyMap?: StoryMapPayload | null): {
  video_title_suggestion: string;
  segments: MappedChunkSegment[];
} {
  const sentences = splitSentences(chunk);
  const castNames = extractCastNames(storyMap);
  const grouped: string[] = [];

  // Group into calm 22-45 word beats so every word of the script is covered
  let cur = '';
  for (const s of sentences) {
    const combined = cur ? `${cur} ${s}` : s;
    const wc = combined.split(/\s+/).length;
    if (cur && wc > 42) {
      grouped.push(cur);
      cur = s;
    } else {
      cur = combined;
    }
  }
  if (cur) grouped.push(cur);
  if (grouped.length === 0 && chunk.trim()) grouped.push(chunk.trim());

  const segments: MappedChunkSegment[] = grouped.map((excerpt) => {
    const wc = Math.max(1, excerpt.split(/\s+/).length);
    const mood = detectMoodFromText(excerpt);
    const lower = ` ${excerpt.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
    const matchedCast = castNames.filter((name) => {
      const token = name.toLowerCase().split(/\s+/)[0];
      return token.length >= 3 && lower.includes(` ${token} `);
    });
    return {
      script_text: excerpt,
      search_terms: buildVisualTermsForExcerpt(excerpt, mood, matchedCast),
      clip_duration_seconds: Math.max(3, Math.round((wc / NARRATION_WPM) * 60)),
      mood,
      cast: matchedCast,
      needs_remap: false,
    };
  });

  const firstWords = (grouped[0] || 'Your Story').split(/\s+/).slice(0, 6).join(' ').replace(/[.,;:!?]+$/, '');
  return {
    video_title_suggestion: firstWords || 'Your Video Plan',
    segments,
  };
}

export function mapFullScriptOffline(script: string, storyMap?: StoryMapPayload | null) {
  const { detectedTitle } = cleanTranscript(script);
  const chunks = chunkScript(script, 260);
  let cumulativeWords = 0;
  let segId = 0;
  const allSegments = [];
  let suggestedTitle = detectedTitle;

  for (const chunk of chunks) {
    const mapped = mapChunkOffline(chunk, storyMap);
    if (!suggestedTitle && mapped.video_title_suggestion) {
      suggestedTitle = mapped.video_title_suggestion;
    }
    for (const seg of mapped.segments) {
      const segWords = Math.max(1, seg.script_text.split(/\s+/).length);
      const startSec = Math.round((cumulativeWords / NARRATION_WPM) * 60);
      const endSec = Math.round(((cumulativeWords + segWords) / NARRATION_WPM) * 60);
      const duration = Math.max(2, endSec - startSec);
      cumulativeWords += segWords;
      segId += 1;
      allSegments.push({
        id: segId,
        script_text: seg.script_text,
        start_time: mmss(startSec),
        end_time: mmss(startSec + duration),
        search_terms: seg.search_terms,
        clip_duration_seconds: duration,
        mood: seg.mood,
        cast: seg.cast,
        needs_remap: false,
      });
    }
  }

  return {
    video_title_suggestion: suggestedTitle || 'Your Video Plan',
    estimated_runtime_seconds: Math.max(1, Math.round((cumulativeWords / NARRATION_WPM) * 60)),
    segments: allSegments,
  };
}

/* ── 3. Story Map Offline Mirror & Imagine Door ───────────────────────── */

export function scanStoryEntitiesOffline(manuscript: string) {
  const candidates = extractCandidateNames(manuscript);
  const placeMatches = Array.from(
    manuscript.matchAll(/\b(?:in|at|to|from|near)\s+([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)\b/g),
  )
    .map((m) => m[1])
    .filter((p) => !NAME_STOP.has(p));

  const places = Array.from(new Set(placeMatches)).slice(0, 6);
  const placeSet = new Set(places);
  const characters = candidates
    .map((c) => c.name)
    .filter((n) => !placeSet.has(n))
    .slice(0, 6);

  return { characters, places };
}

function extractTextureForCharacter(name: string, sentences: string[]) {
  const firstToken = name.split(/\s+/)[0];
  const mentions = sentences.filter((s) => new RegExp(`\\b${firstToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(s));
  const texture: StoryMapCharacter['texture'] = {};

  for (const s of mentions) {
    const low = s.toLowerCase();
    if (!texture.clothing && /(coat|jacket|dress|shirt|hat|boots|scarf|suit|sweater|apron|glasses)/.test(low)) {
      texture.clothing = s.slice(0, 120);
    }
    if (!texture.appearance && /(hair|eyes|tall|hands|beard|scar|pale|grey|gray|voice|smile|face)/.test(low)) {
      texture.appearance = s.slice(0, 120);
    }
    if (!texture.notable_objects && /(key|letter|watch|book|map|cup|kettle|lamp|lantern|ring|notebook|photograph|knife|bag)/.test(low)) {
      texture.notable_objects = s.slice(0, 120);
    }
    if (!texture.associated_places && /(kitchen|harbor|harbour|house|room|office|cafe|station|road|garden|shore|lighthouse|study|street)/.test(low)) {
      texture.associated_places = s.slice(0, 120);
    }
    if (!texture.habits && /(always|never|habit|kept|every morning|every night|tapped|folded|watched)/.test(low)) {
      texture.habits = s.slice(0, 120);
    }
  }

  return { mentions, texture };
}

export function mapStoryOffline(manuscript: string): StoryMapPayload {
  const sentences = splitSentences(manuscript);
  const scan = scanStoryEntitiesOffline(manuscript);
  const candidates = extractCandidateNames(manuscript).filter((c) => !scan.places.includes(c.name));

  // If no named characters appear on the page, stay honest as a mirror!
  if (candidates.length === 0) {
    return {
      story_detected: false,
      confidence: 'low',
      note: 'No named characters appeared in this passage — this looks like notes, an essay, or an early sketch. You can open the Imagine door below to build a cast from it.',
      fabricated: false,
      characters: [],
    };
  }

  const maxScore = Math.max(1, candidates[0].count);
  const chars: StoryMapCharacter[] = candidates.slice(0, 7).map((entry, idx) => {
    const id = `char_${idx + 1}`;
    const { mentions, texture } = extractTextureForCharacter(entry.name, sentences);
    const ratio = entry.count / maxScore;
    const importance = Math.max(1, Math.min(5, Math.round(ratio * 4) + 1));
    const role =
      idx === 0
        ? 'protagonist'
        : idx === 1 && candidates.length >= 2
          ? 'key figure'
          : importance >= 4
            ? 'major supporting'
            : 'supporting';

    const firstMention = mentions[0] || '';
    const lastMention = mentions.length > 1 ? mentions[mentions.length - 1] : '';

    return {
      id,
      name: entry.name,
      role,
      importance,
      personality: firstMention
        ? `Appears on the page in moments like: “${firstMention.slice(0, 140)}”`
        : `Named directly in the passage (${mentions.length} appearance${mentions.length === 1 ? '' : 's'}).`,
      arc:
        lastMention && lastMention !== firstMention
          ? `Later returns around: “${lastMention.slice(0, 130)}”`
          : '',
      texture,
      relationships: [],
    };
  });

  // Connect characters that co-occur in the same sentence or adjacent sentences
  for (let i = 0; i < chars.length; i++) {
    for (let j = i + 1; j < chars.length; j++) {
      const a = chars[i];
      const b = chars[j];
      const tokA = a.name.split(/\s+/)[0];
      const tokB = b.name.split(/\s+/)[0];
      const shared = sentences.find((s) => s.includes(tokA) && s.includes(tokB));
      if (shared || (i === 0 && j <= 2)) {
        const low = (shared || '').toLowerCase();
        let relType = 'connected';
        if (/(mother|father|sister|brother|son|daughter|husband|wife|family|uncle|aunt)/.test(low)) {
          relType = 'family';
        } else if (/(rival|argued|against|betray|enemy|angry|refused|confront)/.test(low)) {
          relType = 'tension';
        } else if (/(love|kiss|held|married|tender|heart)/.test(low)) {
          relType = 'love';
        } else if (/(friend|helped|together|trusted|ally)/.test(low)) {
          relType = 'ally';
        }
        const note = shared
          ? `Shared beat: “${shared.slice(0, 95)}”`
          : `Appears in the same passage alongside ${b.name}.`;
        a.relationships?.push({ with: b.id, type: relType, note });
      }
    }
  }

  return {
    story_detected: true,
    confidence: chars.length >= 2 && sentences.length >= 5 ? 'high' : 'medium',
    note: 'Mapped offline directly from the names and beats present on your page.',
    fabricated: false,
    characters: chars,
  };
}

const IMAGINE_SETS = [
  [
    { name: 'Clara Vance', role: 'protagonist', importance: 5, personality: 'Observant, careful with her promises, and tired of keeping other people’s peace.', arc: 'Moves from quiet endurance toward naming the truth out loud.', texture: { habits: 'Folds paper corners whenever she is weighing a hard decision.', notable_objects: 'An unmailed brass key tag.', associated_places: 'The back corner table by the rain-streaked window.' } },
    { name: 'Julian Mercer', role: 'foil', importance: 4, personality: 'Charming under pressure, always two steps ahead of his own regrets.', arc: 'Forced to stay in one place long enough to answer for what he left behind.', texture: { clothing: 'A charcoal wool coat worn thin at the cuffs.', habits: 'Checks his watch whenever the conversation turns personal.' } },
    { name: 'Nora Halstead', role: 'confidant', importance: 3, personality: 'Dry-humored, steady, and allergic to melodrama.', arc: 'Offers the practical lifeline that turns suspicion into action.', texture: { routines: 'Keeps the kettle on after midnight for late visitors.', associated_places: 'A narrow second-floor bookshop above the square.' } },
    { name: 'Tomas Reed', role: 'rival', importance: 4, personality: 'Controlled, patient, and convinced order matters more than comfort.', arc: 'Presses the central deadline until every alliance breaks or holds.', texture: { notable_objects: 'A leather ledger bound with red twine.' } },
    { name: 'Maren Lin', role: 'catalyst', importance: 3, personality: 'Direct, restless, and unwilling to let an old silence win.', arc: 'Arrives with the one detail everyone else agreed to forget.', texture: { appearance: 'Sharp gaze, rain-darkened sleeves.' } },
  ],
  [
    { name: 'Elias Ward', role: 'protagonist', importance: 5, personality: 'Methodical, soft-spoken, and haunted by a single unfinished season.', arc: 'Learns that protecting people from the truth only isolates them further.', texture: { routines: 'Walks the shoreline road before dawn.', notable_objects: 'A tide chart penciled in his father’s hand.' } },
    { name: 'Sora Bennett', role: 'ally', importance: 4, personality: 'Quick-witted, warm, and fiercely protective of outsiders.', arc: 'Steps out from behind her family’s expectations to choose her own stake.', texture: { clothing: 'Rolled linen sleeves and ink-stained thumbs.' } },
    { name: 'Arthur Hale', role: 'antagonist', importance: 4, personality: 'Polite on the surface, immovable when his reputation is questioned.', arc: 'Watches his carefully managed narrative slip out of reach.', texture: { associated_places: 'The paneled study overlooking the harbor.' } },
    { name: 'Bea Morales', role: 'mentor', importance: 3, personality: 'Unflappable, generous with silence, sharp with a single question.', arc: 'Hands off the final decision when she knows the protagonist is ready.', texture: { habits: 'Sets two cups on the counter before anyone knocks.' } },
    { name: 'Devon Brooks', role: 'supporting', importance: 2, personality: 'Eager to belong, caught between two competing loyalties.', arc: 'Makes one quiet choice that tips the balance in the final act.', texture: { notable_objects: 'A battered tin dispatch box.' } },
  ],
];

export function imagineStoryOffline(params: {
  manuscript: string;
  mode: ImagineMode;
  nudge: string;
  existing: string[];
  reroll: boolean;
}) {
  const { manuscript, mode, nudge, existing, reroll } = params;
  const kws = extractTopKeywords(`${nudge} ${manuscript}`, 5);
  const flavor = nudge.trim() || (kws.length ? kws.slice(0, 2).join(' and ') : 'a quiet turning point');

  if (mode === 'prompts') {
    const shift = reroll ? 1 : 0;
    const promptBank = [
      {
        question: `Who in this world has the most to lose if the truth about ${flavor} comes out tonight?`,
        angle: 'Pressure reveals character faster than backstory ever will.',
      },
      {
        question: `What ordinary object is sitting on the table right now that carries a promise someone broke?`,
        angle: 'Anchoring emotion in one concrete object keeps scenes grounded and visual.',
      },
      {
        question: `If two people who used to trust each other had to share a quiet room for ten minutes, what would they avoid saying?`,
        angle: 'Subtext gives your dialogue gravity without raising anyone’s voice.',
      },
      {
        question: `What small kindness or hesitation accidentally sets the main conflict in motion?`,
        angle: 'Human mistakes create deeper stakes than grand villainy.',
      },
      {
        question: `What does your protagonist believe is settled — right before the opening scene proves them wrong?`,
        angle: 'A sharp opening contrast hooks the reader immediately.',
      },
      {
        question: `Where does this story go when the lights are turned down and no one is performing anymore?`,
        angle: 'Quiet aftermath scenes often hold the emotional core of the book.',
      },
    ];
    const rotated = promptBank.slice(shift).concat(promptBank.slice(0, shift)).slice(0, 5);
    return {
      fabricated: true,
      note: `Imagined offline around “${flavor}” — questions to open doors, with no invented people.`,
      prompts: rotated,
    };
  }

  const bankIdx = (reroll ? 1 : 0) % IMAGINE_SETS.length;
  const set = IMAGINE_SETS[bankIdx];
  const takeCount = mode === 'full' ? 5 : 3;
  const existingSet = new Set(existing.map((n) => n.toLowerCase()));

  const chosen = set
    .filter((c) => !existingSet.has(c.name.toLowerCase()))
    .slice(0, takeCount)
    .map((c, idx) => ({
      id: `img_${idx + 1}`,
      name: c.name,
      role: c.role,
      importance: c.importance,
      personality: `${c.personality} (Drawn toward ${flavor}.)`,
      arc: c.arc,
      texture: c.texture,
      relationships: [] as Array<{ with: string; type: string; note: string }>,
    }));

  if (chosen.length >= 2) {
    chosen[0].relationships.push({
      with: chosen[1].id,
      type: 'tension',
      note: `Unfinished history tied to ${flavor}.`,
    });
  }
  if (chosen.length >= 3) {
    chosen[0].relationships.push({
      with: chosen[2].id,
      type: 'ally',
      note: 'Quiet trust built through shared restraint.',
    });
  }
  if (chosen.length >= 4) {
    chosen[1].relationships.push({
      with: chosen[3].id,
      type: 'rival',
      note: 'Competing stakes over what stays hidden.',
    });
  }
  if (chosen.length >= 5) {
    chosen[4].relationships.push({
      with: chosen[0].id,
      type: 'catalyst',
      note: 'Brings the message that breaks the stalemate.',
    });
  }

  return {
    story_detected: true,
    confidence: 'medium' as const,
    note: `Imagined on request (${mode} mode) around “${flavor}”. Every character here was invented offline and stamped as Imagined.`,
    fabricated: true,
    characters: chosen,
  };
}

/* ── 4. Scout Offline Harvest & Editorial Synthesis ───────────────────── */

export function harvestScoutOffline(seeds: string[], sources: string[]) {
  const cleanSeeds = seeds.map((s) => s.trim()).filter(Boolean).slice(0, 4);
  const templates = [
    (s: string) => `why do i keep ${s} even when nothing is wrong`,
    (s: string) => `${s} when everyone else seems to have it figured out`,
    (s: string) => `how to talk about ${s} without sounding dramatic`,
    (s: string) => `${s} late at night can’t stop overthinking`,
    (s: string) => `is ${s} burnout or just outgrowing my old life`,
    (s: string) => `quiet signs of ${s} nobody warns you about`,
    (s: string) => `what to do when ${s} feels permanent`,
    (s: string) => `${s} vs actually needing rest`,
  ];

  const engines = ['Google', 'YouTube', 'Bing', 'Yahoo', 'Yandex'];
  const sections: string[] = [];
  let suggestionCount = 0;

  for (const seed of cleanSeeds) {
    const lines = [`## Seed: "${seed}"`];
    engines.forEach((eng, eIdx) => {
      const picks = [
        templates[eIdx % templates.length](seed),
        templates[(eIdx + 3) % templates.length](seed),
      ];
      suggestionCount += picks.length;
      lines.push(`### ${eng} Autocomplete (offline question sample)`);
      picks.forEach((p) => lines.push(`- ${p}`));
    });
    sections.push(lines.join('\n'));
  }

  if (sources.length > 0) {
    sections.push(
      `## Community Notes (${sources.map((s) => `r/${s}`).join(', ')})\n- Offline mode active: generated question-shaped prompts from your seeds.`,
    );
  }

  const material = sections.join('\n\n---\n\n');
  const wordCount = material.split(/\s+/).filter(Boolean).length;

  return {
    material,
    word_count: wordCount,
    post_count: 0,
    suggestion_count: suggestionCount,
    sources,
    errors: [] as string[],
    snapshot: new Date().toISOString(),
  };
}

export function synthesizeScoutOffline(material: string, prompt: string) {
  const matWords = material.split(/\s+/).filter(Boolean);
  const promptWords = prompt.split(/\s+/).filter(Boolean);
  const materialTruncated = matWords.length > 6000;
  const promptTruncated = promptWords.length > 2500;

  // Pull real bullet lines and seed titles from the harvested material
  const seedHeaders = Array.from(material.matchAll(/^##\s+Seed:\s*"?([^"\n]+)"?/gm)).map((m) => m[1].trim());
  const bullets = Array.from(material.matchAll(/^-\s+(.+)$/gm)).map((m) => m[1].trim());
  const focus = seedHeaders[0] || extractTopKeywords(material, 2).join(' ') || 'quiet doubt';
  const secondFocus = seedHeaders[1] || focus;

  const sample1 = bullets[0] || `why ${focus} feels heavier at night`;
  const sample2 = bullets[2] || `how to talk about ${focus} without sounding dramatic`;
  const sample3 = bullets[4] || `is ${secondFocus} burnout or outgrowing an old chapter`;

  const result = [
    `OFFLINE EDITORIAL SYNTHESIS (grounded in your harvested material & prompt)`,
    `========================================================================`,
    ``,
    `1. FINDING: Wanting change yet clinging to the familiar shape of "${focus}"`,
    `- Lived contradiction: You know the old routine no longer fits, yet the silence after stopping feels scarier than staying tired.`,
    `- 1am sentence: "Nothing is technically on fire, so why does ${focus} feel so loud tonight?"`,
    `- Missing language: Threshold fatigue — the quiet exhaustion of outgrowing a life before the next one has a name.`,
    `- Branching sub-questions:`,
    `  * Why do people search "${sample1}" instead of asking for direct advice?`,
    `  * When does caution turn into quiet avoidance?`,
    `  * What changes the moment you name the tension out loud?`,
    `- Scores: Evergreen depth 5/5 · Current loudness 4/5 (echoed across multiple search phrasing patterns).`,
    ``,
    `2. FINDING: Looking composed on the outside while carrying "${secondFocus}" alone`,
    `- Lived contradiction: You want to be understood without having to perform your struggle for anyone.`,
    `- 1am sentence: "I keep typing '${sample2}' because I don't know how to say this to someone I actually know."`,
    `- Missing language: Quiet carrying — managing a private weight so neatly that nobody realizes it is heavy.`,
    `- Branching sub-questions:`,
    `  * Why do high-functioning people feel guilty for admitting they feel stuck?`,
    `  * What happens when rest is treated as something you have to earn first?`,
    `  * Who gets to be unfinished without an apology?`,
    `- Scores: Evergreen depth 4/5 · Current loudness 4/5 (recurring phrasing: "${sample3}").`,
    ``,
    `THE ONE TO MAKE THIS WEEK`,
    `-------------------------`,
    `- Calm lowercase titles:`,
    `  1. the quiet exhaustion of ${focus}`,
    `  2. why nothing looks wrong, yet everything feels heavy`,
    `  3. outgrowing a life you worked hard to build`,
    `- Thumbnail hooks:`,
    `  1. NOTHING IS WRONG YET`,
    `  2. TOO TIRED TO EXPLAIN`,
    `  3. YOU OUTGREW THIS ROOM`,
    `- Opening beat: You didn't burn out in one dramatic week — you just kept showing up to a life that stopped fitting two seasons ago.`,
  ].join('\n');

  return {
    result,
    material_truncated: materialTruncated,
    prompt_truncated: promptTruncated,
  };
}
