import type { RawSegment, ShotListCard } from '../types';

function moodToTone(mood: string): 'ember' | 'oxblood' | 'paper' {
  const m = (mood || '').toLowerCase();
  if (
    /(hope|warm|joy|resolv|tender|love|calm|peace|gentle|bright|uplift|triumph|celebrat|relief|comfort|nostalgic|bittersweet)/.test(
      m
    )
  ) {
    return 'ember';
  }
  if (
    /(tense|dark|grief|fear|turning|danger|storm|anger|loss|despair|dread|haunt|ominous|tragic|urgent|anxious|conflict|bitter|brutal)/.test(
      m
    )
  ) {
    return 'oxblood';
  }
  if (
    /(solemn|quiet|still|somber|reflect|grey|melanchol|contemplat|wistful|pensive|mournful|serene|subdued|restrained|introspect)/.test(
      m
    )
  ) {
    return 'paper';
  }
  return 'ember';
}

export function toCard(seg: RawSegment): ShotListCard {
  return {
    index: seg.id,
    startTime: seg.start_time,
    endTime: seg.end_time,
    excerpt: seg.script_text,
    mood: seg.mood,
    moodTone: moodToTone(seg.mood),
    clipDurationSeconds: seg.clip_duration_seconds,
    terms: seg.search_terms || [],
    cast: seg.cast || [],
    needsRemap: !!seg.needs_remap,
  };
}

/** Flow shape (or the old page's orientation pill) to Pexels' orientation filter; '' = any. */
export function pexelsOrientation(orientation: string): string {
  if (orientation === 'horizontal') return 'landscape';
  if (orientation === 'vertical') return 'portrait';
  if (orientation === 'square') return 'square';
  return '';
}
