"""Independent paper dashboard. No broker integration or transfer instructions."""
import json,sys,datetime as dt,tempfile,os,math,traceback
from pathlib import Path
from dataclasses import replace
import pandas as pd
import model,tx,book
ROOT=Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT.parent/'b33_free'))
import feed,source,store
from exchange_schedule import sessions,next_session
out=Path('public/r1494a/dual/latest.json')
out.parent.mkdir(parents=True,exist_ok=True)
now=dt.datetime.now(feed.TZ)
cut=sessions('2026-12-24',(now.date()-dt.timedelta(days=int(now.hour<18))).isoformat())[-1]
trade=next_session(cut)
start='2026-12-28'
contracts=json.loads((ROOT/'contracts.json').read_text())
symbols=set(contracts)
archive=out.with_name('book.json')
history=book.initial() if not archive.exists() else json.loads(archive.read_text())
def stock(base):
    feed.urls[0]=feed.urls[0].replace('type=ALL&','type=ALLBUT0999&')
    feed.urls[2]=feed.urls[2].replace('selectType=ALL&','selectType=ALLBUT0999&')
    store.migrate()
    dates=[x[0] for x in store.DB.execute("select day from inputs where dataset=0 and day between '2026-07-29' and '2026-11-19' order by day")]+sessions('2026-11-20',cut)
    if len(dates)<85: raise ValueError('warmup cache incomplete')
    price=[]; chips=[]; margins=[]; limits=[]; indices=[]; last={}
    for d in dates+[trade]:
        if d>='2026-12-22':
            try:
                lim=[r for r in source.fetch('TaiwanStockPriceLimit',d) if str(r['stock_id']) in symbols]
                if len(lim)<245:raise ValueError('limits')
            except Exception:
                lim=[]
        else:lim=[]
        estimated=not lim
        if not lim:
            for s,p in last.items():
                x=p*.9
                lim.append(dict(stock_id=s,date=d,reference_price=p,limit_up=model.floor_tick(p*1.1),limit_down=round(math.ceil((x-1e-8)/model.tick(x))*model.tick(x),2)))
        if d==trade:
            limits.extend(lim);break
        a=feed.table(0,d); b=feed.table(1,d)
        indices.append(dict(date=d,close=a[-1]['close']))
        obs=set(symbols)
        if d>='2026-11-20':
            ids={r['futures_id'] for r in feed.table(6,d)}
            obs={s for s,cc in contracts.items() if ids.intersection(cc)}
            if len(obs)<180:raise ValueError('contract coverage')
        matched=set()
        for r in a[:-1]+b:
            s=r['stock_id']
            if s not in symbols:continue
            matched.add(s);last[s]=r['close']
            price.append(dict(date=d,stock_id=s,open=r['open'],high=r['max'],low=r['min'],close=r['close'],volume_shares=r['Trading_Volume'],official_normal_observed=int(s in obs)))
        if len(matched)<245:raise ValueError('price coverage')
        if not lim:
            lim=[dict(stock_id=s,date=d,reference_price=p,limit_up=p*1.1,limit_down=p*.9) for s,p in last.items()]
        limits.extend(lim)
        if d>='2026-10-12':
            flows={}
            for r in feed.table(2,d)+feed.table(3,d):
                if r['stock_id'] in symbols:flows.setdefault(r['stock_id'],{})[r['name']]=r['buy']-r['sell']
            if len(flows)<200:raise ValueError('chip coverage')
            chips.extend(dict(date=d,stock_id=s,**v) for s,v in flows.items())
        if d>='2026-11-02':
            margin=[r for r in feed.table(4,d)+feed.table(5,d) if r['stock_id'] in symbols]
            if len(margin)<180:raise ValueError('margin coverage')
            margins.extend(margin)
    idx_source='TWSE'
    try:
        ix=source.fetch('TaiwanStockPrice',cut,'TAIEX')[-1]
    except Exception:ix=None
    if ix:
        if abs(float(ix['close'])-indices[-1]['close'])>.01:raise ValueError('TAIEX mismatch')
        idx_source='FinMind + TWSE'
    (base/'universe.txt').write_text(' '.join(sorted(symbols)))
    pd.DataFrame(dict(date=dates+[trade])).to_csv(base/'calendar.csv',index=False)
    pd.DataFrame(indices).to_csv(base/'taiex.csv',index=False)
    ll=pd.DataFrame(limits)[['date','stock_id','reference_price','limit_up','limit_down']]
    pd.DataFrame(price).merge(ll,on=['date','stock_id'],how='left').to_csv(base/'market.csv.gz',index=False)
    for name,rows in [('chip',chips),('margin',margins),('limits',ll)]:pd.DataFrame(rows).to_csv(base/(name+'.csv.gz'),index=False)
    source.SYMBOLS=symbols
    source.START=start
    skipped=book.no_stock_exposure(history)
    # Use the adapter's empty schema only when no replayed date has stock exposure.
    if skipped:source.START=trade
    try:source.corporate(base,trade)
    finally:source.START=start
    cfg=json.loads((ROOT/'config.json').read_text())
    c=model.Config(**{k:v for k,v in cfg.items() if k in model.Config.__dataclass_fields__})
    m=model.Market(base)
    settled={r['date']:r for r in history['days']}
    frozen={d:(v['stock']['orders'],settled.get(d,{}).get('stockOrders')) for d,v in history['plans'].items() if 'stock' in v}
    # No archived instructions on 12/29: do not turn a late replay into fills.
    missed='2026-12-29'
    if cut>=missed and not history['plans'].get(missed) and (skipped or settled.get(missed,{}).get('noSignal')):
        frozen[missed]=([],[])
    plan=model.run(m,replace(c,start=start,end=trade,initial=2100000),preopen=True,frozen=frozen)
    bench={r['date']:r['close'] for r in indices}
    for row in plan['ledger']:
        d=row['date']
        if d in settled:
            if abs(row['equity']-settled[d]['stock'])>.01:raise ValueError('historical drift '+d)
            continue
        i=m.dates.index(d)
        marks={s:float(pd.Series(m.m['close'][:i+1,m.index[s]]).dropna().iloc[-1]) for s in [x.split(':')[0] for x in row['positions'].split(';') if x]}
        if d==missed and not history['plans'].get(d) and skipped:
            prior=history['days'][-1]
            if prior['date']!='2026-12-28' or prior['tmf']['q'] or row['positions']:raise ValueError('unresolved position')
            from copy import deepcopy
            carry=deepcopy(prior)
            carry.update(date=d,benchmark=bench[d],fills=[],miss=[],stockOrders=[],risk={},noSignal=True)
            history['days'].append(carry)
            continue
        book.close_day(history,row,[o for o in plan['history'] if o['date']==d],marks,bench[d],lambda date:source.fetch('TaiwanFuturesDaily',date,'TMF'))
    audit={}
    if trade=='2026-12-28':
        try:
            reference=model.run(m,replace(c,start='2026-12-17',end=trade),preopen=True,opening=json.loads((ROOT/'opening.json').read_text()))
            audit=dict(positions=reference['positions'],orders=len(reference['orders']),market=reference['market_on'],exits=[o['symbol'] for o in reference['fills'] if o['date']==cut and o['side']=='SELL'],anchor=next(x['positions'] for x in reference['ledger'] if x['date']=='2026-12-21'))
        except Exception: print('Control replay unavailable')
    return dict(corporateSkipped=skipped,version='2.1',audit=audit,market=plan['market_on'],orders=plan['orders'],positions=plan['positions'],equity=plan['equity'],count=len(matched),index=indices[-1]['close'],source=idx_source,estimate=estimated)
