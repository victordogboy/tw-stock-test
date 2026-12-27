"""N1: one chronological engine. No imports from prior strategies.
Daily bars are execution proxies; today bars never enter preopen decisions.
"""

from pathlib import Path
from dataclasses import dataclass, asdict
import numpy as np, pandas as pd, math, hashlib, json
from bisect import bisect_left

ROOT = Path(__file__).parent


@dataclass(frozen=True)
class Config:
    slots: int = 4
    position_cap: float = 0.25
    momentum_days: int = 60
    short_days: int = 20
    exit_ma: int = 40
    min_momentum: float = 0.05
    min_breadth: float = 0.45
    entry_buffer: float = 0.02
    fee_buy: float = 0.001425
    fee_sell: float = 0.00443
    strict_observed: bool = True
    start: str = "2016-11-21"
    end: str = "2026-11-20"
    initial: int = 3000000
    settlement_days: int = 2
    volume_fraction: float = 0.01
    rebound_trail: float = 0.1
    reversal_hold: int = 3
    rebound_drop: float = 0.02
    corr_cap: float = 0.85
    risk_floor: float = 0.75
    risk_dd: float = 0.1
    retain_rs: float = 0.75
    retain_days: int = 10
    concentration_cap: float = 0.27
    decay_rs: float = 0.7
    decay_days: int = 10
    decay_weak_rs: float = 0.68
    decay_weak_days: int = 2
    protect_gain: float = 0.45
    protect_drop: float = 0.11
    promote_rs: float = 0.6
    promote_gain: float = 0.04
    loss_guard: float = 0.17
    loss_guard_rs: float = 0.7
    loss_guard_weak: bool = True
    weak_rs_fall: float = 0.45
    weak_rs_days: int = 5
    rebound_daily: float = 0.004
    breadth_recovery_floor: float = 0.4
    breadth_long_floor: float = 0.65
    credit_level: float = 165.0
    credit_balance: float = 0.02
    drawdown_cap: float | None = None
    lookback: int = 40
    weak_only: bool = False
    signal: str = "off"
    window: int = 5
    threshold: float = 0.
    multiplier: float = 1.
    overheat_days: int = 20
    overheat_gain: float = 0.0
    overheat_cap: float = 1.0
    gap_buy_limit: float = 0.09          # v2: reject BUY if open > (1 + gap_buy_limit) * ref
    odd_lot_start_date: str = "2020-10-26"  # v2: TWSE intraday odd-lot launch date; board-lot BUY only before this date
    force_board_buy: bool = False        # v2: force 1000-share board-lot BUY on all dates
    use_pool_benchmark: bool = True      # v2: compute causal P60 benchmark from observed & valid pool


@dataclass(frozen=True)
class Order:
    date: str
    signal_date: str
    symbol: str
    side: str
    limit: float
    shares: int
    reserved: float
    reason: str
    trigger: float = 0.0


def tick(p):
    return (
        0.01
        if p < 10
        else (
            0.05
            if p < 50
            else 0.1 if p < 100 else 0.5 if p < 500 else 1 if p < 1000 else 5
        )
    )


def floor_tick(p):
    t = tick(p)
    return round(math.floor((p + 1e-9) / t) * t, 2)


