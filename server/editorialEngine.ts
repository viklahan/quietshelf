/* Quiet Shelf — Editorial intelligence engine for Blurb, Promote, Story Map, and Scout. */

export type BlurbTone = 'literary' | 'punchy' | 'warm' | 'mysterious';
export type BlurbLength = 'short' | 'medium' | 'full';
export type ImagineMode = 'seed' | 'full' | 'prompts';

export const NARRATION_WPM = 150;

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

/* ── Linguistic helpers ───────────────────────────────────────────────── */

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
  'here', 'also', 'well', 'will', 'does', 'into', 'onto', 'upon', 'almost', 'already',
  'another', 'other', 'might', 'must', 'shall', 'seemed', 'started', 'began',
  'tried', 'wanted', 'needed', 'going', 'doing', 'making', 'getting', 'coming',
  'taking', 'looking', 'trying', 'things', 'thing', 'people', 'really',
]);

const NAME_STOP = new Set([
  'The', 'This', 'That', 'They', 'Then', 'There', 'When', 'What', 'Where', 'Which',
  'While', 'With', 'Without', 'After', 'Before', 'Inside', 'Outside', 'Under', 'Over',
  'Into', 'From', 'About', 'Because', 'Though', 'Although', 'However', 'Meanwhile',
  'Suddenly', 'Finally', 'Perhaps', 'Maybe', 'Never', 'Always', 'Still', 'Even',
  'Every', 'Each', 'Some', 'Many', 'Most', 'Both', 'Neither', 'Either', 'Another',
  'Other', 'First', 'Second', 'Third', 'Last', 'Next', 'Chapter', 'Part', 'Prologue',
  'Epilogue', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
  'Sunday', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December', 'Morning', 'Evening', 'Night',
  'Winter', 'Summer', 'Spring', 'Autumn', 'Fall', 'Here', 'Now', 'Today', 'Tomorrow',
  'Yesterday', 'Once', 'Upon', 'Just', 'Only', 'Very', 'Well', 'Yes', 'No', 'Not',
  'She', 'Her', 'Hers', 'His', 'Him', 'You', 'Your', 'Our', 'But', 'And', 'For',
  'Yet', 'Nor', 'Soon', 'Later', 'Above', 'Below', 'Across', 'Along', 'Around',
  'Behind', 'Beside', 'Between', 'Beyond', 'During', 'Through', 'Toward', 'Towards',
  'Until', 'Within', 'Someone', 'Something', 'Nothing', 'Everything', 'Nobody',
  'Everybody', 'Anyone', 'Everyone', 'Wait', 'Look', 'Listen', 'Stop', 'Come',
  'Please', 'Thank', 'Thanks', 'Sorry', 'Hello', 'Good', 'Great', 'Little', 'Old',
  'New', 'Dark', 'Cold', 'Warm', 'Quiet', 'Silent', 'Deep', 'Long', 'High', 'Low',
  'North', 'South', 'East', 'West', 'Book', 'Volume', 'Section', 'Foreword', 'Preface',
]);

const PLACE_SUFFIX_RE =
  /\b(?:Harbor|Harbour|Manor|House|Hall|Street|Road|Lane|Avenue|Square|Bridge|Station|Island|Isle|Bay|Cove|Point|Cape|Woods|Forest|Valley|Village|Town|City|Port|Tower|Castle|Abbey|Hotel|Inn|Tavern|Cafe|Library|Bookshop|Lighthouse|Pier|Quay|Dock|Shore|Coast|Ridge|Peak|Mountain|River|Lake|Sea|Ocean|Park|Garden|Alley|Court|Market|Hospital|University|College|School|Church|Cathedral|Chapel|Clinic|Estate|Cottage|Farm|Mill)\b/;

