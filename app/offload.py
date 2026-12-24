"""Run slow work off the event loop.

An `async def` endpoint shares one thread with the whole site, so a slow call
made directly inside it freezes every visitor. These pools are separate from
the framework's own, which serves pages and /api/health: when they are full,
extra jobs wait their turn and the rest of the site doesn't notice.
"""
from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from typing import Any, Callable

# Matches the waterfall's own pool: more would only queue there, against a
# deadline that is already running.
_ai_pool = ThreadPoolExecutor(max_workers=8, thread_name_prefix="ai")
# Books and manuscripts use real memory and CPU, and production is a small box.
_file_pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="files")


async def run_ai(fn: Callable[..., Any], *args: Any, **kwargs: Any) -> Any:
    """Await `fn`, which mostly waits on an outside service."""
    return await asyncio.get_running_loop().run_in_executor(_ai_pool, partial(fn, *args, **kwargs))


async def run_file(fn: Callable[..., Any], *args: Any, **kwargs: Any) -> Any:
    """Await `fn`, which reads or builds a document."""
    return await asyncio.get_running_loop().run_in_executor(_file_pool, partial(fn, *args, **kwargs))
