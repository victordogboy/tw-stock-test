import json,sys,tempfile,datetime as dt
from pathlib import Path
from dataclasses import asdict
from feed import exposure,CACHE,source,daily,engine,fetch,bars,TZ,anon
OUT=Path('public/r1494a/b33-free')
BASE=Path(__file__).with_name('start.json')
ORIGINAL=OUT.parent/'b33/account.json'
ACCOUNT=OUT/'account.json'
read=lambda p:json.loads(p.read_text())
def checks(a,b):
    return {name:all(a[k]==b[k] for k in keys.split()) for name,keys in
            [('selection','market_on orders'),('fills','history fills'),('positions','positions'),('pnl','initial cash equity')]}

def main():
    OUT.mkdir(exist_ok=True,parents=True)
    prev=read(ACCOUNT if ACCOUNT.exists() else BASE)
    now=dt.datetime.now(TZ)
    cutoff=(now.date()-dt.timedelta(days=int(now.hour<18))).isoformat()
    signal=prev['trade_date']
    missing=[]
    for o in prev['orders']:
        if o['date']!=now.date().isoformat() or now.hour<14:continue
        f=CACHE/(o['date']+'-'+o['symbol']+'-minutes.json')
        try:daily.save(f,bars(o['symbol'],o['date']))
        except ValueError:missing.append(o['symbol'])
    if '--capture' in sys.argv:
        print('unavailable',missing)
        return
    report=dict(status='UNVERIFIED',as_of=now.isoformat(),next_close=signal,
                shared_start='2026-12-18',limits='prior close estimate')
    try:
        if signal<=cutoff or not ACCOUNT.exists():
            bootstrap=not ACCOUNT.exists() and signal>cutoff
            if bootstrap:signal='2026-12-18'
            end=(dt.date.fromisoformat(signal)+dt.timedelta(days=25)).isoformat()
            days=sorted({x['date'] for x in anon('TaiwanStockTradingDate',end,signal) if x['date']>=signal})
            if len(days)<2 or days[0]!=signal:raise ValueError('calendar')
            trade=days[1]
            pinned={(x['date'],x['symbol'],x['side']):x for x in prev['history']}
            def execute(o,bar,up,down,fraction):
                if o.date<prev['trade_date']:
                    row=pinned[o.date,o.symbol,o.side]
                    if any(row[k]!=v for k,v in asdict(o).items()):raise ValueError('pinned plan differs '+o.date)
                    return row['fill_shares'],row['fill_price'],row['status']
                f=CACHE/(o.date+'-'+o.symbol+'-minutes.json')
                q=read(f) if f.exists() else bars(o.symbol,o.date)
                return daily.match(o,bar,up,down,fraction,q,lots=True)
            exposure.update(x['symbol'] for x in prev['history'] if x['fill_shares'])
            exposure.update(x['symbol'] for x in prev['orders'])
            source.fetch=fetch
            daily.execute=execute
            with tempfile.TemporaryDirectory() as tmp:
                base=Path(tmp)
                source.build(base,signal,trade)
                result=daily.decide(engine.Market(base,credit_seed=source.SEED),signal,trade,prev)
                daily.save(ACCOUNT,result)
        free=read(ACCOUNT)
        orig=read(ORIGINAL)
        report.update(signal=free['signal_date'],trade=free['trade_date'],original_signal=orig['signal_date'])
        if (orig['signal_date'],orig['trade_date'])!=(free['signal_date'],free['trade_date']):
            report.update(status='WAITING')
        else:
            c=checks(orig,free)
            report.update(status=('BASELINE' if free['signal_date']=='2026-12-18' else 'MATCH') if all(c.values()) else 'DIFF',checks=c)
            report['differences']={k:[orig[k],free[k]] for k in 'market_on orders history fills positions cash equity initial'.split() if orig[k]!=free[k]}
            (OUT/'reports').mkdir(exist_ok=True)
            daily.save(OUT/'reports'/(free['signal_date']+'.json'),report)
    except Exception as e:
        report.update(status='UNVERIFIED',error=type(e).__name__+' '+str(e)[:180])
    daily.save(OUT/'status.json',report)
    print(report['status'],report.get('error',''))
if __name__=='__main__':main()