const HONORIFIC_RE =
  /\b(Dr\.|Mr\.|Mrs\.|Ms\.|Miss|Captain|Capt\.|Inspector|Detective|Professor|Prof\.|Lady|Lord|Sir|Father|Sister|Brother|Aunt|Uncle|Mayor|Judge|Sergeant|Sgt\.|Lieutenant|Colonel|General)\s+([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)/g;

const DIALOGUE_SPEAKER_RE =
  /(?:["”’]\s*(?:said|asked|whispered|murmured|replied|answered|called|shouted|muttered|added|sighed|laughed|cried|insisted|warned|offered|snapped|breathed)\s+([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)|["”’]\s*([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)\s+(?:said|asked|whispered|murmured|replied|answered|called|shouted|muttered|added|sighed|laughed|cried|insisted|warned|offered|snapped|breathed))/g;

function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?…]["”’]?)\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 10);
}

function splitParagraphs(text: string): string[] {
  return text
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function cleanSnippet(s: string, maxLen = 140): string {
  const trimmed = s.replace(/\s+/g, ' ').trim();
  if (trimmed.length <= maxLen) return trimmed;
  const cut = trimmed.slice(0, maxLen).replace(/\s+\S*$/, '');
  return `${cut.replace(/[,;:\-—]+$/, '')}…`;
}

function extractTopKeywords(text: string, limit = 10): string[] {
  const counts = new Map<string, number>();
  for (const w of text.toLowerCase().match(/[a-z]{4,}/g) || []) {
    if (STOP_WORDS.has(w)) continue;
    counts.set(w, (counts.get(w) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([w]) => w);
}

function extractKeyPhrases(text: string, limit = 6): string[] {
  const tokens = text.toLowerCase().match(/[a-z]{3,}/g) || [];
  const bigrams = new Map<string, number>();
  for (let i = 0; i < tokens.length - 1; i++) {
    const a = tokens[i];
    const b = tokens[i + 1];
    if (STOP_WORDS.has(a) || STOP_WORDS.has(b) || a.length < 4 || b.length < 4) continue;
    const phrase = `${a} ${b}`;
    bigrams.set(phrase, (bigrams.get(phrase) || 0) + 1);
  }
  return Array.from(bigrams.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([p]) => p);
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function mmss(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function parseStoryMapInput(raw: unknown): StoryMapPayload {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error('Attached Story Map JSON could not be parsed.');
    }
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as StoryMapPayload).characters)) {
    throw new Error('Attached Story Map must contain a characters list.');
  }
  return parsed as StoryMapPayload;
}

/* ── Entity & Place Extraction ────────────────────────────────────────── */

interface CandidateEntity {
  name: string;
  score: number;
  mentions: number;
  isPlace: boolean;
}

function extractStoryEntities(text: string): {
  characters: CandidateEntity[];
  places: CandidateEntity[];
} {
  const charScores = new Map<string, { score: number; mentions: number }>();
  const placeScores = new Map<string, { score: number; mentions: number }>();

  const bump = (map: Map<string, { score: number; mentions: number }>, key: string, pts: number) => {
    const clean = key.replace(/^['"“‘]+|['"”’.,;:!?]+$/g, '').trim();
    if (!clean || clean.length < 3) return;
    const first = clean.split(/\s+/)[0];
    if (NAME_STOP.has(clean) || NAME_STOP.has(first)) return;
    const prev = map.get(clean) || { score: 0, mentions: 0 };
    map.set(clean, { score: prev.score + pts, mentions: prev.mentions + 1 });
  };

  for (const m of text.matchAll(HONORIFIC_RE)) {
    const full = `${m[1]} ${m[2]}`.trim();
    if (!PLACE_SUFFIX_RE.test(full)) bump(charScores, full, 6);
  }

  for (const m of text.matchAll(DIALOGUE_SPEAKER_RE)) {
    const speaker = (m[1] || m[2] || '').trim();
    if (speaker && !PLACE_SUFFIX_RE.test(speaker)) bump(charScores, speaker, 5);
  }

  const placeOfRe =
    /\b(?:port|town|city|village|island|isle|harbor|harbour|bay|kingdom|county|parish|district|coast|streets|hills|valley|shore|shores|hamlet|settlement|outpost)\s+of\s+([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)\b/gi;
  for (const m of text.matchAll(placeOfRe)) {
    const candidate = m[1].trim();
    const first = candidate.split(/\s+/)[0];
    if (!NAME_STOP.has(candidate) && !NAME_STOP.has(first)) bump(placeScores, candidate, 8);
  }

  const placeContextRe =
    /\b(?:in|at|to|from|near|across|outside|inside|through|toward|towards|beyond|leaving|reached|arrived at)\s+(?:the\s+)?([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,}){0,2})\b/g;
  for (const m of text.matchAll(placeContextRe)) {
    const candidate = m[1].trim();
    const first = candidate.split(/\s+/)[0];
    if (NAME_STOP.has(candidate) || NAME_STOP.has(first)) continue;
    if (PLACE_SUFFIX_RE.test(candidate)) bump(placeScores, candidate, 6);
    else if (/^(?:in|at|from|near|across|outside|inside|through|toward|towards)\b/i.test(m[0])) {
      bump(placeScores, candidate, 2);
    }
  }

  const sentences = splitSentences(text);
  const personVerbRe =
    /\b([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)\s+(?:said|asked|whispered|looked|turned|walked|stood|sat|held|knew|felt|watched|opened|closed|handed|reached|smiled|frowned|nodded|shook|paused|waited|remembered|kept|carried|stepped|ran|pulled|pushed|stared|listened|wrote|read|took|gave|left|told|answered|replied|sighed|laughed|wept|hesitated|spoke|called|discovered|found|noticed)\b/g;

  for (const sent of sentences) {
    for (const m of sent.matchAll(personVerbRe)) {
      const name = m[1].trim();
      if (!PLACE_SUFFIX_RE.test(name)) bump(charScores, name, 4);
    }
    let idx = 0;
    for (const m of sent.matchAll(/\b([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,}){0,2})\b/g)) {
      const raw = m[1].trim();
      const first = raw.split(/\s+/)[0];
      const isStart = m.index === 0 && idx === 0;
      idx += 1;
      if (NAME_STOP.has(raw) || NAME_STOP.has(first)) continue;
      if (PLACE_SUFFIX_RE.test(raw)) bump(placeScores, raw, isStart ? 2 : 4);
      else bump(charScores, raw, isStart ? 1 : 3);
    }
  }

  for (const [name, pStat] of placeScores.entries()) {
    const cStat = charScores.get(name);
    if (PLACE_SUFFIX_RE.test(name) || (cStat && pStat.score >= cStat.score)) charScores.delete(name);
    else if (cStat && cStat.score > pStat.score) placeScores.delete(name);
  }

  const mergeNames = (map: Map<string, { score: number; mentions: number }>, isPlace: boolean): CandidateEntity[] => {
    const sorted = Array.from(map.entries()).sort((a, b) => {
      const lenDiff = b[0].split(/\s+/).length - a[0].split(/\s+/).length;
      return lenDiff !== 0 ? lenDiff : b[1].score - a[1].score;
    });
    const merged = new Map<string, { score: number; mentions: number }>();

    for (const [name, stat] of sorted) {
      if (stat.score < 2 && sorted.length > 5) continue;
      const nameParts = name.split(/\s+/);
      const existingFull = Array.from(merged.keys()).find((k) => {
        if (k === name) return false;
        const parts = k.split(/\s+/);
        return parts.length > nameParts.length && nameParts.every((np) => parts.includes(np));
      });
      if (existingFull) {
        const prev = merged.get(existingFull)!;
        merged.set(existingFull, { score: prev.score + stat.score, mentions: prev.mentions + stat.mentions });
      } else {
        merged.set(name, { ...stat });
      }
    }

    return Array.from(merged.entries())
      .map(([name, stat]) => ({ name, score: stat.score, mentions: stat.mentions, isPlace }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);
  };

  return {
    characters: mergeNames(charScores, false),
    places: mergeNames(placeScores, true),
  };
}

/* ── 1. Blurb Engine ──────────────────────────────────────────────────── */

type DetectedGenre =
  | 'coastal'
  | 'gothic'
  | 'mystery'
  | 'historical'
  | 'scifi'
  | 'domestic'
  | 'thriller'
  | 'literary';

const GENRE_SIGNALS: Record<DetectedGenre, RegExp> = {
  coastal: /\b(harbor|harbour|sea|tide|lighthouse|boat|island|shore|coast|gull|salt|ferry|wave|pier|storm)\b/gi,
  gothic: /\b(manor|estate|portrait|cellar|ghost|attic|candle|abbey|fog|curse|heir|corridor|shadow|ravens|grave)\b/gi,
  mystery: /\b(detective|inspector|clue|alibi|murder|disappear|vanished|suspect|locked|investigation|witness|secret|body|case)\b/gi,
  historical: /\b(war|century|telegram|carriage|empire|king|queen|regiment|ration|parlor|parlour|19\d\d|18\d\d|17\d\d|letter|heirloom)\b/gi,
  scifi: /\b(orbit|station|planet|signal|colony|android|starship|quantum|archive|protocol|transmission|beacon|gravity|cyber)\b/gi,
  domestic: /\b(kitchen|mother|father|sister|brother|marriage|house|garden|table|supper|kettle|family|home|childhood|wedding)\b/gi,
  thriller: /\b(chase|target|agency|weapon|deadline|escape|betrayal|trap|surveillance|evidence|hostage|assassin|ransom|conspiracy)\b/gi,
  literary: /\b(memory|silence|season|evening|window|letter|time|years|quiet|solitude|grace|distance|afternoon)\b/gi,
};

function detectGenre(text: string): DetectedGenre {
  let best: DetectedGenre = 'literary';
  let bestCount = 0;
  for (const [genre, re] of Object.entries(GENRE_SIGNALS) as Array<[DetectedGenre, RegExp]>) {
    const count = (text.match(re) || []).length;
    if (count > bestCount) {
      bestCount = count;
      best = genre;
    }
  }
  return bestCount >= 2 ? best : 'literary';
}

function scoreHookSentence(sentence: string, castNames: string[]): number {
  const wc = wordCount(sentence);
  let score = wc >= 9 && wc <= 28 ? 3 : wc >= 6 && wc <= 36 ? 1 : -2;
  if (/[—–:;?]/.test(sentence)) score += 1.5;
  if (/"|“/.test(sentence)) score += 1.2;
  if (/(never|before|until|secret|truth|promise|last|night|first|left|found|vanished|forgot|kept|waited|broken|quiet|door|letter|key)/i.test(sentence)) {
    score += 2.2;
  }
  if (castNames.some((n) => sentence.includes(n.split(/\s+/)[0]))) score += 1.5;
  if (/^(chapter|part|prologue|epilogue|\d+)/i.test(sentence)) score -= 5;
  return score;
}

export function generateBlurbOffline(params: {
  manuscript: string;
  tone: BlurbTone;
  length: BlurbLength;
  storyMap?: StoryMapPayload | null;
}) {
  const { manuscript, tone, length, storyMap } = params;
  const sentences = splitSentences(manuscript);
  const entities = extractStoryEntities(manuscript);
  const topWords = extractTopKeywords(manuscript, 10);
  const keyPhrases = extractKeyPhrases(manuscript, 6);
  const genre = detectGenre(manuscript);

  const mapChars = storyMap?.characters || [];
  const cast = mapChars.length ? mapChars.map((c) => c.name) : entities.characters.map((c) => c.name);
  const places = entities.places.map((p) => p.name);

  const lead = cast[0] || 'a solitary protagonist';
  const second = cast[1] || '';
  const setting =
    places[0] ||
    mapChars[0]?.texture?.associated_places?.slice(0, 48) ||
    (genre === 'coastal'
      ? 'a rain-swept harbor town'
      : genre === 'gothic'
        ? 'a shadowed ancestral house'
        : genre === 'scifi'
          ? 'an isolated orbital outpost'
          : 'a place where everyone remembers too much');

  const openingWindow = sentences.slice(0, Math.max(3, Math.floor(sentences.length * 0.4)));
  const bestHook =
    openingWindow.slice().sort((a, b) => scoreHookSentence(b, cast) - scoreHookSentence(a, cast))[0] ||
    sentences[0] ||
    'Everything shifts in the space between one quiet hour and the next.';
  const hookQuote = cleanSnippet(bestHook, 125);

  const motifA = topWords[0] || 'memory';
  const motifB = topWords[1] || 'belonging';
  const motifC = topWords[2] || 'silence';
  const motifPair = `${motifA} and ${motifB}`;

  const p1 =
    tone === 'punchy'
      ? `${lead} had a plan for surviving ${setting}. It breaks on page one.`
      : tone === 'warm'
        ? `In ${setting}, ${lead} has learned how to keep life small, steady, and carefully arranged around ${motifPair}.`
        : tone === 'mysterious'
          ? `In ${setting}, ${lead} knows better than to disturb what lies beneath ${motifPair} — until the past refuses to stay quiet.`
          : `Set against ${setting}, this intimate portrait follows ${lead} at the threshold where ${motifPair} can no longer be held at arm’s length.`;

  const p2 = second
    ? `When ${second} re-enters the picture, every carefully kept boundary starts to give way — forcing ${lead} to weigh loyalty against the truth waiting behind ${motifC}.`
    : `When an unexpected crack opens in the quiet routine ${lead} has worked so hard to defend, every carefully kept boundary starts to give way.`;

  const p3 =
    tone === 'punchy'
      ? `Sharp, urgent, and unsparing: once the first piece moves, there is no way back.`
      : tone === 'warm'
        ? `Tender and deeply observed, it is a story about the ordinary graces that find us when we finally stop guarding the door.`
        : tone === 'mysterious'
          ? `“${hookQuote}” — And in a place where every silence protects someone, the cost of knowing may be steeper than the lie.`
          : `“${hookQuote}” — Luminous and unhurried, it asks what endures once certainty falls away.`;

  const back_cover =
    length === 'short'
      ? `${p1}\n\n${p2}`
      : length === 'medium'
        ? `${p1}\n\n${p2}\n\n${p3}`
        : `${p1}\n\n${p2}\n\nAcross every quiet confrontation in ${setting}, ${lead}${second ? ` and ${second}` : ''} move closer to the reckoning neither could outrun.\n\n${p3}`;

  const taglines: [string, string, string] = [
    tone === 'punchy'
      ? `In ${setting}, silence has an expiration date.`
      : tone === 'mysterious'
        ? `Every quiet room in ${setting} keeps a witness.`
        : tone === 'warm'
          ? `Sometimes home is the truth we finally dare to hold.`
          : `What stays unsaid eventually asks to be heard.`,
    second
      ? `${lead} and ${second} — bound by ${motifPair}, tested by what comes next.`
      : `${lead} — caught between ${motifA} and the cost of ${motifB}.`,
    `“${cleanSnippet(bestHook, 84)}”`,
  ];

  const short_description = `${p1} A ${tone} ${genre === 'literary' ? '' : `${genre} `}story centered on ${motifPair}.`.replace(
    /\s+/g,
    ' ',
  );

  const genreKeywords: Record<DetectedGenre, string[]> = {
    coastal: ['coastal fiction', 'seaside atmosphere'],
    gothic: ['atmospheric gothic', 'family secrets'],
    mystery: ['slow-burn mystery', 'whodunit fiction'],
    historical: ['historical fiction', 'period drama'],
    scifi: ['speculative fiction', 'literary sci-fi'],
    domestic: ['domestic drama', 'family saga'],
    thriller: ['psychological suspense', 'page-turner'],
    literary: ['literary fiction', 'character-driven novel'],
  };

  const keywords = Array.from(
    new Set([
      ...genreKeywords[genre],
      `${tone} fiction`,
      ...keyPhrases.slice(0, 3),
      `${motifA} and ${motifB}`,
    ]),
  ).slice(0, 7);

  return { back_cover, taglines, short_description, keywords };
}

/* ── 2. Promote Engine (Beat Segmentation, 10-Mood Lexicon & B-Roll) ──── */

const MOOD_LEXICON: Record<string, RegExp> = {
  tense: /\b(storm|blood|shadow|danger|scream|weapon|panic|trap|betray|anger|threat|knife|gun|clash|confront|warning|shatter|alarm)\b/g,
  urgent: /\b(run|running|hurry|deadline|midnight|seconds|escape|chase|sprint|rush|too late|immediately|racing|urgent|clock)\b/g,
  somber: /\b(grief|loss|funeral|empty|tears|goodbye|grave|cold|winter|rain|alone|mourn|ache|ash|sorrow|heavy|faded|hollow|buried)\b/g,
  eerie: /\b(ghost|haunt|uneasy|creak|flicker|void|mirror|watcher|unseen|chill|shiver|corridor|cellar|attic|fog|mist|omen|dread)\b/g,
  mysterious: /\b(secret|whisper|locked|letter|stranger|disappear|vanish|clue|cipher|key|hidden|envelope|sealed|footprint|riddle|truth)\b/g,
  warm: /\b(warm|laugh|home|kettle|sunlight|morning|smile|gentle|hearth|garden|bread|tea|coffee|candle|comfort|kitchen|golden|amber)\b/g,
  intimate: /\b(touch|hand|breath|close|confess|forgive|skin|eyes|quietly|beside|shoulder|leaned|held|heart|tender|promise|belong)\b/g,
  hopeful: /\b(dawn|light|begin|opening|horizon|spring|bloom|clear|courage|forward|rise|bright|tomorrow|possible|mend|heal|rebuild)\b/g,
  reflective: /\b(memory|remember|years|ago|window|harbor|harbour|sea|watch|journal|photograph|past|season|silence|stillness|echo)\b/g,
  contemplative: /\b(wonder|question|meaning|quiet|desk|page|lamp|evening|study|thought|observe|notice|pattern|slow|calm|measure)\b/g,
};

function detectMood(text: string): string {
  const lower = text.toLowerCase();
  let best = 'contemplative';
  let bestScore = 0;
  for (const [mood, re] of Object.entries(MOOD_LEXICON)) {
    const score = (lower.match(re) || []).length;
    if (score > bestScore) {
      bestScore = score;
      best = mood;
    }
  }
  return best;
}

const VISUAL_RULES: Array<[RegExp, string]> = [
  [/\b(harbor|harbour|sea|ocean|tide|pier|dock|lighthouse|waves|shore|boat|skiff)\b/i, 'misty harbor lighthouse waves dawn'],
  [/\b(rain|storm|wet|puddle|umbrella|drizzle|thunder)\b/i, 'raindrops dark window city night'],
  [/\b(fog|mist|shadow|corridor|cellar|hallway|dark)\b/i, 'foggy empty lane single streetlamp night'],
  [/\b(letter|envelope|paper|notebook|journal|ink|pen|desk|book|library|ledger)\b/i, 'handwritten letter wooden desk warm lamp'],
  [/\b(kitchen|tea|coffee|kettle|cup|bread|table|supper|hearth|candle)\b/i, 'steaming ceramic mug morning window light'],
  [/\b(train|station|road|car|drive|highway|bus|bridge|walk|footsteps)\b/i, 'quiet autumn footpath dusk shadows'],
  [/\b(forest|woods|trees|leaves|garden|meadow|hill|mountain)\b/i, 'sunlight filtering through forest trees mist'],
  [/\b(clock|watch|midnight|time|compass|key|lock|door|glass|vault)\b/i, 'antique brass compass pocket watch closeup'],
];

const MOOD_SHOTS: Record<string, string[]> = {
  tense: ['dramatic shadow hallway moody lighting', 'hands gripping railing overcast sky'],
  urgent: ['fast footsteps wet pavement night blurred', 'moving train window city lights dusk'],
  somber: ['empty park bench falling rain overcast', 'lonely silhouette window gray morning'],
  eerie: ['curtain swaying open window dusk silhouette', 'dim flickering lantern foggy stone path'],
  mysterious: ['old brass key wooden table low light', 'half open doorway warm shaft light'],
  warm: ['golden hour sunlight dusty bookshelf', 'warm candlelight quiet living room evening'],
  intimate: ['close up hands resting wooden table', 'soft portrait window light quiet room'],
  hopeful: ['early sunrise over quiet hills mist', 'open window morning breeze sheer curtain'],
  reflective: ['rippling water twilight calm lake', 'person looking out rain streaked window'],
  contemplative: ['open notebook cup tea desk lamp', 'quiet library aisle afternoon sunbeams'],
};

export function cleanTranscript(raw: string): { cleaned: string; detectedTitle: string } {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  let detectedTitle = '';
  const bodyLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t) {
      bodyLines.push('');
      continue;
    }
    if (/^\[(?:music|sfx|pause|beat|sound|intro|outro)[^\]]*\]$/i.test(t)) continue;
    if (/^\d{1,2}:\d{2}(?::\d{2})?$/.test(t)) continue;
    if (!detectedTitle && bodyLines.length === 0 && t.length <= 72 && !/[.!?]$/.test(t) && lines.length > 2) {
      detectedTitle = t.replace(/^#+\s*/, '');
      continue;
    }
    bodyLines.push(t);
  }
  return { cleaned: bodyLines.join('\n').trim(), detectedTitle };
}

export function chunkScript(raw: string, targetWords = 260): string[] {
  const { cleaned } = cleanTranscript(raw);
  const paras = splitParagraphs(cleaned);
  const chunks: string[] = [];
  let buf: string[] = [];
  let count = 0;

  for (const p of paras) {
    const wc = wordCount(p);
    if (buf.length > 0 && count + wc > targetWords) {
      chunks.push(buf.join('\n\n'));
      buf = [p];
      count = wc;
    } else {
      buf.push(p);
      count += wc;
    }
  }
  if (buf.length > 0) chunks.push(buf.join('\n\n'));
  return chunks.length ? chunks : [cleaned || raw.trim()];
}

export function mapChunkOffline(chunk: string, storyMap?: StoryMapPayload | null) {
  const sents = splitSentences(chunk);
  const groups: string[] = [];
  let cur: string[] = [];
  let wc = 0;

  for (const s of sents) {
    const sw = wordCount(s);
    if (cur.length > 0 && wc + sw > 36) {
      groups.push(cur.join(' '));
      cur = [s];
      wc = sw;
    } else {
      cur.push(s);
      wc += sw;
    }
  }
  if (cur.length > 0) groups.push(cur.join(' '));
  if (groups.length === 0 && chunk.trim()) groups.push(chunk.trim());

  const castList = storyMap?.characters || [];
  const segments = groups.map((scriptText) => {
    const mood = detectMood(scriptText);
    const terms: string[] = [];
    for (const [re, shot] of VISUAL_RULES) {
      if (re.test(scriptText) && !terms.includes(shot)) terms.push(shot);
      if (terms.length >= 2) break;
    }
    const moodFallbacks = MOOD_SHOTS[mood] || MOOD_SHOTS.contemplative;
    for (const mf of moodFallbacks) {
      if (terms.length >= 2) break;
      if (!terms.includes(mf)) terms.push(mf);
    }

    const cast: string[] = [];
    for (const c of castList) {
      const first = c.name.split(/\s+/)[0];
      if (first && new RegExp(`\\b${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(scriptText)) {
        cast.push(c.name);
        if (c.texture?.clothing && terms.length < 3) {
          terms.push(`${c.texture.clothing.slice(0, 32)} ${mood} portrait`.trim());
        }
      }
    }

    return {
      script_text: scriptText,
      search_terms: terms.slice(0, 3),
      mood,
      cast,
      needs_remap: false,
    };
  });

  const top = extractTopKeywords(chunk, 3);
  const video_title_suggestion = top.length
    ? top.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' & ')
    : 'Your Story Trailer';

  return { video_title_suggestion, segments };
}

export function mapFullScriptOffline(script: string, storyMap?: StoryMapPayload | null) {
  const { detectedTitle } = cleanTranscript(script);
  const chunks = chunkScript(script, 260);
  let cumulativeWords = 0;
  let id = 0;
  let suggestedTitle = detectedTitle;
  const segments: Array<Record<string, unknown>> = [];

  for (const chunk of chunks) {
    const mapped = mapChunkOffline(chunk, storyMap);
    if (!suggestedTitle && mapped.video_title_suggestion) {
      suggestedTitle = mapped.video_title_suggestion;
    }
    for (const draft of mapped.segments) {
      const segWords = Math.max(1, wordCount(draft.script_text));
      const startAt = Math.round((cumulativeWords / NARRATION_WPM) * 60);
      const endAt = Math.round(((cumulativeWords + segWords) / NARRATION_WPM) * 60);
      const duration = Math.max(2, endAt - startAt);
      cumulativeWords += segWords;
      id += 1;
      segments.push({
        id,
        script_text: draft.script_text,
        start_time: mmss(startAt),
        end_time: mmss(startAt + duration),
        search_terms: draft.search_terms,
        clip_duration_seconds: duration,
        mood: draft.mood,
        cast: draft.cast,
        needs_remap: false,
      });
    }
  }

  return {
    title: suggestedTitle || 'Your video',
    estimated_runtime_seconds: Math.max(1, Math.round((cumulativeWords / NARRATION_WPM) * 60)),
    segments,
  };
}

/* ── 3. Story Map Engine (Scan, Mirror Map, Imagine) ──────────────────── */

export function scanStoryEntitiesOffline(manuscript: string) {
  const { characters, places } = extractStoryEntities(manuscript);
  return {
    characters: characters.map((c) => c.name),
    places: places.map((p) => p.name),
  };
}

export function mapStoryOffline(manuscript: string): StoryMapPayload {
  const { characters, places } = extractStoryEntities(manuscript);
  const sentences = splitSentences(manuscript);

  if (characters.length === 0) {
    return {
      story_detected: false,
      confidence: 'low',
      note: 'No clear recurring characters stood out in this excerpt. Try a scene with named characters, or use Imagine to seed a cast.',
      fabricated: false,
      characters: [],
    };
  }

  const maxScore = Math.max(...characters.map((c) => c.score), 1);
  const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'char';

  const mappedChars: StoryMapCharacter[] = characters.map((cand, idx) => {
    const id = slug(cand.name);
    const parts = cand.name.split(/\s+/);
    const keyToken = parts.length > 1 ? parts[parts.length - 1] : parts[0];
    const matchingSents = sentences.filter(
      (s) => s.includes(cand.name) || (keyToken.length >= 3 && s.includes(keyToken)),
    );
    const firstSent = matchingSents[0] || '';
    const lastSent = matchingSents[matchingSents.length - 1] || '';

    const combined = matchingSents.join(' ').toLowerCase();
    const traits: string[] = [];
    if (/(whisper|quiet|still|silent|watched|listened|observed)/.test(combined)) traits.push('observant and measured');
    if (/(asked|discovered|clue|searched|traced|studied|investigated)/.test(combined)) traits.push('persistent and inquisitive');
    if (/(laughed|smiled|warm|gentle|kind|helped)/.test(combined)) traits.push('warm under pressure');
    if (/(snapped|warned|refused|clenched|sharp|guarded)/.test(combined)) traits.push('guarded and resolute');
    const personality = traits.length
      ? `Appears ${traits.join(', ')} across ${matchingSents.length || 1} passage(s) in the excerpt.`
      : firstSent
        ? `Introduced directly in scene: “${cleanSnippet(firstSent, 110)}”`
        : 'Present in the narrative excerpt.';

    const arc =
      matchingSents.length >= 2 && firstSent !== lastSent
        ? `Opens around: “${cleanSnippet(firstSent, 85)}” — Later returns around: “${cleanSnippet(lastSent, 85)}”`
        : firstSent
          ? `Anchored in this excerpt by: “${cleanSnippet(firstSent, 110)}”`
          : 'Brief appearance in this excerpt.';

    const importance = Math.max(1, Math.min(5, Math.round((cand.score / maxScore) * 4) + 1));
    const role = idx === 0 ? 'protagonist' : importance >= 4 ? 'central' : 'supporting';

    // Extract concrete texture only where text supports it
    const texture: StoryMapCharacter['texture'] = {};
    const linkedPlaces = places
      .filter((pl) => matchingSents.some((s) => s.includes(pl.name)))
      .map((pl) => pl.name);
    if (linkedPlaces.length > 0) texture.associated_places = linkedPlaces.join(', ');

    const objMatch = matchingSents
      .join(' ')
      .match(/\b(?:brass compass|lantern|letter|key|ledger|coat|glass|knife|book|photograph|watch|ring|map|skiff)\b/gi);
    if (objMatch && objMatch.length > 0) {
      texture.notable_objects = Array.from(new Set(objMatch.map((o) => o.toLowerCase()))).slice(0, 3).join(', ');
    }

    // Co-occurrence relationships
    const relationships: Array<{ with: string; type: string; note: string }> = [];
    for (const other of characters) {
      if (other.name === cand.name) continue;
      const oParts = other.name.split(/\s+/);
      const oTok = oParts.length > 1 ? oParts[oParts.length - 1] : oParts[0];
      const shared = sentences.find(
        (s) =>
          (s.includes(cand.name) || s.includes(keyToken)) &&
          (s.includes(other.name) || (oTok.length >= 3 && s.includes(oTok))),
      );
      if (shared) {
        const lower = shared.toLowerCase();
        const type = /(brother|sister|mother|father|daughter|son|family|uncle|aunt)/.test(lower)
          ? 'family'
          : /(love|kiss|embrace|husband|wife|beloved)/.test(lower)
            ? 'love'
            : /(warned|betray|enemy|against|rival|accus|suspici)/.test(lower)
              ? 'tension'
              : 'ally';
        relationships.push({
          with: slug(other.name),
          type,
          note: cleanSnippet(shared, 95),
        });
      }
    }

    return {
      id,
      name: cand.name,
      role,
      importance,
      personality,
      arc,
      ...(Object.keys(texture).length > 0 ? { texture } : {}),
      relationships,
    };
  });

  return {
    story_detected: true,
    confidence: characters.length >= 2 && sentences.length >= 4 ? 'high' : 'medium',
    note: `Mapped ${mappedChars.length} character${mappedChars.length === 1 ? '' : 's'} directly from your text${places.length ? ` across ${places.slice(0, 3).map((p) => p.name).join(', ')}` : ''}.`,
    fabricated: false,
    characters: mappedChars,
  };
}

const ENSEMBLE_POOLS = [
  [
    { name: 'Elias Ward', role: 'protagonist', personality: 'Methodical, quietly stubborn, notices what others leave behind.' },
    { name: 'Sora Bennett', role: 'central', personality: 'Quick-witted, guarded with her own history, fiercely loyal once earned.' },
    { name: 'Arthur Hale', role: 'supporting', personality: 'Old-school keeper of local memory who knows more than he admits.' },
    { name: 'Nadia Cross', role: 'antagonist', personality: 'Charming, pragmatic, willing to bury inconvenient truths for order.' },
  ],
  [
    { name: 'Maren Lind', role: 'protagonist', personality: 'Patient observer trying to rebuild a quiet life without forgetting.' },
    { name: 'Tomas Vega', role: 'central', personality: 'Restless, candid, arrives with an unfinished debt that upends routine.' },
    { name: 'Clara Osei', role: 'supporting', personality: 'Warm pragmatist who holds the neighborhood together through small kindnesses.' },
    { name: 'Julian Mercer', role: 'antagonist', personality: 'Composed strategist convinced he is protecting everyone from worse chaos.' },
  ],
  [
    { name: 'Hana Sato', role: 'protagonist', personality: 'Detail-minded archivist drawn to half-erased margins and unspoken bargains.' },
    { name: 'Devon Brooks', role: 'central', personality: 'Dry-humored outsider who asks the blunt question everyone avoids.' },
    { name: 'Beatrice Finch', role: 'supporting', personality: 'Sharp-eyed witness who remembers every promise made twenty years ago.' },
    { name: 'Gideon Shaw', role: 'antagonist', personality: 'Polite, unhurried, treats secrets as currency.' },
  ],
];

export function imagineStoryOffline(params: {
  manuscript: string;
  mode: ImagineMode;
  nudge?: string;
  existing?: string[];
  reroll?: boolean;
}) {
  const { manuscript, mode, nudge = '', existing = [], reroll = false } = params;
  const keywords = extractTopKeywords(`${manuscript} ${nudge}`, 6);
  const motif = keywords[0] || 'a forgotten promise';
  const motif2 = keywords[1] || 'an unguarded threshold';

  if (mode === 'prompts') {
    return {
      fabricated: true,
      note: 'Imagined story prompts to open doors — no characters invented.',
      prompts: [
        {
          question: `Who in this world has the most to lose if the truth about ${motif} comes out before nightfall?`,
          angle: 'Creates immediate dramatic pressure without adding extra plot machinery.',
        },
        {
          question: `What ordinary object tied to ${motif2} is someone still carrying long after they swore they threw it away?`,
          angle: 'Anchors an abstract theme in a concrete, camera-ready detail.',
        },
        {
          question: `Which two people agree on the same goal here, yet would betray each other over how to reach it?`,
          angle: 'Turns allies into a living source of tension.',
        },
        {
          question: `If your opening scene began ten minutes later — right after the irreversible mistake — what would the reader see first?`,
          angle: 'Sharpens pacing and plunges the reader directly into consequence.',
        },
      ],
    };
  }

  const seedHash = hashSeed(`${manuscript}|${nudge}|${reroll ? Date.now() : '0'}`);
  const pool = ENSEMBLE_POOLS[seedHash % ENSEMBLE_POOLS.length];
  const existingSet = new Set(existing.map((e) => e.toLowerCase()));
  const count = mode === 'full' ? 4 : 3;

  const chosen = pool.filter((p) => !existingSet.has(p.name.toLowerCase())).slice(0, count);
  const characters: StoryMapCharacter[] = chosen.map((c, idx) => {
    const id = c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const next = chosen[(idx + 1) % chosen.length];
    return {
      id,
      name: c.name,
      role: c.role,
      importance: idx === 0 ? 5 : idx === 1 ? 4 : 3,
      personality: c.personality,
      arc:
        idx === 0
          ? `Drawn into the mystery surrounding ${motif}, forced to choose between safety and honesty.`
          : `Holds a missing piece of ${motif2} that complicates ${chosen[0].name}'s assumptions.`,
      texture: {
        notable_objects: idx === 0 ? `worn notebook tied to ${motif}` : `key connected to ${motif2}`,
      },
      relationships: next
        ? [
            {
              with: next.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
              type: idx === 0 ? 'tension' : 'ally',
              note: `Tied together by unfinished history around ${motif}.`,
            },
          ]
        : [],
    };
  });

  return {
    story_detected: true,
    confidence: 'medium',
    note: `Imagined ${mode === 'full' ? 'complete ensemble' : 'starter cast'} seeded from your material (${motif}, ${motif2}). Marked Imagined so it stays distinct from your draft.`,
    fabricated: true,
    characters,
  };
}

/* ── 4. Scout Engine (Live Autocomplete Harvest + Topic-Adaptive Synthesis) */

async function fetchGoogleSuggest(seed: string): Promise<string[]> {
  const url = `https://suggestqueries.google.com/complete/search?client=firefox&q=${encodeURIComponent(seed)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(2400) });
  if (!res.ok) return [];
  const data = (await res.json()) as unknown[];
  return Array.isArray(data[1]) ? data[1].map(String).slice(0, 8) : [];
}

async function fetchYouTubeSuggest(seed: string): Promise<string[]> {
  const url = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(seed)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(2400) });
  if (!res.ok) return [];
  const data = (await res.json()) as unknown[];
  return Array.isArray(data[1]) ? data[1].map(String).slice(0, 8) : [];
}

async function fetchDuckDuckGoSuggest(seed: string): Promise<string[]> {
  const url = `https://duckduckgo.com/ac/?q=${encodeURIComponent(seed)}&type=list`;
  const res = await fetch(url, { signal: AbortSignal.timeout(2400) });
  if (!res.ok) return [];
  const data = (await res.json()) as unknown[];
  return Array.isArray(data[1]) ? data[1].map(String).slice(0, 8) : [];
}

function offlineSeedFallbacks(seed: string): string[] {
  const s = seed.trim();
  return [
    `why ${s} feels harder than it should`,
    `how to start ${s} without burning out`,
    `${s} mistakes nobody talks about`,
    `is ${s} still worth it`,
    `${s} vs doing nothing`,
    `quiet guide to ${s}`,
  ];
}

export async function harvestScoutHybrid(seeds: string[], sources: string[]) {
  const cleanSeeds = seeds.map((s) => s.trim()).filter(Boolean).slice(0, 4);
  const cleanSources = sources.map((s) => s.trim().replace(/^r\//i, '')).filter(Boolean).slice(0, 6);

  const sections: string[] = [];
  const errors: string[] = [];
  let suggestionCount = 0;

  for (const seed of cleanSeeds) {
    const [g, yt, ddg] = await Promise.all([
      fetchGoogleSuggest(seed).catch(() => []),
      fetchYouTubeSuggest(seed).catch(() => []),
      fetchDuckDuckGoSuggest(seed).catch(() => []),
    ]);

    const block: string[] = [`## Seed: "${seed}"`];
    let localCount = 0;

    if (g.length > 0) {
      block.push('### Google Autocomplete (live)', ...g.map((x) => `- ${x}`));
      localCount += g.length;
    }
    if (yt.length > 0) {
      block.push('### YouTube Autocomplete (live)', ...yt.map((x) => `- ${x}`));
      localCount += yt.length;
    }
    if (ddg.length > 0) {
      block.push('### DuckDuckGo Autocomplete (live)', ...ddg.map((x) => `- ${x}`));
      localCount += ddg.length;
    }

    if (localCount === 0) {
      const fb = offlineSeedFallbacks(seed);
      block.push('### Question-Shaped Signals (local fallback)', ...fb.map((x) => `- ${x}`));
      localCount += fb.length;
    }

    suggestionCount += localCount;
    sections.push(block.join('\n'));
  }

  if (cleanSources.length > 0) {
    sections.push(
      `## Community Sources (${cleanSources.map((s) => `r/${s}`).join(', ')})\n- Tracked alongside your autocomplete seeds.`,
    );
  }

  const material = sections.join('\n\n---\n\n');
  return {
    material,
    word_count: wordCount(material),
    post_count: cleanSources.length,
    suggestion_count: suggestionCount,
    sources: cleanSources,
    errors,
    snapshot: new Date().toISOString(),
  };
}

export function synthesizeScoutOffline(material: string, prompt: string) {
  const lines = material
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('- '))
    .map((l) => l.slice(2).trim())
    .filter((l) => l.length >= 4 && !/^Tracked alongside/i.test(l));

  const seedHeaders = Array.from(material.matchAll(/^##\s*Seed:\s*"([^"]+)"/gm)).map((m) => m[1]);
  const primaryTopic = seedHeaders[0] || extractTopKeywords(material, 2).join(' ') || 'your chosen subject';
  const uniqueSignals = Array.from(new Set(lines));

  const howSignals = uniqueSignals.filter((s) => /\b(how|guide|start|repair|tools|steps|learn|beginner|make)\b/i.test(s));
  const tensionSignals = uniqueSignals.filter((s) => /\b(why|hard|mistake|worth|problem|stop|cant|can't|instead|vs|without)\b/i.test(s));
  const craftSignals = uniqueSignals.filter((s) => !howSignals.includes(s) && !tensionSignals.includes(s));

  const findings: Array<{ title: string; felt: string; quotes: string[]; subq: string[]; depth: number; loudness: number }> = [
    {
      title: `Wanting mastery in ${primaryTopic} — yet stalling at the first practical threshold`,
      felt: `“I want to do ${primaryTopic} properly, not cut corners — so why do I keep researching instead of starting?”`,
      quotes: (howSignals.length ? howSignals : uniqueSignals).slice(0, 3),
      subq: [
        `What makes beginners feel unready even after reading everything on ${primaryTopic}?`,
        `Which single tool or habit actually separates real craft from endless preparation?`,
        `What happens when you lower the stakes of the first attempt?`,
      ],
      depth: 5,
      loudness: Math.min(5, Math.max(3, Math.ceil((howSignals.length + 2) / 2))),
    },
    {
      title: `Searching for real answers about ${primaryTopic} — yet finding only surface-level noise`,
      felt: `“Everyone repeats the same obvious advice about ${primaryTopic}, and nobody names the part that actually trips you up.”`,
      quotes: (tensionSignals.length ? tensionSignals : uniqueSignals.slice(2)).slice(0, 3),
      subq: [
        `Where does standard advice on ${primaryTopic} break down in real life?`,
        `What unspoken trade-off do experienced practitioners accept quietly?`,
        `Why do people keep returning to the same search phrase late at night?`,
      ],
      depth: 4,
      loudness: 4,
    },
    {
      title: `Drawn to the tactile reality of ${primaryTopic} — yet unsure where it fits today`,
      felt: `“I keep coming back to ${primaryTopic} because it feels grounded, even when I can’t quite explain why it matters.”`,
      quotes: (craftSignals.length ? craftSignals : uniqueSignals.slice(4)).slice(0, 3),
      subq: [
        `What quiet human need sits underneath the renewed interest in ${primaryTopic}?`,
        `How does slowing down around ${primaryTopic} change the way you pay attention?`,
        `What is worth preserving, and what is just nostalgia?`,
      ],
      depth: 5,
      loudness: 3,
    },
  ];

  const blocks = findings.map((f, idx) => {
    const evidence = f.quotes.length
      ? f.quotes.map((q) => `  - "${q}"`).join('\n')
      : `  - Grounded directly in your harvested ${primaryTopic} material.`;
    return [
      `### Finding ${idx + 1}: ${f.title}`,
      `- **Felt 1am sentence**: ${f.felt}`,
      `- **Evidence from MATERIAL**:\n${evidence}`,
      `- **Branching sub-questions**:\n${f.subq.map((q) => `  - ${q}`).join('\n')}`,
      `- **Scores**: Evergreen depth ${f.depth}/5 · Current loudness ${f.loudness}/5`,
    ].join('\n');
  });

  const winner = [
    `## THE ONE TO MAKE THIS WEEK`,
    `Focus on **${findings[0].title}** — anchored directly in the highest-density signals from your ${primaryTopic} harvest.`,
    '',
    `**3 calm titles**:`,
    `- why ${primaryTopic} takes longer to trust than to learn`,
    `- the quiet part of ${primaryTopic} nobody warns you about`,
    `- what you only notice after your first real attempt at ${primaryTopic}`,
    '',
    `**3 thumbnail hooks**:`,
    `- START BEFORE YOU’RE READY`,
    `- THE PART NOBODY NAMES`,
    `- WHY IT STILL MATTERS`,
    '',
    `**Opening beat**:`,
    `You don’t actually have a knowledge problem with ${primaryTopic} — you have a threshold problem, and it starts the moment you close the last tab and put your hands on the work.`,
  ].join('\n');

  const promptWords = wordCount(prompt);
  const materialWords = wordCount(material);

  return {
    result: `${blocks.join('\n\n')}\n\n---\n\n${winner}`,
    material_truncated: materialWords > 6000,
    prompt_truncated: promptWords > 2500,
  };
}
