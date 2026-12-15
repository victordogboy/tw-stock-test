"""Private FinMind supplement. Publish only coverage and validated paper orders."""
import os,json,gzip,datetime as dt,urllib.parse,urllib.request,time
from pathlib import Path
from dataclasses import replace
from engine import Market,Config,run
root=Path(__file__).parent
pool=set((root.parent/'c26-lock/forward/b33-universe.txt').read_text().split())
assert len(pool)==233
out=Path('public/r1494a/b33')
out.mkdir(exist_ok=True)
private=Path('.c26-private')
private.mkdir(exist_ok=True)
def fetch(dataset,date,code=None,start=None):
    params=dict(dataset=dataset,start_date=start or date,end_date=date)
    if code:params['data_id']=code
    req=urllib.request.Request('https://api.finmindtrade.com/api/v4/data?'+urllib.parse.urlencode(params),
        headers={'Authorization':'Bearer '+os.environ['FINMIND_TOKEN']})
    for attempt in range(2):
        try:
            with urllib.request.urlopen(req,timeout=25) as f:
                body=json.load(f)
            if body['status']==200:
                return [x for x in body['data'] if (start or date)<=x.get('date','')<=date]
        except (OSError,ValueError,KeyError):pass
        time.sleep(2)
    return []
def collect(signal,trade):
    report=dict(signal_date=signal,trade_date=trade,checked_at=dt.datetime.now(dt.timezone.utc).isoformat(),coverage={},missing=[],ready=False)
    from gate import flat_plan
    cfg=Config(**json.loads((root/'config.json').read_text()))
    history=fetch('TaiwanStockPrice',signal,'TAIEX','2026-09-01')
    if len(history)==71:
        decision=flat_plan(history,cfg,signal,trade)
        saved=json.loads((out/('flat-'+trade+'.json')).read_text())
        if not decision or decision!=saved:
            raise ValueError('TAIEX decision mismatch')
        report['flat_verified']=True
    rows={}
    for name,dataset,date in [('price','TaiwanStockPrice',signal),('institutional','TaiwanStockInstitutionalInvestorsBuySell',signal),('margin','TaiwanStockMarginPurchaseShortSale',signal),('limits','TaiwanStockPriceLimit',trade),('taiex','TaiwanStockPrice',signal)]:
        data=fetch(dataset,date,'TAIEX' if name=='taiex' else None)
        rows[name]=data
        if name=='limits':
            data=[x for x in data if all(float(x.get(k) or 0)>0 for k in ('reference_price','limit_up','limit_down'))]
        codes={str(x.get('stock_id')) for x in data}
        expected={'TAIEX'} if name=='taiex' else pool
        report['coverage'][name]=len(codes&expected)
        if not expected<=codes:report['missing'].append(name)
    with gzip.open(private/('b33-'+trade+'.json.gz'),'wt') as f:json.dump(rows,f)
    base=private/'b33'
    for name in ['calendar.csv','market.csv.gz','chip.csv.gz','margin.csv.gz','limits.csv.gz','taiex.csv','dynamic_benchmark.csv','corporate_terms.csv','TaiwanStockDividend.csv','TaiwanStockSplitPrice.csv','TaiwanStockCapitalReductionReferencePrice.csv','universe.txt']:
        if not (base/name).is_file():report['missing'].append(name)
    if not report['missing']:
        m=Market(base)
        assert set(m.symbols)==pool and m.dates[-2:]==[signal,trade]
        import numpy as np
        assert np.isfinite(m.dynamic20[-2]).any() and np.isfinite(m.dynamic60[-2]).any()
        assert all(np.isfinite(m.m[k][-1]).all() for k in ['limit_up','limit_down','reference_price'])
        cfg=replace(Config(**json.loads((root/'config.json').read_text())),start=trade,end=trade)
        report.update(run(m,cfg,preopen=True),ready=True)
    (out/(trade+'.json')).write_text(json.dumps(report,allow_nan=False,indent=2))
    print(report['coverage'],report['missing'])
if __name__=='__main__':collect('2026-12-15','2026-12-16')
