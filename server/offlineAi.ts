/* Quiet Shelf — Manuscript-grounded editorial intelligence for Blurb,
   Promote, Story Map (Scan, Map, Imagine), and Scout (Hybrid Live Autocomplete
   + Topic-Adaptive Editorial Synthesis). */

export type BlurbTone = 'literary' | 'punchy' | 'warm' | 'mysterious';
export type BlurbLength = 'short' | 'medium' | 'full';
export type ImagineMode = 'seed' | 'full' | 'prompts';

/* ── Shared linguistic helpers ────────────────────────────────────────── */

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
  'here', 'also', 'well', 'will', 'does', 'didnt', 'dont', 'cant', 'wont', 'into',
  'onto', 'upon', 'almost', 'already', 'another', 'other', 'might', 'must', 'shall',
  'seemed', 'started', 'began', 'tried', 'wanted', 'needed', 'going', 'doing', 'making',
  'getting', 'coming', 'taking', 'looking', 'trying', 'things', 'thing', 'people', 'really',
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
  /\b(?:Harbor|Harbour|Manor|House|Hall|Street|Road|Lane|Avenue|Square|Bridge|Station|Island|Isle|Bay|Cove|Point|Cape|Woods|Forest|Valley|Village|Town|City|Port|Tower|Castle|Abbey|Hotel|Inn|Tavern|Cafe|Library|Bookshop|Lighthouse|Pier|Quay|Dock|Shore|Coast|Ridge|Peak|Mountain|River|Lake|Sea|Ocean|Park|Garden|Square|Alley|Court|Market|Hospital|University|College|School|Church|Cathedral|Chapel|Station|Clinic|Estate|Cottage|Farm|Mill|Point)\b/;

