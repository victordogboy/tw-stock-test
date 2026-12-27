"""TX V8-S5 Daily Production Signal Calculator (Signal-Only / Paper-Trading & Manual Execution SOP).

Strictly enforces UTC causality (available_timestamp < execution_timestamp),
30% rebalance hysteresis buffer, post-trade-cost 2.5x hard leverage cap, and 2.5 ATR stop-loss.
No live brokerage auto-order execution APIs.

Example usage:
  python3 daily_signal_v8_s5.py --nav 3000000 --pos 0.0 --session day --step 0.05
  python3 daily_signal_v8_s5.py --nav 10000000 --pos 0.50 --session night --step 0.25 --schedule conservative_2100
"""
import argparse, os
import datetime as dt
import time
import numpy as np
import pandas as pd
import requests

UA = "Mozilla/5.0 (B33 preopen)"
HDR = {"User-Agent": UA}


def _rz(s: pd.Series, w: int = 20) -> pd.Series:
    return (s - s.rolling(w).mean()) / (s.rolling(w).std() + 1e-9)


def _r5z(s: pd.Series, w: int = 20) -> pd.Series:
    r1 = s.pct_change(1)
    r5 = s.pct_change(5)
    return r5 / (r1.rolling(w).std() * np.sqrt(5.0) + 1e-9)


def _clip_norm(val: float, limit: float = 2.0) -> float:
    if np.isnan(val):
        return 0.0
    return float(np.clip(val, -limit, limit) / limit)


def fetch_finmind(dataset: str, data_id: str, start_date: str, end_date: str) -> pd.DataFrame:
    r = requests.get(
        "https://api.finmindtrade.com/api/v4/data",
        params={"dataset": dataset, "data_id": data_id, "start_date": start_date, "end_date": end_date},
        headers={**HDR, **({"Authorization":"Bearer "+os.environ["FINMIND_TOKEN"]} if os.getenv("FINMIND_TOKEN") else {})},
        timeout=30,
    )
    r.raise_for_status()
    return pd.DataFrame(r.json().get("data", []))


def fetch_twse_margin(dates: list[str]) -> pd.DataFrame:
    rows = []
    for d in dates:
        ymd = d.replace("-", "")
        val = np.nan
        for _ in range(2):
            try:
                r = requests.get(
                    f"https://www.twse.com.tw/rwd/zh/marginTrading/MI_MARGN?date={ymd}&selectType=MS&response=json",
                    headers=HDR,
                    timeout=12,
                )
                j = r.json()
                if j.get("stat") == "OK" and j.get("date")==ymd:
                    for tbl in j.get("tables", []):
                        for row in tbl.get("data", []):
                            if "融資金額" in str(row[0]):
                                val = float(str(row[5]).replace(",", "")) * 1000.0
                                break
                    break
            except Exception:
                time.sleep(0.3)
        rows.append({"trade_date": d, "margin_balance": val})
        time.sleep(0.15)
    return pd.DataFrame(rows)


def fetch_yahoo_us(range_str: str = "6mo") -> pd.DataFrame:
    tickers = {
        "SOX_close": ("^SOX", False, "America/New_York"),
        "SPX_close": ("^GSPC", False, "America/New_York"),
        "USDTWD_close": ("TWD=X", False, "UTC"),  # Critical: TWD=X uses UTC midnight dates
        "VIX": ("^VIX", False, "America/New_York"),
        "VIX3M": ("^VIX3M", False, "America/New_York"),
        "HYG": ("HYG", True, "America/New_York"),
        "SPY": ("SPY", True, "America/New_York"),
        "IWM": ("IWM", True, "America/New_York"),
        "RSP": ("RSP", True, "America/New_York"),
        "EEM": ("EEM", True, "America/New_York"),
    }
    dfs = []
    for col, (sym, use_adj, tz) in tickers.items():
        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}?range={range_str}&interval=1d"
        j = requests.get(url, headers=HDR, timeout=15).json()["chart"]["result"][0]
        dts = pd.to_datetime(j["timestamp"], unit="s", utc=True).tz_convert(tz).strftime("%Y-%m-%d")
        vals = (
            j["indicators"]["adjclose"][0]["adjclose"]
            if (use_adj and "adjclose" in j["indicators"])
            else j["indicators"]["quote"][0]["close"]
        )
        dfs.append(pd.DataFrame({"date": dts, col: vals}).drop_duplicates("date", keep="last"))
        time.sleep(0.1)
    out = dfs[0]
    for s in dfs[1:]:
        out = pd.merge(out, s, on="date", how="outer")
    out = out.sort_values("date").reset_index(drop=True)
    out['us_session']=out['date'].where(out['SPX_close'].notna() & (pd.to_datetime(out.date).dt.weekday<5)).ffill()
    for c in tickers:
        out[c] = pd.to_numeric(out[c], errors="coerce").ffill()
    return out


