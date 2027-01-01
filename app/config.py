"""Environment-driven configuration, read lazily so tests/CLI can adjust it."""
from __future__ import annotations

import os

from dotenv import load_dotenv

load_dotenv()

DEFAULT_PROVIDER = "gemini"
DEFAULT_WATERFALL_ORDER = ["gemini", "groq", "cerebras"]
DEFAULT_MODELS = {
    # -latest alias: Google retires pinned models while still listing them
    # (gemini-2.5-flash 404'd on generateContent July 2026); the alias tracks
    # the current stable flash so the gemini leg self-heals.
    "gemini": "gemini-flash-latest",
    "groq": "openai/gpt-oss-120b",
    "cerebras": "gpt-oss-120b",
    "ollama": "qwen2.5:latest",
    "openrouter": "openai/gpt-oss-20b:free",
}
# Groq free model fallback list — tried in order when the primary 404s.
# Groq deprecates models without much notice (llama-3.3-70b-versatile went
# June 17 2026; kimi-k2-instruct-0905 went March 2026); this list self-heals.
# Verified current on Groq free tier as of July 2026.
DEFAULT_GROQ_FALLBACKS = [
    "openai/gpt-oss-120b",
    # Measured 2026-08-20 on the Promote schema, 2 chunks each:
    #   gpt-oss-120b  2/2  6.4s   groq/compound 2/2  4.4s
    #   gpt-oss-20b   1/2         qwen3.6-27b   0/2  (400 json_validate_failed)
    # compound is the only fallback that reliably answers, and it is faster than
    # the primary. qwen dropped: it has never once served this schema.
    "groq/compound",
    "openai/gpt-oss-20b",
    # moonshotai/kimi-k2-instruct removed 2026-08-20: 404 model_not_found on
    # every call. A rung that cannot answer still gets tried on every ladder
    # walk and, worse, its 404 became the "Last:" error in the leg's verdict —
    # so the log blamed a model nobody uses for a failure the primary caused.
]
# OpenRouter free model slugs get retired without notice. If the configured
# model 404s ("unavailable for free"), the provider walks this list so the app
# self-heals instead of failing. All must support JSON (response_format).
DEFAULT_OPENROUTER_FALLBACKS = [
    "openai/gpt-oss-20b:free",
    "nvidia/nemotron-nano-9b-v2:free",
    "qwen/qwen3-next-80b-a3b-instruct:free",
    "google/gemma-4-31b-it:free",
]
DEFAULT_OLLAMA_HOST = "http://localhost:11434"
# Client-side pacing: max upstream requests per rolling minute, per provider.
# Gemini's free tier allows ~10 RPM; 8 leaves headroom for anything else the
# key is doing. 0 = unpaced. Ollama is local - never paced by default.
DEFAULT_PROVIDER_RPM = {"gemini": 8, "cerebras": 25}
DEFAULT_RATE_LIMIT = 20  # requests per hour per IP
SMALL_RATE_LIMIT = 60  # books, covers, reading a file, feedback, names in a story: per hour per IP
FOOTAGE_RATE_LIMIT = 120  # clip searches per hour per IP; costs no AI, so counted apart
VISIT_RATE_LIMIT = 240  # tabs opened and check-ins per hour per IP
OWNER_TRIES_PER_HOUR = 10  # wrong owner codes per IP
SCOUT_RATE_LIMIT = 60  # research, drafts and revisions per hour per IP
SCOUT_REVISIONS_PER_DAY = 60  # per IP, apart from drafts so revising never blocks a new one
SCOUT_SCRIPTS_PER_DAY = 15  # new drafts per IP; each costs several calls of a small quota
# Who writes Scout's scripts, best first; the ordinary provider order is the
# last resort. Compared on one brief 2026-12-23: gemini-3.5-flash wrote 852
# connected words that passed every check, gpt-oss-120b wrote fragments and
# stopped at 686.
# Free Gemini quotas are per model, so the second strong writer has its own. Groq's
# models were tried here 2026-12-24: chore lists and one-word lines. Lite is last.
DEFAULT_SCOUT_WRITERS = ["gemini-3.5-flash", "gemini-flash-latest", "gemini-flash-lite-latest"]
DEFAULT_MAX_UPLOAD_MB = 25
LLM_TIMEOUT_SECONDS = 120.0

# Promote word bounds
MIN_WORDS = 100
MAX_WORDS = 999999  # no real cap — the chunker handles any length
STORYMAP_MAX_WORDS = 3000  # what the Story Map page promises, for pasted text and files alike
PROMOTE_MAX_WORDS = 1120  # "about 1,000" plus room for the title. Promote only; the rest keep MAX_WORDS


def provider_name() -> str:
    return os.getenv("LLM_PROVIDER", DEFAULT_PROVIDER).strip().lower()