def futures():
    prior=history['days'][-1] if history['days'] else history['base']
    pending=cut>=start and (not history['days'] or prior['date']!=cut)
    sys.argv=['tx','--date',trade,'--session','day','--schedule','conservative_2100','--nav',str(prior['total']),'--pos',str(prior['tmf']['q']*.05)]
    t=tx.main(as_of=now)
    if t["asof"]!=[cut]*3 or t["us"]<(dt.date.fromisoformat(cut)-dt.timedelta(days=3)).isoformat() or t["us"]>=trade:raise ValueError('cutoff mismatch')
    if pending:t['pendingClose']=True
    return t
if __name__=='__main__':
    old=json.loads(out.read_text()) if out.exists() else {}
    if old and old['date'] not in history['plans']:book.freeze(history,old)
    late=now.isoformat()[:16]>=trade+'T08:48'
    if late and old.get('date')==trade and all(old.get(k) and not old.get(k+'Error') and book.eligible(old[k]) for k in ('stock','tx')):sys.exit(0)
    result=dict(date=trade,cut=cut,time=now.isoformat(timespec='minutes'))
    for key,fn in [('stock',stock),('tx',futures)]:
        if late and old.get('date')==trade and old.get(key) and not old.get(key+'Error') and book.eligible(old[key]):
            result[key]=old[key]
            continue
        try:
            with tempfile.TemporaryDirectory() as tmp:
                result[key]=dict(**(fn(Path(tmp)) if key=='stock' else fn()),updated=now.isoformat(timespec='minutes'))
        except Exception as ex:
            print(key,type(ex).__name__,[(x.name,x.lineno) for x in traceback.extract_tb(ex.__traceback__)][-8:])
            if old.get('date')==trade and old.get(key) and (key!='tx' or 'macro' in old[key]):result[key]=old[key]
            result[key+'Error']=True
    finished=dt.datetime.now(feed.TZ)
    if finished.isoformat()[:16]>=trade+'T08:48':
        for key in ('stock','tx'):
            if result.get(key) and result[key] is not old.get(key):result[key]['lateReplay']=True
    book.freeze(history,result)
    archive.write_text(json.dumps(history,ensure_ascii=False,allow_nan=False,default=lambda x:x.item(),indent=1))
    out.write_text(json.dumps(result,ensure_ascii=False,allow_nan=False,default=lambda x:x.item()))
