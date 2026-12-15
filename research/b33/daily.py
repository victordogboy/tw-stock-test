"""Replay from a fixed inception, pin prior decisions, publish atomically."""

import json, tempfile, datetime as dt
from pathlib import Path
from dataclasses import replace
import numpy as np
from source import ROOT, START, SEED, build, fetch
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
    path.write_text(
        json.dumps(
            obj,
            ensure_ascii=False,
            allow_nan=False,
            default=lambda x: x.item(),
            indent=2,
        )
        + "\n"
    )


def daily():
    coverage = json.loads(
        Path("public/r1494a/c26/data/forward-status.json").read_text()
    )
    signal = coverage["full_market_last_verified"]
    trade = coverage["next_exchange_trade_date"]
    if (
        not coverage["private_storage_verified"]
        or coverage["private_storage_as_of"] != signal
    ):
        raise ValueError("shared calendar not verified")
    path = PUBLIC / "account.json"
    previous = json.loads(path.read_text())
    if trade == previous["trade_date"] and previous.get("full_replay"):
        return
    with tempfile.TemporaryDirectory() as tmp:
        base = Path(tmp)
        count = build(base, signal, trade)
        market = Market(base, credit_seed=SEED)
        result = decide(market, signal, trade, previous)
        result.update(full_replay=True, benchmark_days=count)
        save(path, result)
        save(
            PUBLIC / "coverage.json",
            dict(signal=signal, trade=trade, benchmark_days=count, ready=True),
        )
        print("B33", signal, trade, count, len(result["history"]))


if __name__ == "__main__":
    daily()
