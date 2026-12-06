"""Guard 10-B frozen recovery signal continuation, not an order engine.

Reads the SAME private full-market history and the SAME causal C31 proxy.
Produces recovery candidates on every verified close, with the original
repeat85 / weak20 / 15-session cooldown and .30/.60 allocation schedule.
Core gate and shadow position counts are shared-source conditional evidence.
No model fills, future OHLC, raw vendor history or token are published.
"""
import argparse, gzip, hashlib, json, math
from pathlib import Path
import numpy as np
import pandas as pd

ANCHOR = '2026-11-20'
FIRST_EVENT = '2026-11-26'
EXPECTED = ['3532','2492','6173','3189']
BUY = 1.0014275
SELL = .9955725

def recover_signals(p, base, executable, high, market, gate, dates):
    """All rows are known at signal close; cooldown counts exchange sessions."""
    if not p.index.equals(market.index) or not p.index.equals(base.index):
        raise ValueError('feature calendars disagree')
    if not p.columns.equals(base.columns) or not p.columns.equals(executable.columns) or not p.columns.equals(high.columns):
        raise ValueError('feature universe disagrees')
    dr = p.pct_change(fill_method=None)
    ret = dr.where(base)
    adv = ret.gt(0).sum(axis=1) / ret.count(axis=1).clip(lower=1)
    dp = (market / market.rolling(40, min_periods=40).max() - 1).shift()
    prior = adv.shift().rolling(5, min_periods=5).max()
    rs = [p.pct_change(k, fill_method=None).sub(market.pct_change(k, fill_method=None), axis=0) for k in (5,10,20)]
    vol = dr.rolling(20, min_periods=15).std()
    out = []
    # Last historical repeat85 event: 2025-04-10, more than 15 sessions before anchor.
    last = -10000
    for d in dates:
        i = p.index.get_loc(d)
        if not isinstance(i, (int,np.integer)) or i < 40 or d not in gate:
            raise ValueError('missing signal state')
        a, dd, prev = float(adv[d]),float(dp[d]),float(prior[d])
        if not all(math.isfinite(x) for x in (a,dd,prev)):
            raise ValueError('missing recovery features')
        raw = dd <= -.08 and a >= .85 and prev >= .75
        accepted = raw and not bool(gate[d]) and i-last >= 15
        row = dict(date=d,gate=bool(gate[d]),adv=a,prior_drawdown40=dd,prior5_max_adv=prev,
                   repeat85=bool(raw),accepted=bool(accepted),ranked=[],allocation_fraction=0.,
                   cooldown_remaining=max(0,15-(i-last)) if raw and not accepted else 0)
        if accepted:
            last = i
            ok = base.loc[d] & executable.loc[d] & np.isfinite(high.loc[d]) & (dr.loc[d]>0)
            ok &= np.isfinite(rs[0].loc[d]) & np.isfinite(rs[1].loc[d]) & np.isfinite(rs[2].loc[d]) & np.isfinite(vol.loc[d])
            # Same weak20 rank as the frozen engine, stable order in locked pool.
            row['ranked'] = list(rs[2].loc[d,ok].sort_values(kind='stable').index[:4])
            row['allocation_fraction'] = .60 if a >= .90 else .30
        out.append(row)
    return out

