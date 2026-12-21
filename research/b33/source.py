"""Private FinMind input adapter. No source rows or secrets in logs."""
import json,os,time,urllib.request,urllib.parse,urllib.error
from pathlib import Path
import pandas as pd
import numpy as np
from dynamic import benchmark

ROOT=Path(__file__).parent
SEED=json.loads((ROOT/'seed.json').read_text())
SYMBOLS=set(SEED['contracts'])
START='2026-12-16'
ANCHOR=SEED['date']

# Only aggregate date/row coverage is published, never the credential or raw paid rows.
_seen={}
def reset_coverage():
    _seen.clear()
def coverage():
    result={}
    for name, days in _seen.items():
        # Successful empty event queries are valid (no split/reduction occurred).
        result[name]=dict(first=min(days,default=None), last=max(days,default=None),
                          days=len(days), rows=sum(days.values()), empty=not bool(days))
    return result
def fetch(dataset,date,code=None,start=None,allow_empty=False):
    token=os.environ.get("FINMIND_TOKEN","").strip()
    if not token:
        raise ValueError("FINMIND_TOKEN repository secret missing")
    query=dict(dataset=dataset,start_date=start or date,end_date=date)
    if code:query['data_id']=code
    request=urllib.request.Request('https://api.finmindtrade.com/api/v4/data?'+urllib.parse.urlencode(query),
        headers={'Authorization':'Bearer '+token})
    reason='missing data'
    for delay in (1,3,6):
        try:
            with urllib.request.urlopen(request,timeout=35) as f:
                body=json.load(f)
            if body['status']==200:
                rows=[x for x in body['data'] if (start or date)<=x.get('date','')<=date]
                if rows or allow_empty:
                    name=dataset+(":"+code if code=="TAIEX" else "")
                    days=_seen.setdefault(name,{})
                    counts={}
                    for row in rows:counts[row['date']]=counts.get(row['date'],0)+1
                    days.update(counts)
                    return rows
            else:
                reason="API status "+str(body.get("status","unknown"))[:20]
        except urllib.error.HTTPError as e:
            reason="HTTP "+str(e.code)
            if e.code in (401,403):break
        except (OSError,KeyError,ValueError):reason="connection or invalid dataset"
        time.sleep(delay)
    raise ValueError(f'unavailable {dataset} {date} ({reason})')

def stock(dataset,date):
    rows=pd.DataFrame(fetch(dataset,date))
    rows.stock_id=rows.stock_id.astype(str)
    return rows[rows.stock_id.isin(SYMBOLS)].copy()

def corporate(base,trade):
    fields={
        'TaiwanStockSplitPrice':['date','stock_id','before_price','after_price'],
        'TaiwanStockCapitalReductionReferencePrice':['date','stock_id'],
        'TaiwanStockDividend':['stock_id','CashEarningsDistribution','CashStatutorySurplus','StockEarningsDistribution','StockStatutorySurplus','CashExDividendTradingDate','StockExDividendTradingDate','CashDividendPaymentDate']}
    # Before any possible position, entitlements from earlier holdings are irrelevant.
    for name,cols in fields.items():
        rows=[]
        if trade>START:
            since='2026-01-01' if name=='TaiwanStockDividend' else START
            rows=[r for r in fetch(name,trade,start=since,allow_empty=True) if str(r['stock_id']) in SYMBOLS]
            if any(not set(cols)<=set(r) for r in rows):raise ValueError('corporate schema')
        pd.DataFrame(rows,columns=cols).to_csv(base/(name+'.csv'),index=False)
    (base/'corporate_terms.csv').write_text('stock_id,event_date,event_type,share_ratio,cash_per_old_share,delivery_date\n')

def build(base,signal,trade):
    t=pd.DataFrame(fetch('TaiwanStockPrice',signal,'TAIEX','2026-07-29')).sort_values('date')
    dates=t.date.tolist()
    if dates[-1]!=signal or dates!=sorted(set(dates)) or trade<=signal or dates.index(ANCHOR)<60:
        raise ValueError('truncated calendar')
    if dates[:dates.index(ANCHOR)+1]!=(ROOT/'warmup.txt').read_text().split():
        raise ValueError('historical calendar mismatch')
    (base/'universe.txt').write_text(' '.join(sorted(SYMBOLS)))
    pd.DataFrame({'date':dates+[trade]}).to_csv(base/'calendar.csv',index=False)
    t[['date','close']].to_csv(base/'taiex.csv',index=False)
    frames=[]; prices=[]; limits=[]; margins=[]; chips=[]
    for day in dates+[trade]:
        lim=stock('TaiwanStockPriceLimit',day)
        if day>=START and (set(lim.stock_id)!=SYMBOLS or not (lim[['reference_price','limit_up','limit_down']]>0).all().all()):
            raise ValueError('incomplete opening limits '+day)
        limits.append(lim)
        if day==trade:break
        market=pd.DataFrame(fetch('TaiwanStockPrice',day)).rename(columns={'Trading_money':'trading_money_twd','Trading_Volume':'volume_shares','max':'high','min':'low'})
        market.stock_id=market.stock_id.astype(str)
        if len(market)<1500:raise ValueError('incomplete market '+day)
        frames.append(market[['date','stock_id','close','trading_money_twd']])
        p=market[market.stock_id.isin(SYMBOLS)].copy()
        p['official_normal_observed']=False
        if day>=ANCHOR:
            contracts={r['futures_id'] for r in fetch('TaiwanFuturesDaily',day)}
            observed={s for s,codes in SEED['contracts'].items() if contracts.intersection(codes)}
            if len(observed)<180:raise ValueError('futures coverage '+day)
            p['official_normal_observed']=p.stock_id.isin(observed)
        prices.append(p.merge(lim[['date','stock_id','reference_price','limit_up','limit_down']],how='left',on=['date','stock_id'],validate='1:1'))
        if day>='2026-11-02':
            m=stock('TaiwanStockMarginPurchaseShortSale',day)
            if len(m)<180:raise ValueError('margin coverage '+day)
            margins.append(m)
        if day>='2026-10-12':
            f=stock('TaiwanStockInstitutionalInvestorsBuySell',day)
            f=f[f.name.isin(['Foreign_Investor','Investment_Trust'])].copy()
            f['net']=f.buy-f.sell
            if f.stock_id.nunique()<180:raise ValueError('chip coverage '+day)
            chips.append(f.pivot(index=['date','stock_id'],columns='name',values='net').reset_index())
    b,_=benchmark(pd.concat(frames),dates,SEED['members'],ANCHOR)
    if not np.isfinite(b[['rs20_p60','rs60_p60']]).all().all():raise ValueError('missing dynamic threshold')
    b.to_csv(base/'dynamic_benchmark.csv',index=False)
    for name,rows in [('market',prices),('chip',chips),('margin',margins),('limits',limits)]:
        pd.concat(rows).to_csv(base/(name+'.csv.gz'),index=False)
    corporate(base,trade)
    return len(b)