def latest_causal(df: pd.DataFrame, date_col: str, tz_name: str, pub_hm: str, exec_utc: pd.Timestamp) -> pd.Series:
    tmp = df.dropna(subset=[date_col]).copy()
    tmp["avail_utc"] = pd.to_datetime(tmp[date_col].astype(str) + " " + pub_hm).dt.tz_localize(tz_name).dt.tz_convert("UTC")
    valid = tmp[tmp["avail_utc"] < exec_utc].sort_values("avail_utc")
    if len(valid) == 0:
        raise RuntimeError(f"No causal rows available before {exec_utc} for {date_col} ({pub_hm} {tz_name})")
    return valid.iloc[-1]


def main(*, as_of=None):
    ap = argparse.ArgumentParser(description="TX V8-S5 Daily Signal Calculator (Manual / Paper-Trading SOP)")
    ap.add_argument("--nav", type=float, required=True, help="Current account equity in TWD (e.g. 3000000)")
    ap.add_argument("--pos", type=float, default=0.0, help="Current TX-equivalent position (e.g. 0.25 = 1 MTX, 0.05 = 1 TMF)")
    ap.add_argument("--price", type=float, default=0.0, help="Current TX execution price (0 = use latest available close)")
    ap.add_argument("--session", choices=["day", "night"], default="day", help="Target session (day=08:48, night=15:15)")
    ap.add_argument("--date", type=str, default="", help="Execution calendar date YYYY-MM-DD (default: today Asia/Taipei)")
    ap.add_argument("--step", type=float, default=0.05, help="Lot step: 0.05 (TMF micro) or 0.25 (MTX mini)")
    ap.add_argument("--risk_pct", type=float, default=0.02, help="Risk budget per ATR (frozen V8-S5 = 0.02)")
    ap.add_argument("--buf_comp", type=float, default=0.30, help="Rebalance buffer (frozen V8-S5 = 0.30)")
    ap.add_argument("--max_lev", type=float, default=2.50, help="Hard post-cost leverage cap (default = 2.50)")
    ap.add_argument("--schedule", choices=["conservative_2100", "true_pub"], default="conservative_2100")
    ap.add_argument("--roll", action="store_true", help="Set if this session is a monthly contract roll")
    args = ap.parse_args()

    now_tw = pd.Timestamp.now(tz="Asia/Taipei")
    exec_date = args.date if args.date else now_tw.strftime("%Y-%m-%d")
    exec_hm = "08:48:00" if args.session == "day" else "15:15:00"
    exec_utc = pd.Timestamp(f"{exec_date} {exec_hm}", tz="Asia/Taipei").tz_convert("UTC")

    # Original script uses the execution instant. Live callers must cap it at observation time.
    scheduled = exec_utc
    if as_of is not None:
        exec_utc = min(scheduled, pd.Timestamp(as_of).tz_convert("UTC"))
    us_gate = (pd.Timestamp(exec_date) - pd.Timedelta(days=1) + pd.Timedelta(hours=17)).tz_localize("America/New_York").tz_convert("Asia/Taipei")
    start_d = (pd.Timestamp(exec_date) - pd.Timedelta(days=200)).strftime("%Y-%m-%d")
    end_d = (pd.Timestamp(exec_date) + pd.Timedelta(days=1)).strftime("%Y-%m-%d")

    print(f"[1/4] Fetching FinMind TX/MTX/TMF daily & institutional ({start_d} -> {end_d})...")
    tx_d = fetch_finmind("TaiwanFuturesDaily", "TX", start_d, end_d)
    mtx_d = fetch_finmind("TaiwanFuturesDaily", "MTX", start_d, end_d)
    tmf_d = fetch_finmind("TaiwanFuturesDaily", "TMF", start_d, end_d)
    tx_i = fetch_finmind("TaiwanFuturesInstitutionalInvestors", "TX", start_d, end_d)
    mtx_i = fetch_finmind("TaiwanFuturesInstitutionalInvestors", "MTX", start_d, end_d)
    tmf_i = fetch_finmind("TaiwanFuturesInstitutionalInvestors", "TMF", start_d, end_d)

    # Front-month regular ('position') daily TX bars
    tx_pos = tx_d[(tx_d["trading_session"] == "position") & (~tx_d["contract_date"].astype(str).str.contains("/"))].copy()
    tx_front = tx_pos.loc[tx_pos.groupby("date")["volume"].idxmax()].sort_values("date").reset_index(drop=True)
    tx_front = tx_front.rename(columns={"date": "trade_date", "max": "high", "min": "low"})
    for c in ["open", "high", "low", "close"]:
        tx_front[c] = pd.to_numeric(tx_front[c], errors="coerce")

    prev_cl = tx_front["close"].shift(1)
    tr = pd.concat([(tx_front["high"] - tx_front["low"]), (tx_front["high"] - prev_cl).abs(), (tx_front["low"] - prev_cl).abs()], axis=1).max(axis=1)
    tx_front["atr5"] = tr.rolling(5).mean()
    tx_front["atr20"] = tr.rolling(20).mean()
    tx_front["e20"] = tx_front["close"].ewm(span=20, adjust=False).mean()
    tx_front["e60"] = tx_front["close"].ewm(span=60, adjust=False).mean()
    tx_front["e120"] = tx_front["close"].ewm(span=120, adjust=False).mean()
    tx_front["d_ibs"] = ((tx_front["close"] - tx_front["low"]) / np.maximum(1.0, tx_front["high"] - tx_front["low"])).clip(0, 1)
    vov20 = tr.rolling(20).std() / (tr.rolling(20).mean() + 1e-9)
    tx_front["vov_z60"] = (vov20 - vov20.rolling(60).mean()) / (vov20.rolling(60).std() + 1e-9)

    # Assemble TAIFEX chips
    chip_rows = []
    for d_str in sorted(tx_front["trade_date"].unique()):
        tf = tx_i[(tx_i["date"] == d_str) & (tx_i["institutional_investors"] == "外資")]
        tx_for = float(tf["long_open_interest_balance_volume"].iloc[0] - tf["short_open_interest_balance_volume"].iloc[0]) if len(tf) else np.nan
        mi = mtx_i[mtx_i["date"] == d_str]
        mtx_inst = float((mi["long_open_interest_balance_volume"] - mi["short_open_interest_balance_volume"]).sum()) if len(mi) else np.nan
        mp = mtx_d[(mtx_d["date"] == d_str) & (mtx_d["trading_session"] == "position") & (~mtx_d["contract_date"].astype(str).str.contains("/"))]
        mtx_oi = float(mp["open_interest"].sum()) if len(mp) else np.nan
        ti = tmf_i[tmf_i["date"] == d_str]
        tmf_inst = float((ti["long_open_interest_balance_volume"] - ti["short_open_interest_balance_volume"]).sum()) if len(ti) else np.nan
        tp = tmf_d[(tmf_d["date"] == d_str) & (tmf_d["trading_session"] == "position") & (~tmf_d["contract_date"].astype(str).str.contains("/"))]
        tmf_oi = float(tp["open_interest"].sum()) if len(tp) else np.nan
        chip_rows.append(dict(trade_date=d_str, tx_for=tx_for, mtx_inst=mtx_inst, mtx_oi=mtx_oi, tmf_inst=tmf_inst, tmf_oi=tmf_oi))
    df_ch = pd.DataFrame(chip_rows).sort_values("trade_date").reset_index(drop=True)
    df_ch["retail_mtx"] = -df_ch["mtx_inst"] / np.maximum(1.0, df_ch["mtx_oi"])
    df_ch["retail_tmx"] = -df_ch["tmf_inst"] / np.maximum(1.0, df_ch["tmf_oi"])
    df_ch["retail_eq"] = np.where(df_ch["retail_tmx"].notna(), 0.5 * df_ch["retail_mtx"] + 0.5 * df_ch["retail_tmx"], df_ch["retail_mtx"])
    df_ch["tx_for_z20"] = _rz(df_ch["tx_for"], 20)

    print("[2/4] Fetching TWSE Margin Balance (last 30 trading days)...")
    recent_dates = tx_front["trade_date"].tail(30).tolist()
    df_mg = fetch_twse_margin(recent_dates)
    df_mg["margin_z20"] = _rz(df_mg["margin_balance"], 20)

    print("[3/4] Fetching Yahoo Finance US macro & ETFs...")
    df_us = fetch_yahoo_us("6mo")
    df_us["sox_r5_z"] = _r5z(df_us["SOX_close"])
    df_us["spx_r1_z"] = df_us["SPX_close"].pct_change(1) / (df_us["SPX_close"].pct_change(1).rolling(20).std() + 1e-9)
    df_us["fx_r5_z"] = _r5z(df_us["USDTWD_close"])
    df_us["hyg_r5_z"] = _r5z(df_us["HYG"])
    df_us["vix_ts"] = df_us["VIX"] / np.maximum(1.0, df_us["VIX3M"])
    df_us["iwm_spy_r5"] = _r5z(df_us["IWM"] / np.maximum(1.0, df_us["SPY"]))
    df_us["rsp_spy_r5"] = _r5z(df_us["RSP"] / np.maximum(1.0, df_us["SPY"]))
    df_us["eem_spy_r5"] = _r5z(df_us["EEM"] / np.maximum(1.0, df_us["SPY"]))

    print("[4/4] Computing strictly causal V8-S5 signal...\n")
    hm_chips = "21:00:00" if args.schedule == "conservative_2100" else "15:05:00"
    hm_vov = "21:00:00" if args.schedule == "conservative_2100" else "14:00:00"

    row_px = latest_causal(tx_front, "trade_date", "Asia/Taipei", "14:00:00", exec_utc)
    row_vov = latest_causal(tx_front, "trade_date", "Asia/Taipei", hm_vov, exec_utc)
    row_ch = latest_causal(df_ch, "trade_date", "Asia/Taipei", hm_chips, exec_utc)
    row_mg = latest_causal(df_mg, "trade_date", "Asia/Taipei", "21:00:00", exec_utc)
    row_us = latest_causal(df_us, "date", "America/New_York", "17:00:00", exec_utc)

    px = float(args.price) if args.price > 0 else float(row_px["close"])
    af = max(1.0, float(row_px["atr20"]))
    v_eff = max(1.0, float(row_px["atr5"]), af)

    # Exact V8-S5 factors
    trend = (
        0.35 * np.clip((row_px["close"] - row_px["e20"]) / (2.0 * af), -1.0, 1.0)
        + 0.35 * np.clip((row_px["close"] - row_px["e60"]) / (3.0 * af), -1.0, 1.0)
        + 0.30 * np.clip((row_px["close"] - row_px["e120"]) / (4.0 * af), -1.0, 1.0)
    )
    ibs = 2.0 * float(np.clip(0.5 - row_px["d_ibs"], -0.5, 0.5))
    us = 0.45 * _clip_norm(row_us["sox_r5_z"]) - 0.30 * _clip_norm(row_us["spx_r1_z"]) - 0.25 * _clip_norm(row_us["fx_r5_z"])
    retail = -float(np.clip(row_ch["retail_eq"] / 0.20, -1.5, 1.5) / 1.5) if pd.notna(row_ch["retail_eq"]) else 0.0
    chips = 0.55 * retail + 0.45 * _clip_norm(row_ch["tx_for_z20"])
    hyg = _clip_norm(row_us["hyg_r5_z"])
    margin = -_clip_norm(row_mg["margin_z20"])
    breadth = 0.5 * _clip_norm(row_us["iwm_spy_r5"]) + 0.5 * _clip_norm(row_us["rsp_spy_r5"])
    eem = _clip_norm(row_us["eem_spy_r5"])
    vov = _clip_norm(row_vov["vov_z60"])
    vix_ts = float(row_us["vix_ts"])
    damper = 0.75 if vix_ts > 1.02 else 1.0

    long_s = 0.40 + 0.25 * ibs + 0.40 * us + 0.55 * chips + 0.20 * hyg + 0.15 * margin + 0.25 * breadth + 0.20 * eem + 0.15 * vov
    short_s = 0.35 * trend + 0.30 * us + 0.45 * chips + 0.30 * hyg
    cond_s = (trend < -0.50) and (short_s < -0.45) and (long_s < 0.30)
    raw_w = max(short_s + 0.45, -0.60) if cond_s else (min(long_s, 1.0) if long_s > 0.10 else 0.0)
    w = raw_w * damper

    # Position sizing with 30% buffer & post-trade-cost 2.5x hard leverage cap
    nav = float(args.nav)
    pos = float(args.pos)
    step = float(args.step)
    cost_fn = lambda n: (2.0 + px * 0.0001) * abs(n) * 200.0

    raw_q = np.clip(w * args.risk_pct * nav / (200.0 * v_eff), -args.max_lev * nav / (200.0 * px), args.max_lev * nav / (200.0 * px))
    q = float(np.sign(raw_q) * np.floor(abs(raw_q) / step) * step)

    force_trim = abs(pos) * px * 200.0 / max(1.0, nav) > args.max_lev
    buf_hit = False
    if not force_trim and not args.roll:
        buf = max(2.0 * step, abs(q) * args.buf_comp) - 1e-9
        if np.sign(q) == np.sign(pos) and abs(q - pos) < buf:
            q = pos
            buf_hit = True

    max_q = np.floor((args.max_lev * max(1.0, nav) / (200.0 * px)) / step) * step
    q = float(np.clip(q, -max_q, max_q))
    while abs(q) > 1e-9:
        est_c = (cost_fn(pos) + cost_fn(q)) if args.roll else (cost_fn(q - pos) if abs(q - pos) > 1e-9 else 0.0)
        if abs(q) * px * 200.0 / max(1.0, nav - est_c) <= args.max_lev + 1e-9:
            break
        q = float(np.sign(q) * max(0.0, round(abs(q) - step, 6)))

    action = "ROLL" if args.roll else ("HOLD (within 30% buffer)" if (buf_hit or abs(q - pos) < 1e-9) else "REBALANCE")
    sl_px = (px - np.sign(q) * 2.5 * af) if abs(q) > 1e-9 else np.nan
    actual_lev = abs(q) * px * 200.0 / max(1.0, nav)

    if not np.isfinite([px, af, row_px["atr5"], row_mg["margin_z20"],row_vov["vov_z60"],row_ch["retail_eq"],row_ch["tx_for_z20"],long_s,short_s,vix_ts,*[row_us[k] for k in ("sox_r5_z","spx_r1_z","fx_r5_z","hyg_r5_z","iwm_spy_r5","rsp_spy_r5","eem_spy_r5")]]).all():
        raise ValueError("incomplete factors")
    return dict(schedule=args.schedule,us_gate=us_gate.isoformat(timespec="minutes"),provisional=bool(exec_utc<=us_gate),cutoff=exec_utc.isoformat(),price=px,atr5=float(row_px["atr5"]),atr20=af,vix=vix_ts,long=float(long_s),short=float(short_s),unlock=bool(cond_s),weight=float(w),target=int(round(q/.05)),stop=float(sl_px) if q else None,asof=[str(x["trade_date"]) for x in (row_px,row_ch,row_mg)],us=str(row_us["us_session"]),macro=str(row_us["date"]))