def load_inputs(history, feed, coverage, shared, root):
    latest, nxt = coverage['full_market_last_verified'],coverage['next_exchange_trade_date']
    if shared['signal_date']!=latest or shared['trade_date']!=nxt:
        raise ValueError('shared signal date mismatch')
    sessions = [r['date'] for r in coverage['days'] if ANCHOR<r['date']<=latest and r['state'] in ('available','cached')]
    if not sessions or sessions!=sorted(set(sessions)) or sessions[-1]!=latest:
        raise ValueError('incomplete session calendar')
    if any(r.get('missing_count')!=0 or r.get('price_valid')!=233 for r in coverage['days'] if r['date'] in sessions):
        raise ValueError('locked pool daily coverage incomplete')
    pool = sorted(json.loads((root/'research/guard-b-live/futures-map.json').read_text()))
    if len(pool)!=233:
        raise ValueError('locked pool mismatch')
    data = feed.read_bytes()
    if hashlib.sha256(data).hexdigest()!=coverage['sha256_gzip']:
        raise ValueError('private feed hash mismatch')
    raw = json.loads(gzip.decompress(data))
    columns = ['date','stock_id','open','close','high','low','volume_shares','trading_money_twd']
    hist = []
    for chunk in pd.read_csv(history, usecols=columns, dtype={'stock_id':str,**{k:'float32' for k in columns[2:]}},chunksize=200000):
        hist.append(chunk[chunk.stock_id.isin(pool)])
    tail = []
    for d,rr in sorted(raw['market_days'].items()):
        if not '2026-10-27'<d<=latest:
            continue
        codes=[str(x['stock_id']) for x in rr]
        if len(set(codes))!=len(codes) or sum(x.isdigit() and len(x)==4 for x in codes)<1500:
            raise ValueError('full-market input incomplete')
        tail.extend((d,str(x['stock_id']),x['open'],x['close'],x['max'],x['min'],x['Trading_Volume'],x['Trading_money'])
                    for x in rr if str(x['stock_id']) in pool and x['close']>0)
    data = pd.concat([*hist,pd.DataFrame(tail,columns=columns)],ignore_index=True)
    data = data[data.date<=latest].drop_duplicates(['date','stock_id'],keep='last')
    def pivot(col):
        return data.pivot(index='date',columns='stock_id',values=col).reindex(columns=pool).astype('float32')
    o,c,h,l,v,a = (pivot(k) for k in columns[2:])
    if list(c.loc[ANCHOR:].index)!=[ANCHOR,*sessions]:
        raise ValueError('actual trading calendar mismatch')
    valid = (c>0)&(h>=l)&(c<=h+.001)&(c>=l-.001)
    c = c.where(valid)
    bad = (c.pct_change(fill_method=None).abs()>.25).rolling(50,min_periods=1).max()>0
    base = (v.rolling(20,min_periods=20).mean()>=1e6)&(a.rolling(20,min_periods=20).mean()>=30e6)&c.notna()&c.ewm(span=120,min_periods=120,adjust=False).mean().notna()&~bad
    executable=valid&(v>0)
    archive=json.loads(gzip.decompress((root/'public/r1494a/c31/history.bin').read_bytes()))
    market={x['date']:x['market'] for x in archive['daily']}
    market.update({x['date']:x['market_index'] for x in shared['breadth']})
    p=c.ffill().astype(float)
    m=pd.Series(market,dtype=float).reindex(p.index)
    # The archived C31 history begins in 2016; avoid rows outside its calendar.
    keep=m.notna()
    p,base,executable,h,m=(x.loc[keep] for x in (p,base,executable,h,m))
    plan=shared.get('checkpoint_plan')
    if shared['status']=='checkpoint_plan_ready':
        a=shared['shadow_replay']
        if not a.get('source_verified') or any(a[k] for k in ('missing_minute_count','position_mismatch_days','target_mismatch_days','entrant_mismatch_days')):
            raise ValueError('shared core replay not reconciled')
        gates={r['date']:r['prior'] for r in plan['snapshots']}
        if list(gates)!=sessions:
            raise ValueError('shared gate calendar mismatch')
        nextgate=bool(plan['gate_open'])
    elif shared['status']=='verified_no_orders' and all(not x['passes'] for x in shared['breadth']):
        gates={d:False for d in sessions}
        nextgate=False
    else:
        raise ValueError('shared gate unresolved')
    features=dict(D=p.index.to_numpy(),K=p.columns.to_numpy(),O=o.loc[keep].to_numpy(),H=h.to_numpy(),L=l.loc[keep].to_numpy(),C=c.loc[keep].to_numpy(),P=p.to_numpy(),EMA20=c.ewm(span=20,min_periods=20,adjust=False).mean().loc[keep].to_numpy(),E=executable.to_numpy(),market=m.to_numpy())
    return p,base,executable,h,m,gates,sessions,nextgate,nxt,plan,features

def compute(history,feed,coverage,shared,root):
    p,b,e,h,m,g,dates,nextgate,nxt,plan,_=load_inputs(history,feed,coverage,shared,root)
    rows=recover_signals(p,b,e,h,m,g,dates)
    accepted=[r for r in rows if r['accepted']]
    # Known historical holdout: same signal, order, cap and breadth as the
    # locally reproduced original, before enabling an automatic report.
    first=next((r for r in rows if r['date']==FIRST_EVENT),None)
    if not first or not first['accepted'] or first['ranked']!=EXPECTED or first['allocation_fraction']!=.60 or abs(first['adv']-12/13)>1e-12 or abs(first['prior_drawdown40']-(-.3679318098518879))>1e-10:
        raise ValueError('frozen recovery checkpoint parity')
    if any(r['accepted'] for r in rows if r['date']<FIRST_EVENT):
        raise ValueError('unexpected early recovery event')
    current=rows[-1]
    # 12/4 audited positions may be referenced only for that exact session.
    # Subsequent days require a real recovery execution book, not assumed holds.
    known=dates[-1]=='2026-12-04'
    guards=dict(hold_sessions=15,net_stop=.10,market_failure=.035,outer_cash_reserve=.20,coexistence_reserve=.05,
                next_gate=nextgate,entry_rule='next_open_if_no_recovery_holdings_and_gate_off_or_previous_core_count_le_4',
                next_core_count=(plan['snapshots'][-1]['shadow_core']+plan['snapshots'][-1]['shadow_side']) if plan else 0)
    return dict(schema=1,model='Guard10-B',scope='frozen_recovery_signal_only',signal_date=dates[-1],trade_date=nxt,
                source_sha256=coverage['sha256_gzip'],original_checkpoint_parity=True,
                gate_source='shared_core_checkpoint_conditional',historical_signals=rows,latest=current,
                original_rules=guards,recovery_inventory_as_of='2026-12-04' if known else None,
                independent_core_verified=False,execution_ready=False,orders_published=False)

if __name__=='__main__':
    cli=argparse.ArgumentParser()
    for k in ('history','feed','coverage','shared','output'):cli.add_argument(k,type=Path)
    a=cli.parse_args()
    out=compute(a.history,a.feed,json.loads(a.coverage.read_text()),json.loads(a.shared.read_text()),Path.cwd())
    a.output.write_text(json.dumps(out,allow_nan=False,separators=(',',':'))+'\n')
    print('Guard B recovery signal',out['signal_date'],out['trade_date'],'accepted',out['latest']['accepted'],'checkpoint parity',out['original_checkpoint_parity'])
