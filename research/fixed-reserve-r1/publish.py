"""Publish a dated R1 paper readiness record alongside the original daily feed."""
import json
import os
from datetime import date, datetime, timezone, timedelta
from pathlib import Path
from daily import VERSION, digest

ROOT = Path(__file__).resolve().parents[2] / "public/r1494a"
OUT = ROOT / "fixed-reserve-r1"


def read(path):
    return json.loads(path.read_text())


def verified_idle_source(source):
    """Conclusive no-entry branch of the frozen model, for a flat R1 book only."""
    paths = source.get("paths") or []
    core = source.get("core_source_candidates")
    reversal = source.get("original_reversal_screen") or {}
    state = reversal.get("source_state") or {}
    recovery = source.get("recovery_signal") or {}
    return (source.get("no_new_entry_signal") is True
            and source.get("core_gate") is False
            and isinstance(core, list)
            and all(c.get("category") == "SELL_OR_HOLD" and c.get("method") == "HOLD" for c in core)
            and len(paths) == 2 and {p.get("route") for p in paths} == {"OLHC", "OHLC"}
            and all(p.get("recovery_candidates") == [] and p.get("core_pending") == {}
                    and isinstance(p.get("holdings"), list)
                    and all(h.get("sleeve") in ("core", "recovery") for h in p["holdings"]) for p in paths)
            and source.get("original_reversal_watch") is False
            and reversal.get("status") == "screen_available"
            and reversal.get("opening_screen") is False and reversal.get("intraday_screen") is False
            and state.get("ranked_day_present") is False and state.get("episode_id") == -1
            and state.get("side_pending") is False and state.get("side_used") is False
            and state.get("pending_core_buys") == 0 and state.get("core_entrants") == 0
            and recovery.get("date") == source["signal_date"] and recovery.get("accepted") is False
            and recovery.get("ranked") == [] and recovery.get("allocation_fraction") == 0)


def status(coverage, source, opening, account_current, before_open):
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
    if not account_current:
        reasons.append("R1 前一交易日模擬帳本尚未結算。")
    flat = account_current and not opening["positions"] and not opening["pending_exits"]
    idle = not reasons and flat and verified_idle_source(source)
    if idle and not before_open:
        reasons.append("已過開盤時間，無已封存的當日盤前判定。")
    if not idle:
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
    preopen = None
    if (idle and before_open and complete and matches and flat and opening["effective_trade_date"] <= trade
            and source.get("no_new_entry_signal") is True
            and source.get("original_reversal_watch") is False and observed
            and not observed["core_buy"] and observed["reversal_screen"] is False
            and observed["recovery"] is False
            and all(r.get("method") == "HOLD" for r in source["core_source_candidates"])
            and {p.get("route") for p in source.get("paths", [])} == {"OHLC", "OLHC"}
            and all(p.get("core_pending") == {} and p.get("recovery_candidates") == [] for p in source["paths"])):
        preopen = dict(scope="confirmed_standing_orders_at_open", buy_orders=[], sell_orders=[],
                       paper_fills_before_open=[], initial_capital=opening["cash"])
    return dict(preopen=preopen, strategy=VERSION, mode="paper", status="PAPER_FLAT" if not reasons else "BLOCKED", signal_date=signal,
                sell_shares=0 if flat else None, buy_shares=0 if not reasons else None,
                trade_date=trade, source_sha256=coverage["sha256_gzip"], source_plan_sha256=digest(source),
                opening_sha256=digest(opening), price_valid=day.get("price_valid"),
                universe_count=coverage["universe_count"], coverage_verified=complete,
                source_matched=matches, source_observations=observed, reasons=reasons,
                execution_ready=False, orders_published=False)


def record_closed_sessions(coverage, opening, out):
    # Only a frozen premarket record with zero issued orders can close a flat day.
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
                       or r.get("mode") != "paper" or r.get("status") not in ("BLOCKED", "PAPER_FLAT", "PAPER_CONDITIONAL")
                       or r.get("execution_ready") is not False
                       or r.get("orders_published") is not False for r in records)):
            break
        kind = "verified_flat" if all(r["status"] == "PAPER_FLAT" for r in records) else "blocked_no_orders"
        rows.append(dict(date=d, kind=kind, cash=opening["cash"],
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
    if (OUT / 'ledger.json').exists():
        old=read(OUT / 'ledger.json')
        if old['opening']!=opening or old['strategy']!=VERSION or old['mode']!='paper':
            raise ValueError('R1 ledger identity changed')
    record_closed_sessions(coverage, opening, OUT)
    signal, trade = coverage["full_market_last_verified"], coverage["next_exchange_trade_date"]
    closed = read(OUT / "ledger.json")["daily"]
    current = (opening["effective_trade_date"] == trade or
               (closed and closed[-1]["date"] == signal and closed[-1]["positions"] == []))
    tw = timezone(timedelta(hours=8))
    before_open = datetime.now(tw) < datetime.fromisoformat(trade + "T09:00:00+08:00")
    previous = read(OUT / "latest.json") if (OUT / "latest.json").exists() else None
    if previous and previous["trade_date"] == trade and previous["status"] == "PAPER_FLAT" and not before_open:
        return
    report = status(coverage, read(ROOT / "guard-b/next-session.json"), opening, bool(current), before_open)
    if previous and previous["trade_date"] == trade and not before_open:
        return
    if (before_open and report["coverage_verified"] and report["source_matched"] and current
            and not opening['positions'] and not opening['pending_exits'] and report['status']=='BLOCKED'
            and report['source_observations']['reversal_screen'] is True):
        from prior import prior_report
        try:
            report['conditional']=prior_report(coverage,read(ROOT/'guard-b/next-session.json'),opening,closed,
                read(ROOT/'c31/forward.json'),read(ROOT/'c30/verified-forward.json'),previous,
                ROOT.parents[1]/'.c26-private/forward-eod.json.gz')
            c=report['conditional']
            report['status']='PAPER_CONDITIONAL'
            report['execution_status']='BLOCKED_PENDING_OFFICIAL_LIMITS_AND_INTRADAY'
            report['preopen']=dict(scope='prior_close_conditional_preview',signal_date=signal,trade_date=trade,
                cash=opening['cash'],cash_reserved=sum(r['budget'] for r in c['rows']),
                buy_orders=[],sell_orders=[],paper_fills_before_open=[],execution_ready=False,
                candidates=[dict(code=r['code'],rank=r['rank'],method=r['method'],max_shares=r['max_shares'],
                    max_order_price=r['max_order_price'],routes=r['routes'],budget=r['budget']) for r in c['rows']],
                stop_basis='confirmed_fill_net_cost_with_crisis_floor' if c['crisis'] else 'confirmed_fill_net_cost',
                fixed_take_profit=None)
            report['reasons']=['已按前收試算。次日正式參考價、可交易性與盤中條件仍須核對，未發出模擬委託。']
        except Exception as exc:
            msg=str(exc) if isinstance(exc,ValueError) and str(exc) in {
                '來源日期不一致','交易日曆缺漏','帳本並非連續空手','基準未核對','缺少廣度','核心閘門開啟，需獨立核心帳本',
                '恢復訊號需另行分配','反彈條件不齊','加權日期缺漏','無大盤警訊','等待共用收盤資料重算',
                '行情版本不同','獨立排名或交易日不一致','重跑不一致'} else '前收計算未通過 '+type(exc).__name__
            report['reasons']=[msg]
            print('R1 prior plan blocked',msg)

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


if __name__ == "__main__":
    publish()
