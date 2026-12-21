"""Replay from a fixed inception, pin prior decisions, publish atomically."""

import json, tempfile, datetime as dt
from pathlib import Path
from dataclasses import replace
import numpy as np
from source import ROOT, START, SEED, build, fetch, coverage, reset_coverage
from engine import Market, Config, run
from minutes import match
from exchange_schedule import next_session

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
    trade = next_session(signal)
    shared = json.loads(Path("public/r1494a/c26/data/forward-status.json").read_text())
    verified = (shared.get("private_storage_verified") and
                shared.get("private_storage_as_of") == shared.get("full_market_last_verified") == signal)
    if verified and trade != shared["next_exchange_trade_date"]:
        raise ValueError("exchange calendar conflict")
    return signal, trade


def daily():
    path = PUBLIC / "account.json"
    previous = json.loads(path.read_text())
    now = dt.datetime.now(dt.timezone(dt.timedelta(hours=8)))
    status_path = PUBLIC / "status.json"
    prior = json.loads(status_path.read_text()) if status_path.exists() else {}
    reset_coverage()
    report = dict(as_of=now.isoformat(), status="UNVERIFIED", signal=previous["signal_date"],
                  trade=previous["trade_date"], target_close=previous["trade_date"],
                  coverage={}, source="FinMind")
    try:
        pair = next_pair(previous, now)
        if pair is None:
            print("B33 waiting for close", previous["trade_date"])
            if (prior.get("status") == "READY" and prior.get("signal") == previous["signal_date"]
                    and prior.get("trade") == previous["trade_date"]):
                # A no-op is a check, not a new source download.
                report = dict(prior, last_checked_at=now.isoformat(),
                              next_close=previous["trade_date"])
            else:
                verified = json.loads((PUBLIC / "coverage.json").read_text())
                if (previous.get("full_replay") is not True or verified.get("ready") is not True
                        or (verified.get("signal"), verified.get("trade"))
                        != (previous["signal_date"], previous["trade_date"])):
                    raise ValueError("published coverage does not match account")
                report.update(status="READY", target_close=previous["signal_date"],
                              next_close=previous["trade_date"],
                              benchmark_days=verified.get("benchmark_days"),
                              coverage_basis="verified_replay_only",
                              as_of=prior.get("as_of"), last_checked_at=now.isoformat())
                report.pop("error",None)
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
            # Prepare complete coverage and success metadata before publishing the account.
            actual_coverage=coverage()
            report.update(status="READY", signal=signal, trade=trade, benchmark_days=count,
                          coverage=actual_coverage, coverage_basis="actual_source_fetch",
                          as_of=dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).isoformat(),
                          next_close=trade)
            save(PUBLIC / "coverage.json",
                 dict(signal=signal, trade=trade, benchmark_days=count, ready=True))
            save(path, result)
            print("B33", signal, trade, count, len(result["history"]))
    except Exception as e:
        report.update(status="UNVERIFIED", error=type(e).__name__ + " " + str(e)[:180],
                      as_of=dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).isoformat())
        print("B33 update failed:", report["error"], flush=True)
        raise
    finally:
        report["coverage"].update(coverage())
        save(status_path, report)


if __name__ == "__main__":
    daily()
