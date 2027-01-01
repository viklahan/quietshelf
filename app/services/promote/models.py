"""Promote response contract."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class PromoteRequest(BaseModel):
    script: str = Field(..., max_length=50_000, description="Full script text, 100 to 1,120 words.")
    # Optional Story Map attachment (the raw map JSON the writer saved). The
    # router validates it against the StoryMap contract; dict here keeps the
    # wire format decoupled from the storymap module.
    story_map: dict | None = None
    # Shape and clip length the writer chose. Only used to warm the clip cache under the
    # same key the clip picker later reads.
    orientation: Literal["", "landscape", "portrait", "square"] = ""
    max_seconds: Literal[0, 5, 10, 20, 30] = 0  # 0: any length (no longer offered; pages opened before still ask)
    # Only the #make flow uses the first-page clips streamed beside each scene.
    # Every other caller (the old Promote page, remaps) leaves this off so it
    # never spends the visitor's footage allowance or the site's Pexels budget
    # on clips it would drop.
    prefetch_clips: bool = False


class Segment(BaseModel):
    id: int
    script_text: str
    start_time: str
    end_time: str
    search_terms: list[str] = Field(..., min_length=3, max_length=8)
    clip_duration_seconds: int
    mood: str
    # Grounded runs only: names from the writer's story map that appear in this
    # segment's text (deterministic word match, never inferred). Lets the UI
    # key found-clip memory to the character, not the segment.
    cast: list[str] = Field(default_factory=list)
    # True when the AI could not map this segment and it fell back to a literal
    # word-grab from the writer's own text. The UI flags these so the writer
    # knows exactly which segments to remap — never hidden, never faked.
    needs_remap: bool = False


class ShotList(BaseModel):
    video_title_suggestion: str
    estimated_runtime_seconds: int
    segments: list[Segment]


# --- per-chunk mapping ----------------------------------------------------
# The script is mapped one bounded excerpt at a time. Each chunk returns just
# its segments (no global start/end times - those are computed cumulatively
# while stitching, which the model is unreliable at and would only slow down).
class ChunkSegment(BaseModel):
    script_text: str
    search_terms: list[str] = Field(..., min_length=3, max_length=8)
    clip_duration_seconds: int
    mood: str
    # Set True only by the local fallback (AI unreachable for this chunk).
    # The AI never sets this — it is not part of what the model returns.
    needs_remap: bool = False


class ChunkResult(BaseModel):
    video_title_suggestion: str = ""
    segments: list[ChunkSegment]
