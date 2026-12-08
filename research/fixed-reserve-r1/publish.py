"""Publish a dated R1 paper readiness record alongside the original daily feed."""
import json
import os
from datetime import date
from pathlib import Path
from daily import VERSION, digest

ROOT = Path(__file__).resolve().parents[2] / "public/r1494a"
OUT = ROOT / "fixed-reserve-r1"


def read(path):
    return json.loads(path.read_text())


def status(coverage, source, opening):
    signal = coverage["full_market_last_verified"]
    trade = coverage["next_exchange_trade_date"]
    if date.fromisoformat(signal) >= date.fromisoformat(trade):
        raise ValueError("invalid shared trading calendar")
    if opening["strategy"] != VERSION or opening["mode"] != "paper":
        raise ValueError("wrong opening balance")
    day = next((r for r in coverage["days"] if r["date"] == signal), {})
    complete = (coverage.get("private_storage_verified") is True
                and coverage.get("private_storage_as_of") == signal
                and not coverage.get("latest_missing_codes")
                and day.get("price_valid") == coverage.get("universe_count", 0) > 0
                and day.get("missing_count") == 0 and not day.get("source_errors")
                and day.get("invalid_count", 0) == 0)
    matches = (source.get("model") == "Guard10-B"
               and source.get("status") == "conditional_plan_ready"
               and source.get("original_checkpoint_parity") is True
               and source.get("signal_date") == signal and source.get("trade_date") == trade
               and source.get("source_sha256") == coverage.get("sha256_gzip"))
    reasons = []
    if not complete:
        reasons.append("共用 FinMind 行情尚未通過完整性核對。")
    if not matches:
        reasons.append("原 Guard B 盤前來源尚未與共用行情日期及版本一致。")
    if opening["effective_trade_date"] > trade:
        reasons.append("此交易日早於 R1 帳戶起算日。")
    reasons.append("原 Guard B 來源尚未提供 R1 完整盤前候選排名、逐檔資金需求與當日風控授權。")
    observed = None
    if matches and complete:
        core = source["core_source_candidates"]
        reversal = source["original_reversal_screen"]
        observed = {
            "core_buy": [r["code"] for r in core if r.get("method", "").startswith("BUY_")],
            "core_hold": [r["code"] for r in core if r.get("method") == "HOLD" and r.get("sleeve") == "core"],
            "reversal_screen": (reversal.get("opening_screen") or reversal.get("intraday_screen")) if reversal.get("status") == "screen_available" else None,
            "recovery": source["recovery_signal"]["accepted"],
        }
    return dict(strategy=VERSION, mode="paper", status="BLOCKED", signal_date=signal,
                trade_date=trade, source_sha256=coverage["sha256_gzip"], source_plan_sha256=digest(source),
                opening_sha256=digest(opening), price_valid=day.get("price_valid"),
                universe_count=coverage["universe_count"], coverage_verified=complete,
                source_matched=matches, source_observations=observed, reasons=reasons,
                execution_ready=False, orders_published=False)


def record_closed_sessions(coverage, opening, out):
    # This release can publish diagnostics only. A dated record proves no R1
    # orders were issued; an absent record can never establish an idle session.
    rows = []
    journal = out / "sessions"
    for day in sorted(coverage["days"], key=lambda r: r["date"]):
        d = day["date"]
        if not opening["effective_trade_date"] <= d <= coverage["full_market_last_verified"]:
            continue
        records = [read(p) for p in sorted(journal.glob(d + "-*.json"))]
        if (not records or day.get("state") not in ("cached", "available")
                or any(r.get("trade_date") != d or r.get("strategy") != VERSION
                       or r.get("opening_sha256") != digest(opening)
                       or r.get("mode") != "paper" or r.get("status") != "BLOCKED"
                       or r.get("orders_published") is not False for r in records)):
            break
        rows.append(dict(date=d, kind="blocked_no_orders", cash=opening["cash"],
                         nav=opening["nav"], positions=[], journal=[]))
    past = read(out / "ledger.json")["daily"] if (out / "ledger.json").exists() else []
    # Shared coverage is a rolling window. Merge overlapping dated results and
    # reject conflicting balances; never delete an earlier closed paper day.
    by_date = {r["date"]: r for r in past}
    for row in rows:
        if row["date"] in by_date and row != by_date[row["date"]]:
            raise ValueError("paper balance conflict")
        by_date[row["date"]] = row
    data = dict(strategy=VERSION, mode="paper", opening=opening,
                daily=[by_date[d] for d in sorted(by_date)])
    (out / "ledger.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")


def publish():
    opening = read(OUT / "opening.json")
    coverage = read(ROOT / "c26/data/forward-status.json")
    report = status(coverage, read(ROOT / "guard-b/next-session.json"), opening)
    journal = OUT / "sessions"
    journal.mkdir(exist_ok=True)
    payload = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
    record = journal / (report["trade_date"] + "-" + digest(report) + ".json")
    if record.exists():
        if record.read_text() != payload:
            raise ValueError("immutable session collision")
    else:
        with record.open("x") as stream:
            stream.write(payload)
    latest = OUT / "latest.json"
    if latest.exists() and read(latest)["trade_date"] > report["trade_date"]:
        raise ValueError("refusing older publication")
    temporary = latest.with_suffix(".tmp")
    temporary.write_text(payload)
    os.replace(temporary, latest)
    record_closed_sessions(coverage, opening, OUT)


if __name__ == "__main__":
    publish()
