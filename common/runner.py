"""Tiny periodic task runner: each task runs forever on its interval, failures are logged, never fatal.

Shared between longtail-stock-desk and tokenized-stocks-atlas (keep the two copies in sync).
"""
from __future__ import annotations

import asyncio
import logging
import time
from typing import Awaitable, Callable

from .db import log_run
from .http import CALLS

log = logging.getLogger("runner")


async def every(pool, name: str, interval_s: float, fn: Callable[[], Awaitable[int | tuple[int, dict]]],
                initial_delay_s: float = 0.0) -> None:
    # Resume the schedule across restarts: if this task succeeded recently, wait out the rest of its interval.
    try:
        async with pool.connection() as conn:
            cur = await conn.execute("select extract(epoch from now() - max(ts)) from collector_runs where task = %s and ok",
                                     (name,))
            row = await cur.fetchone()
        since = float(row[0]) if row and row[0] is not None else None
    except Exception:  # noqa: BLE001
        since = None
    if since is not None and since < interval_s:
        initial_delay_s = max(initial_delay_s, interval_s - since)
        log.info("task=%s last ok %.0fs ago; next run in %.0fs", name, since, initial_delay_s)
    if initial_delay_s:
        await asyncio.sleep(initial_delay_s)
    while True:
        started = time.monotonic()
        before = dict(CALLS)
        try:
            res = await fn()
            n, detail = (res if isinstance(res, tuple) else (res or 0, None))
            detail = dict(detail or {})
            detail["calls"] = {k: v - before.get(k, 0) for k, v in CALLS.items() if v - before.get(k, 0)}
            ms = int((time.monotonic() - started) * 1000)
            log.info("task=%s ok n=%s ms=%s", name, n, ms)
            await log_run(pool, name, True, n, ms, None, detail)
        except Exception as e:  # noqa: BLE001
            ms = int((time.monotonic() - started) * 1000)
            log.exception("task=%s failed", name)
            await log_run(pool, name, False, 0, ms, f"{type(e).__name__}: {e}")
        elapsed = time.monotonic() - started
        await asyncio.sleep(max(5.0, interval_s - elapsed))
