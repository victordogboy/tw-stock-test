import json,sys,tempfile,datetime as dt
from pathlib import Path
from dataclasses import asdict
import store
from feed import exposure,CACHE,source,daily,engine,fetch,bars,TZ,anon
from exchange_schedule import next_session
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
    store.migrate()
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
                target_close=signal, capture_missing=missing,
                shared_start='2026-12-18',limits='prior close estimate')
    try:
        if signal<=cutoff or not ACCOUNT.exists():
            bootstrap=not ACCOUNT.exists() and signal>cutoff
            if bootstrap:signal='2026-12-18'
            trade=next_session(signal)
            pinned={(x['date'],x['symbol'],x['side']):x for x in prev['history']}
            def execute(o,bar,up,down,fraction):
                if o.date<prev['trade_date']:
                    row=pinned[o.date,o.symbol,o.side]
                    if any(row[k]!=v for k,v in asdict(o).items()):raise ValueError('pinned plan differs '+o.date)
                    return row['fill_shares'],row['fill_price'],row['status']
                f=CACHE/(o.date+'-'+o.symbol+'-minutes.json')
                try:
                    q=read(f) if f.exists() else bars(o.symbol,o.date)
                    return daily.match(o,bar,up,down,fraction,q,lots=True)
                except ValueError as exc:
                    if not (str(exc).startswith('minute unavailable ') or str(exc) in ('incomplete or mixed minute session','invalid minute bar','regular-session volume outside reconciliation band','share volume mismatch','minute and day totals differ')):raise
                    n,px,status=engine.fill(o,bar,up,down,fraction)
                    if status=='invalid_or_missing_bar':raise
                    report.setdefault('daily_fallback',[]).append(dict(date=o.date,symbol=o.symbol,side=o.side,shares=n,price=px,status=status))
                    return n,px,status
            exposure.update(x['symbol'] for x in prev['history'] if x['fill_shares'])
            exposure.update(x['symbol'] for x in prev['orders'])
            source.fetch=fetch
            daily.execute=execute
            with tempfile.TemporaryDirectory() as tmp:
                base=Path(tmp)
                count=source.build(base,signal,trade)
                result=daily.decide(engine.Market(base,credit_seed=source.SEED),signal,trade,prev)
                result.update(benchmark_days=count)
                # Check the frozen snapshot before publishing the replacement account.
                snapshot=OUT/'accounts'/(signal+'.json')
                if snapshot.exists() and read(snapshot)!=result:
                    raise ValueError('frozen account changed')
                daily.save(ACCOUNT,result)
        free=read(ACCOUNT)
        day=free['signal_date']
        (OUT/'accounts').mkdir(exist_ok=True)
        snapshot=OUT/'accounts'/(day+'.json')
        if snapshot.exists() and read(snapshot)!=free:
            raise ValueError('frozen account changed')
        if not snapshot.exists():daily.save(snapshot,free)
        try:orig=read(ORIGINAL)
        except (OSError,ValueError):orig={}
        archived=OUT/'reports'/(day+'.json')
        if not report.get('daily_fallback') and archived.exists():
            old=read(archived)
            if old.get('signal')==day and old.get('trade')==free['trade_date']:
                report['daily_fallback']=old.get('daily_fallback',[])
        if report.get('daily_fallback') or orig.get('daily_fallback'):
            report['execution_basis']='OHLC_ESTIMATE'
        report.update(signal=day,trade=free['trade_date'],original_signal=orig.get('signal_date'),
                      next_close=free['trade_date'])
        if (orig.get('signal_date'),orig.get('trade_date'))!=(free['signal_date'],free['trade_date']):
            report.update(status='WAITING')
        else:
            c=checks(orig,free)
            report.update(status=('BASELINE' if free['signal_date']=='2026-12-18' else 'MATCH') if all(c.values()) else 'DIFF',checks=c)
            report['differences']={k:[orig[k],free[k]] for k in 'market_on orders history fills positions cash equity initial'.split() if orig[k]!=free[k]}
        if report.get('execution_basis')=='OHLC_ESTIMATE':
            report['status']='ESTIMATED'
        log=OUT/'trial.json'
        trial=read(log) if log.exists() else {}
        if report['status']!='WAITING' or day not in trial:
            trial[day]=dict(trade=free['trade_date'],status=report['status'],
                            checks=report.get('checks',{}),orders=len(free['orders']),
                            fills=sum(o['date']==day for o in free['fills']),
                            equity=free['equity'],positions=free['positions'])
            daily.save(log,trial)
            (OUT/'reports').mkdir(exist_ok=True)
            daily.save(OUT/'reports'/(day+'.json'),report)
    except Exception as e:
        report.update(status='UNVERIFIED',error=type(e).__name__+' '+str(e)[:180])
    report['coverage']=store.coverage()
    daily.save(OUT/'status.json',report)
    print(report['status'],report.get('error',''),flush=True)
    if report['status']=='UNVERIFIED':
        raise SystemExit(1)
if __name__=='__main__':main()

