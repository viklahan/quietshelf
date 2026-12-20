export type TabId =
  | 'home'
  | 'format'
  | 'blurb'
  | 'promote'
  | 'storymap'
  | 'scout'
  | 'help'
  | 'insights'
  | 'about';

export type AnalyticsServiceName =
  | 'format'
  | 'blurb'
  | 'promote'
  | 'storymap'
  | 'scout'
  | 'health'
  | 'feedback'
  | 'tour'
  | 'page';

export interface RequestGeoInfo {
  country: string;
  countryCode: string;
  region: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
  timezone?: string;
  ipMasked?: string;
  geoSource?: 'proxy_header' | 'ip_lookup' | 'local' | 'unknown';
}

export interface LocationRollup {
  key: string;
  label: string;
  country: string;
  countryCode: string;
  region: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
  totalCalls: number;
  errorCalls: number;
  lastAccessedMs: number;
  geoSource?: RequestGeoInfo['geoSource'];
}

export interface AnalyticsEventRecord {
  id: string;
  actorUid?: string;
  serviceName: AnalyticsServiceName;
  endpoint: string;
  method: 'GET' | 'POST' | 'NAV';
  statusCode: number;
  durationMs: number;
  source: 'web' | 'server_sync' | 'server_live';
  sessionId: string;
  createdAtMs: number;
  geo?: RequestGeoInfo;
}

export interface ServiceRollupRecord {
  serviceName: AnalyticsServiceName;
  totalCalls: number;
  errorCalls: number;
  totalDurationMs: number;
  updatedAtMs: number;
}

export interface ServerAnalyticsSummary {
  startedAtMs: number;
  totalRequests: number;
  errorRequests: number;
  avgDurationMs: number;
  byService: Record<
    string,
    {
      totalCalls: number;
      errorCalls: number;
      totalDurationMs: number;
      lastAccessedMs: number;
    }
  >;
  byLocation?: LocationRollup[];
  recent: AnalyticsEventRecord[];
}

export interface ThemeInfo {
  id: string;
  display_name: string;
  description: string;
}

export interface CoverSuggestion {
  url: string;
  thumb_url: string;
  photographer: string;
  source: string;
  search_term: string;
}

export interface ManuscriptTitlePageInfo {
  title: string;
  subtitle: string;
  byLine: string;
  author: string;
  dedication: string;
  rawLines: string[];
}

export interface ManuscriptHeadingSummary {
  title: string;
  level: 1 | 2;
  foundBy: 'style' | 'contents' | 'new-page' | 'page-name';
  category: 'frontmatter' | 'part' | 'body' | 'backmatter' | 'uncategorized';
  semanticRole: string;
}

export interface ManuscriptRemovedSummary {
  kind:
    | 'page_numbers'
    | 'running_headers_footers'
    | 'table_of_contents'
    | 'draft_notes'
    | 'contact_lines';
  label: string;
  count: number;
  firstExample?: string;
}

export interface ManuscriptWordCheck {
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
  titlePage: ManuscriptTitlePageInfo;
  headingsFound: ManuscriptHeadingSummary[];
  removed: ManuscriptRemovedSummary[];
  leftForWriter: {
    unfoundTocTitles: string[];
    uncertainHyphens: string[];
    uncategorizedPages: string[];
    ambiguousLines: string[];
  };
  wordCheck: ManuscriptWordCheck;
}

export interface ManuscriptInspectResult {
  titlePage: ManuscriptTitlePageInfo;
  sectionCount: number;
  cleanMarkdown: string;
  report: ManuscriptReport;
}

export interface BlurbResult {
  back_cover: string;
  back_cover_variants?: string[];
  taglines: string[];
  short_description: string;
  query_paragraph?: string;
  comps?: string[];
  keywords: string[];
}

export interface KeptBlurb {
  id: string;
  ts: number;
  tone: string;
  length: string;
  back_cover: string;
  taglines: string[];
  keywords: string[];
  short_description: string;
  query_paragraph?: string;
  comps?: string[];
}

export interface RawSegment {
  id: number;
  start_time: string;
  end_time: string;
  script_text: string;
  mood: string;
  clip_duration_seconds: number;
  search_terms: string[];
  cast?: string[];
  needs_remap?: boolean;
}

export interface ShotListCard {
  index: number;
  startTime: string;
  endTime: string;
  excerpt: string;
  mood: string;
  moodTone: 'ember' | 'oxblood' | 'paper' | 'neutral';
  clipDurationSeconds: number;
  terms: string[];
  cast: string[];
  needsRemap: boolean;
  pending?: false;
}

export interface PendingCard {
  pending: true;
  chunkIndex: number;
  index: string;
}

export type DisplayCard = ShotListCard | PendingCard;

export interface CharacterTexture {
  appearance?: string;
  clothing?: string;
  habits?: string;
  routines?: string;
  notable_objects?: string;
  associated_places?: string;
}

export interface CharacterRelationship {
  with: string;
  type: string;
  note?: string;
}

export interface Character {
  id: string;
  name: string;
  role: string;
  importance: number;
  personality?: string;
  arc?: string;
  texture?: CharacterTexture;
  relationships?: CharacterRelationship[];
}

export interface CorkPosition {
  x: number;
  y: number;
}

export interface StoryMapData {
  story_detected: boolean;
  fabricated: boolean;
  confidence: string;
  note?: string;
  characters: Character[];
  positions?: Record<string, CorkPosition>;
  castings?: Record<string, { url: string }>;
}

export interface StoryPromptItem {
  question: string;
  angle?: string;
}

export interface StoryPromptsData {
  fabricated: boolean;
  note?: string;
  prompts: StoryPromptItem[];
}

export interface ScoutHarvestResult {
  material: string;
  word_count: number;
  post_count: number;
  suggestion_count: number;
  sources: string[];
  errors: string[];
}

export interface ScoutSynthResult {
  result: string;
  material_truncated: boolean;
}
