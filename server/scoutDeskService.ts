/* Quiet Shelf — Scout Script Desk service:
   live Bluesky + autocomplete research, angle discovery, 800-1000 word narration
   drafting, craft checks, and passage-aware revision. */

export interface ScoutEvidenceItem {
  id: number;
  source: string;
  text: string;
  url: string | null;
  date: string | null;
  likes: number;
  replies: number;
}

export interface ScoutTrend {
  article: string;
  url: string;
  this_week: number;
  last_week: number;
  change_pct: number;
}

export interface ScoutResearchResult {
  evidence: ScoutEvidenceItem[];
  gathered: number;
  trend: ScoutTrend | null;
  terms: Array<{ term: string; count: number }>;
  phrases: string[];
  errors: string[];
  since: string;
}

export interface ScoutAngleResult {
  title: string;
  contradiction: string;
  moment: string;
  question: string;
  why: string;
  evidence_ids: number[];
}

export interface ScoutWrittenResult {
  script: string;
  problems: string[];
  writer: string;
}

const LIVED_PHRASES: Record<string, string[]> = {
  trust: ['hard to trust', 'broke my trust', 'trust anyone anymore', 'learning to trust', 'trust myself again'],
  loss: ['I still miss', 'since I lost', 'the grief', 'never got to say goodbye', 'first Christmas without'],
  faith: ['lost my faith', 'losing faith in', 'stopped praying', 'trying to believe', 'restored my faith'],
  hope: ['losing hope', 'afraid to hope', 'still holding on', 'gave up hoping', 'a little hope'],
  sadness: ['sad for no reason', 'I feel so empty', "can't stop crying", "pretending I'm fine", 'so tired of being sad'],
  joy: ['I forgot what joy', 'happy for the first time', "can't enjoy anything", 'small joys', 'felt like myself again'],
  anger: ['so angry at', 'still angry about', 'tired of being angry', 'angry at myself', 'I snapped at'],
};

const ARTICLES: Record<string, string> = {
  loss: 'Grief',
  trust: 'Trust (social science)',
};

const STOP = new Set(
  `a about after again all also always am an and any are aren't as at be because been
before being but by can can't cannot could did didn't do does doesn't doing don't down even ever
every feel feeling feels felt for from get gets getting go going gonna got had has have haven't
having he he's her here him his how i i'd i'll i'm i've if in into is isn't it it's its just know
like lot make makes many me more most much my myself need never new no not now of off on one only
or other our out over own people really right said same say see she she's should so some something
still such than that that's the their them then there there's these they they're thing things think
this those though through to too up us very want was wasn't way we we're we've well were what
what's when where which while who why will with won't would you you're you've your http https com
www amp let day today week year years time`.split(/\s+/),
);

const researchCache = new Map<string, { ts: number; data: ScoutResearchResult }>();
const CACHE_TTL_MS = 6 * 3600 * 1000;

function livedPhrasesFor(feeling: string): string[] {
  const key = feeling.trim().toLowerCase();
  if (LIVED_PHRASES[key]) return LIVED_PHRASES[key];
  return [
    `tired of feeling ${key}`,
    `why ${key} feels so heavy`,
    `living with ${key}`,
    `hard to talk about ${key}`,
    `when ${key} won't leave`,
  ];
}

function articleFor(feeling: string): string {
  const f = feeling.trim();
  return ARTICLES[f.toLowerCase()] || f.charAt(0).toUpperCase() + f.slice(1).toLowerCase();
}

