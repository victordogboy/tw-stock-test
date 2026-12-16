"""Continue a closed C31 gate from its flat anchor using verified full-market closes."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path
import pandas as pd
import numpy as np
from market_proxy import continue_proxy, gate_passes
from overlay_checkpoint import market_features, continue_latches

ANCHOR = '2026-11-20'
COLUMNS = ['date','stock_id','close','low','high','volume_shares','trading_money_twd']

def compute(history, feed, dates, trade_date):
    archive = json.loads(gzip.decompress(Path('public/r1494a/c31/history.bin').read_bytes()))
    anchor = archive['daily'][-1]
    assert anchor['date'] == ANCHOR and anchor['prior'] == 0
    assert anchor['core_names'] == anchor['side_names'] == 0
    assert dates and dates == sorted(set(dates)) and trade_date > dates[-1]
    parts = []
    universe = set()
    for chunk in pd.read_csv(history, usecols=COLUMNS, dtype={'stock_id':str}, chunksize=200000):
        universe.update(chunk.stock_id)
        parts.append(chunk[chunk.date >= '2018-01-02'])
    raw = []
    for date, rows in sorted(feed['market_days'].items()):
        if date <= '2026-10-27' or date > dates[-1]:
            continue
        codes = [str(r['stock_id']) for r in rows]
        if len(set(codes)) != len(codes) or sum(c.isdigit() and len(c)==4 for c in codes)<1500:
            raise ValueError('全市場資料不完整 '+date)
        raw.extend((date,str(r['stock_id']),r['close'],r['min'],r['max'],r['Trading_Volume'],r['Trading_money']) for r in rows if r['close']>0)
    frame = pd.concat([*parts,pd.DataFrame(raw,columns=COLUMNS)],ignore_index=True)
    frame = frame[frame.stock_id.str.fullmatch(r'[1-9][0-9]{3}')].drop_duplicates(['date','stock_id'],keep='last')
    def pivot(column):
        return frame.pivot(index='date',columns='stock_id',values=column).astype('float32')
    c,lo,hi = (pivot(k) for k in ('close','low','high'))
    c = c.where((c>0)&(hi>=lo)&(c<=hi+.001)&(c>=lo-.001))
    turnover=pivot('trading_money_twd')
    reference=pd.Series({r['date']:r['market'] for r in archive['daily']}, dtype=float)
    market=continue_proxy(c,turnover,reference)
    heat=market/market.rolling(110,min_periods=110).mean()-1
    momentum=market.pct_change(40,fill_method=None)
    old=c.loc[:,c.columns.isin(universe)]
    ema=old.ewm(span=120,min_periods=120,adjust=False).mean()
    eligible=(pivot('volume_shares')[old.columns].rolling(20).mean()>=1e6)&(turnover[old.columns].rolling(20).mean()>=30e6)&old.notna()&ema.notna()
    numerator=(eligible&(old>ema)).sum(axis=1)
    denominator=eligible.sum(axis=1)
    sequence=[ANCHOR,*dates]
    if list(c.loc[ANCHOR:].index)!=sequence or abs(numerator[ANCHOR]/denominator[ANCHOR]-.07434944)>1e-7:
        raise ValueError('交易日或封存廣度無法對帳')
    evidence=[]
    for d in sequence:
        a,n=int(numerator[d]),int(denominator[d])
        h,m=float(heat[d]),float(momentum[d])
        if n <= 0 or not np.isfinite(h) or not np.isfinite(m):
            raise ValueError('C31 market gate inputs incomplete '+d)
        evidence.append(dict(date=d,above=a,eligible=n,market_index=float(market[d]),
                             heat110=h,momentum40=m,passes=gate_passes(a,n,h,m)))
    # Independent market-side latch continuation is an additional diagnostic.
    # A missing shadow-account replay must not become an executable plan.
    try:
        feature_rows=market_features(c,pivot('volume_shares'),turnover,dates)
        overlay=continue_latches(feature_rows)
        overlay['feature_rows']=feature_rows
    except (ValueError,KeyError) as e:
        overlay={'shadow_verified':False,'error':str(e)}
    # Every possible flat reset fails. A held shadow book preserves the previous
    # off state. Both branches therefore yield zero executable stock exposure.
    closed=all(not x['passes'] for x in evidence)
    return dict(model='C31',anchor=ANCHOR,signal_date=dates[-1],trade_date=trade_date,
                status='verified_no_orders' if closed else 'requires_full_replay',gate_version=2,breadth=evidence,
                orders=[] if closed else None,overlay_diagnostic=overlay)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    for arg in ('history','feed','calendar','output'): parser.add_argument(arg,type=Path)
    parser.add_argument('--through')
    a=parser.parse_args()
    data=a.feed.read_bytes()
    calendar=json.loads(a.calendar.read_text())
    if hashlib.sha256(data).hexdigest()!=calendar['sha256_gzip']:raise ValueError('行情驗證碼不符')
    sessions=[r for r in calendar['days'] if r['date']>ANCHOR]
    dates=[r['date'] for r in sessions]
    if (not dates or dates!=sorted(set(dates)) or dates[-1]!=calendar['full_market_last_verified']
            or any(r['state'] not in ('available','cached') for r in sessions)):
        raise ValueError('行情日不連續，保留上一份計畫')
    through=a.through or dates[-1]
    if through not in dates:raise ValueError('requested close unavailable')
    trade=dates[dates.index(through)+1] if through!=dates[-1] else calendar['next_exchange_trade_date']
    report=compute(a.history,json.loads(gzip.decompress(data)),[d for d in dates if d<=through],trade)
    a.output.write_text(json.dumps(report,allow_nan=False))