def fill(order, bar, up, down, volume_fraction, ref=None, gap_buy_limit=None, board_buy=False):
    """Conservative OHLC approximation: trade-through, never locked-limit fills.
    No same-day information is allowed to change order size or price.
    Volume caps are fill constraints, not a sizing signal.
    """
    o, h, l, c, v = bar
    if (
        not all(np.isfinite([o, h, l, c, v, up, down]))
        or min(o, h, l, c, v, up, down) <= 0
        or not l <= min(o, c) <= max(o, c) <= h
        or up <= down
        or h > up + 1e-7
        or l < down - 1e-7
    ):
        return 0, 0.0, "invalid_or_missing_bar"
    if l >= up - 1e-7 and order.side == "BUY":
        return 0, 0.0, "locked_up"
    if h <= down + 1e-7 and order.side == "SELL":
        return 0, 0.0, "locked_down"
    if (
        order.side == "BUY"
        and gap_buy_limit is not None
        and gap_buy_limit > 0
        and ref is not None
        and np.isfinite(ref)
        and ref > 0
        and o > (1.0 + gap_buy_limit) * ref + 1e-7
    ):
        return 0, 0.0, "gap_limit_cancel"
    if order.side == "BUY":
        if o < order.limit - 1e-7 and o < up - 1e-7:
            px = o
        elif l < order.limit - 1e-7 and order.limit <= h:
            px = order.limit
        else:
            return 0, 0.0, "not_traded_through"
    else:
        if o > order.limit + 1e-7 and o > down + 1e-7:
            px = o
        elif h > order.limit + 1e-7 and order.limit >= l:
            px = order.limit
        else:
            return 0, 0.0, "not_traded_through"
    if not down - 1e-7 <= px <= up + 1e-7:
        return 0, 0.0, "outside_limits"
    q = min(order.shares, int(v * volume_fraction))
    if board_buy and order.side == "BUY" and q % 1000:
        q = (q // 1000) * 1000
        return (
            q,
            float(px) if q else 0.0,
            "partial_board" if q else "below_1_lot",
        )
    if board_buy and order.side == "SELL" and q < order.shares and q % 1000:
        q = (q // 1000) * 1000
        return (
            q,
            float(px) if q else 0.0,
            "partial_board" if q else "below_1_lot",
        )
    return (
        q,
        float(px),
        "filled" if q == order.shares else ("partial" if q else "volume_cap"),
    )


class Market:
    def __init__(self, root=ROOT, credit_seed=None, use_pool_benchmark=True):
        self.credit_seed = credit_seed
        self.use_pool_benchmark = use_pool_benchmark
        self.root = Path(root)
        self.symbols = sorted((self.root / "universe.txt").read_text().split())
        assert len(self.symbols) == len(set(self.symbols)) >= 233
        self.dates = pd.read_csv(self.root / "calendar.csv").date.astype(str).tolist()
        self.index = {x: i for i, x in enumerate(self.symbols)}
        p = pd.read_csv(
            self.root / "market.csv.gz", dtype={"stock_id": str}, low_memory=False
        )
        assert not p.duplicated(["date", "stock_id"]).any()
        self.m = {
            k: p.pivot(index="date", columns="stock_id", values=k)
            .reindex(index=self.dates, columns=self.symbols)
            .to_numpy(dtype=float)
            for k in [
                "open",
                "high",
                "low",
                "close",
                "volume_shares",
                "reference_price",
                "limit_up",
                "limit_down",
                "official_normal_observed",
            ]
        }
        # Separately load the opening reference file, never infer preopen availability from today's bar.
        limits = pd.read_csv(self.root / "limits.csv.gz", dtype={"stock_id": str})
        assert not limits.duplicated(["date", "stock_id"]).any()
        for k in ["reference_price", "limit_up", "limit_down"]:
            self.m[k] = (
                limits.pivot(index="date", columns="stock_id", values=k)
                .reindex(index=self.dates, columns=self.symbols)
                .to_numpy(dtype=float)
            )
        self.div = {}
        self.stockdiv = {}
        self.split = {}
        self.reduction = {}
        terms = pd.read_csv(
            self.root / "corporate_terms.csv", dtype={"stock_id": str}
        ).set_index(["stock_id", "event_date", "event_type"])
        assert terms.index.is_unique

        def term(symbol, date, kind):
            key = (symbol, date, kind)
            return terms.loc[key] if key in terms.index else None

        d = pd.read_csv(self.root / "TaiwanStockDividend.csv", dtype={"stock_id": str})
        d["cash"] = d.CashEarningsDistribution + d.CashStatutorySurplus
        d["stock"] = d.StockEarningsDistribution + d.StockStatutorySurplus
        for x in d.itertuples():
            if x.cash > 0 and isinstance(x.CashExDividendTradingDate, str):
                self.div.setdefault(x.CashExDividendTradingDate, []).append(
                    (self.index[x.stock_id], x.cash, x.CashDividendPaymentDate)
                )
            if x.stock > 0 and isinstance(x.StockExDividendTradingDate, str):
                t = term(x.stock_id, x.StockExDividendTradingDate, "stock_dividend")
                self.stockdiv.setdefault(x.StockExDividendTradingDate, []).append(
                    (
                        self.index[x.stock_id],
                        float(t.share_ratio) if t is not None else x.stock / 10.0,
                        str(t.delivery_date) if t is not None else "9999-12-31",
                    )
                )
        for x in pd.read_csv(
            self.root / "TaiwanStockSplitPrice.csv", dtype={"stock_id": str}
        ).itertuples():
            self.split.setdefault(x.date, []).append(
                (self.index[x.stock_id], x.before_price / x.after_price)
            )
        for x in pd.read_csv(
            self.root / "TaiwanStockCapitalReductionReferencePrice.csv",
            dtype={"stock_id": str},
        ).itertuples():
            t = term(x.stock_id, x.date, "reduction")
            day = bisect_left(self.dates, x.date)
            if day == len(self.dates):
                continue
            self.reduction.setdefault(self.dates[day], []).append(
                (
                    self.index[x.stock_id],
                    float(t.share_ratio) if t is not None else None,
                    float(t.cash_per_old_share) if t is not None else None,
                    str(t.delivery_date) if t is not None else None,
                )
            )
        self.build_index()

    def build_index(self):
        # Causal price index: use only each historical day's raw close / same-day reference.
        # Zero/invalid limits are not treated as tradable. 2015 is warm-up only.
        close = self.m["close"]
        ref = self.m["reference_price"]
        up = self.m["limit_up"]
        down = self.m["limit_down"]
        valid = (close > 0) & (up > 0) & (down > 0) & (ref > 0)
        previous = pd.DataFrame(close).ffill().shift(1).to_numpy()
        self.valid = valid
        with np.errstate(divide="ignore", invalid="ignore"):
            ret = np.where(
                valid,
                close / ref,
                np.where(
                    np.array(self.dates)[:, None] < "2016-01-01",
                    close / previous,
                    np.nan,
                ),
            )
        ret[~np.isfinite(ret) | (ret <= 0) | (ret > 1.5) | (ret < 0.5)] = np.nan
        self.idx = pd.DataFrame(
            np.cumprod(np.where(np.isfinite(ret), ret, 1.0), axis=0)
        ).where(np.isfinite(ret))
        self._features = {}
        # Net-balance implied cost proxy; not actual margin debt or official maintenance.
        credit = pd.read_csv(self.root / "margin.csv.gz", dtype={"stock_id": str})
        assert not credit.duplicated(["date", "stock_id"]).any()
        balances = (
            credit.pivot(
                index="date", columns="stock_id", values="MarginPurchaseTodayBalance"
            )
            .reindex(index=self.dates, columns=self.symbols)
            .to_numpy(float)
        )
        index = self.idx.to_numpy()
        raw = pd.DataFrame(close).ffill().to_numpy()
        cost = np.full(len(self.symbols), np.nan)
        lastbal = np.full(len(self.symbols), np.nan)
        lastindex = np.full(len(self.symbols), np.nan)
        ratios = []
        counts = []
        outstanding = []
        for k in range(len(self.dates)):
            b = balances[k]
            lastindex = np.where(
                np.isfinite(index[k]) & (index[k] > 0), index[k], lastindex
            )
            ok = np.isfinite(b) & (b >= 0) & np.isfinite(lastindex) & (lastindex > 0)
            add = np.maximum(b - lastbal, 0)
            carry = b - add
            with np.errstate(invalid="ignore", divide="ignore"):
                new = np.where(
                    (lastbal > 0) & np.isfinite(cost),
                    (carry * cost + add * lastindex) / b,
                    lastindex,
                )
            cost = np.where(ok, np.where(b > 0, new, np.nan), cost)
            lastbal = np.where(ok, b, lastbal)
            use = (
                ok
                & (b > 0)
                & np.isfinite(cost)
                & (cost > 0)
                & np.isfinite(raw[k])
                & (raw[k] > 0)
            )
            marketvalue = b[use] * raw[k, use]
            debt = marketvalue * 0.6 * cost[use] / lastindex[use]
            if self.credit_seed and self.dates[k] == self.credit_seed["date"]:
                cost = np.array(self.credit_seed["relative_cost"], float) * lastindex
                if not np.isfinite(cost[use]).all():
                    raise ValueError("invalid financing seed")
                debt = marketvalue * 0.6 * cost[use] / lastindex[use]
            ratios.append(
                100 * marketvalue.sum() / debt.sum()
                if use.sum() >= 150 and debt.sum() > 0
                else np.nan
            )
            counts.append(int(use.sum()))
            outstanding.append(float(b[ok].sum()) if ok.sum() >= 180 else np.nan)
        self.relative_cost = cost / lastindex
        ratio = pd.Series(ratios)
        balance = pd.Series(outstanding)
        self.credit_ratio = ratio.shift(1).to_numpy()
        self.credit_turn = ratio.diff(3).shift(1).to_numpy()
        self.credit_balance = (
            balance.pct_change(10, fill_method=None).shift(1).to_numpy()
        )
        self.credit_report = pd.DataFrame(
            {
                "date": self.dates,
                "proxy_ratio": ratio,
                "observed_positive_symbols": counts,
                "pool_balance_lots": balance,
            }
        )
        self.daily_ret = pd.DataFrame(ret - 1)
        a = self.idx
        r5 = a / a.shift(5) - 1
        r20 = a / a.shift(20) - 1
        r60 = a / a.shift(60) - 1
        t = (
            pd.read_csv(self.root / "taiex.csv")
            .set_index("date")
            .close.reindex(self.dates)
            .reset_index(drop=True)
        )
        v = pd.DataFrame(self.m["volume_shares"])
        if self.use_pool_benchmark:
            obs_valid = (self.m["official_normal_observed"] == 1) & self.valid
            p20 = r20.where(obs_valid).quantile(0.60, axis=1)
            p60 = r60.where(obs_valid).quantile(0.60, axis=1)
            self.dynamic20 = r20.sub(p20, axis=0).to_numpy()
            self.dynamic60 = r60.sub(p60, axis=0).to_numpy()
        else:
            bench = (
                pd.read_csv(self.root / "dynamic_benchmark.csv")
                .set_index("date")
                .reindex(self.dates)
            )
            self.dynamic20 = r20.sub(
                bench.rs20_p60.reset_index(drop=True), axis=0
            ).to_numpy()
            self.dynamic60 = r60.sub(
                bench.rs60_p60.reset_index(drop=True), axis=0
            ).to_numpy()
        # All features end at signal-day close. Institutional data is lagged one extra
        # session to avoid relying on same-evening publication completeness.
        chip = pd.read_csv(self.root / "chip.csv.gz", dtype={"stock_id": str})

        def flow(name, days):
            x = (
                chip.pivot(index="date", columns="stock_id", values=name)
                .reindex(index=self.dates, columns=self.symbols)
                .reset_index(drop=True)
            )
            x.columns = range(len(self.symbols))
            return (
                x.rolling(days, min_periods=days).sum()
                / v.rolling(days, min_periods=days).sum()
            ).shift(1)

        valid_rank = pd.DataFrame(valid & (self.m["official_normal_observed"] == 1))

        def pct(x):
            return (
                pd.DataFrame(np.asarray(x))
                .where(valid_rank)
                .rank(axis=1, pct=True)
                .to_numpy()
            )

        # Rate of recent RS versus preceding trend, persistence and directional volume.
        acc = (a / a.shift(20)).apply(np.log) - (a.shift(20) / a.shift(60)).apply(
            np.log
        ) / 2
        upvol = (
            v.where(self.daily_ret > 0, 0)
            .where(self.daily_ret.notna())
            .rolling(20, min_periods=20)
            .sum()
        )
        downvol = (
            v.where(self.daily_ret < 0, 0)
            .where(self.daily_ret.notna())
            .rolling(20, min_periods=20)
            .sum()
        )
        self.score_features = {
            "rs": pct(self.dynamic60 + 0.5 * self.dynamic20),
            "acc": pct(acc),
            "quality": pct(upvol / (upvol + downvol)),
            "foreign": pct(flow("Foreign_Investor", 20)),
            "trust": pct(flow("Investment_Trust", 20)),
        }
        long = a.rolling(60, min_periods=60).mean()
        self.breadth_long = (
            (a > long).where(a.notna() & long.notna()).mean(axis=1).to_numpy()
        )
        self.market_trend = (t > t.rolling(60).mean()).to_numpy()
        mr = t.pct_change(fill_method=None)
        self.deep5 = (-r5.shift(1)).to_numpy()
        self.market_drop5 = (-t.pct_change(5, fill_method=None).shift(1)).to_numpy()
        self.market_daily = mr.to_numpy()

    def features(self, c):
        k = (c.momentum_days, c.short_days, c.exit_ma)
        if k not in self._features:
            a = self.idx
            m = a.rolling(c.exit_ma, min_periods=c.exit_ma).mean()
            short = a.rolling(c.short_days, min_periods=c.short_days).mean()
            r = a / a.shift(c.momentum_days) - 1
            r2 = a / a.shift(c.short_days) - 1
            self._features[k] = (
                r.to_numpy(),
                r2.to_numpy(),
                (a > m).to_numpy(),
                (a > short).where(a.notna() & short.notna()).to_numpy(dtype=float),
            )
        return self._features[k]


def plan(
    c,
    date,
    prior,
    symbols,
    qty,
    cash,
    nav,
    rank,
    eligible,
    exit_signal,
    market_on,
    ref,
    up,
    down,
    locked=None,
    risk=1.0,
    history=None,
    buy_reason="prior_momentum",
    trim=False,
):
    """Pure preopen planner. Existing positions count against slots even when sell orders exist."""
    orders = []
    limits = np.broadcast_to(risk, qty.shape)
    occupied = (qty > 0) if locked is None else ((qty > 0) | (locked > 0))
    held = np.flatnonzero(qty > 0)
    for j in held:
        if not np.isfinite(down[j]) or down[j] <= 0:
            continue
        q = int(qty[j]) if exit_signal[j] else 0
        scale = limits[j]
        if (
            scale < 1
            and np.isfinite(ref[j])
            and ref[j] > 0
            and qty[j] * ref[j] > nav * (c.position_cap * scale + 0.025)
        ):
            q = max(q, int(qty[j]) - int(nav * c.position_cap * scale / ref[j]))
        if trim and np.isfinite(ref[j]) and ref[j] > 0:
            q = max(q, int(qty[j]) - int(nav * c.concentration_cap / ref[j]))
        board_only_sell = c.force_board_buy or (bool(c.odd_lot_start_date) and date < c.odd_lot_start_date)
        if board_only_sell and 0 < q < int(qty[j]):
            q = (q // 1000) * 1000
        if q:
            orders.append(
                Order(
                    date,
                    prior,
                    symbols[j],
                    "SELL",
                    float(down[j]),
                    q,
                    0.0,
                    (
                        "prior_close_exit"
                        if exit_signal[j]
                        else "concentration_trim" if trim else "risk_reduce"
                    ),
                )
            )
    if not market_on:
        return tuple(orders)
    candidates = [
        j
        for j in np.flatnonzero(eligible & ~occupied)
        if np.isfinite(rank[j])
        and np.isfinite(ref[j])
        and ref[j] > 0
        and up[j] > 0
        and down[j] > 0
    ]
    candidates = sorted(candidates, key=lambda j: (-rank[j], symbols[j]))
    capacity = max(0, c.slots - int(occupied.sum()))
    chosen = []
    peers = list(np.flatnonzero(occupied))
    for j in candidates:
        if len(chosen) >= capacity:
            break
        if history is not None and peers:
            pair = history[:, [j] + peers]
            valid = np.isfinite(pair[:, [0]]) & np.isfinite(pair[:, 1:])
            count = valid.sum(axis=0)
            x = np.where(valid, pair[:, [0]], 0.0)
            y = np.where(valid, pair[:, 1:], 0.0)
            den = np.maximum(count, 1)
            x = np.where(valid, x - x.sum(axis=0) / den, 0.0)
            y = np.where(valid, y - y.sum(axis=0) / den, 0.0)
            scale = np.sqrt((x * x).sum(axis=0) * (y * y).sum(axis=0))
            corr = np.divide(
                (x * y).sum(axis=0), scale, out=np.ones_like(scale), where=scale > 0
            )
            if np.any((count < 40) | (corr > c.corr_cap)):
                continue
        chosen.append(j)
        peers.append(j)
    candidates = chosen
    if not candidates:
        return tuple(orders)
    for j in candidates:
        scale = limits[j]
        allocation = max(0.0, min(cash / len(candidates), nav * c.position_cap * scale))
        limit = floor_tick(min(up[j], ref[j] * (1 + c.entry_buffer)))
        q = (
            int(allocation / (limit * (1 + c.fee_buy)))
            if limit >= down[j] and limit > 0
            else 0
        )
        board_only = c.force_board_buy or (bool(c.odd_lot_start_date) and date < c.odd_lot_start_date)
        if board_only:
            q = (q // 1000) * 1000
            resv = q * limit * (1 + c.fee_buy)
        else:
            resv = allocation
        if q:
            orders.append(
                Order(date, prior, symbols[j], "BUY", limit, q, resv, buy_reason)
            )
    assert sum(o.reserved for o in orders) <= cash + 1e-6
    return tuple(orders)


def rebound_signal(m, c, i, weak_market):
    prev = i - 1
    rebound_entry = (
        weak_market
        and m.market_drop5[prev] >= c.rebound_drop
        and m.market_daily[prev] >= c.rebound_daily
    )
    if rebound_entry or not weak_market:
        return bool(rebound_entry)
    cr, cb, ct = m.credit_ratio[prev], m.credit_balance[prev], m.credit_turn[prev]
    return bool(
        np.isfinite([cr, cb, ct]).all()
        and cr < c.credit_level
        and ct > 0
        and cb < -c.credit_balance
        and m.market_daily[prev] > 0
    )


def allocation_scale(c, ledger, nav, b, weak_market):
    """Use only completed sessions. None reproduces the shared Stage113 multiplier."""
    assert c.lookback > 0 and 0 < c.risk_floor <= 1
    assert c.drawdown_cap is None or 0 < c.drawdown_cap <= 1
    risk = 1.0
    recent_peak = max([x["equity"] for x in ledger[-c.lookback :]] + [nav])
    dd = 1 - nav / recent_peak
    if dd >= c.risk_dd and (weak_market or not c.weak_only):
        risk = c.risk_floor if c.drawdown_cap is None else c.drawdown_cap
    if np.isfinite(b).any() and np.nanmean(b) < c.min_breadth:
        risk = min(risk, c.risk_floor)
    if c.overheat_gain > 0 and len(ledger) >= c.overheat_days:
        base_eq = ledger[-c.overheat_days]["equity"]
        if base_eq > 0 and (nav / base_eq - 1.0) >= c.overheat_gain:
            risk = min(risk, c.overheat_cap)
    return risk


def downside_limits(daily_returns, c):
    """Per-stock exposure ceiling, indexed by the last completed session.
    Missing windows leave the existing market risk rule in force.
    """
    if c.signal == "off":
        return None
    if c.window < 1 or c.threshold < 0 or not 0 < c.multiplier <= 1:
        raise ValueError("Invalid downside parameters")
    losses = daily_returns.clip(upper=0).pow(2).rolling(c.window)
    if c.signal == "stock_down":
        indicator = losses.mean().pow(0.5)
    elif c.signal == "down_share":
        total = daily_returns.pow(2).rolling(c.window).sum()
        indicator = losses.sum().div(total.where(total > 0))
    else:
        raise ValueError(c.signal)
    return np.where(indicator.to_numpy() > c.threshold, c.multiplier, 1.0)


def run(m, c, write=None, *, preopen=False, execute=fill, opening=None, frozen=None):
    sy = m.symbols
    n = len(sy)
    qty = np.zeros(n, dtype=np.int64)
    last = np.full(n, np.nan)
    cash = c.initial
    pending = []
    div_pending = []
    share_pending = []
    flags = []
    actions = []
    ledger = []
    orders_log = []
    nav = c.initial
    peak = c.initial
    entry_day = np.full(n, -1, dtype=int)
    highwater = np.full(n, np.nan)
    entry_fill_idx = np.full(n, np.nan)
    reversal_position = np.zeros(n, dtype=bool)
    prior_ledger = []
    if opening is not None:
        k = m.dates.index(c.start) - 1
        assert m.dates[k] == opening["date"]
        cash, nav, peak = opening["cash"], opening["nav"], opening["peak"]
        pending = [(k + delay, value) for delay, value in opening["pending"]]
        prior_ledger = [{"equity": x} for x in opening["recent"]]
        for code, (q, age, high, cost, reversal, mark) in opening["holds"].items():
            j = m.index[code]
            assert abs(m.m["close"][k,j] - mark) < 1e-6
            qty[j], entry_day[j], last[j] = q, k - age, mark
            highwater[j], entry_fill_idx[j] = np.array([high, cost]) * m.idx.iloc[k,j]
            reversal_position[j] = reversal
        assert abs(cash + np.nansum(qty * last) + sum(v for _,v in pending) - nav) < 1e-5
    momentum, short, trend, breadth = m.features(c)
    a = m.m
    breadth_series = pd.DataFrame(breadth).mean(axis=1).to_numpy()
    ceilings = downside_limits(m.daily_ret, c)
    for i, date in enumerate(m.dates):
        if date < c.start or date > c.end or i < 1:
            continue
        prior = m.dates[i - 1]
        due = [x for x in pending if x[0] <= i]
        cash += sum(x[1] for x in due)
        pending = [x for x in pending if x[0] > i]
        due = [x for x in div_pending if x[0] <= date]
        cash += sum(x[1] for x in due)
        div_pending = [x for x in div_pending if x[0] > date]
        # Corporate actions are applied on effective date, before orders. Cash cannot be reused before payment.
        for j, amount, pay in m.div.get(date, []):
            if qty[j] > 0:
                amt = qty[j] * amount
                if not isinstance(pay, str) or pay < date:
                    flags.append((date, sy[j], "unknown_cash_payment"))
                    pay = "9999-12-31"
                div_pending.append((pay, amt))
        # Only issued shares become sellable. Unissued rights occupy a slot and are marked at close.
        for release, j, shares in share_pending:
            if release <= date:
                qty[j] += shares
                actions.append((date, sy[j], "stock_delivered", shares, 0.0))
        share_pending = [x for x in share_pending if x[0] > date]
        for j, ratio, release in m.stockdiv.get(date, []):
            if qty[j] > 0:
                shares = math.floor(qty[j] * ratio + 1e-9)
                if shares:
                    share_pending.append((release, j, shares))
                    actions.append((date, sy[j], "stock_entitlement", shares, 0.0))
                if release == "9999-12-31":
                    flags.append((date, sy[j], "stock_delivery_date_unverified"))
        for j, ratio in m.split.get(date, []):
            if qty[j] > 0:
                qty[j] = int(round(qty[j] * ratio))
                last[j] /= ratio
        for j, ratio, refund, pay in m.reduction.get(date, []):
            if qty[j] > 0:
                if ratio is None:
                    flags.append((date, sy[j], "capital_reduction_terms_unverified"))
                    continue
                old = int(qty[j])
                qty[j] = math.floor(old * ratio + 1e-9)
                amt = old * refund
                if pay <= date:
                    cash += amt
                else:
                    div_pending.append((pay, amt))
                actions.append((date, sy[j], "reduction", int(qty[j]) - old, amt))
                last[j] = (last[j] - refund) / ratio
        locked = np.zeros(n, dtype=np.int64)
        for release, j, shares in share_pending:
            locked[j] += shares
        prev = i - 1
        elig = (
            (momentum[prev] >= c.min_momentum)
            & (short[prev] > 0)
            & trend[prev]
            & m.valid[prev]
        )
        if c.strict_observed:
            elig &= a["official_normal_observed"][prev] == 1
        exit_signal = ~trend[prev] | (momentum[prev] < 0)
        elig &= (m.dynamic20[prev] > 0) & (m.dynamic60[prev] > 0)
        weights = {"rs": 0.4, "acc": 0.2, "quality": 0.2, "foreign": 0.1, "trust": 0.1}
        rank = sum(w * m.score_features[k][prev] for k, w in weights.items())
        if c.retain_rs:
            recent = m.score_features["rs"][max(0, prev - c.retain_days + 1) : prev + 1]
            stable = np.mean(np.nan_to_num(recent), axis=0)
            exit_signal = (exit_signal & (stable < c.retain_rs)) | (momentum[prev] < 0)
        b = breadth[prev]
        market_on = bool(np.isfinite(b).any() and np.nanmean(b) >= c.min_breadth)
        market_on = market_on and bool(m.market_trend[prev])
        dual = (
            c.breadth_long_floor
            and breadth_series[prev] >= c.breadth_recovery_floor
            and m.breadth_long[prev] >= c.breadth_long_floor
            and m.market_trend[prev]
        )
        market_on = bool(market_on or dual)
        weak_market = not market_on
        rebound_entry = rebound_signal(m, c, i, weak_market)
        if c.promote_rs:
            adj_prev = m.idx.iloc[prev].to_numpy()
            promote = (
                reversal_position
                & (qty > 0)
                & (entry_day >= 0)
                & (i - entry_day >= c.reversal_hold)
                & elig
                & ~exit_signal
                & (m.score_features["rs"][prev] >= c.promote_rs)
                & (adj_prev >= entry_fill_idx * (1 + c.promote_gain))
                & (adj_prev >= highwater * (1 - c.rebound_trail))
            )
            reversal_position[promote] = False
        exit_signal = np.where(
            reversal_position,
            (entry_day >= 0) & (i - entry_day >= c.reversal_hold),
            exit_signal,
        )
        if rebound_entry:
            market_on = True
            rank = m.deep5[prev]
            elig = m.valid[prev] & (rank > 0) & (m.daily_ret.iloc[prev].to_numpy() > 0)
            if c.strict_observed:
                elig &= a["official_normal_observed"][prev] == 1
        for threshold, days in (
            (c.decay_rs, c.decay_days),
            (c.decay_weak_rs, c.decay_weak_days if weak_market else 0),
        ):
            if threshold and days and prev + 1 >= days:
                recent = m.score_features["rs"][prev - days + 1 : prev + 1]
                exit_signal |= (~reversal_position) & np.all(recent < threshold, axis=0)
        if c.weak_rs_fall and weak_market and prev >= c.weak_rs_days:
            rs = m.score_features["rs"]
            exit_signal |= (
                (~reversal_position)
                & ~trend[prev]
                & (rs[prev] < c.loss_guard_rs)
                & (rs[prev - c.weak_rs_days] - rs[prev] >= c.weak_rs_fall)
            )
        adj = m.idx.iloc[prev].to_numpy()
        highwater = np.where(qty + locked > 0, np.fmax(highwater, adj), np.nan)
        if c.protect_gain and c.protect_drop:
            entry_idx = entry_fill_idx
            exit_signal |= (
                (~reversal_position)
                & (highwater >= entry_idx * (1 + c.protect_gain))
                & (adj <= highwater * (1 - c.protect_drop))
            )
        if c.loss_guard and (weak_market or not c.loss_guard_weak):
            exit_signal |= (
                (~reversal_position)
                & (adj <= entry_fill_idx * (1 - c.loss_guard))
                & (m.score_features["rs"][prev] < c.loss_guard_rs)
            )
        if c.rebound_trail:
            exit_signal |= reversal_position & (
                adj <= highwater * (1 - c.rebound_trail)
            )
        # Previous equity is the allocation basis. No current-day price/volume in planning.
        risk = allocation_scale(c, prior_ledger + ledger[-c.lookback:], nav, b, weak_market)
        if ceilings is not None:
            risk = np.minimum(risk, ceilings[prev])
        history = (
            m.daily_ret.iloc[max(0, i - 60) : i].to_numpy() if c.corr_cap < 1 else None
        )
        olist = plan(
            c,
            date,
            prior,
            sy,
            qty,
            cash,
            nav,
            rank,
            elig,
            exit_signal,
            market_on,
            a["reference_price"][i],
            a["limit_up"][i],
            a["limit_down"][i],
            locked,
            risk,
            history,
            "prior_rebound" if rebound_entry else "prior_momentum",
            c.concentration_cap < 1,
        )
        if preopen and date == c.end:
            if flags:
                raise ValueError("unresolved corporate action")
            return dict(
                signal_date=prior, trade_date=date, cash=float(cash), equity=float(nav),
                market_on=bool(market_on), orders=[asdict(o) for o in olist],
                positions=";".join(f"{sy[j]}:{qty[j]}" for j in np.flatnonzero(qty)),
                fills=[x for x in orders_log if x["fill_shares"] > 0],
                ledger=ledger, history=orders_log,
            )
        saved = None
        if frozen is not None:
            if date not in frozen:raise ValueError("missing preopen "+date)
            records,saved=frozen[date]
            olist=[Order(**r) for r in records]
        reserved = sum(o.reserved for o in olist)
        assert reserved<=cash+1e-6
        start_cash = cash
        cash -= reserved
        before = qty.copy()
        for order_index,o in enumerate(olist):
            j = m.index[o.symbol]
            bar = [
                a[k][i, j] for k in ["open", "high", "low", "close", "volume_shares"]
            ]
            board_only = c.force_board_buy or (bool(c.odd_lot_start_date) and date < c.odd_lot_start_date)
            if saved is not None:
                event=saved[order_index]
                assert event['symbol']==o.symbol and event['side']==o.side
                q,px,status=event['fill_shares'],event['fill_price'],event['status']
            elif execute is fill:
                q, px, status = fill(
                    o, bar, a["limit_up"][i, j], a["limit_down"][i, j], c.volume_fraction,
                    ref=a["reference_price"][i, j], gap_buy_limit=c.gap_buy_limit, board_buy=board_only,
                )
            else:
                q, px, status = execute(
                    o, bar, a["limit_up"][i, j], a["limit_down"][i, j], c.volume_fraction
                )
            value = q * px
            fee = value * (c.fee_buy if o.side == "BUY" else c.fee_sell)
            if o.side == "BUY":
                assert value + fee <= o.reserved + 1e-6
                cash += o.reserved - value - fee
                qty[j] += q
                if q:
                    highwater[j] = adj[j] * px / a["reference_price"][i, j]
                    entry_fill_idx[j] = highwater[j]
                    entry_day[j] = i
                    reversal_position[j] = rebound_entry
            else:
                assert q <= before[j]
                qty[j] -= q
                if q:
                    pending.append((i + c.settlement_days, value - fee))
                if qty[j] == 0:
                    entry_day[j] = -1
            orders_log.append(
                {
                    **asdict(o),
                    "fill_shares": q,
                    "fill_price": px,
                    "fee": fee,
                    "status": status,
                }
            )
        assert (
            (qty >= 0).all()
            and np.count_nonzero(qty + locked) <= c.slots
            and cash >= -1e-6
        )
        close = a["close"][i]
        last = np.where(np.isfinite(close) & (close > 0), close, last)
        assert np.isfinite(last[(qty + locked) > 0]).all()
        pos = float(
            np.dot((qty + locked)[(qty + locked) > 0], last[(qty + locked) > 0])
        )
        receivable = sum(x[1] for x in pending) + sum(x[1] for x in div_pending)
        nav = cash + pos + receivable
        peak = max(peak, nav)
        ledger.append(
            {
                "date": date,
                "cash": cash,
                "receivable": receivable,
                "position_value": pos,
                "equity": nav,
                "drawdown": nav / peak - 1,
                "holdings": np.count_nonzero(qty + locked),
                "undelivered_stock_value": float(
                    np.dot(locked[locked > 0], last[locked > 0])
                ),
                "undelivered_stock_shares": int(locked.sum()),
                "reserved": reserved,
                "preopen_cash": start_cash,
                "market_on": market_on,
                "stale_held_quotes": int(
                    np.sum(((qty + locked) > 0) & (~np.isfinite(close) | (close <= 0)))
                ),
                "positions": ";".join(f"{sy[j]}:{qty[j]}" for j in np.flatnonzero(qty)),
                "pending_shares": ";".join(
                    f"{sy[j]}:{locked[j]}" for j in np.flatnonzero(locked)
                ),
            }
        )
    l = pd.DataFrame(ledger)
    o = pd.DataFrame(orders_log)
    f = pd.DataFrame(flags, columns=["date", "symbol", "issue"])
    summary = {
        "return_pct": float((l.equity.iloc[-1] / c.initial - 1) * 100),
        "mdd_pct": float(l.drawdown.min() * 100),
        "start": l.date.iloc[0],
        "end": l.date.iloc[-1],
        "days": len(l),
        "max_holdings": int(l.holdings.max()),
        "fills": int((o.fill_shares > 0).sum()) if len(o) else 0,
        "corporate_action_flags": len(f),
        "corporate_actions": len(actions),
        "ending_equity": float(l.equity.iloc[-1]),
        "config": asdict(c),
    }
    summary["ledger_sha256"] = hashlib.sha256(
        l.to_csv(index=False).encode()
    ).hexdigest()
    summary["orders_sha256"] = hashlib.sha256(
        o.to_csv(index=False).encode()
    ).hexdigest()
    if write:
        path = Path(write)
        path.mkdir(exist_ok=True, parents=True)
        l.to_csv(path / "ledger.csv", index=False)
        o.to_csv(path / "orders.csv", index=False)
        f.to_csv(path / "corporate_action_flags.csv", index=False)
        pd.DataFrame(
            actions, columns=["date", "symbol", "type", "shares_delta", "cash"]
        ).to_csv(path / "corporate_actions.csv", index=False)
        (path / "summary.json").write_text(json.dumps(summary, indent=2))
        annual = l.groupby(l.date.str[:4]).equity.last()
        a = annual / annual.shift(1, fill_value=c.initial) - 1
        pd.DataFrame(
            {"year": a.index, "return_pct": a.values * 100, "end_equity": annual.values}
        ).to_csv(path / "annual.csv", index=False)
    return summary
