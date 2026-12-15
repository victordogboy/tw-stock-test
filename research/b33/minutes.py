"""End-of-session reconciliation. Same limit/lock/volume rules as daily model."""

from dataclasses import replace
import numpy as np
from engine import fill


def match(order, daily, up, down, fraction, rows, *, lots=False):
    data = sorted(
        (r for r in rows if "09:00" <= r["minute"][:5] <= "13:30"),
        key=lambda x: x["minute"],
    )
    times = [r["minute"] for r in data]
    if (
        not times
        or times[0][:5] != "09:00"
        or times[-1][:5] != "13:30"
        or len(set(t[:5] for t in times)) != len(times)
        or any(
            r["date"] != order.date or str(r["stock_id"]) != order.symbol for r in data
        )
    ):
        raise ValueError("incomplete or mixed minute session")
    bars = np.array(
        [[r[k] for k in ("open", "high", "low", "close", "volume")] for r in data],
        float,
    )
    o, h, l, c, v = bars.T
    if (
        not np.isfinite(bars).all()
        or min(l) <= 0
        or min(v) < 0
        or (l > np.minimum(o, c)).any()
        or (h < np.maximum(o, c)).any()
        or h.max() > up + 1e-7
        or l.min() < down - 1e-7
    ):
        raise ValueError("invalid minute bar")
    if lots:
        # FinMind KBar reports board lots. Daily shares also include other sessions.
        v *= 1000
        if sum(v) > daily[4] or sum(v) < 0.90 * daily[4]:
            raise ValueError("regular-session volume outside reconciliation band")
    elif sum(v) != daily[4]:
        raise ValueError("share volume mismatch")
    if not np.allclose([o[0], max(h), min(l), c[-1]], daily[:4], rtol=0, atol=1e-5):
        raise ValueError("minute and day totals differ")
    amount = qty = 0
    for bar in bars:
        if not bar[4]:
            continue
        n, price, _ = fill(
            replace(order, shares=order.shares - qty), bar, up, down, fraction
        )
        qty += n
        amount += n * price
        if qty == order.shares:
            break
    return (
        qty,
        amount / qty if qty else 0.0,
        "filled" if qty == order.shares else "partial" if qty else "no_minute_fill",
    )