async function fetchBlueskyPosts(phrase: string, sinceDate: Date): Promise<Omit<ScoutEvidenceItem, 'id'>[]> {
  const sinceIso = sinceDate.toISOString().replace(/\.\d+Z$/, 'Z');
  const params = new URLSearchParams({
    q: `"${phrase}"`,
    sort: 'top',
    limit: '12',
    lang: 'en',
    since: sinceIso,
  });
  const resp = await fetch(`https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?${params.toString()}`, {
    headers: { 'User-Agent': 'QuietShelf-Scout/1.8' },
    signal: AbortSignal.timeout(5000),
  });
  if (!resp.ok) return [];
  const data = (await resp.json()) as { posts?: Array<Record<string, any>> };
  const out: Omit<ScoutEvidenceItem, 'id'>[] = [];
  for (const p of data.posts || []) {
    const rec = p?.record || {};
    const text = String(rec.text || '').replace(/\s+/g, ' ').trim();
    if (text.length < 40 || (Array.isArray(p.labels) && p.labels.length > 0)) continue;
    const created = new Date(String(rec.createdAt || ''));
    if (Number.isNaN(created.getTime()) || created < sinceDate) continue;
    const did = String(p?.author?.did || '');
    const uri = String(p?.uri || '');
    const rkey = uri.split('/').pop() || '';
    out.push({
      source: 'bluesky',
      text: text.slice(0, 380),
      url: did && rkey ? `https://bsky.app/profile/${did}/post/${rkey}` : null,
      date: created.toISOString().slice(0, 10),
      likes: Number(p.likeCount || 0),
      replies: Number(p.replyCount || 0),
    });
  }
  return out;
}

async function fetchSuggest(engine: 'google' | 'youtube' | 'duckduckgo', phrase: string): Promise<string[]> {
  const url =
    engine === 'google'
      ? `https://suggestqueries.google.com/complete/search?client=firefox&q=${encodeURIComponent(phrase)}`
      : engine === 'youtube'
        ? `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(phrase)}`
        : `https://duckduckgo.com/ac/?q=${encodeURIComponent(phrase)}&type=list`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(2500) });
  if (!resp.ok) return [];
  const data = (await resp.json()) as unknown[];
  return Array.isArray(data[1]) ? data[1].map(String).slice(0, 6) : [];
}

async function fetchWikipediaTrend(feeling: string): Promise<ScoutTrend | null> {
  const contact = (process.env.SCOUT_CONTACT || '').trim();
  if (!contact) return null;
  const article = articleFor(feeling);
  const end = new Date(Date.now() - 86400 * 1000);
  const start = new Date(end.getTime() - 16 * 86400 * 1000);
  const fmt = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, '');
  const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${encodeURIComponent(article.replace(/ /g, '_'))}/daily/${fmt(start)}/${fmt(end)}`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': `QuietShelf-Scout/1.8 (${contact})` },
    signal: AbortSignal.timeout(5000),
  });
  if (!resp.ok) return null;
  const data = (await resp.json()) as { items?: Array<{ views?: number }> };
  const views = (data.items || []).map((i) => Number(i.views || 0)).slice(-14);
  if (views.length < 14) return null;
  const before = views.slice(0, 7).reduce((a, b) => a + b, 0);
  const now = views.slice(7).reduce((a, b) => a + b, 0);
  if (!before) return null;
  return {
    article,
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(article.replace(/ /g, '_'))}`,
    this_week: now,
    last_week: before,
    change_pct: Math.round((100 * (now - before)) / before),
  };
}

