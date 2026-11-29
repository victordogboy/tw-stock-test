"""Continue a closed C31 gate from its flat anchor using verified full-market closes."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path
import pandas as pd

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
    frame = frame[frame.stock_id.isin(universe) & frame.stock_id.str.fullmatch(r'[1-9][0-9]{3}')].drop_duplicates(['date','stock_id'],keep='last')
    def pivot(column):
        return frame.pivot(index='date',columns='stock_id',values=column).astype('float32')
    c,lo,hi = (pivot(k) for k in ('close','low','high'))
    c = c.where((c>0)&(hi>=lo)&(c<=hi+.001)&(c>=lo-.001))
    ema=c.ewm(span=120,min_periods=120,adjust=False).mean()
    eligible=(pivot('volume_shares').rolling(20).mean()>=1e6)&(pivot('trading_money_twd').rolling(20).mean()>=30e6)&c.notna()&ema.notna()
    numerator=(eligible&(c>ema)).sum(axis=1)
    denominator=eligible.sum(axis=1)
    sequence=[ANCHOR,*dates]
    if list(c.loc[ANCHOR:].index)!=sequence or abs(numerator[ANCHOR]/denominator[ANCHOR]-.07434944)>1e-7:
        raise ValueError('交易日或封存廣度無法對帳')
    evidence=[dict(date=d,above=int(numerator[d]),eligible=int(denominator[d])) for d in sequence]
    # Every possible flat reset fails. A held shadow book preserves the previous
    # off state. Both branches therefore yield zero executable stock exposure.
    closed=all(x['eligible']>0 and x['above']<.2*x['eligible'] for x in evidence)
    return dict(model='C31',anchor=ANCHOR,signal_date=dates[-1],trade_date=trade_date,
                status='verified_no_orders' if closed else 'requires_full_replay',breadth=evidence,
                orders=[] if closed else None)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    for arg in ('history','feed','calendar','output'): parser.add_argument(arg,type=Path)
    a=parser.parse_args()
    data=a.feed.read_bytes()
    calendar=json.loads(a.calendar.read_text())
    if hashlib.sha256(data).hexdigest()!=calendar['sha256_gzip']:raise ValueError('行情驗證碼不符')
    dates=[r['date'] for r in calendar['days'] if ANCHOR<r['date']<=calendar['full_market_last_verified'] and r['state'] in ('available','cached')]
    if dates[-1]!=calendar['full_market_last_verified']:raise ValueError('行情日不連續')
    report=compute(a.history,json.loads(gzip.decompress(data)),dates,calendar['next_exchange_trade_date'])
    a.output.write_text(json.dumps(report))