def model_name(provider: str | None = None) -> str:
    """Model for `provider` (defaults to the active LLM_PROVIDER). Providers
    must pass their own name so waterfall members resolve their own defaults.

    The global MODEL_NAME override is ONLY honored when running a single
    provider directly (LLM_PROVIDER=gemini etc.) and the requested provider
    matches it. In waterfall mode a global MODEL_NAME must NOT leak onto every
    leg — that forced e.g. Groq to be called with 'gemini-2.5-flash' and 404.
    Each provider always falls back to its own correct default model.
    """
    resolved = provider or provider_name()
    override = os.getenv("MODEL_NAME", "").strip()
    active = provider_name()
    # Only apply the global override in single-provider mode for the active
    # provider. Never in waterfall mode, never for a different provider.
    if override and active != "waterfall" and resolved == active:
        return override
    return DEFAULT_MODELS.get(resolved, "")


def provider_rpm(provider: str) -> int:
    """Client-side requests-per-minute cap for a provider. Override with
    <PROVIDER>_RPM (e.g. GEMINI_RPM=5); 0 disables pacing."""
    raw = os.getenv(f"{provider.upper()}_RPM", "").strip()
    if raw:
        try:
            return max(0, int(raw))
        except ValueError:
            pass
    return DEFAULT_PROVIDER_RPM.get(provider, 0)


def openrouter_fallback_models() -> list[str]:
    """Models to try (in order) when the configured OpenRouter model is gone.
    Override with a comma-separated OPENROUTER_FALLBACK_MODELS."""
    raw = os.getenv("OPENROUTER_FALLBACK_MODELS", "").strip()
    if raw:
        return [m.strip() for m in raw.split(",") if m.strip()]
    return list(DEFAULT_OPENROUTER_FALLBACKS)


def groq_fallback_models() -> list[str]:
    """Models to try (in order) when the configured Groq model is gone.
    Override with a comma-separated GROQ_FALLBACK_MODELS."""
    raw = os.getenv("GROQ_FALLBACK_MODELS", "").strip()
    if raw:
        return [m.strip() for m in raw.split(",") if m.strip()]
    return list(DEFAULT_GROQ_FALLBACKS)


def scout_nightly() -> int:
    """Scripts to write ahead per night, 0 = off. Costs money on a paid Gemini key."""
    try:
        return min(7, max(0, int(os.getenv("SCOUT_NIGHTLY", "0").strip() or 0)))
    except ValueError:
        return 0


def scout_writer_models() -> list[str]:
    """Gemini models that write Scout scripts, in order. Override with a
    comma-separated SCOUT_WRITER_MODELS."""
    raw = os.getenv("SCOUT_WRITER_MODELS", "").strip()
    return [m.strip() for m in raw.split(",") if m.strip()] or list(DEFAULT_SCOUT_WRITERS)


def gemini_api_key() -> str:
    return os.getenv("GEMINI_API_KEY", "").strip()

def openrouter_api_key() -> str:
    return os.getenv("OPENROUTER_API_KEY", "").strip()

def groq_api_key() -> str:
    return os.getenv("GROQ_API_KEY", "").strip()


def cerebras_api_key() -> str:
    return os.getenv("CEREBRAS_API_KEY", "").strip()


def cerebras_model_name() -> str:
    """Explicit Cerebras model override — leave empty to use the built-in list."""
    return os.getenv("CEREBRAS_MODEL_NAME", "").strip()


def waterfall_order() -> list[str]:
    """Providers to try in order when LLM_PROVIDER=waterfall.
    Override with WATERFALL_ORDER=gemini,groq,cerebras (comma-separated)."""
    raw = os.getenv("WATERFALL_ORDER", "").strip()
    if raw:
        return [p.strip().lower() for p in raw.split(",") if p.strip()]
    return list(DEFAULT_WATERFALL_ORDER)


def writing_services() -> list[str]:
    """Who may be sent the text people paste into Blurb, Promote and Story Map."""
    active = provider_name()
    if active != "waterfall":
        return [active]
    keys = {"gemini": gemini_api_key, "groq": groq_api_key, "cerebras": cerebras_api_key, "openrouter": openrouter_api_key}
    return [p for p in waterfall_order() if p not in keys or keys[p]()]


def ollama_host() -> str:
    return os.getenv("OLLAMA_HOST", DEFAULT_OLLAMA_HOST).strip().rstrip("/")


def owner_code() -> str | None:
    """Opens the visit counts on About, and turns counting on. Too short = off."""
    code = os.getenv("OWNER_CODE", "").strip()
    return code if len(code) >= 12 else None


def access_code() -> str | None:
    code = os.getenv("ACCESS_CODE", "").strip()
    return code or None


def allowed_origins() -> list[str]:
    raw = os.getenv("ALLOWED_ORIGINS", "*")
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


def rate_limit_per_hour() -> int:
    raw = os.getenv("RATE_LIMIT", str(DEFAULT_RATE_LIMIT)).split("/")[0].strip()
    return int(raw or DEFAULT_RATE_LIMIT)


def max_upload_mb() -> int:
    return int(os.getenv("MAX_UPLOAD_MB", str(DEFAULT_MAX_UPLOAD_MB)))


def unsplash_access_key() -> str:
    return os.getenv("UNSPLASH_ACCESS_KEY", "").strip()


def pexels_api_key() -> str:
    return os.getenv("PEXELS_API_KEY", "").strip()


def pixabay_api_key() -> str:
    return os.getenv("PIXABAY_API_KEY", "").strip()
