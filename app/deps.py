"""App-level FastAPI dependencies shared by routers: access-code gate, rate
limiting, client-IP resolution. This is app infrastructure, not service code."""
from __future__ import annotations

from fastapi import HTTPException, Request

from app import config, visits
from app.ratelimit import RateLimiter

_rate_limiter = RateLimiter(limit=config.rate_limit_per_hour())
_small_limiter = RateLimiter(limit=config.SMALL_RATE_LIMIT)
_aside_limiter = RateLimiter(limit=config.rate_limit_per_hour())
_footage_limiter = RateLimiter(limit=config.FOOTAGE_RATE_LIMIT)
_scout_limiter = RateLimiter(limit=config.SCOUT_RATE_LIMIT)
_scout_revise_limiter = RateLimiter(limit=config.SCOUT_REVISIONS_PER_DAY, window_seconds=86400)
_scout_script_limiter = RateLimiter(limit=config.SCOUT_SCRIPTS_PER_DAY, window_seconds=86400)
_visit_limiter = RateLimiter(limit=config.VISIT_RATE_LIMIT)
_owner_limiter = RateLimiter(limit=config.OWNER_TRIES_PER_HOUR)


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


def small_guard(request: Request) -> None:
    """As guard, for work that is not an AI run of its own: the About page says
    these use none of a visitor's runs."""
    require_access(request)
    _enforce(_small_limiter, request)


def aside_guard(request: Request) -> None:
    """For a small AI call that comes along with a run (who is in the story, what a
    cover should show): as many an hour as runs, without costing one."""
    require_access(request)
    _enforce(_aside_limiter, request)


def your_allowance(request: Request) -> list[dict]:
    """What this visitor may still do. Looking never uses any of it up."""
    ip = client_ip(request)
    return [{"id": key, "left": lim.remaining(ip), "limit": lim.limit, "period": period}
            for key, lim, period in (("tools", _rate_limiter, "hour"),
                                     ("clips", _footage_limiter, "hour"),
                                     ("drafts", _scout_script_limiter, "day"),
                                     ("revisions", _scout_revise_limiter, "day"))]


def visit_guard(request: Request) -> None:
    _enforce(_visit_limiter, request)


def require_owner(request: Request) -> None:
    """Only wrong codes use up tries, so the owner's page can refresh all day."""
    if not config.owner_code():
        raise HTTPException(status_code=404, detail="Visits aren\u2019t counted on this site.")
    if _owner_limiter.remaining(client_ip(request)) == 0:
        raise HTTPException(status_code=429, detail="Too many wrong codes. Try again in an hour.")
    if not visits.is_owner(request.headers.get("x-owner-code")):
        _owner_limiter.allow(client_ip(request))
        raise HTTPException(status_code=403, detail="That code isn\u2019t right.")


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
