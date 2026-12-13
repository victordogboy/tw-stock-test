"""R1 flat paper account, prior-only conditional plan. No broker connector."""
from pathlib import Path
import math, json, sys, hashlib
from daily import require,digest,BUY,SELL
from allocation import reserve_batch
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'research/c31-live'))

def tick(x,up=False):
    step=.01 if x<10 else .05 if x<50 else .1 if x<100 else .5 if x<500 else 1 if x<1000 else 5
    return round((math.ceil(x/step-1e-9) if up else math.floor(x/step+1e-9))*step,4)

def levels(p):
    return dict(arm=tick(p*.91),floor=tick(p*.925,True),cap=tick(p*.95))

def compute(rank,bars,capital,mult,crisis):
    dates=list(bars)
    require(len(dates)==3 and dates==sorted(dates) and 0<len(rank)<=4 and len(set(rank))==len(rank),'bad prior bars/rank')
    require(capital>0 and mult in (1,1.75) and type(crisis)==bool,'funding')
    ticket=capital*min(.7*mult,1.2)/4
    refs={c:bars[dates[-1]][c][0] for c in rank}
    hi={c:tick(v*1.10) for c,v in refs.items()}
    lo={c:tick(v*.90,True) for c,v in refs.items()}
    rows=[]
    selected=False
    for c in rank:
        v=[bars[d][c] for d in dates]
        require(all(0<low<=p and vol>0 and type(vol)==int for p,low,vol in v),'prior OHLC')
        p,low,vol=v[-1]
        a=not selected and low<=levels(v[-2][0])['arm'] and p/low-1>=.01
        selected |= a
        routes={}
        if a:
            cap=tick(p*1.03)
        else:
            routes['C']=levels(p)
            for i in (2,1):
                r=levels(v[i-1][0])
                if v[i][1]<=r['arm'] and all(x[0]<r['floor'] for x in v[i:]):
                    routes['B']=r
                    break
            cap=max(r['cap'] for r in routes.values())
        require(lo[c]<=cap<hi[c],'exceptional price band')
        stop=tick(p*(1+BUY)*.90/(1-SELL),True)
        if crisis:stop=max(stop,tick(p*.97))
        rows.append(dict(rank=len(rows)+1,code=c,sleeve='reversal',method='BUY_REVERSAL_A' if a else 'BUY_REVERSAL_BC',
            routes=routes,max_order_price=cap,stop_loss=stop,take_profit=None,
            liquidity_cap=math.floor(vol*.001) if a else None))
    demand={r['code']:ticket if r['liquidity_cap']!=0 else 0. for r in rows}
    budget,shares,_=reserve_batch(demand,rank,{},capital,lo,hi,{},fee=BUY)
    for r in rows:
        c=r['code']
        n=min(shares[c],math.floor(budget[c]/(r['max_order_price']*(1+BUY))))
        if r['liquidity_cap'] is not None:n=min(n,r['liquidity_cap'])
        r.update(reserved_weight=budget[c]/capital,budget=budget[c],max_shares=n,position_limit_per_twd=.30*max(0.,capital-sum(budget[k]*(1-lo[k]/(hi[k]*(1+BUY))) for k in rank))/capital/hi[c])
    require(sum(r['budget'] for r in rows)<=capital+.00001,'overspend')
    return rows

def prior_report(coverage, source, opening, closed, shared, benchmark, previous, feed):
    s,d=coverage['full_market_last_verified'],coverage['next_exchange_trade_date']
    for v in (source,shared,benchmark):
        require(v['signal_date']==s and v['trade_date']==d,'來源日期不一致')
    days=[r['date'] for r in coverage['days'] if r.get('state') in ('available','cached') and r['date']<=s]
    require(days==sorted(set(days)) and days[-1]==s and len(days)>=6,'交易日曆缺漏')
    require([r['date'] for r in closed]==[t for t in days if t>=opening['effective_trade_date']] and
            all(not r['positions'] and not r['journal'] and r['cash']==r['nav']==opening['cash'] and r['kind'] in ('blocked_no_orders','verified_flat') for r in closed),'帳本並非連續空手')
    require(benchmark['readiness']=='verified_replay' and shared['status']=='checkpoint_plan_ready','基準未核對')
    breadth=shared['breadth'][-1]
    require(breadth['date']==s and breadth['eligible']>0,'缺少廣度')
    gate=(5*breadth['above']>=breadth['eligible'] and breadth['heat110']<=.025 and breadth['momentum40']<=.075)
    require(gate==breadth['passes'] and not gate,'核心閘門開啟，需獨立核心帳本')
    rec=source['recovery_signal']
    require(rec['date']==s and rec['repeat85'] is False,'恢復訊號需另行分配')
    screen=source['original_reversal_screen']
    w=screen['original_runtime_watchlist']
    require(w['signal_date']==s and w['trade_date']==d and w['prior_price_verified'] is True and
            screen['status']=='screen_available' and screen['opening_screen'] and screen['intraday_screen'] and
            screen['source_state']['core_entrants']==0 and screen['source_state']['target']<.4 and not screen['source_state']['risk_blocked'],'反彈條件不齊')
    snaps=benchmark['snapshots'][-6:]
    require([r['date'] for r in snaps]==days[-6:] and all(r['benchmark']>0 for r in snaps),'加權日期缺漏')
    m=[r['benchmark'] for r in snaps]
    rr=[a/b-1 for a,b in zip(m[1:],m)]
    require(m[-1]/m[0]<=.90 or min(rr)<=-.06,'無大盤警訊')
    mult=1.75 if rr[-1]>min(rr) else 1.
    crisis=w['original_sizing_inputs']['prior_crisis_active']
    basis=digest([coverage['sha256_gzip'],s,d,opening,closed,w['original_rank'],mult,crisis,rec,breadth])
    cache=(previous or {}).get('conditional') or {}
    if cache.get('binding')==basis and cache.get('version')==1 and cache.get('rows_hash')==digest(cache.get('rows')):
        return cache
    require(feed.is_file(),'等待共用收盤資料重算')
    require(hashlib.sha256(feed.read_bytes()).hexdigest()==coverage['sha256_gzip'],'行情版本不同')
    from r1_prior import prior_features
    rank,bars=prior_features(coverage,shared,feed)
    require(list(bars)==days[-3:] and rank==w['original_rank'],'獨立排名或交易日不一致')
    rows=compute(rank,bars,opening['cash'],mult,crisis)
    require(rows==compute(rank,bars,opening['cash'],mult,crisis),'重跑不一致')
    return dict(version=1,binding=basis,rows_hash=digest(rows),rows=rows,initial_capital=opening['cash'],
        scope='R1_FLAT_REVERSAL_PRIOR_PREVIEW',signal_date=s,trade_date=d,ratio175=mult,crisis=crisis,
        rank_checked=True,gate=False,price_basis='prior_close_standard_band_unconfirmed',
        execution_ready=False,orders_published=False)
