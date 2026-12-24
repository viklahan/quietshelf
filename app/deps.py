"""App-level FastAPI dependencies shared by routers: access-code gate, rate
limiting, client-IP resolution. This is app infrastructure, not service code."""
from __future__ import annotations

from fastapi import HTTPException, Request

from app import config
from app.ratelimit import RateLimiter

_rate_limiter = RateLimiter(limit=config.rate_limit_per_hour())
_footage_limiter = RateLimiter(limit=config.FOOTAGE_RATE_LIMIT)
_scout_limiter = RateLimiter(limit=config.SCOUT_RATE_LIMIT)
_scout_revise_limiter = RateLimiter(limit=config.SCOUT_REVISIONS_PER_DAY, window_seconds=86400)
_scout_script_limiter = RateLimiter(limit=config.SCOUT_SCRIPTS_PER_DAY, window_seconds=86400)


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        # The LAST entry is the one our own nginx appended; anything before it
        # came from the visitor, who could invent a new address per request.
        return forwarded.split(",")[-1].strip()
    return request.client.host if request.client else "unknown"


def require_access(request: Request) -> None:
    expected = config.access_code()
    if expected and request.headers.get("x-access-code") != expected:
        raise HTTPException(status_code=401, detail="Invalid or missing access code.")


def _enforce(limiter: RateLimiter, request: Request) -> None:
    ip = client_ip(request)
    if not limiter.allow(ip):
        raise HTTPException(
            status_code=429,
            detail="Rate limit exceeded. Try again later.",
            headers={"Retry-After": str(limiter.retry_after_seconds(ip))},
        )


def enforce_rate_limit(request: Request) -> None:
    _enforce(_rate_limiter, request)


def guard(request: Request) -> None:
    """Single dependency applied to every service endpoint."""
    require_access(request)
    enforce_rate_limit(request)


def your_allowance(request: Request) -> list[dict]:
    """What this visitor may still do. Looking never uses any of it up."""
    ip = client_ip(request)
    return [{"id": key, "left": lim.remaining(ip), "limit": lim.limit, "period": period}
            for key, lim, period in (("tools", _rate_limiter, "hour"),
                                     ("clips", _footage_limiter, "hour"),
                                     ("drafts", _scout_script_limiter, "day"),
                                     ("revisions", _scout_revise_limiter, "day"))]


def footage_guard(request: Request) -> None:
    """As guard, but browsing stock clips never uses up the AI allowance."""
    require_access(request)
    _enforce(_footage_limiter, request)


def scout_guard(request: Request) -> None:
    """As guard, with its own allowance: revising a script ten times must not
    use up the runs the writer needs to turn it into a video."""
    require_access(request)
    _enforce(_scout_limiter, request)


def scout_script_guard(request: Request) -> None:
    """New drafts only, on top of scout_guard, so one visitor can't take the day's quota."""
    _enforce(_scout_script_limiter, request)


def scout_revise_guard(request: Request) -> None:
    """Revisions spend the same writer quota as drafts, so they have a day's limit too."""
    _enforce(_scout_revise_limiter, request)
