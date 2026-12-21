"""Replay from a fixed inception, pin prior decisions, publish atomically."""

import json, tempfile, datetime as dt
from pathlib import Path
from dataclasses import replace
import numpy as np
from source import ROOT, START, SEED, build, fetch, coverage, reset_coverage
from engine import Market, Config, run
from minutes import match

PUBLIC = Path("public/r1494a/b33")


def execute(order, bar, up, down, fraction):
    minutes = fetch("TaiwanStockKBar", order.date, order.symbol)
    return match(order, bar, up, down, fraction, minutes, lots=True)


def decide(m, signal, trade, previous):
    if START not in m.dates or m.dates[-2:] != [signal, trade]:
        raise ValueError("wrong session")
    cfg = replace(
        Config(**json.loads((ROOT / "config.json").read_text())), start=START, end=trade
    )
    result = run(m, cfg, preopen=True, execute=execute)
    ledger = result.pop("ledger")
    if any(d["stale_held_quotes"] for d in ledger):
        raise ValueError("missing mark")
    history = result["history"]
    prior = previous["trade_date"]
    if prior > trade or prior not in m.dates:
        raise ValueError("calendar regression")
    frozen = [
        {
            k: v
            for k, v in o.items()
            if k not in ("fill_shares", "fill_price", "status", "fee")
        }
        for o in history
        if o["date"] == prior
    ]
    if (result["orders"] if trade == prior else frozen) != previous["orders"]:
        raise ValueError("previous plan changed")
    if [o for o in history if o["date"] < prior] != previous.get("history", []):
        raise ValueError("prior execution changed")
    if trade != prior and m.dates[-2] != prior:
        raise ValueError("unpublished session gap")
    result.update(
        state="盤前有委託" if result["orders"] else "盤前無委託",
        note=f"{signal} 收盤訊號 · 已結算 {len(ledger)} 個交易日 · 分 K 依收盤後完整資料核對",
        initial=cfg.initial,
        settled_days=len(ledger),
    )
    return result


def save(path, obj):
    temporary = path.with_name(path.name + ".tmp")
    temporary.write_text(
        json.dumps(
            obj,
            ensure_ascii=False,
            allow_nan=False,
            default=lambda x: x.item(),
            indent=2,
        )
        + "\n"
    )
    temporary.replace(path)


def next_pair(previous, now):
    # Never use an intraday bar as a close. Only advance one published plan at a time.
    signal = previous["trade_date"]
    last = now.date() - dt.timedelta(days=int(now.hour < 18))
    if signal > last.isoformat():
        return None
    end = (dt.date.fromisoformat(signal) + dt.timedelta(days=28)).isoformat()
    shared = json.loads(Path("public/r1494a/c26/data/forward-status.json").read_text())
    verified = (shared.get("private_storage_verified") and
                shared.get("private_storage_as_of") == shared.get("full_market_last_verified") == signal)
    try:
        dates = sorted(set(r["date"] for r in fetch("TaiwanStockTradingDate", end, start=signal)))
        if len(dates) < 2 or dates[0] != signal:
            raise ValueError("exchange calendar incomplete")
        trade = dates[1]
    except ValueError:
        if not verified:
            raise
        trade = shared["next_exchange_trade_date"]
    if not signal < trade <= end or (verified and trade != shared["next_exchange_trade_date"]):
        raise ValueError("exchange calendar conflict")
    return signal, trade


def daily():
    path = PUBLIC / "account.json"
    previous = json.loads(path.read_text())
    now = dt.datetime.now(dt.timezone(dt.timedelta(hours=8)))
    reset_coverage()
    report = dict(as_of=now.isoformat(), status="READY", signal=previous["signal_date"],
                  trade=previous["trade_date"], target_close=previous["trade_date"],
                  coverage={}, source="FinMind")
    try:
        pair = next_pair(previous, now)
        if pair is None:
            print("B33 waiting for close", previous["trade_date"])
            prior_status = PUBLIC / "status.json"
            if prior_status.exists():
                report["coverage"] = json.loads(prior_status.read_text()).get("coverage", {})
            return
        signal, trade = pair
        report.update(target_close=signal, target_trade=trade)
        print("B33 replay", signal, trade, flush=True)
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            count = build(base, signal, trade)
            market = Market(base, credit_seed=SEED)
            result = decide(market, signal, trade, previous)
            result.update(full_replay=True, benchmark_days=count)
            save(path, result)
            save(PUBLIC / "coverage.json",
                 dict(signal=signal, trade=trade, benchmark_days=count, ready=True))
            report.update(status="READY", signal=signal, trade=trade, benchmark_days=count)
            print("B33", signal, trade, count, len(result["history"]))
    except Exception as e:
        report.update(status="UNVERIFIED", error=type(e).__name__ + " " + str(e)[:180])
        print("B33 update failed:", report["error"], flush=True)
        raise
    finally:
        report["coverage"].update(coverage())
        save(PUBLIC / "status.json", report)


if __name__ == "__main__":
    daily()

