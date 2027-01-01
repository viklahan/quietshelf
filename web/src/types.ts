export type TabId =
  | 'home'
  | 'format'
  | 'blurb'
  | 'promote'
  | 'storymap'
  | 'scout'
  | 'help'
  | 'about';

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
  clip?: FootageClip; // the footage chosen for this scene
  edited?: boolean; // the writer changed its searches: keep them when later scenes arrive
}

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
  label?: string;
  note?: string;
}

export interface Character {
  id: string;
  name: string;
  role: string;
  importance: number;
  personality?: string;
  arc?: string;
  /** Small picture: image data made in the browser, or one of the sample's own files. */
  image?: string;
  /** Put on the map by the writer, not found in the text or imagined. */
  added?: boolean;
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
  /** The writer has changed the people or their ties. */
  edited?: boolean;
  /** What the writer asked for when this cast was imagined. */
  nudge?: string;
  opening?: StoryOpening;
}

/** A first scene for an imagined cast. */
export interface StoryOpening {
  title: string;
  text: string;
  /** The cast has changed since it was written. */
  older?: boolean;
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

export interface FootageClip {
  id: number;
  url: string;
  thumb_url: string;
  video_url: string;
  preview_url: string;
  title: string;
  duration: number;
  photographer: string;
}