const HONORIFIC_RE = /\b(Dr\.|Mr\.|Mrs\.|Ms\.|Miss|Captain|Capt\.|Inspector|Detective|Professor|Prof\.|Lady|Lord|Sir|Father|Sister|Brother|Aunt|Uncle|Mayor|Judge|Sergeant|Sgt\.|Lieutenant|Colonel|General)\s+([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)/g;

const DIALOGUE_SPEAKER_RE =
  /(?:["”’]\s*(?:said|asked|whispered|murmured|replied|answered|called|shouted|muttered|added|sighed|laughed|cried|insisted|warned|offered|snapped|breathed)\s+([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)|["”’]\s*([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)\s+(?:said|asked|whispered|murmured|replied|answered|called|shouted|muttered|added|sighed|laughed|cried|insisted|warned|offered|snapped|breathed))/g;

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitParagraphs(text: string): string[] {
  return text
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?…]["”’]?)\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 10);
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function extractTopKeywords(text: string, limit = 10): string[] {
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

function extractKeyPhrases(text: string, limit = 8): string[] {
  const tokens = (text.toLowerCase().match(/[a-z]{3,}/g) || []);
  const bigrams = new Map<string, number>();
  for (let i = 0; i < tokens.length - 1; i++) {
    const a = tokens[i];
    const b = tokens[i + 1];
    if (STOP_WORDS.has(a) || STOP_WORDS.has(b)) continue;
    if (a.length < 4 || b.length < 4) continue;
    const phrase = `${a} ${b}`;
    bigrams.set(phrase, (bigrams.get(phrase) || 0) + 1);
  }
  return Array.from(bigrams.entries())
    .filter(([, c]) => c >= 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([p]) => p);
}

function cleanSnippet(s: string, maxLen = 145): string {
  const trimmed = s.replace(/\s+/g, ' ').trim();
  if (trimmed.length <= maxLen) return trimmed;
  const cut = trimmed.slice(0, maxLen).replace(/\s+\S*$/, '');
  return `${cut.replace(/[,;:\-—]+$/, '')}…`;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/* ── Entity & Place Extraction (upgraded NER) ─────────────────────────── */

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

  // 1. High-confidence honorific characters ("Dr. Elias Vance", "Captain Hale")
  for (const m of text.matchAll(HONORIFIC_RE)) {
    const full = `${m[1]} ${m[2]}`.trim();
    if (!PLACE_SUFFIX_RE.test(full)) {
      bump(charScores, full, 6);
    }
  }

  // 2. Dialogue-attributed speakers ("..." said Mara / "..." Mara whispered)
  for (const m of text.matchAll(DIALOGUE_SPEAKER_RE)) {
    const speaker = (m[1] || m[2] || '').trim();
    if (speaker && !PLACE_SUFFIX_RE.test(speaker)) {
      bump(charScores, speaker, 5);
    }
  }

  // 3. Explicit geographic / architectural places
  const placeOfRe =
    /\b(?:port|town|city|village|island|isle|harbor|harbour|bay|kingdom|county|parish|district|coast|streets|hills|valley|shore|shores|village|hamlet|settlement|outpost)\s+of\s+([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)\b/gi;
  for (const m of text.matchAll(placeOfRe)) {
    const candidate = m[1].trim();
    const first = candidate.split(/\s+/)[0];
    if (NAME_STOP.has(candidate) || NAME_STOP.has(first)) continue;
    bump(placeScores, candidate, 8);
  }

  const placeContextRe =
    /\b(?:in|at|to|from|near|across|outside|inside|through|toward|towards|beyond|leaving|reached|arrived at)\s+(?:the\s+)?([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,}){0,2})\b/g;
  for (const m of text.matchAll(placeContextRe)) {
    const candidate = m[1].trim();
    const first = candidate.split(/\s+/)[0];
    if (NAME_STOP.has(candidate) || NAME_STOP.has(first)) continue;
    if (PLACE_SUFFIX_RE.test(candidate)) {
      bump(placeScores, candidate, 6);
    } else if (/^(?:in|at|from|near|across|outside|inside|through|toward|towards)\b/i.test(m[0])) {
      bump(placeScores, candidate, 2);
    }
  }

  // 4. Sentence-level proper nouns with action-verb boosting for people
  const sentences = splitSentences(text);
  const personVerbRe =
    /\b([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)\s+(?:said|asked|whispered|looked|turned|walked|stood|sat|held|knew|felt|watched|opened|closed|handed|reached|smiled|frowned|nodded|shook|paused|waited|remembered|kept|carried|stepped|ran|pulled|pushed|stared|listened|wrote|read|took|gave|left|told|answered|replied|sighed|laughed|wept|hesitated|whispered|spoke|called|discovered|found|noticed)\b/g;

  for (const sent of sentences) {
    for (const m of sent.matchAll(personVerbRe)) {
      const name = m[1].trim();
      if (!PLACE_SUFFIX_RE.test(name)) {
        bump(charScores, name, 4);
      }
    }

    const matches = sent.matchAll(/\b([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,}){0,2})\b/g);
    let idx = 0;
    for (const m of matches) {
      const raw = m[1].trim();
      const first = raw.split(/\s+/)[0];
      const isStart = m.index === 0 && idx === 0;
      idx += 1;
      if (NAME_STOP.has(raw) || NAME_STOP.has(first)) continue;

      if (PLACE_SUFFIX_RE.test(raw)) {
        bump(placeScores, raw, isStart ? 2 : 4);
      } else {
        bump(charScores, raw, isStart ? 1 : 3);
      }
    }
  }

  // Resolve overlap: if a token is strongly a place (place suffix or higher place score), keep in places
  for (const [name, pStat] of placeScores.entries()) {
    const cStat = charScores.get(name);
    if (PLACE_SUFFIX_RE.test(name) || (cStat && pStat.score >= cStat.score)) {
      charScores.delete(name);
    } else if (cStat && cStat.score > pStat.score) {
      placeScores.delete(name);
    }
  }

  // Merge single/partial name tokens into full names or honorific names when present
  const mergeNames = (map: Map<string, { score: number; mentions: number }>, isPlace: boolean): CandidateEntity[] => {
    const sorted = Array.from(map.entries()).sort((a, b) => {
      const lenDiff = b[0].split(/\s+/).length - a[0].split(/\s+/).length;
      if (lenDiff !== 0) return lenDiff;
      return b[1].score - a[1].score;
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
        merged.set(existingFull, {
          score: prev.score + stat.score,
          mentions: prev.mentions + stat.mentions,
        });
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

/* ── Expanded 10-Mood Weighted Lexicon ────────────────────────────────── */

const MOOD_LEXICON: Record<string, RegExp[]> = {
  tense: [
    /\b(storm|blood|shadow|danger|scream|weapon|panic|trap|betray|anger|threat|knife|gun|clash|confront|warning|brace|tight|pulse|shatter|strike|alarm)\b/g,
  ],
  urgent: [
    /\b(run|running|hurry|deadline|midnight|seconds|escape|chase|sprint|rush|before it|too late|now|immediately|racing|urgent|clock|countdown)\b/g,
  ],
  somber: [
    /\b(grief|loss|funeral|empty|tears|goodbye|grave|cold|winter|rain|alone|mourn|ache|ash|sorrow|heavy|faded|hollow|widow|buried|farewell)\b/g,
  ],
  eerie: [
    /\b(ghost|haunt|uneasy|creak|flicker|void|hollow|mirror|watcher|unseen|chill|shiver|corridor|cellar|attic|fog|mist|omen|dread|strange)\b/g,
  ],
  mysterious: [
    /\b(secret|whisper|locked|letter|stranger|disappear|vanish|clue|cipher|key|hidden|unopened|envelope|sealed|footprint|riddle|truth|rumor|alias)\b/g,
  ],
  warm: [
    /\b(warm|laugh|home|kettle|sunlight|morning|smile|gentle|hearth|garden|bread|tea|coffee|candle|comfort|kitchen|soft|golden|amber|shelter)\b/g,
  ],
  intimate: [
    /\b(touch|hand|breath|close|confess|forgive|skin|eyes|quietly|beside|shoulder|leaned|held|heart|tender|promise|belong|stay)\b/g,
  ],
  hopeful: [
    /\b(dawn|light|begin|opening|horizon|spring|bloom|clear|courage|forward|rise|bright|tomorrow|possible|mend|heal|rebuild|free)\b/g,
  ],
  reflective: [
    /\b(memory|remember|years|ago|window|harbor|harbour|sea|watch|journal|photograph|photograph|past|season|silence|stillness|echo|distance)\b/g,
  ],
  contemplative: [
    /\b(wonder|question|meaning|quiet|desk|page|lamp|evening|study|thought|observe|notice|pattern|slow|calm|measure|patient)\b/g,
  ],
};

function detectMoodFromText(text: string): string {
  const lower = text.toLowerCase();
  let bestMood = 'contemplative';
  let bestScore = 0;

  for (const [mood, regexes] of Object.entries(MOOD_LEXICON)) {
    let score = 0;
    for (const re of regexes) {
      const matches = lower.match(re);
      if (matches) score += matches.length;
    }
    // Punctuation energy bonus
    if ((mood === 'tense' || mood === 'urgent') && /!/.test(text)) score += 0.8;
    if ((mood === 'mysterious' || mood === 'contemplative') && /\?/.test(text)) score += 0.6;

    if (score > bestScore) {
      bestScore = score;
      bestMood = mood;
    }
  }
  return bestMood;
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

/* ── 1. Blurb Engine (Sensory Hook Scoring, Genre Comps & Distinct Takes) ── */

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

const COMPS_MATRIX: Record<DetectedGenre, Record<BlurbTone, string[]>> = {
  coastal: {
    literary: ['The Shipping News — Annie Proulx', 'The Light Between Oceans — M.L. Stedman', 'Small Things Like These — Claire Keegan'],
    warm: ['Remarkably Bright Creatures — Shelby Van Pelt', 'The Guernsey Literary and Potato Peel Pie Society — Mary Ann Shaffer', 'The House in the Cerulean Sea — TJ Klune'],
    mysterious: ['The Lamplighters — Emma Stonex', 'Rebecca — Daphne du Maurier', 'The Shadow of the Wind — Carlos Ruiz Zafón'],
    punchy: ['The Guest List — Lucy Foley', 'And Then There Were None — Agatha Christie', 'The Woman in Cabin 10 — Ruth Ware'],
  },
  gothic: {
    literary: ['Rebecca — Daphne du Maurier', 'The Little Stranger — Sarah Waters', 'We Have Always Lived in the Castle — Shirley Jackson'],
    warm: ['The Forgotten Garden — Kate Morton', 'The Thirteenth Tale — Diane Setterfield', 'Garden Spells — Sarah Addison Allen'],
    mysterious: ['Mexican Gothic — Silvia Moreno-Garcia', 'Piranesi — Susanna Clarke', 'The Turn of the Key — Ruth Ware'],
    punchy: ['Home Before Dark — Riley Sager', 'The Silent Patient — Alex Michaelides', 'Lock Every Door — Riley Sager'],
  },
  mystery: {
    literary: ['In the Woods — Tana French', 'The Secret History — Donna Tartt', 'The Name of the Rose — Umberto Eco'],
    warm: ['The Thursday Murder Club — Richard Osman', 'Still Life — Louise Penny', 'Magpie Murders — Anthony Horowitz'],
    mysterious: ['The 7½ Deaths of Evelyn Hardcastle — Stuart Turton', 'The Shadow of the Wind — Carlos Ruiz Zafón', 'Sharp Objects — Gillian Flynn'],
    punchy: ['Gone Girl — Gillian Flynn', 'The Silent Patient — Alex Michaelides', 'The Girl on the Train — Paula Hawkins'],
  },
  historical: {
    literary: ['The Remains of the Day — Kazuo Ishiguro', 'All the Light We Cannot See — Anthony Doerr', 'Atonement — Ian McEwan'],
    warm: ['A Gentleman in Moscow — Amor Towles', 'The Bookshop of Yesterdays — Amy Meyerson', 'The Chilbury Ladies’ Choir — Jennifer Ryan'],
    mysterious: ['The Historian — Elizabeth Kostova', 'The Miniaturist — Jessie Burton', 'Fingersmith — Sarah Waters'],
    punchy: ['The Nightingale — Kristin Hannah', 'The Alice Network — Kate Quinn', 'City of Thieves — David Benioff'],
  },
  scifi: {
    literary: ['Station Eleven — Emily St. John Mandel', 'Never Let Me Go — Kazuo Ishiguro', 'The Left Hand of Darkness — Ursula K. Le Guin'],
    warm: ['A Psalm for the Wild-Built — Becky Chambers', 'Project Hail Mary — Andy Weir', 'The Long Way to a Small, Angry Planet — Becky Chambers'],
    mysterious: ['Annihilation — Jeff VanderMeer', 'Piranesi — Susanna Clarke', 'The City & The City — China Miéville'],
    punchy: ['Dark Matter — Blake Crouch', 'Recursion — Blake Crouch', 'Wool — Hugh Howey'],
  },
  domestic: {
    literary: ['Gilead — Marilynne Robinson', 'Olive Kitteridge — Elizabeth Strout', 'The Dutch House — Ann Patchett'],
    warm: ['A Man Called Ove — Fredrik Backman', 'Eleanor Oliphant Is Completely Fine — Gail Honeyman', 'The Midnight Library — Matt Haig'],
    mysterious: ['Little Fires Everywhere — Celeste Ng', 'The Paper Palace — Miranda Cowley Heller', 'Big Little Lies — Liane Moriarty'],
    punchy: ['None of This Is True — Lisa Jewell', 'The Last Thing He Told Me — Laura Dave', 'Verity — Colleen Hoover'],
  },
  thriller: {
    literary: ['The Sympathizer — Viet Thanh Nguyen', 'The Talented Mr. Ripley — Patricia Highsmith', 'No Country for Old Men — Cormac McCarthy'],
    warm: ['Finlay Donovan Is Killing It — Elle Cosimano', 'The Maid — Nita Prose', 'Anxious People — Fredrik Backman'],
    mysterious: ['Before I Go to Sleep — S.J. Watson', 'Behind Closed Doors — B.A. Paris', 'The Woman in the Window — A.J. Finn'],
    punchy: ['Dark Matter — Blake Crouch', 'Gone Girl — Gillian Flynn', 'I Am Pilgrim — Terry Hayes'],
  },
  literary: {
    literary: ['The Remains of the Day — Kazuo Ishiguro', 'Gilead — Marilynne Robinson', 'Small Things Like These — Claire Keegan'],
    warm: ['A Man Called Ove — Fredrik Backman', 'The House in the Cerulean Sea — TJ Klune', 'Before the Coffee Gets Cold — Toshikazu Kawaguchi'],
    mysterious: ['The Shadow of the Wind — Carlos Ruiz Zafón', 'Piranesi — Susanna Clarke', 'The Secret History — Donna Tartt'],
    punchy: ['The Silent Patient — Alex Michaelides', 'Dark Matter — Blake Crouch', 'Tomorrow, and Tomorrow, and Tomorrow — Gabrielle Zevin'],
  },
};

function detectGenre(text: string): DetectedGenre {
  let best: DetectedGenre = 'literary';
  let bestCount = 0;
  for (const [genre, re] of Object.entries(GENRE_SIGNALS) as Array<[DetectedGenre, RegExp]>) {
    const matches = text.match(re);
    const count = matches ? matches.length : 0;
    if (count > bestCount) {
      bestCount = count;
      best = genre;
    }
  }
  return bestCount >= 2 ? best : 'literary';
}

function scoreHookSentence(sentence: string, castNames: string[]): number {
  const wc = wordCount(sentence);
  let score = 0;
  if (wc >= 9 && wc <= 28) score += 3;
  else if (wc >= 6 && wc <= 36) score += 1;
  else score -= 2;

  if (/[—–:;?]/.test(sentence)) score += 1.5;
  if (/"|“/.test(sentence)) score += 1.2;
  if (/(never|before|until|secret|truth|promise|last|night|first|left|found|vanished|forgot|kept|waited|broken|quiet|door|letter|key)/i.test(sentence)) {
    score += 2.2;
  }
  if (castNames.some((n) => sentence.includes(n.split(/\s+/)[0]))) score += 1.5;
  if (/^(chapter|part|prologue|epilogue|\d+)/i.test(sentence)) score -= 5;
  return score;
}

export function generateOfflineBlurb(params: {
  manuscript: string;
  tone: BlurbTone;
  length: BlurbLength;
  storyMap?: StoryMapPayload | null;
}) {
  const { manuscript, tone, length, storyMap } = params;
  const sentences = splitSentences(manuscript);
  const entities = extractStoryEntities(manuscript);
  const topWords = extractTopKeywords(manuscript, 12);
  const keyPhrases = extractKeyPhrases(manuscript, 6);
  const genre = detectGenre(manuscript);

  const mapChars = storyMap?.characters || [];
  const cast = mapChars.length
    ? mapChars.map((c) => c.name)
    : entities.characters.map((c) => c.name);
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

  const leadArcHint = mapChars[0]?.arc
    ? cleanSnippet(mapChars[0].arc.replace(/^Later returns around:\s*/i, ''), 95)
    : '';
  const leadRel = mapChars[0]?.relationships?.[0];
  const relTypeWord =
    leadRel?.type === 'family'
      ? 'blood ties'
      : leadRel?.type === 'love'
        ? 'an unfinished love'
        : leadRel?.type === 'tension' || leadRel?.type === 'rival'
          ? 'a sharp, unspoken rivalry'
          : 'an uneasy loyalty';

  // Pick the best opening hook sentence (first 35% of text) and turning-point sentence (middle 40%)
  const openingWindow = sentences.slice(0, Math.max(3, Math.floor(sentences.length * 0.35)));
  const middleWindow = sentences.slice(
    Math.floor(sentences.length * 0.35),
    Math.max(4, Math.floor(sentences.length * 0.85)),
  );

  const bestHook =
    openingWindow
      .slice()
      .sort((a, b) => scoreHookSentence(b, cast) - scoreHookSentence(a, cast))[0] ||
    sentences[0] ||
    'Everything shifts in the space between one quiet hour and the next.';

  const bestTurn =
    middleWindow
      .filter((s) => s !== bestHook)
      .sort((a, b) => scoreHookSentence(b, cast) - scoreHookSentence(a, cast))[0] ||
    sentences[Math.floor(sentences.length / 2)] ||
    'What begins as an ordinary return soon uncovers a truth no one was prepared to name.';

  const motifA = topWords[0] || 'memory';
  const motifB = topWords[1] || 'belonging';
  const motifC = topWords[2] || 'silence';
  const motifPair = `${motifA} and ${motifB}`;
  const hookQuote = cleanSnippet(bestHook, 125);
  const turnQuote = cleanSnippet(bestTurn, 125);

  const secondClause = second
    ? `When ${second} re-enters the picture — carrying ${relTypeWord} that neither of them has ever fully settled —`
    : `When an unexpected crack opens in the quiet routine ${lead} has worked so hard to defend,`;

  // Build 3 genuinely distinct back-cover takes tailored to tone & length
  const buildTake1Character = (): string => {
    const p1 =
      tone === 'punchy'
        ? `${lead} had a plan for surviving ${setting}. It breaks on page one.`
        : tone === 'warm'
          ? `In ${setting}, ${lead} has learned how to keep life small, steady, and carefully arranged around ${motifPair}.`
          : tone === 'mysterious'
            ? `In ${setting}, ${lead} knows better than to disturb what lies beneath ${motifPair} — until the past refuses to stay quiet.`
            : `Set against ${setting}, this intimate portrait follows ${lead} at the threshold where ${motifPair} can no longer be held at arm’s length.`;

    const p2 = `${secondClause} every carefully kept boundary starts to give way. ${leadArcHint ? leadArcHint : `Soon ${lead} is forced to weigh loyalty against the truth waiting behind ${motifC}.`}`;

    const p3 =
      tone === 'punchy'
        ? `Sharp, urgent, and unsparing: once the first piece moves, there is no way back to who they were before.`
        : tone === 'warm'
          ? `Tender and deeply observed, it is a story about the ordinary graces that find us when we finally stop guarding the door.`
          : tone === 'mysterious'
            ? `“${hookQuote}” — And in a world where every silence protects someone, the cost of knowing may be steeper than the lie.`
            : `“${hookQuote}” — Luminous and unhurried, it asks what endures once certainty falls away.`;

    if (length === 'short') return `${p1}\n\n${p2}`;
    if (length === 'medium') return `${p1}\n\n${p2}\n\n${p3}`;
    return `${p1}\n\n${p2}\n\nFrom the opening pulse (“${hookQuote}”) to the moment the floor shifts (“${turnQuote}”), every chapter draws tighter around ${lead}${second ? ` and ${second}` : ''}.\n\n${p3}`;
  };

  const buildTake2Atmosphere = (): string => {
    const p1 = `“${hookQuote}”`;
    const p2 =
      tone === 'punchy'
        ? `${setting} looks calm from the outside. Inside, ${lead}${second ? ` and ${second}` : ''} are running out of room to keep pretending that ${motifA} didn’t change everything.`
        : tone === 'warm'
          ? `Some places hold our memories longer than we do. In ${setting}, the everyday cadence of ${motifPair} draws ${lead}${second ? ` back toward ${second}` : ''} — and toward a second chance neither saw coming.`
          : tone === 'mysterious'
            ? `Every corner of ${setting} remembers a different version of what happened. As ${lead} traces the thread linking ${motifA}, ${motifB}, and ${motifC}, each answer reveals another locked door.`
            : `Between the hush of ${setting} and the unspoken weight of ${motifPair}, ${lead} walks a narrow line between preservation and reckoning.`;

    const p3 =
      length === 'full'
        ? `As ${turnQuote.charAt(0).toLowerCase() + turnQuote.slice(1)} ${lead} must decide whether peace is worth the price of silence — or whether speaking the truth is the only way home.`
        : `For readers drawn to ${genre === 'literary' ? tone : `${tone} ${genre}`} fiction that lingers long after the final page.`;

    if (length === 'short') return `${p1}\n\n${p2}`;
    return `${p1}\n\n${p2}\n\n${p3}`;
  };

  const buildTake3Stakes = (): string => {
    const p1 =
      tone === 'punchy'
        ? `One decision. One reckoning in ${setting}. And ${lead} is done looking the other way.`
        : tone === 'mysterious'
          ? `No one in ${setting} speaks freely about ${motifA} anymore — which is precisely why ${lead} can’t let it go.`
          : tone === 'warm'
            ? `Sometimes the life we meant to keep safe is the very thing waiting to be opened. For ${lead}, a season of ${motifPair} turns an ordinary crossroads into a quiet homecoming.`
            : `What do we owe the people we tried to protect — and what do we owe ourselves? For ${lead}, the answer waits inside ${setting}.`;

    const p2 = second
      ? `Caught between ${second} and a history shaped by ${motifPair}, ${lead} faces a choice that will redraw every bond they thought was permanent.`
      : `Surrounded by the echoes of ${motifPair}, ${lead} must confront the one chapter left unfinished before time makes the decision for them.`;

    const p3 = `Anchored by vivid scenes (“${turnQuote}”), this ${tone} story builds quiet emotional gravity until the final line.`;

    if (length === 'short') return `${p1}\n\n${p2}`;
    if (length === 'medium') return `${p1}\n\n${p2}\n\n${p3}`;
    return `${p1}\n\n${p2}\n\n${p3}\n\nUnflinching, human, and richly textured, it invites readers into ${setting} and refuses to let them leave unchanged.`;
  };

  const variants = [buildTake1Character(), buildTake2Atmosphere(), buildTake3Stakes()];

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

  const short_description = `${variants[0].split('\n\n')[0]} A ${tone} ${genre === 'literary' ? '' : `${genre} `}story centered on ${motifPair}.`.replace(/\s+/g, ' ');

  const query_paragraph = `Complete and character-driven, this ${tone} ${genre === 'literary' ? 'contemporary' : genre} work follows ${lead}${second ? ` and ${second}` : ''} in ${setting} as ${motifPair} collide with long-held loyalties. Readers of ${(COMPS_MATRIX[genre][tone] || COMPS_MATRIX.literary.literary)[0].split(' — ')[0]} will recognize its emotional precision, grounded sensory detail, and steady narrative tension.`;

  const genreKeywords: Record<DetectedGenre, string[]> = {
    coastal: ['coastal fiction', 'seaside atmosphere', 'maritime drama'],
    gothic: ['atmospheric gothic', 'family secrets', 'haunted house fiction'],
    mystery: ['slow-burn mystery', 'amateur sleuth', 'whodunit fiction'],
    historical: ['historical fiction', 'period drama', 'generational saga'],
    scifi: ['speculative fiction', 'literary sci-fi', 'near-future drama'],
    domestic: ['domestic drama', 'family saga', 'intimate character study'],
    thriller: ['psychological suspense', 'high-stakes thriller', 'page-turner'],
    literary: ['literary fiction', 'character-driven novel', 'book club fiction'],
  };

  const keywords = Array.from(
    new Set([
      ...genreKeywords[genre].slice(0, 2),
      `${tone} fiction`,
      ...keyPhrases.slice(0, 3),
      `${motifA} and ${motifB}`,
      places[0] ? `set in ${places[0].toLowerCase()}` : 'atmospheric storytelling',
    ]),
  ).slice(0, 7);

  return {
    back_cover: variants[0],
    back_cover_variants: variants,
    taglines,
    short_description,
    keywords,
    query_paragraph,
    comps: COMPS_MATRIX[genre][tone] || COMPS_MATRIX.literary.literary,
  };
}

/* ── 2. Promote Studio (Semantic Beat Pacing & Filmable B-Roll Engine) ── */

export const NARRATION_WPM = 150;

export function cleanTranscript(raw: string): { cleaned: string; detectedTitle: string } {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  let detectedTitle = '';
  const kept: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (/^\[(?:music|pause|sfx|intro|outro|b-?roll|cut).*?\]$/i.test(trimmed)) continue;
    if (/^\d{1,2}:\d{2}(?::\d{2})?(?:\s*[-–]\s*\d{1,2}:\d{2}(?::\d{2})?)?$/.test(trimmed)) continue;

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
    const pw = wordCount(para);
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

interface VisualCueRule {
  pattern: RegExp;
  shot: string;
}

const CONCRETE_VISUAL_RULES: VisualCueRule[] = [
  { pattern: /\b(sea|ocean|harbor|harbour|shore|wave|tide|coast|pier|lighthouse)\b/i, shot: 'misty coastal harbor waves dusk wide shot' },
  { pattern: /\b(rain|storm|thunder|drizzle|wet|puddle|umbrella)\b/i, shot: 'raindrops on glass window moody close up' },
  { pattern: /\b(forest|woods|trees|pine|trail|branch|leaves|mist)\b/i, shot: 'misty pine forest morning light slow pan' },
  { pattern: /\b(letter|envelope|pen|ink|journal|diary|notebook|write|writing|page)\b/i, shot: 'hands writing letter warm desk lamp close up' },
  { pattern: /\b(book|shelf|library|bookshop|reading|novel|chapter|manuscript)\b/i, shot: 'open vintage book wooden table warm light' },
  { pattern: /\b(tea|coffee|kettle|cup|mug|kitchen|breakfast|table)\b/i, shot: 'steaming tea cup wooden kitchen table morning light' },
  { pattern: /\b(train|station|railway|platform|car|road|highway|drive|bus|bridge)\b/i, shot: 'empty train platform twilight cinematic tracking shot' },
  { pattern: /\b(city|street|alley|traffic|neon|sidewalk|subway|apartment)\b/i, shot: 'wet city street evening reflections bokeh' },
  { pattern: /\b(fire|hearth|candle|flame|lamp|lantern|ember|glow)\b/i, shot: 'flickering candle flame dark wooden room close up' },
  { pattern: /\b(clock|watch|time|hour|midnight|minute|seconds|deadline)\b/i, shot: 'vintage wristwatch ticking macro low light' },
  { pattern: /\b(window|curtain|glass|outside|sunlight|dawn|sunset|dusk)\b/i, shot: 'sunlight shadows moving across bedroom curtain' },
  { pattern: /\b(door|key|lock|hallway|corridor|stairs|attic|cellar|room)\b/i, shot: 'hand turning brass doorknob dim hallway' },
  { pattern: /\b(snow|winter|frost|ice|cold|breath)\b/i, shot: 'snow falling quietly streetlamp night slow motion' },
  { pattern: /\b(photograph|photo|camera|memory|album|frame|mirror)\b/i, shot: 'hands holding old photograph soft natural light' },
  { pattern: /\b(phone|screen|laptop|typing|message|email|text|notification)\b/i, shot: 'person typing laptop late night desk lamp' },
  { pattern: /\b(crowd|party|office|meeting|work|desk|burnout|commute)\b/i, shot: 'lone person standing blurred commuters slow motion' },
  { pattern: /\b(garden|flower|spring|bloom|field|meadow|grass|hill)\b/i, shot: 'wildflowers swaying golden hour breeze close up' },
  { pattern: /\b(night|stars|moon|dark|sleep|insomnia|ceiling|bed)\b/i, shot: 'person awake looking out bedroom window night' },
];

const MOOD_CAMERA_STYLE: Record<string, { establishing: string; texture: string; pacingMaxWords: number }> = {
  tense: {
    establishing: 'dramatic chiaroscuro hallway shadow handheld',
    texture: 'nervous hands tapping wooden table tight close up',
    pacingMaxWords: 24,
  },
  urgent: {
    establishing: 'footsteps moving fast wet city pavement tracking shot',
    texture: 'blurred night streetlights passing car window',
    pacingMaxWords: 22,
  },
  somber: {
    establishing: 'empty quiet room rain streaking window pane',
    texture: 'dust motes drifting cold afternoon window light',
    pacingMaxWords: 38,
  },
  eerie: {
    establishing: 'foggy empty lane single amber streetlamp night',
    texture: 'curtain swaying open window dusk silhouette',
    pacingMaxWords: 28,
  },
  mysterious: {
    establishing: 'lone silhouette walking foggy street twilight',
    texture: 'sealed paper envelope desk shadow macro',
    pacingMaxWords: 30,
  },
  warm: {
    establishing: 'golden morning sunlight pouring wooden kitchen table',
    texture: 'warm lamp glow cozy reading chair slow pan',
    pacingMaxWords: 38,
  },
  intimate: {
    establishing: 'two coffee cups quiet table soft window light',
    texture: 'gentle hands resting linen cloth shallow depth of field',
    pacingMaxWords: 36,
  },
  hopeful: {
    establishing: 'clear sunrise over quiet horizon wide aerial',
    texture: 'morning sun breaking through clouds warm flare',
    pacingMaxWords: 34,
  },
  reflective: {
    establishing: 'person looking out train window countryside dusk',
    texture: 'ripples across calm evening water slow motion',
    pacingMaxWords: 40,
  },
  contemplative: {
    establishing: 'quiet study desk warm amber lamp evening',
    texture: 'pages turning slowly sunlit wooden table',
    pacingMaxWords: 36,
  },
};

function buildVisualTermsForExcerpt(
  excerpt: string,
  mood: string,
  matchedChars: StoryMapCharacter[],
): string[] {
  const terms: string[] = [];
  const style = MOOD_CAMERA_STYLE[mood] || MOOD_CAMERA_STYLE.contemplative;

  // 1. Concrete visual cues directly matched from the beat's imagery
  for (const rule of CONCRETE_VISUAL_RULES) {
    if (rule.pattern.test(excerpt)) {
      terms.push(rule.shot);
      if (terms.length >= 2) break;
    }
  }

  // 2. Story Map character appearance / wardrobe / place grounding
  if (matchedChars.length > 0) {
    const c = matchedChars[0];
    const wardrobe = c.texture?.clothing
      ? (c.texture.clothing.toLowerCase().match(/\b(coat|jacket|dress|scarf|sweater|boots|hat|glasses|linen|wool|apron)\b/)?.[0] || '')
      : '';
    const moodPort =
      mood === 'warm' || mood === 'hopeful'
        ? 'soft golden light'
        : mood === 'tense' || mood === 'urgent'
          ? 'dramatic low key lighting'
          : 'pensive window light';
    terms.push(
      wardrobe
        ? `person wearing ${wardrobe} portrait ${moodPort}`
        : `pensive person editorial portrait ${moodPort}`,
    );
  }

  // 3. Mood-matched establishing & texture b-roll (always concrete & filmable)
  terms.push(style.establishing);
  terms.push(style.texture);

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
  const paragraphs = splitParagraphs(chunk);
  const castChars = storyMap?.characters || [];
  const grouped: string[] = [];

  // Respect paragraph boundaries and vary cut length by emotional pacing
  for (const para of paragraphs.length ? paragraphs : [chunk.trim()]) {
    const sentences = splitSentences(para);
    if (sentences.length === 0) {
      if (para.trim()) grouped.push(para.trim());
      continue;
    }

    let cur = '';
    for (const s of sentences) {
      const candidate = cur ? `${cur} ${s}` : s;
      const curMood = detectMoodFromText(cur || s);
      const maxWords = (MOOD_CAMERA_STYLE[curMood] || MOOD_CAMERA_STYLE.contemplative).pacingMaxWords;
      if (cur && wordCount(candidate) > maxWords) {
        grouped.push(cur);
        cur = s;
      } else {
        cur = candidate;
      }
    }
    if (cur) grouped.push(cur);
  }

  if (grouped.length === 0 && chunk.trim()) grouped.push(chunk.trim());

  const segments: MappedChunkSegment[] = grouped.map((excerpt) => {
    const wc = Math.max(1, wordCount(excerpt));
    const mood = detectMoodFromText(excerpt);
    const lower = ` ${excerpt.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
    const matchedChars = castChars.filter((c) => {
      const tokens = c.name.toLowerCase().split(/\s+/).filter((t) => t.length >= 3);
      return tokens.some((tok) => lower.includes(` ${tok} `));
    });
    const matchedCast = matchedChars.map((c) => c.name);

    return {
      script_text: excerpt,
      search_terms: buildVisualTermsForExcerpt(excerpt, mood, matchedChars),
      clip_duration_seconds: Math.max(3, Math.round((wc / NARRATION_WPM) * 60)),
      mood,
      cast: matchedCast,
      needs_remap: false,
    };
  });

  const firstWords = (grouped[0] || 'Your Story')
    .split(/\s+/)
    .slice(0, 7)
    .join(' ')
    .replace(/[.,;:!?—–]+$/, '');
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
      const segWords = Math.max(1, wordCount(seg.script_text));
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

/* ── 3. Story Map (Precision Mirror + Dynamic Seed-Grounded Imagine) ──── */

export function scanStoryEntitiesOffline(manuscript: string) {
  const { characters, places } = extractStoryEntities(manuscript);
  return {
    characters: characters.map((c) => c.name).slice(0, 7),
    places: places.map((p) => p.name).slice(0, 6),
  };
}

const TRAIT_PATTERNS: Array<{ trait: string; re: RegExp }> = [
  { trait: 'observant', re: /\b(watched|noticed|studied|counted|listened|observed|spotted|eyes)\b/i },
  { trait: 'guarded', re: /\b(hid|withheld|silence|refused|locked|kept quiet|careful|hesitated|guarded)\b/i },
  { trait: 'restless', re: /\b(paced|ran|hurried|couldn’t sit|couldn't sit|edge|impatient|wandered|left)\b/i },
  { trait: 'tender', re: /\b(gentle|soft|held|warm|kettle|smiled|comfort|steadied|kind|touched)\b/i },
  { trait: 'resolute', re: /\b(insisted|decided|promised|stood firm|marched|demanded|swore|determined)\b/i },
  { trait: 'sharp-tongued', re: /\b(snapped|scoffed|dryly|bitter|cut in|retorted|argued|challenged)\b/i },
  { trait: 'haunted by the past', re: /\b(remembered|years ago|regret|ghost|old letter|used to|never forgot)\b/i },
];

function extractCharacterProfile(name: string, sentences: string[]) {
  const tokens = name.split(/\s+/).filter((t) => !/^(Dr|Mr|Mrs|Ms|Miss|Capt|Prof|Sgt)\.?$/i.test(t));
  const primaryToken = tokens[0] || name;
  const lastToken = tokens.length > 1 ? tokens[tokens.length - 1] : '';
  const matchRe = new RegExp(
    `\\b(?:${escapeRegex(primaryToken)}${lastToken ? `|${escapeRegex(lastToken)}` : ''})\\b`,
  );

  const mentionIndices: number[] = [];
  const mentions: string[] = [];
  sentences.forEach((s, idx) => {
    if (matchRe.test(s)) {
      mentionIndices.push(idx);
      mentions.push(s);
    }
  });

  const texture: StoryMapCharacter['texture'] = {};
  const traitCounts = new Map<string, number>();

  for (const s of mentions) {
    const low = s.toLowerCase();
    for (const tp of TRAIT_PATTERNS) {
      if (tp.re.test(s)) {
        traitCounts.set(tp.trait, (traitCounts.get(tp.trait) || 0) + 1);
      }
    }
    if (!texture.clothing && /\b(coat|jacket|dress|shirt|hat|boots|scarf|suit|sweater|apron|glasses|sleeves|gloves|cloak|uniform)\b/.test(low)) {
      texture.clothing = cleanSnippet(s, 120);
    }
    if (!texture.appearance && /\b(hair|eyes|tall|short|hands|beard|scar|pale|grey|gray|voice|smile|face|shoulders|wrinkled|freckles)\b/.test(low)) {
      texture.appearance = cleanSnippet(s, 120);
    }
    if (!texture.notable_objects && /\b(key|letter|watch|book|map|cup|kettle|lamp|lantern|ring|notebook|photograph|knife|bag|ledger|compass|envelope|violin|locket)\b/.test(low)) {
      texture.notable_objects = cleanSnippet(s, 120);
    }
    if (!texture.associated_places && /\b(kitchen|harbor|harbour|house|room|office|cafe|station|road|garden|shore|lighthouse|study|street|manor|bookshop|pier|library|bridge)\b/.test(low)) {
      texture.associated_places = cleanSnippet(s, 120);
    }
    if (!texture.habits && /\b(always|never|habit|kept|tapped|folded|checked|bit|rubbed|hummed|paced)\b/.test(low)) {
      texture.habits = cleanSnippet(s, 120);
    }
    if (!texture.routines && /\b(every morning|every night|every evening|at dawn|past midnight|each day|sundays|routine)\b/.test(low)) {
      texture.routines = cleanSnippet(s, 120);
    }
  }

  const topTraits = Array.from(traitCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([t]) => t);

  return { mentions, mentionIndices, texture, topTraits };
}

export function mapStoryOffline(manuscript: string): StoryMapPayload {
  const sentences = splitSentences(manuscript);
  const { characters: candidates } = extractStoryEntities(manuscript);

  if (candidates.length === 0) {
    return {
      story_detected: false,
      confidence: 'low',
      note: 'No named characters appeared in this passage — this looks like notes, an essay, or an early sketch. Open the Imagine door below to build a cast from it.',
      fabricated: false,
      characters: [],
    };
  }

  const maxScore = Math.max(1, candidates[0].score);
  const profiles = candidates.slice(0, 7).map((entry) => ({
    entry,
    ...extractCharacterProfile(entry.name, sentences),
  }));

  const chars: StoryMapCharacter[] = profiles.map((prof, idx) => {
    const id = `char_${idx + 1}`;
    const ratio = prof.entry.score / maxScore;
    const importance = Math.max(1, Math.min(5, Math.round(ratio * 4) + 1));
    const role =
      idx === 0
        ? 'protagonist'
        : idx === 1 && profiles.length >= 2
          ? 'key counterpart'
          : importance >= 4
            ? 'major supporting'
            : 'supporting';

    const firstMention = prof.mentions[0] || '';
    const lastMention = prof.mentions.length > 1 ? prof.mentions[prof.mentions.length - 1] : '';

    const traitLead =
      prof.topTraits.length > 0
        ? `${prof.topTraits.map((t, i) => (i === 0 ? t.charAt(0).toUpperCase() + t.slice(1) : t)).join(', ')}`
        : '';

    const personality = traitLead
      ? `${traitLead}. First seen on the page: “${cleanSnippet(firstMention, 125)}”`
      : firstMention
        ? `Grounded directly in the passage: “${cleanSnippet(firstMention, 135)}”`
        : `Named in the passage (${prof.entry.mentions} mention${prof.entry.mentions === 1 ? '' : 's'}).`;

    let arc = '';
    if (lastMention && lastMention !== firstMention) {
      const openingMood = detectMoodFromText(firstMention);
      const closingMood = detectMoodFromText(lastMention);
      const shiftLabel =
        openingMood !== closingMood
          ? `Shifts from ${openingMood} toward ${closingMood} — `
          : 'Returns later in the passage — ';
      arc = `${shiftLabel}“${cleanSnippet(lastMention, 118)}”`;
    }

    return {
      id,
      name: prof.entry.name,
      role,
      importance,
      personality,
      arc,
      texture: prof.texture,
      relationships: [],
    };
  });

  // 2-sentence sliding window co-occurrence relationship detection
  for (let i = 0; i < chars.length; i++) {
    for (let j = i + 1; j < chars.length; j++) {
      const idxA = profiles[i].mentionIndices;
      const idxB = profiles[j].mentionIndices;
      let sharedSentence = '';

      outer: for (const aIdx of idxA) {
        for (const bIdx of idxB) {
          if (Math.abs(aIdx - bIdx) <= 1) {
            sharedSentence =
              aIdx === bIdx
                ? sentences[aIdx]
                : `${sentences[Math.min(aIdx, bIdx)]} ${sentences[Math.max(aIdx, bIdx)]}`;
            break outer;
          }
        }
      }

      if (sharedSentence || (i === 0 && j <= 2)) {
        const low = sharedSentence.toLowerCase();
        let relType = 'connected';
        if (/\b(mother|father|sister|brother|son|daughter|husband|wife|family|uncle|aunt|cousin|child|parent)\b/.test(low)) {
          relType = 'family';
        } else if (/\b(rival|argued|against|betray|enemy|angry|refused|confront|accused|warned|blade|resent)\b/.test(low)) {
          relType = 'tension';
        } else if (/\b(love|kiss|held|married|tender|heart|darling|embraced|beloved)\b/.test(low)) {
          relType = 'love';
        } else if (/\b(taught|mentor|master|apprentice|student|guided|lesson|advice)\b/.test(low)) {
          relType = 'mentor';
        } else if (/\b(friend|helped|together|trusted|ally|partner|shared|side by side)\b/.test(low)) {
          relType = 'ally';
        }

        const note = sharedSentence
          ? `Shared beat: “${cleanSnippet(sharedSentence, 105)}”`
          : `Appears in the same narrative stretch alongside ${chars[j].name}.`;
        chars[i].relationships?.push({ with: chars[j].id, type: relType, note });
      }
    }
  }

  return {
    story_detected: true,
    confidence: chars.length >= 2 && sentences.length >= 4 ? 'high' : 'medium',
    note: `Mapped directly from your manuscript (${chars.length} named figure${chars.length === 1 ? '' : 's'} across ${sentences.length} sentences).`,
    fabricated: false,
    characters: chars,
  };
}

const IMAGINE_ENSEMBLES = [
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
  [
    { name: 'Iris Lindholm', role: 'protagonist', importance: 5, personality: 'Exact, fiercely private, and fluent in reading rooms before anyone speaks.', arc: 'Trades self-protection for a risk that puts her real loyalties on display.', texture: { notable_objects: 'A pocket magnifying glass wrapped in flannel.', habits: 'Copies dates twice in the margins of every notebook.' } },
    { name: 'Gideon Park', role: 'foil', importance: 4, personality: 'Generous with stories, evasive with facts, impossible to dismiss.', arc: 'Discovers that charm cannot outrun the consequence waiting at home.', texture: { clothing: 'A faded olive field jacket with missing brass snaps.' } },
    { name: 'Helena Novak', role: 'antagonist', importance: 4, personality: 'Composed, strategic, and genuinely convinced she is the only adult in the room.', arc: 'Realizes control has cost her the one allegiance she assumed was permanent.', texture: { associated_places: 'The glass conservatory at the east wing.' } },
    { name: 'Samir Patel', role: 'confidant', importance: 3, personality: 'Patient, wry, and better at noticing patterns than keeping secrets.', arc: 'Refuses to stay neutral when the deadline closes in.', texture: { routines: 'Opens the shutters before six even in winter.' } },
    { name: 'Wren Okafor', role: 'catalyst', importance: 3, personality: 'Curious, blunt, and unimpressed by anyone’s prestige.', arc: 'Asks the naive question that breaks a twenty-year stalemate.', texture: { appearance: 'Ink smudge along the left wrist, bright scarf.' } },
  ],
  [
    { name: 'Rowan Bellamy', role: 'protagonist', importance: 5, personality: 'Stubbornly loyal, skeptical of easy comfort, alert to small betrayals.', arc: 'Learns the difference between keeping a vow and keeping a secret.', texture: { associated_places: 'The upstairs landing where every floorboard speaks.' } },
    { name: 'Naomi Cho', role: 'ally', importance: 4, personality: 'Calm under pressure, pragmatic, and quietly furious about wasted time.', arc: 'Steps into the center of a conflict she initially came only to settle.', texture: { notable_objects: 'A folded rail timetable annotated in blue ink.' } },
    { name: 'Victor Alvarez', role: 'rival', importance: 4, personality: 'Measured, persuasive, and always willing to wait out an opponent.', arc: 'Overplays a winning hand when pride overtakes caution.', texture: { clothing: 'Tailored dark overcoat, silver signet ring.' } },
    { name: 'Maud Gallagher', role: 'mentor', importance: 3, personality: 'Sharp-eyed, unsentimental, and keeper of the town’s real ledger.', arc: 'Reveals the piece of history she swore she would carry to her grave.', texture: { habits: 'Lets silence stretch three seconds past comfortable.' } },
    { name: 'Theo Ashby', role: 'catalyst', importance: 3, personality: 'Restless, impulsive, and carrying someone else’s apology.', arc: 'Hands over the evidence that forces everyone to choose a side.', texture: { notable_objects: 'A cracked enamel compass.' } },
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
  const kws = extractTopKeywords(`${nudge} ${manuscript}`, 6);
  const places = extractStoryEntities(manuscript).places.map((p) => p.name);
  const flavor = nudge.trim() || (kws.length ? kws.slice(0, 2).join(' and ') : 'an unspoken turning point');
  const placeAnchor = places[0] || (kws[2] ? `the world of ${kws[2]}` : 'the central setting');
  const seedHash = hashSeed(`${manuscript.slice(0, 180)}|${nudge}|${existing.join(',')}|${reroll ? 'r' : 'n'}`);

  if (mode === 'prompts') {
    const promptBank = [
      {
        question: `Who inside ${placeAnchor} has the most to lose if the truth about ${flavor} comes out tonight?`,
        angle: 'Pressure reveals character faster than backstory ever will.',
      },
      {
        question: `What ordinary object tied to ${kws[0] || flavor} is sitting in plain sight carrying a broken promise?`,
        angle: 'Anchoring emotion in one concrete object keeps scenes grounded and visual.',
      },
      {
        question: `If two people divided by ${flavor} had to share a quiet room for ten minutes, what would they refuse to say?`,
        angle: 'Subtext gives your dialogue gravity without raising anyone’s voice.',
      },
      {
        question: `What well-meaning hesitation accidentally sets the conflict around ${flavor} into motion?`,
        angle: 'Human mistakes create deeper stakes than grand villainy.',
      },
      {
        question: `What does your protagonist believe is permanently settled — right before the opening scene proves them wrong?`,
        angle: 'A sharp opening contrast hooks the reader immediately.',
      },
      {
        question: `Which bystander in ${placeAnchor} knows a small factual detail that contradicts the official version of ${flavor}?`,
        angle: 'Secondary witnesses give the world depth and turn suspicion into momentum.',
      },
      {
        question: `Where does this story go after the confrontation — when the lights are turned down and no one is performing anymore?`,
        angle: 'Quiet aftermath scenes often hold the emotional core of the book.',
      },
    ];
    const shift = seedHash % promptBank.length;
    const rotated = promptBank.slice(shift).concat(promptBank.slice(0, shift)).slice(0, 5);
    return {
      fabricated: true,
      note: `Imagined around “${flavor}” — tailored story questions with no invented people.`,
      prompts: rotated,
    };
  }

  const existingSet = new Set(existing.map((n) => n.toLowerCase()));
  const takeCount = mode === 'full' ? 5 : 3;
  const startSetIdx = (seedHash + (reroll ? 1 : 0)) % IMAGINE_ENSEMBLES.length;

  // Gather candidates across ensembles starting at startSetIdx, excluding any existing names
  const orderedPool = [];
  for (let offset = 0; offset < IMAGINE_ENSEMBLES.length; offset++) {
    const ensemble = IMAGINE_ENSEMBLES[(startSetIdx + offset) % IMAGINE_ENSEMBLES.length];
    for (const c of ensemble) {
      if (!existingSet.has(c.name.toLowerCase())) {
        orderedPool.push(c);
      }
    }
  }

  const chosen = orderedPool.slice(0, takeCount).map((c, idx) => ({
    id: `img_${idx + 1}`,
    name: c.name,
    role: c.role,
    importance: c.importance,
    personality: `${c.personality} Drawn straight into the tension around ${flavor}.`,
    arc: c.arc,
    texture: {
      ...c.texture,
      associated_places: c.texture.associated_places || `Tied to ${placeAnchor}.`,
    },
    relationships: [] as Array<{ with: string; type: string; note: string }>,
  }));

  if (chosen.length >= 2) {
    chosen[0].relationships.push({
      with: chosen[1].id,
      type: 'tension',
      note: `Unfinished history tied directly to ${flavor}.`,
    });
  }
  if (chosen.length >= 3) {
    chosen[0].relationships.push({
      with: chosen[2].id,
      type: 'ally',
      note: `Quiet trust tested inside ${placeAnchor}.`,
    });
  }
  if (chosen.length >= 4) {
    chosen[1].relationships.push({
      with: chosen[3].id,
      type: 'rival',
      note: `Competing stakes over what stays hidden about ${flavor}.`,
    });
  }
  if (chosen.length >= 5) {
    chosen[4].relationships.push({
      with: chosen[0].id,
      type: 'catalyst',
      note: `Brings the detail that breaks the stalemate.`,
    });
  }

  return {
    story_detected: true,
    confidence: 'medium' as const,
    note: `Imagined on request (${mode} mode) around “${flavor}”. Every character here is stamped as Imagined.`,
    fabricated: true,
    characters: chosen,
  };
}

/* ── 4. Scout (Hybrid Live Autocomplete + Topic-Adaptive Synthesis) ───── */

async function fetchJsonWithTimeout(url: string, timeoutMs = 2200): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'QuietShelf/1.0 (Editorial Research)' },
    });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchGoogleSuggest(query: string, youtube = false): Promise<string[]> {
  const dsParam = youtube ? '&ds=yt' : '';
  const url = `https://suggestqueries.google.com/complete/search?client=firefox${dsParam}&q=${encodeURIComponent(query)}`;
  const data = await fetchJsonWithTimeout(url);
  if (Array.isArray(data) && Array.isArray(data[1])) {
    return data[1].map((item) => String(item).trim()).filter(Boolean);
  }
  return [];
}

async function fetchDuckDuckGoSuggest(query: string): Promise<string[]> {
  const url = `https://ac.duckduckgo.com/ac/?q=${encodeURIComponent(query)}&type=list`;
  const data = await fetchJsonWithTimeout(url);
  if (Array.isArray(data) && Array.isArray(data[1])) {
    return data[1].map((item) => String(item).trim()).filter(Boolean);
  }
  return [];
}

function buildAdaptiveOfflineQuestions(seed: string): Record<string, string[]> {
  const s = seed.trim();
  const startsWithQuestion = /^(why|how|what|when|where|is|are|can|should|do|does)\b/i.test(s);

  if (startsWithQuestion) {
    return {
      Google: [
        `${s} reddit`,
        `${s} real examples`,
        `${s} without making it worse`,
      ],
      YouTube: [
        `${s} explained simply`,
        `${s} honest experience`,
        `${s} what nobody tells you`,
      ],
      DuckDuckGo: [
        `${s} long term`,
        `${s} common mistakes`,
        `${s} step by step`,
      ],
    };
  }

  return {
    Google: [
      `why is ${s} so hard to get right`,
      `how to start ${s} when you feel stuck`,
      `${s} mistakes beginners always make`,
    ],
    YouTube: [
      `${s} honest breakdown`,
      `what nobody tells you about ${s}`,
      `how ${s} actually works in practice`,
    ],
    DuckDuckGo: [
      `is ${s} worth it anymore`,
      `${s} vs doing it the simple way`,
      `signs you need a different approach to ${s}`,
    ],
  };
}

export async function harvestScoutHybrid(seeds: string[], sources: string[]) {
  const cleanSeeds = seeds.map((s) => s.trim()).filter(Boolean).slice(0, 4);
  const sections: string[] = [];
  const errors: string[] = [];
  let suggestionCount = 0;
  let liveHits = 0;

  for (const seed of cleanSeeds) {
    const startsWithQ = /^(why|how|what|when|is|are|should|can)\b/i.test(seed);
    const qWhy = startsWithQ ? seed : `why ${seed}`;
    const qHow = startsWithQ ? `${seed} how` : `how to ${seed}`;

    const [gBase, gWhy, ytBase, ddgBase, ddgHow] = await Promise.all([
      fetchGoogleSuggest(seed, false),
      fetchGoogleSuggest(qWhy, false),
      fetchGoogleSuggest(seed, true),
      fetchDuckDuckGoSuggest(seed),
      fetchDuckDuckGoSuggest(qHow),
    ]);

    const googleList = Array.from(new Set([...gBase, ...gWhy])).slice(0, 8);
    const ytList = Array.from(new Set(ytBase)).slice(0, 6);
    const ddgList = Array.from(new Set([...ddgBase, ...ddgHow])).slice(0, 6);

    const hasLive = googleList.length + ytList.length + ddgList.length > 0;
    const lines = [`## Seed: "${seed}"`];

    if (hasLive) {
      liveHits += 1;
      if (googleList.length > 0) {
        lines.push('### Google Autocomplete (live)');
        googleList.forEach((item) => lines.push(`- ${item}`));
        suggestionCount += googleList.length;
      }
      if (ytList.length > 0) {
        lines.push('### YouTube Autocomplete (live)');
        ytList.forEach((item) => lines.push(`- ${item}`));
        suggestionCount += ytList.length;
      }
      if (ddgList.length > 0) {
        lines.push('### DuckDuckGo Autocomplete (live)');
        ddgList.forEach((item) => lines.push(`- ${item}`));
        suggestionCount += ddgList.length;
      }
    } else {
      const fallback = buildAdaptiveOfflineQuestions(seed);
      for (const [engine, picks] of Object.entries(fallback)) {
        lines.push(`### ${engine} Autocomplete (offline expansion)`);
        picks.forEach((item) => lines.push(`- ${item}`));
        suggestionCount += picks.length;
      }
    }

    sections.push(lines.join('\n'));
  }

  if (sources.length > 0) {
    const sourceNames = sources.map((s) => (s.startsWith('r/') ? s : `r/${s}`));
    sections.push(
      `## Community Sources (${sourceNames.join(', ')})\n- Tracked alongside your autocomplete seeds${liveHits > 0 ? ' (live search suggestions captured)' : ' (offline expansion active)'}.`,
    );
  }

  if (cleanSeeds.length > 0 && liveHits === 0) {
    errors.push('Live autocomplete endpoints were unreachable from this environment; used topic-adaptive offline expansion.');
  }

  const material = sections.join('\n\n---\n\n');
  const wordCnt = wordCount(material);

  return {
    material,
    word_count: wordCnt,
    post_count: sources.length,
    suggestion_count: suggestionCount,
    sources,
    errors,
    snapshot: new Date().toISOString(),
  };
}

export function harvestScoutOffline(seeds: string[], sources: string[]) {
  const cleanSeeds = seeds.map((s) => s.trim()).filter(Boolean).slice(0, 4);
  const sections: string[] = [];
  let suggestionCount = 0;

  for (const seed of cleanSeeds) {
    const lines = [`## Seed: "${seed}"`];
    const fallback = buildAdaptiveOfflineQuestions(seed);
    for (const [engine, picks] of Object.entries(fallback)) {
      lines.push(`### ${engine} Autocomplete (offline expansion)`);
      picks.forEach((item) => lines.push(`- ${item}`));
      suggestionCount += picks.length;
    }
    sections.push(lines.join('\n'));
  }

  if (sources.length > 0) {
    sections.push(
      `## Community Notes (${sources.map((s) => `r/${s}`).join(', ')})\n- Topic-adaptive question expansion from your seeds.`,
    );
  }

  const material = sections.join('\n\n---\n\n');
  return {
    material,
    word_count: wordCount(material),
    post_count: 0,
    suggestion_count: suggestionCount,
    sources,
    errors: [] as string[],
    snapshot: new Date().toISOString(),
  };
}

interface QuestionCluster {
  id: string;
  label: string;
  items: string[];
  contradiction: (topic: string, leadQuote: string) => string;
  missingTerm: (topic: string) => string;
}

export function synthesizeScoutOffline(material: string, prompt: string) {
  const matWords = material.split(/\s+/).filter(Boolean);
  const promptWords = prompt.split(/\s+/).filter(Boolean);
  const materialTruncated = matWords.length > 6000;
  const promptTruncated = promptWords.length > 2500;

  // Parse real seeds, bullet lines, and non-header sentences from harvested/pasted material
  const seedHeaders = Array.from(material.matchAll(/^##\s+Seed:\s*"?([^"\n]+)"?/gm)).map((m) => m[1].trim());
  const bulletLines = Array.from(material.matchAll(/^\s*[-*•]\s+(.+)$/gm))
    .map((m) => m[1].trim())
    .filter((line) => line.length >= 8 && !/^tracked alongside|^offline mode/i.test(line));

  const fallbackLines =
    bulletLines.length > 0
      ? bulletLines
      : material
          .split(/\n+/)
          .map((l) => l.trim())
          .filter((l) => l.length >= 16 && !l.startsWith('#') && !l.startsWith('---'));

  const uniqueLines = Array.from(new Set(fallbackLines));
  const topTerms = extractTopKeywords(uniqueLines.join(' '), 8);
  const primaryTopic = seedHeaders[0] || topTerms.slice(0, 2).join(' ') || 'your core subject';
  const secondaryTopic = seedHeaders[1] || topTerms.slice(2, 4).join(' ') || primaryTopic;

  // Cluster actual harvested lines by reader intent / tension
  const buckets: QuestionCluster[] = [
    {
      id: 'why',
      label: `The friction beneath "${primaryTopic}" (Root-cause questions)`,
      items: [],
      contradiction: (t, q) =>
        `Readers already know the surface advice around ${t}, yet they keep searching "${q}" because the conventional answer skips what actually makes it difficult.`,
      missingTerm: (t) => `The unspoken middle of ${t} — the gap between knowing the theory and living it on an ordinary Tuesday.`,
    },
    {
      id: 'how',
      label: `Practical roadblocks & first steps around "${primaryTopic}"`,
      items: [],
      contradiction: (t, q) =>
        `People asking "${q}" aren't looking for more inspiration about ${t} — they want a concrete, low-friction way to move without breaking what already works.`,
      missingTerm: (t) => `Actionable footing for ${t} — stripping away the noise until only the workable next step remains.`,
    },
    {
      id: 'compare',
      label: `Doubt, tradeoffs & quiet skepticism around "${secondaryTopic}"`,
      items: [],
      contradiction: (t, q) =>
        `Searches like "${q}" reveal a quiet split: people want the outcome promised by ${t}, but they no longer trust the loud, oversimplified version of it.`,
      missingTerm: (t) => `Honest calibration for ${t} — naming the real tradeoffs upfront instead of pretending they don't exist.`,
    },
    {
      id: 'hidden',
      label: `Recurring subtext & overlooked angles in your harvest`,
      items: [],
      contradiction: (t, q) =>
        `Phrasing like "${q}" shows readers comparing notes privately about ${t} — searching for language that makes their experience feel legible rather than isolated.`,
      missingTerm: (t) => `The quiet pattern behind ${t} — the detail almost every quick guide glosses over.`,
    },
  ];

  for (const line of uniqueLines) {
    const low = line.toLowerCase();
    if (/^(why|what makes|causes|reason)|\bwhy\b/.test(low)) {
      buckets[0].items.push(line);
    } else if (/^(how|steps|guide|tips|ways|start)|\bhow to\b|\bmistakes\b/.test(low)) {
      buckets[1].items.push(line);
    } else if (/\b(vs|versus|worth it|should i|is |are |better|instead|alternative|difference)\b/.test(low)) {
      buckets[2].items.push(line);
    } else {
      buckets[3].items.push(line);
    }
  }

  const activeClusters = buckets
    .filter((b) => b.items.length > 0)
    .sort((a, b) => b.items.length - a.items.length);

  // Guarantee at least 2 rich findings even for small pasted notes
  const finalClusters =
    activeClusters.length > 0
      ? activeClusters.slice(0, 4)
      : [
          {
            ...buckets[0],
            items: [primaryTopic, secondaryTopic].filter(Boolean),
          },
        ];

  const promptLens =
    prompt.length > 20
      ? cleanSnippet(prompt.split(/\n/)[0].replace(/^#+\s*/, ''), 95)
      : 'Editorial convergence & reader tension';

  const findingsText = finalClusters
    .map((cluster, idx) => {
      const leadQ = cluster.items[0] || primaryTopic;
      const secondQ = cluster.items[1] || cluster.items[0] || secondaryTopic;
      const thirdQ = cluster.items[2] || '';
      const topicForCluster = idx % 2 === 0 ? primaryTopic : secondaryTopic;
      const sharePct = Math.round((cluster.items.length / Math.max(1, uniqueLines.length)) * 100);
      const loudness = Math.min(5, Math.max(2, Math.round((cluster.items.length / Math.max(1, uniqueLines.length)) * 8) + 2));
      const depth = cluster.id === 'why' || cluster.id === 'compare' ? 5 : 4;

      const subQs = [
        `  * What exact expectation breaks when someone searches "${leadQ}"?`,
        secondQ !== leadQ
          ? `  * How does "${secondQ}" reveal what existing articles or videos are missing?`
          : `  * What real-world constraint makes ${topicForCluster} harder than it sounds on paper?`,
        thirdQ
          ? `  * Why does "${thirdQ}" keep resurfacing alongside ${topicForCluster}?`
          : `  * What shifts once a reader stops optimizing and names the real bottleneck?`,
      ];

      return [
        `${idx + 1}. FINDING: ${cluster.label}`,
        `- Evidence cluster: ${cluster.items.length} harvested signal${cluster.items.length === 1 ? '' : 's'} (${sharePct}% of harvest)`,
        `- Lived tension: ${cluster.contradiction(topicForCluster, leadQ)}`,
        `- Verbatim search phrasing: "${leadQ}"${secondQ !== leadQ ? ` · "${secondQ}"` : ''}`,
        `- Missing framing: ${cluster.missingTerm(topicForCluster)}`,
        `- Branching sub-questions:`,
        ...subQs,
        `- Scores: Evergreen depth ${depth}/5 · Current loudness ${loudness}/5`,
      ].join('\n');
    })
    .join('\n\n');

  const topCluster = finalClusters[0];
  const heroQuery = topCluster.items[0] || primaryTopic;
  const secondQuery = (finalClusters[1]?.items[0] || topCluster.items[1] || secondaryTopic);
  const cleanHeroTitle = primaryTopic.toLowerCase().replace(/[?!.]+$/, '');
  const upperHookWord = (topTerms[0] || primaryTopic.split(/\s+/)[0] || 'THIS').toUpperCase();

  const result = [
    `EDITORIAL SYNTHESIS — GROUNDED IN ${uniqueLines.length} HARVESTED SIGNALS`,
    `Lens: ${promptLens}`,
    `Seeds analyzed: ${seedHeaders.length ? seedHeaders.join(' · ') : primaryTopic}`,
    `========================================================================`,
    ``,
    findingsText,
    ``,
    `THE ONE TO MAKE THIS WEEK`,
    `-------------------------`,
    `- Why this cluster wins: "${heroQuery}" leads your harvest (${topCluster.items.length} related queries) with clear search intent and room for a calmer, more honest take.`,
    `- Calm lowercase titles:`,
    `  1. what nobody tells you about ${cleanHeroTitle}`,
    `  2. ${heroQuery.toLowerCase().replace(/[?!.]+$/, '')} (and what actually works)`,
    `  3. the quiet truth behind ${cleanHeroTitle}`,
    `- Thumbnail hooks:`,
    `  1. THE REAL ${upperHookWord} PROBLEM`,
    `  2. WHY IT STILL FEELS STUCK`,
    `  3. WHAT EVERYONE SKIPS`,
    `- Opening beat: Most advice about ${primaryTopic} starts ten steps ahead of where people actually stand — which is why so many readers end up searching "${heroQuery}" and "${secondQuery}" in the same week.`,
  ].join('\n');

  return {
    result,
    material_truncated: materialTruncated,
    prompt_truncated: promptTruncated,
  };
}