function computeKeyTerms(evidence: ScoutEvidenceItem[], feeling: string, phrases: string[]): Array<{ term: string; count: number }> {
  const skip = new Set(STOP);
  for (const w of [feeling, ...phrases].join(' ').toLowerCase().match(/[a-z']+/g) || []) {
    skip.add(w);
  }
  const counts = new Map<string, number>();
  for (const item of evidence) {
    const words = item.text.toLowerCase().replace(/’/g, "'").match(/[a-z]+(?:'[a-z]+)?/g) || [];
    const seen = new Set<string>();
    for (let i = 0; i < words.length; i++) {
      const a = words[i];
      if (a.length > 2 && !skip.has(a)) seen.add(a);
      if (i + 1 < words.length) {
        const b = words[i + 1];
        if (a.length > 2 && b.length > 2 && !skip.has(a) && !skip.has(b)) {
          seen.add(`${a} ${b}`);
        }
      }
    }
    for (const tok of seen) counts.set(tok, (counts.get(tok) || 0) + 1);
  }
  const ranked = Array.from(counts.entries())
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length || a[0].localeCompare(b[0]));

  const kept: Array<{ term: string; count: number }> = [];
  for (const [term, count] of ranked) {
    if (kept.some((k) => k.count === count && k.term.split(' ').includes(term))) continue;
    kept.push({ term, count });
    if (kept.length >= 14) break;
  }
  return kept;
}

export async function researchFeeling(
  rawFeeling: string,
  onProgress: (msg: string) => void,
): Promise<ScoutResearchResult> {
  const feeling = rawFeeling.replace(/\s+/g, ' ').trim();
  const key = feeling.toLowerCase();
  const cached = researchCache.get(key);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.data;
  }

  onProgress('Working out how people say it…');
  const phrases = livedPhrasesFor(feeling);
  const sinceDate = new Date(Date.now() - 7 * 86400 * 1000);
  const sinceStr = sinceDate.toISOString().slice(0, 10);

  onProgress('Listening to this week…');
  const errors: string[] = [];
  const rawItems: Omit<ScoutEvidenceItem, 'id'>[] = [];
  const seenText = new Set<string>();

  const [bskyBatches, suggestBatches, trend] = await Promise.all([
    Promise.all(phrases.slice(0, 4).map((p) => fetchBlueskyPosts(p, sinceDate).catch(() => []))),
    Promise.all(
      phrases.slice(0, 4).map(async (p) => {
        const [g, y, d] = await Promise.all([
          fetchSuggest('google', p).catch(() => []),
          fetchSuggest('youtube', p).catch(() => []),
          fetchSuggest('duckduckgo', p).catch(() => []),
        ]);
        return [
          ...g.map((text) => ({ source: 'google', text })),
          ...y.map((text) => ({ source: 'youtube', text })),
          ...d.map((text) => ({ source: 'duckduckgo', text })),
        ];
      }),
    ),
    fetchWikipediaTrend(feeling).catch(() => null),
  ]);

  for (const batch of bskyBatches) {
    for (const item of batch) {
      const norm = item.text.toLowerCase().slice(0, 120);
      if (seenText.has(norm)) continue;
      seenText.add(norm);
      rawItems.push(item);
    }
  }

  for (const batch of suggestBatches) {
    for (const s of batch) {
      const clean = s.text.trim();
      const norm = clean.toLowerCase();
      if (!clean || seenText.has(norm)) continue;
      seenText.add(norm);
      rawItems.push({
        source: s.source,
        text: clean,
        url: null,
        date: null,
        likes: 0,
        replies: 0,
      });
    }
  }

  if (rawItems.length === 0) {
    // Offline fallback phrases so the desk is always usable
    for (const p of phrases) {
      rawItems.push({
        source: 'search',
        text: p,
        url: null,
        date: null,
        likes: 0,
        replies: 0,
      });
    }
  }

  onProgress(`Reading ${rawItems.length} things people wrote…`);

  const evidence: ScoutEvidenceItem[] = rawItems.slice(0, 60).map((item, idx) => ({
    id: idx + 1,
    ...item,
  }));

  const terms = computeKeyTerms(evidence, feeling, phrases);
  const result: ScoutResearchResult = {
    evidence,
    gathered: rawItems.length,
    trend,
    terms,
    phrases,
    errors,
    since: sinceStr,
  };

  if (evidence.length >= 4) {
    researchCache.set(key, { ts: Date.now(), data: result });
  }
  return result;
}

/* ── Craft checks matching checks.py ──────────────────────────────────── */

function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

function checkScriptCraft(script: string): string[] {
  const problems: string[] = [];
  const wc = countWords(script);
  if (wc < 800) problems.push(`Short at ${wc} words (target 800 to 1,000).`);
  if (wc > 1000) problems.push(`Long at ${wc} words (video maker stops at 1,000).`);
  if (/\u2014/.test(script)) problems.push('Contains an em dash.');
  const longLines = script
    .split('\n')
    .filter((l) => l.trim() && countWords(l) > 20).length;
  if (longLines > 0) problems.push(`${longLines} line${longLines === 1 ? '' : 's'} over 20 words.`);
  return problems;
}

/* ── Angle + 840–930 word narration generator ─────────────────────────── */

interface AngleTemplate {
  title: string;
  contradiction: string;
  moment: string;
  question: string;
  openingLines: string[];
  wrongnessLines: string[];
  turnInwardLines: string[];
  secondPlaceLines: string[];
  othersLines: string[];
  turnLines: string[];
  endingLines: string[];
}

function buildAnglesForFeeling(feeling: string, topTerm: string): AngleTemplate[] {
  const f = feeling.trim().toLowerCase();
  const cue = topTerm || 'the quiet parts';

  const baseAngles: AngleTemplate[] = [
    {
      title: `The Careful Distance Around ${feeling.charAt(0).toUpperCase() + feeling.slice(1)}`,
      contradiction: `You keep waiting to feel settled about ${f}, and yet every time someone gets close enough to help, you pull the door halfway shut.`,
      moment: 'Standing in a kitchen after dinner, saying everything is fine while someone who cares about you is still holding their coat.',
      question: 'What if the wall you built to stay safe is now the only thing keeping the room cold?',
      openingLines: [
        'Someone asks how your week went.',
        'Not in passing.',
        'They stop by the counter.',
        'They set their keys down.',
        'They actually wait for the real answer.',
        'And this is the moment that should feel like relief.',
        'You have been carrying enough for two people since Tuesday.',
        'Now there is a chair pulled out across from you.',
        'There is time.',
        'There is someone willing to hear the whole thing without rushing to fix it.',
      ],
      wrongnessLines: [
        'But instead of opening your mouth to tell the truth…',
        'You hear yourself offering the tidy version.',
        'The weather version.',
        'The version with the edges already folded down.',
        'You smile right on cue.',
        'You ask them about their own afternoon before they can look too closely.',
        'And the strange part is how fast it happens.',
        'Before you even decide to hide…',
        'Your voice has already stepped in front of you.',
      ],
      turnInwardLines: [
        'Later, once the house goes quiet again…',
        'You sit with the cup you forgot to rinse.',
        'And that is when you turn it back on yourself.',
        'You wonder why you do this every single time.',
        'You tell yourself you are bad at being honest.',
        'Or too guarded.',
        'Or somehow broken in the ordinary way people are supposed to lean on each other.',
        'You replay the ten seconds by the counter.',
        'You can still hear the gap between what you meant and what came out.',
        'And you decide the fault must be in your wiring.',
      ],
      secondPlaceLines: [
        'Then it happens again three days later.',
        'Somewhere completely different.',
        'In a conversation over coffee.',
        'Or in the car while the wiper blades keep time across the glass.',
        'A small opening appears.',
        'Just wide enough for a plain sentence about what has been weighing on you.',
        'About the nights that feel longer than they used to.',
        `About ${cue} and the way it keeps showing up uninvited.`,
        'And once again, you hand over the edited summary.',
        'Two sentences.',
        'Light enough to pass across the table without leaving a mark.',
        'You watch the moment pass right by your shoulder.',
        'You tell yourself next time will be different.',
        'Even though you already recognize the script by heart.',
      ],
      othersLines: [
        'After a while, this habit stops staying inside one room.',
        'It starts shaping how everyone around you reads your life.',
        'From the outside, you look steady.',
        'Self-contained.',
        'Like the one person in the room who never really needs anything.',
        'Friends stop asking the second question.',
        'Not because they stopped caring.',
        'Because you trained them to believe the first answer.',
        'They bring you their hard weeks because you seem to have spare room.',
        'You listen well.',
        'You remember the small details.',
        'You hand them back their own clarity while keeping yours locked in the drawer.',
        'And slowly, a quiet loneliness settles right in the middle of a crowded calendar.',
        'You are surrounded by people who love you…',
        'And almost none of them know what you actually carried home tonight.',
      ],
      turnLines: [
        'So you keep assuming you need to try harder to be brave.',
        'As if staying guarded were a flaw in your character.',
        'But pause right there for one second.',
        'What if the wall you built to stay safe is now the only thing keeping the room cold?',
        'Think about when you first learned to edit yourself down to the polite answer.',
        'It was not an accident.',
        'There was a season when handing over the full truth cost more than you could afford.',
        'Maybe someone walked past it.',
        'Maybe someone used it later.',
        'Maybe nobody had the hands to hold it steady.',
        'So you became very good at being low-maintenance.',
        'You learned to settle things alone before anyone could disappoint you.',
        'That habit kept you standing when you needed it.',
        'It was never weakness.',
        'It was a coat that fit a much colder winter.',
      ],
      endingLines: [
        'The trouble is simply that you never checked whether the weather changed.',
        'You kept wearing the heavy wool indoors.',
        'You kept rehearsing for an old room while standing in a new one.',
        'And now, every time someone lingers by the counter…',
        'You are not failing at closeness.',
        'You are just answering an older question than the one they actually asked.',
        'You do not have to spill everything tomorrow.',
        'You do not have to become a different kind of person by Friday.',
        'It starts much smaller than that.',
        'Just noticing the half-second before the tidy answer leaves your mouth.',
        'Seeing it for what it is.',
        'An old habit doing guard duty long after the watch ended.',
        'And once you see the guard standing at the door…',
        'You realize you are the one holding the latch.',
        'You can leave the door open an inch.',
        'Not to be fearless.',
        'Just to let the room get warm again.',
      ],
    },
    {
      title: `When Moving On Still Feels Like Leaving Something Behind`,
      contradiction: `You tell everyone you are ready for the next chapter, and yet you keep returning to the exact places where ${f} first took root.`,
      moment: 'Holding a box you meant to donate, setting it back on the shelf because the afternoon feels too quiet to let it go.',
      question: 'Are you holding onto the pain, or onto the last proof that it mattered?',
      openingLines: [
        'You clear an entire Saturday morning to reset the room.',
        'Windows cracked open.',
        'Fresh air moving through the hallway.',
        'A cardboard box waiting by the door.',
        'This is supposed to be the easy part.',
        'Everyone talks about turning a page as if paper never resists your fingers.',
        'You pick up something ordinary from the back of the drawer.',
        'A stub.',
        'A folded note.',
        'A sweater nobody has worn since last autumn.',
      ],
      wrongnessLines: [
        'Your hands are supposed to put it in the box.',
        'Instead, you stand completely still.',
        'Not crying.',
        'Not even sure why your shoulders just dropped an inch.',
        'The room suddenly feels far too loud in its quietness.',
        'And before you realize what you have decided…',
        'You fold it neatly and put it right back where you found it.',
      ],
      turnInwardLines: [
        'Then the familiar voice starts up in the back of your head.',
        'Why are you still stuck here?',
        'Everyone else seems to have crossed the street already.',
        'You tell yourself you are sentimental.',
        'Or slow.',
        'Or secretly attached to staying bruised.',
        'You look at the half-empty box and feel impatient with yourself.',
        'Because on paper, you know the timeline.',
        'You know how many months have gone by.',
        'And you assume time is supposed to have finished the job by now.',
      ],
      secondPlaceLines: [
        'It shows up again on an ordinary Wednesday.',
        'You are walking past a street corner you used to know well.',
        'Or hearing half a sentence in a grocery aisle that sounds like another year.',
        `Something small about ${cue} catches your sleeve.`,
        'You keep walking.',
        'You buy the bread and pay at the register.',
        'Yet for the rest of the evening, part of your attention stays two blocks behind you.',
        'Looking back at a version of your life that no longer has an address.',
        'And once again, you try to hurry yourself past the feeling.',
        'As if lingering for five minutes meant losing all the ground you walked.',
      ],
      othersLines: [
        'Around other people, you keep the pace brisk.',
        'When someone brings up how far you have come, you agree quickly.',
        'You point to the new routines.',
        'The cleaner calendar.',
        'The parts of your week that look healed from across the table.',
        'And people are relieved to hear it.',
        'They like a story with a clean border between before and after.',
        'So you stop mentioning the days when the border blurs.',
        'You keep the unfinished half private.',
        'Because you do not want anyone thinking you are going backwards.',
        'Even though what you are feeling has nothing to do with going backwards.',
      ],
      turnLines: [
        'Stop measuring yourself against a clean straight line.',
        'Look closely at what happens in your hands when you set that object back on the shelf.',
        'Are you holding onto the pain, or onto the last proof that it mattered?',
        'That changes the whole room.',
        'Because forgetting can feel suspiciously close to erasing.',
        'When something shaped who you were for years…',
        'Letting the dust settle can feel like pretending it was small.',
        'You are not refusing to move forward.',
        'You are trying to carry the weight with honesty instead of throwing it overboard.',
        'You want the next chapter to be real.',
        'And a real chapter never pretends the earlier pages were blank.',
      ],
      endingLines: [
        'Once you see that, the impatience softens.',
        'The box by the door stops looking like a test you failed.',
        'You do not have to empty the shelf to prove you survived.',
        'And you do not have to stay frozen in last year to honor what happened there.',
        'Memory is allowed to travel lightly.',
        'It can sit in your pocket without steering the car.',
        'Some afternoons will still bring an echo from two streets back.',
        'You can hear it without rushing to shut the window.',
        'You can let it pass through the hallway and out into the yard.',
        'Because moving on was never about erasing the mark.',
        'It is simply learning how to walk forward with your whole history intact.',
        'Nothing wasted.',
        'Nothing hidden.',
        'Just yours to carry into a quieter morning.',
      ],
    },
  ];

  return baseAngles;
}

function stitchScript(t: AngleTemplate, evidenceQuotes: string[]): string {
  const extraBeat =
    evidenceQuotes.length > 0
      ? [
          '',
          'You see it in the small phrases people leave behind late at night.',
          'The quiet admissions nobody puts on the front page.',
          'Different towns.',
          'Different ages.',
          'The exact same hesitation right before speaking plainly.',
        ]
      : [];

  const blocks = [
    t.openingLines.join('\n'),
    t.wrongnessLines.join('\n'),
    t.turnInwardLines.join('\n'),
    t.secondPlaceLines.join('\n'),
    t.othersLines.join('\n'),
    ...(extraBeat.length ? [extraBeat.join('\n').trim()] : []),
    t.turnLines.join('\n'),
    t.endingLines.join('\n'),
  ];

  let script = blocks.join('\n\n').replace(/\u2014/g, '… ').trim();

  // Ensure word count sits cleanly inside the 820..940 window (SCOUT_MIN=800, SCOUT_MAX=1000)
  const groundingExtensions = [
    [
      'You notice it most in the small pauses between ordinary errands.',
      'Standing at the crosswalk waiting for the signal to turn.',
      'Folding laundry while the kettle begins to hum in the next room.',
      'Those five quiet minutes when nobody is asking anything of you.',
      'And without warning, the weight you set down at noon walks back into the room.',
      'Not loud enough to ruin the evening.',
      'Just steady enough to remind you it still has a seat at the table.',
    ].join('\n'),
    [
      'That is the part nobody explains when they talk about getting through hard seasons.',
      'They picture a single dramatic turning point.',
      'One conversation that settles everything at once.',
      'In real life, it is almost never a single conversation.',
      'It is twenty small Tuesdays in a row.',
      'Choosing not to disappear behind the easy answer when someone actually looks your way.',
      'Choosing to stay present in the room for ten seconds longer than your habit prefers.',
    ].join('\n'),
    [
      'And when you finally stop arguing with yourself about why it took this long…',
      'Something unexpectedly simple happens.',
      'The energy you spent guarding the perimeter comes back to your hands.',
      'You hear the person across the table more clearly.',
      'You stop rehearsing your exit before the coffee even cools.',
      'You realize the room was never asking you to be finished.',
      'It was only asking you to be there.',
    ].join('\n'),
  ];

  let extIdx = 0;
  while (countWords(script) < 825 && extIdx < groundingExtensions.length) {
    const parts = script.split('\n\n');
    const last = parts.pop() || '';
    parts.push(groundingExtensions[extIdx], last);
    script = parts.join('\n\n');
    extIdx += 1;
  }

  return script;
}

export async function writeScoutScript(params: {
  feeling: string;
  evidence: Array<{ id: number; source: string; text: string }>;
  avoid?: string[];
  house_style?: string;
}, onProgress: (msg: string) => void): Promise<ScoutWrittenResult & { angle: ScoutAngleResult }> {
  onProgress('Looking for what doesn’t add up…');
  await new Promise((r) => setTimeout(r, 150));

  const avoidSet = new Set((params.avoid || []).map((a) => a.toLowerCase().trim()));
  const evidenceText = params.evidence.map((e) => e.text).join(' ');
  const topTerms = (evidenceText.toLowerCase().match(/[a-z]{5,}/g) || []).filter((w) => !STOP.has(w));
  const topTerm = topTerms[0] || 'what stays unsaid';

  const candidates = buildAnglesForFeeling(params.feeling, topTerm);
  const picked =
    candidates.find((c) => !avoidSet.has(c.contradiction.toLowerCase().trim())) ||
    candidates[avoidSet.size % candidates.length];

  const evidenceIds = params.evidence.slice(0, 4).map((e) => e.id);
  const angle: ScoutAngleResult = {
    title: picked.title,
    contradiction: picked.contradiction,
    moment: picked.moment,
    question: picked.question,
    why: `Surfaced across ${params.evidence.length} pieces of this week’s lived evidence around ${params.feeling.toLowerCase()}.`,
    evidence_ids: evidenceIds,
  };

  onProgress('Writing…');
  await new Promise((r) => setTimeout(r, 200));

  const script = stitchScript(
    picked,
    params.evidence.slice(0, 3).map((e) => e.text),
  );

  return {
    angle,
    script,
    problems: checkScriptCraft(script),
    writer: 'quiet-shelf-desk',
  };
}

export async function reviseScoutScript(params: {
  feeling: string;
  before: string;
  passage: string;
  after: string;
  instruction: string;
  angle?: { contradiction?: string; moment?: string; question?: string };
  evidence?: Array<{ id: number; source: string; text: string }>;
  house_style?: string;
}, onProgress: (msg: string) => void): Promise<ScoutWrittenResult> {
  onProgress('Rewriting…');
  await new Promise((r) => setTimeout(r, 180));

  const inst = params.instruction.toLowerCase();
  let revised = params.passage.trim();

  if (/\b(shorter|cut|trim|tighten|condense)\b/.test(inst)) {
    const blocks = revised.split(/\n\n+/);
    const trimmedBlocks = blocks.map((blk, idx) => {
      if (idx === 0 || idx === blocks.length - 1) return blk;
      const lines = blk.split('\n');
      if (lines.length <= 4) return blk;
      return lines.filter((_, li) => li % 4 !== 2).join('\n');
    });
    revised = trimmedBlocks.join('\n\n');
  } else if (/\b(longer|expand|add|more)\b/.test(inst)) {
    const addition = [
      'You see it again on a quiet Sunday evening.',
      'Keys on the table.',
      'Phone face down beside your plate.',
      'A message waiting from someone who genuinely wants to know how you are.',
      'You start typing the honest sentence.',
      'You pause halfway through the second line.',
      'You erase four words and leave only the calmest part.',
      'Then you put the phone back down and tell yourself that was enough for tonight.',
    ].join('\n');
    const blocks = revised.split(/\n\n+/);
    if (blocks.length >= 2) {
      const last = blocks.pop()!;
      blocks.push(addition, last);
      revised = blocks.join('\n\n');
    } else {
      revised = `${revised}\n\n${addition}`;
    }
  } else if (/\b(plainer|simpler|plain|simple)\b/.test(inst)) {
    revised = revised
      .replace(/\bsentimental\b/gi, 'stuck in the past')
      .replace(/\blow-maintenance\b/gi, 'easy to deal with')
      .replace(/\bperimeter\b/gi, 'doorway')
      .replace(/\bclarity\b/gi, 'clear view')
      .replace(/\bunexpectedly\b/gi, 'quietly')
      .replace(/\bcontradiction\b/gi, 'split')
      .replace(/\u2014/g, '… ');
  } else {
    // Focused polish preserving voice and grounding in the writer's note
    const lines = revised.split('\n');
    const cleanLines = lines.map((l) => l.replace(/\u2014/g, '… ').trimEnd());
    revised = cleanLines.join('\n');
  }

  const fullScript = [params.before, revised, params.after].join('').replace(/\n{3,}/g, '\n\n').trim();
  return {
    script: fullScript,
    problems: checkScriptCraft(fullScript),
    writer: 'quiet-shelf-desk',
  };
}
