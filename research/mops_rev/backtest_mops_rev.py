#!/usr/bin/env python3
"""Research only. No orders. Run from repository root.
Optional existing adjusted input: --prices FILE (CSV/CSV.GZ/Parquet):
date, stock_id, adj_open, adj_close, trading_money_twd; optional open, close.
--index FILE: date, open, close (TAIEX). Otherwise use official daily/monthly data.
Official fallback chains exchange reference prices (close minus official signed change);
not a separately verified total-return series. No FinMind query.
"""
import argparse
import concurrent.futures as cf
import io
import json
import math
import os
import re
import time
from pathlib import Path
from datetime import datetime, timezone
import numpy as np
import pandas as pd
from urllib.request import Request, urlopen
from lxml import html as lhtml

START, END = '2016-11-21', '2026-11-20'
WARM = '2016-07-01'
CACHE = Path('.mops-rev-cache')
OUT = Path('public/r1494a/mops-rev/report.json')
DUAL = Path('public/r1494a/dual/curves.json')
NAMES = ['R1_RevAccel', 'R2_PEAD_Value', 'R3_RevLowVol']
COST, HEDGE_COST = .00735, .0003
PERIODS = {'10Y':(START,END),'first_5Y':(START,'2021-11-19'),
           'last_5Y':('2021-11-20',END)}

def number(x):
    s = lhtml.fromstring('<span>'+str(x)+'</span>').text_content().strip() if '<' in str(x) else str(x).strip()
    s = s.replace(',', '').replace('%','').replace('％','').replace('−','-').replace('＋','+').replace('－','-')
    try: return float(s)
    except ValueError: return np.nan

def norm(x):
    return re.sub(r'\s+', '', str(x))

def download(key, url, parser):
    path = CACHE / (key + '.json')
    if path.exists():
        return json.loads(path.read_text())
    error = None
    for attempt in range(6):
        try:
            with urlopen(Request(url, headers={'User-Agent':'Mozilla/5.0','Accept':'*/*'}), timeout=45) as r:
                result = parser(r.read())
            # cache only validated parsed records, never HTTP error HTML.
            tmp = path.with_suffix('.tmp')
            tmp.write_text(json.dumps(result, ensure_ascii=False, allow_nan=False))
            tmp.replace(path)
            return result
        except Exception as exc:
            error = exc
            time.sleep(min(40, 2**attempt) + np.random.random())
    raise RuntimeError(f'{key}: {error}') from error

def parallel(tasks, fn, workers):
    result = []
    with cf.ThreadPoolExecutor(max_workers=workers) as ex:
        futures = {ex.submit(fn,t):t for t in tasks}
        for i, f in enumerate(cf.as_completed(futures),1):
            result.append(f.result())
            if i%100 == 0 or i == len(tasks): print(f'{fn.__name__}: {i}/{len(tasks)}',flush=True)
    return result

def parse_mops(raw):
    html = raw.decode('cp950', errors='replace')
    if '公司代號' not in norm(html) or '當月營收' not in norm(html):
        if any(s in html for s in ('查無資料','無符合條件資料','無資料可供查詢','無符合條件之資料')):
            return []
        raise ValueError('MOPS unexpected page/schema')
    soup = lhtml.fromstring(html)
    rows = []
    # MOPS data columns: code, name, current, prior month, prior year,
    # MoM, YoY, cumulative, previous cumulative, cumulative YoY, note.
    for tr in soup.xpath('//tr'):
        cells = [norm(c.text_content()) for c in tr.xpath('./td')]
        if len(cells)<10 or not re.fullmatch(r'[1-9]\d{3}', cells[0]): continue
        vals = [number(cells[i]) for i in (2,5,6,9)]
        if not np.isfinite(vals[0]) or vals[0]<0: continue
        rows.append([cells[0],*[float(v) if np.isfinite(v) else None for v in vals]])
    if not rows and not any(x in html for x in ('合計','查無資料','無資料')):
        raise ValueError('MOPS no company rows')
    return rows

def revenue_task(task):
    month, market, group = task
    y,m = map(int,month.split('-'))
    url=f'https://mopsov.twse.com.tw/nas/t21/{market}/t21sc03_{y-1911}_{m}_{group}.html'
    rows=download(f'rev-{month}-{market}-{group}',url,parse_mops)
    return month,market,group,rows

def revenues(workers):
    # 11 additional months solely for initial 12-month / 3-month signal warmup.
    months = [str(p) for p in pd.period_range('2015-11','2026-11',freq='M')]
    tasks=[(m,s,g) for m in months for s in ('sii','otc') for g in (0,1)]
    result=parallel(tasks,revenue_task,workers)
    coverage={}
    rows=[]
    for month,market,group,data in result:
        coverage.setdefault(month,{})[f'{market}_{group}']=len(data)
        rows.extend([[month,*r] for r in data])
    for m,counts in coverage.items():
        if sum(counts.values())<800 or any(sum(counts[f'{s}_{g}'] for g in (0,1))<100 for s in ('sii','otc')):
            raise ValueError(f'incomplete MOPS month {m}: {counts}')
    df=pd.DataFrame(rows,columns=['month','stock_id','rev','mom','yoy','cum_yoy']).drop_duplicates()
    if df.duplicated(['month','stock_id']).any():
        raise ValueError('conflicting MOPS company/month rows')
    # Complete monthly grid ensures missing months cannot compress lag windows.
    grid=pd.MultiIndex.from_product([months,sorted(df.stock_id.unique())],names=['month','stock_id'])
    df=df.set_index(['month','stock_id']).reindex(grid).reset_index()
    g=df.groupby('stock_id',sort=False)
    df['peak12']=g.rev.transform(lambda x:x.rolling(12,min_periods=12).max())
    df['accel']=df.yoy-g.yoy.transform(lambda x:x.shift(1).rolling(3,min_periods=3).mean())
    return df.set_index(['month','stock_id']),coverage

def jload(raw):
    return json.loads(raw.decode('utf-8-sig'))

def date_str(x):
    s=str(x).strip()
    p=re.findall(r'\d+',s)
    if len(p)==3:
        y,m,d=map(int,p)
        return f'{y+1911 if y<1911 else y:04d}-{m:02d}-{d:02d}'
    if len(s)==8 and s.isdigit(): return f'{s[:4]}-{s[4:6]}-{s[6:]}'
    return s

def index_month(month):
    url='https://www.twse.com.tw/rwd/zh/TAIEX/MI_5MINS_HIST?date='+month.replace('-','')+'01&response=json'
    def parse(raw):
        obj=jload(raw)
        rows=[]
        for r in obj.get('data',[]):
            d=date_str(r[0])
            o,c=number(r[1]),number(r[4])
            if d.startswith(month) and min(o,c)>0 and np.isfinite([o,c]).all():
                rows.append([d,o,c])
        if len(rows)<8: raise ValueError('incomplete TAIEX month')
        return rows
    return download('index-'+month,url,parse)

def field_index(fields, names):
    for n in names:
        for i,f in enumerate(fields):
            if norm(f)==n: return i
    raise ValueError(f'missing {names} from {fields}')

def stock_table(obj, day, market):
    tables=obj.get('tables') or [obj]
    for t in tables:
        fields=t.get('fields') or t.get('fieldsName') or []
        data=t.get('data') or t.get('aaData') or []
        if not fields or not data: continue
        try:
            code=field_index(fields,['證券代號','代號','股票代號'])
            op=field_index(fields,['開盤價','開盤'])
            cl=field_index(fields,['收盤價','收盤'])
            amt=field_index(fields,['成交金額','成交金額(元)','成交金額(仟元)','成交金額(千元)'])
            ch=field_index(fields,['漲跌價差','漲跌'])
        except ValueError: continue
        sign=next((i for i,f in enumerate(fields) if norm(f) in ('漲跌(+/-)','漲跌(+／－)','漲跌符號')),None)
        mult=1000 if any(x in norm(fields[amt]) for x in ('仟元','千元')) else 1
        rows=[]
        for r in data:
            s=norm(r[code])
            if not re.fullmatch(r'[1-9]\d{3}',s):continue
            o,c,a,delta=[number(r[k]) for k in (op,cl,amt,ch)]
            if sign is not None:
                sym=lhtml.fromstring('<span>'+str(r[sign])+'</span>').text_content().strip()
                if '-' in sym or '－' in sym or '−' in sym: delta=-abs(delta)
                elif '+' in sym or '＋' in sym: delta=abs(delta)
                elif not (delta==0): delta=np.nan
            if not np.isfinite([o,c,a]).all() or min(o,c)<=0 or a<=0: continue
            ref=c-delta if np.isfinite(delta) and c-delta>0 else None
            rows.append([day,s,float(o),float(c),float(a*mult),float(ref) if ref is not None else None])
        if len(rows)>=300: return rows
    raise ValueError(f'no valid {market} price table {day}')

def price_task(task):
    day,market=task
    d=day.replace('-','')
    slash=day.replace('-','/')
    if market=='sii':
        url=f'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date={d}&type=ALLBUT0999&response=json'
    else:
        url=f'https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date={slash}&id=&response=json'
    def parse(raw):
        obj=jload(raw)
        stamp=obj.get('date') or obj.get('reportDate')
        if stamp and date_str(stamp)!=day:raise ValueError('price date mismatch')
        if not stamp:raise ValueError('missing price date')
        return stock_table(obj,day,market)
    return download(f'price-{day}-{market}',url,parse)

def read_frame(path):
    return pd.read_parquet(path) if str(path).endswith('.parquet') else pd.read_csv(path,dtype={'stock_id':str})

def load_index(path,workers):
    if path:
        ix=read_frame(path)
        source=str(path)
    else:
        months=[str(m) for m in pd.period_range(WARM,END,freq='M')]
        raw=parallel(months,index_month,workers)
        ix=pd.DataFrame([r for month in raw for r in month],columns=['date','open','close'])
        source='TWSE MI_5MINS_HIST'
    ix=ix.set_index('date').sort_index().loc[WARM:END,['open','close']].astype(float)
    if ix.index.has_duplicates or not np.isfinite(ix.to_numpy()).all() or (ix<=0).any().any():
        raise ValueError('invalid index')
    dual=read_dual()
    overlap=dual.index.intersection(ix.index)
    if START not in ix.index or END not in ix.index or len(ix.loc[:START])<61 or len(overlap)<2300:
        raise ValueError('incomplete index including warmup')
    common_end=min(END,dual.index[-1])
    if set(dual.loc[START:common_end].index)!=set(ix.loc[START:common_end].index):
        raise ValueError('index sessions differ from existing dual curve')
    if not np.allclose(ix.loc[overlap,'close'],dual.loc[overlap,'taiex'],atol=.02,rtol=0):
        raise ValueError('index does not reconcile with dual TAIEX')
    return ix,source

def load_prices(path,days,workers):
    if path:
        df=read_frame(path)
        required={'date','stock_id','adj_open','adj_close','trading_money_twd'}
        if not required<=set(df): raise ValueError(f'adjusted input requires {required}')
        src=str(path)
    else:
        raw=parallel([(d,m) for d in days for m in ('sii','otc')],price_task,workers)
        df=pd.DataFrame([r for page in raw for r in page],columns=['date','stock_id','open','close','trading_money_twd','reference'])
        del raw
        df=df.sort_values(['stock_id','date'])
        # Exchange reference price reflects ex-right/dividend adjustments as known on date.
        # An unknown reference breaks the chain; fail rather than fabricate adjusted returns.
        prev=df.groupby('stock_id').close.shift()
        valid=df.reference.notna() & (df.reference>0)
        # First observed quote seeds the chain. Missing later reference is not imputed.
        factor=(prev/df.reference).where(valid)
        factor= factor.where(prev.notna(),1.)
        # Mark missing reference as unusable observation. Reset scale for subsequent segment;
        # returns across segment boundaries are explicitly invalidated below.
        df['segment']=(factor.isna()).groupby(df.stock_id).cumsum()
        scale=factor.fillna(1).groupby(df.stock_id).cumprod()
        df['adj_open']=df.open*scale
        df['adj_close']=df.close*scale
        df.loc[~valid & prev.notna(),['adj_open','adj_close']]=np.nan
        src='TWSE MI_INDEX + TPEx dailyQuotes; causally chained official reference returns'
    df['stock_id']=df.stock_id.astype(str)
    for k in ('adj_open','adj_close','trading_money_twd'):
        df[k]=pd.to_numeric(df[k],errors='coerce')
    df.loc[df.adj_open<=0,'adj_open']=np.nan
    df.loc[df.adj_close<=0,'adj_close']=np.nan
    df.loc[df.trading_money_twd<0,'trading_money_twd']=np.nan
    df=df[df.date.isin(days)&df.stock_id.str.fullmatch(r'[1-9]\d{3}')]
    if df.duplicated(['date','stock_id']).any():raise ValueError('duplicate daily equity record')
    counts=df.groupby('date').adj_close.count().reindex(days,fill_value=0)
    if counts.min()<800:raise ValueError(f'incomplete all-market daily price coverage, min {counts.min()}')
    panels={k:df.pivot(index='date',columns='stock_id',values=k).reindex(days).astype(float) for k in ('adj_open','adj_close','trading_money_twd')}
    return panels,src,dict(min_daily=int(counts.min()),max_daily=int(counts.max()),symbols=int(df.stock_id.nunique()),rows=len(df),invalid_adjusted_rows=int(df.adj_close.isna().sum()))

def read_dual():
    x=pd.DataFrame(json.loads(DUAL.read_text()),columns=['date','nav','taiex']).set_index('date').sort_index()
    if x.index.has_duplicates or (x<=0).any().any():raise ValueError('invalid dual curve')
    return x

def choose(rev, month, date, c, ma20, ma60, ret20, vol, amount, name):
    r=rev.loc[month].copy()
    for key,panel in [('close',c),('ma20',ma20),('ma60',ma60),('ret20',ret20),('vol',vol),('amount',amount)]:
        r[key]=panel.loc[date]
    base=(r.amount>=20_000_000)&(r.vol>0)&np.isfinite(r.vol)&(r.close>0)
    if name==NAMES[0]:
        mask=(r.yoy>=20)&(r.mom>=10)&(r.cum_yoy>=15)&(r.close>r.ma60)&(r.peak12>0)
        score=.5*r.yoy+.5*r.mom+50*r.rev/r.peak12
    elif name==NAMES[1]:
        mask=(r.yoy>=15)&(r.accel>5)&r.ret20.between(-.05,.15)&(r.close>r.ma20)
        score=r.accel+.3*r.yoy-100*r.ret20
    else:
        mask=(r.yoy>=10)&(r.mom>=0)&(r.close>r.ma60)
        score=-r.vol
    selected=r.loc[base&mask&np.isfinite(score)].assign(score=score).sort_index().sort_values('score',ascending=False,kind='stable').head(8)
    w=1/selected.vol
    return (w/w.sum()).to_dict() if len(w) else {}

def schedule(days):
    # Latest released month at inception; later scheduled execution on 13th or next session.
    dates=pd.DatetimeIndex(days)
    result={}
    for period in pd.period_range('2016-10','2026-11',freq='M'):
        when=(period+1).start_time+pd.Timedelta(days=12)
        loc=dates.searchsorted(when)
        if loc<len(dates):
            trade=dates[loc].strftime('%Y-%m-%d')
            if trade<=END:result[max(trade,START)]=str(period)
    return result

def simulate(name, hedge, panels, ix, rev):
    c,o,a=[panels[k] for k in ('adj_close','adj_open','trading_money_twd')]
    ma20=c.rolling(20).mean();ma60=c.rolling(60).mean()
    ret20=c/c.shift(20)-1
    vol=c.pct_change(fill_method=None).rolling(20).std()*np.sqrt(252)
    iv=ix.close.pct_change().rolling(20).std()*np.sqrt(252)
    panic=(ix.close<ix.close.rolling(20).mean())&(iv<.30)
    sched=schedule(list(c.index))
    # Separate cash and number of adjusted shares. Prior closes for signal, next open for fills.
    holdings={};cash=1.;short=0.;history=[];trades=[];nav=1.
    prev_day=c.index[c.index.get_loc(START)-1]
    for day in c.loc[START:END].index:
        # Missing held bar must be investigated, not marked flat or silently removed.
        for s in holdings:
            if not np.isfinite(o.at[day,s]) or not np.isfinite(c.at[day,s]):
                raise ValueError(f'missing held quote {name} {day} {s}')
        cash-=short*(ix.at[day,'open']/ix.at[prev_day,'close']-1)
        values={s:q*o.at[day,s] for s,q in holdings.items()}
        equity=cash+sum(values.values())
        if equity<=0:raise ValueError('insolvent at open')
        if day in sched:
            month=sched[day]
            target=choose(rev,month,prev_day,c,ma20,ma60,ret20,vol,a,name)
            # Selection frozen before open; if selected stock has no executable open,
            # retain cash allocated to it, never select a replacement.
            target={s:w for s,w in target.items() if s in o.columns and np.isfinite(o.at[day,s]) and o.at[day,s]>0}
            # Per-side cost = 0.3675%; a full replacement costs exactly 0.735%.
            # Solve post-cost target equity so all long purchases are cash-funded.
            post=equity
            for _ in range(30):
                turnover=sum(abs(post*target.get(s,0)-values.get(s,0)) for s in set(values)|set(target))
                post=equity-COST/2*turnover
            cost=equity-post
            holdings={s:post*w/o.at[day,s] for s,w in target.items()}
            cash=post*(1-sum(target.values()))
            trades.append(dict(date=day,signal_date=prev_day,revenue_month=month,weights=target,turnover=turnover/equity,cost_pct=100*cost/equity))
        stock_open=sum(q*o.at[day,s] for s,q in holdings.items())
        desired=stock_open if hedge and bool(panic.loc[prev_day]) else 0.
        # Prior hedge notional is marked to the current open before resizing.
        carried=short*ix.at[day,'open']/ix.at[prev_day,'close']
        cash-=abs(desired-carried)*HEDGE_COST
        cash-=desired*(ix.at[day,'close']/ix.at[day,'open']-1)
        short=desired*ix.at[day,'close']/ix.at[day,'open']
        if any(not np.isfinite(c.at[day,s]) for s in holdings):
            raise ValueError(f'missing held closing quote {name} {day}')
        nav=cash+sum(q*c.at[day,s] for s,q in holdings.items())
        if not np.isfinite(nav) or nav<=0:raise ValueError('nonpositive NAV')
        history.append((day,nav))
        prev_day=day
    curve=pd.Series(dict(history),name=name)
    return curve,trades

def stats(r):
    r=r.dropna()
    if len(r)<2:return None
    v=np.r_[1.,(1+r).cumprod().to_numpy()]
    mdd=float(np.min(v/np.maximum.accumulate(v)-1))
    total=float(v[-1]-1)
    years=max((pd.Timestamp(r.index[-1])-pd.Timestamp(r.index[0])).days+1,1)/365.2425
    cagr=float(v[-1]**(1/years)-1)
    vol=float(r.std()*np.sqrt(252))
    return {'Ret%':100*total,'CAGR%':100*cagr,'Vol%':100*vol,'Sharpe':float(r.mean()*252/vol) if vol>0 else None,
            'MDD%':100*mdd,'Calmar':cagr/abs(mdd) if mdd<0 else None,'days':len(r)}

def daily_returns(curve):
    r=curve.pct_change(fill_method=None)
    r.iloc[0]=curve.iloc[0]-1
    return r

def summarize(r):
    return {'periods':{k:stats(r.loc[a:b]) for k,(a,b) in PERIODS.items()},
            'annual':{str(y):stats(r.loc[str(y)+'-01-01':str(y)+'-12-31']) for y in range(2016,2027)}}

def markdown(report):
    lines=['# MOPS revenue event backtest','',f"Status: {report['status']}",
           '', 'Equity execution: next session open. Hedge: TAIEX index proxy, not actual futures contract.',
           '', '## Period results','', '| Strategy | Period | Ret% | CAGR% | Vol% | Sharpe | MDD% | Calmar | Days |',
           '|---|---|---:|---:|---:|---:|---:|---:|---:|']
    def fmt(v):return 'N/A' if v is None else f'{v:.2f}'
    keys=['Ret%','CAGR%','Vol%','Sharpe','MDD%','Calmar','days']
    for name,obj in report['strategies'].items():
        for p,s in obj['periods'].items():
            lines.append('| '+ ' | '.join([name,p]+[fmt(s[k]) if s else 'N/A' for k in keys])+' |')
    lines+=['','## Annual returns / drawdown','', '| Strategy | Year | Ret% | MDD% |','|---|---:|---:|---:|']
    for name,obj in report['strategies'].items():
        for y,s in obj['annual'].items():
            lines.append('| '+' | '.join([name,y,fmt(s['Ret%']) if s else 'N/A',fmt(s['MDD%']) if s else 'N/A'])+' |')
    lines+=['','## Common-date daily return correlation','', '| Strategy | Correlation | Days |','|---|---:|---:|']
    for name,obj in report['correlations'].items():
        lines.append(f"| {name} | {fmt(obj['pearson'])} | {obj['days']} |")
    lines+=['',f"## Blends (best by 10Y Calmar: {report['best']})",'',
             '| Portfolio | Ret% | CAGR% | Vol% | Sharpe | MDD% | Calmar | Days |',
             '|---|---:|---:|---:|---:|---:|---:|---:|']
    for k,s in report['blends'].items():lines.append('| '+' | '.join([k]+[fmt(s[x]) for x in keys])+' |')
    lines+=['','## Data coverage / limitations','',f"Common dates: {report['common_range']}",f"Price coverage: {report['price_coverage']}"]
    lines += ['- '+x for x in report['limitations']]
    return '\n'.join(lines)+'\n'

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--prices',default=os.getenv('MOPS_ADJUSTED_PRICES'))
    p.add_argument('--index',default=os.getenv('MOPS_TAIEX'))
    p.add_argument('--workers',type=int,default=4)
    p.add_argument('--self-test',action='store_true')
    args=p.parse_args()
    if args.self_test:
        self_test();return
    CACHE.mkdir(exist_ok=True)
    if not args.prices:
        args.prices=next((str(x) for x in [Path('data/adjusted_daily.parquet'),Path('data/adjusted_daily.csv.gz'),Path('data/adjusted_daily.csv')] if x.is_file()),None)
    ix,ix_source=load_index(args.index,args.workers)
    rev,rc=revenues(args.workers)
    panels,price_source,pc=load_prices(args.prices,list(ix.index),args.workers)
    strategies={};returns={};curves={}
    for name in NAMES:
        for hedge in (False,True):
            label=name+('_AntiPanic30' if hedge else '')
            curve,trade=simulate(name,hedge,panels,ix,rev)
            r=daily_returns(curve)
            returns[label]=r
            strategies[label]={**summarize(r),'rebalances':trade}
            curves[label]=[[d,float(v)] for d,v in curve.items()]
    best=max(strategies,key=lambda n:(strategies[n]['periods']['10Y']['Calmar'] if strategies[n]['periods']['10Y']['Calmar'] is not None else -math.inf))
    dual=read_dual().nav.pct_change(fill_method=None).dropna()
    common=pd.concat([dual.rename('dual'),* [r.rename(k) for k,r in returns.items()]],axis=1,join='inner').dropna()
    if len(common)<2300:raise ValueError('incomplete common return interval')
    correlations={k:{'pearson':float(common.dual.corr(common[k])) if common[k].std()>0 and common.dual.std()>0 else None,'days':len(common)} for k in returns}
    blends={'dual_100':stats(common.dual),'revenue_100':stats(common[best])}
    for w in (.2,.3):
        blends[f'dual_{int((1-w)*100)}_revenue_{int(w*100)}']=stats((1-w)*common.dual+w*common[best])
    report=dict(status='RESEARCH_PROXY',generated_at=datetime.now(timezone.utc).isoformat(),periods=PERIODS,
      source={'prices':price_source,'index':ix_source,'revenue':'MOPS historical tables (cp950)','dual':str(DUAL)},
      price_coverage=pc,mops_coverage=rc,strategies=strategies,curves=curves,correlations=correlations,best=best,blends=blends,
      common_range=[common.index[0],common.index[-1]],limitations=[
        'MOPS monthly archive is not an immutable point-in-time filing archive; retrospective corrections and late filings are not independently timestamp-verified. Fixed M+1 day 13 is a conservative availability assumption, not proof of zero revision bias.',
        'TAIEX price index is a futures hedge proxy: no actual contract basis, roll, margin or dividends; stock exposure hedged daily at open; 0.03% per changed hedge notional.',
        'Research daily open fills assume liquidity at quoted open, without exchange limit queue or lot/settlement constraints. No FinMind price-limit dataset.',
        'Official fallback uses reported reference price adjustments, not audited dividend reinvestment; missing held quotes fail closed.',
        'Best is selected by in-sample 10Y Calmar; blend is daily constant-weight arithmetic return with no additional allocation cost and is not out-of-sample evidence.',
        'Warmup from 2015-11 for revenue and 2016-07 for prices; November 2026 revenue cannot affect the backtest ending 2026-11-20.',
        'Dual curve presently ends before the requested backtest end; comparison uses only shared return dates, without extrapolation.',
        '2016/2026 annual rows are partial years. Risk-free rate is assumed zero. Initial positions are built on 2016-11-21.'])
    OUT.parent.mkdir(parents=True,exist_ok=True)
    tmp=OUT.with_suffix('.tmp')
    tmp.write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,separators=(',',':'))+'\n')
    tmp.replace(OUT)
    summary=markdown(report)
    print(summary)
    if os.getenv('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'],'a') as f:f.write(summary)

def self_test():
    days=pd.bdate_range('2016-07-01','2016-12-31').strftime('%Y-%m-%d')
    assert schedule(days)[START]=='2016-10'
    assert schedule(days)['2016-12-13']=='2016-11'
    r=pd.Series([-.1,.2],index=['2020-01-01','2020-01-02'])
    assert abs(stats(r)['MDD%']+10)<1e-9
    assert abs(stats(r)['Ret%']-8)<1e-9
    row='<tr>'+''.join(f'<td>{v}</td>' for v in ['2330','台積電','100','90','80','11.1','25','900','800','12.5',''])+'</tr>'
    raw=('<html>公司代號 當月營收<table>'+row+'</table></html>').encode('cp950')
    assert parse_mops(raw)==[['2330',100.,11.1,25.,12.5]]
    assert date_str('105/11/21')==START
    assert abs(COST/2*2-.00735)<1e-12
    # Strict previous-day selection: current-day liquidity cannot enter the signal.
    idx=['2016-11-18','2016-11-21']
    syms=['2330','2317']
    panel=lambda values:pd.DataFrame(values,index=idx,columns=syms)
    rev=pd.DataFrame({'rev':[100,100],'mom':[20,20],'yoy':[30,30],'cum_yoy':[20,20],
        'peak12':[100,100],'accel':[10,10]},index=pd.MultiIndex.from_product([['2016-10'],syms]))
    cp=panel([[100,100],[100,100]]); ma=panel([[90,90],[90,90]])
    vv=panel([[.2,.1],[.2,.1]]); rr=panel([[.1,.1],[.1,.1]])
    aa=panel([[30e6,1e6],[1e6,30e6]])
    for n in NAMES:
        assert choose(rev,'2016-10',idx[0],cp,ma,ma,rr,vv,aa,n)=={'2330':1.}
    print('SELF_TEST_OK')

if __name__=='__main__':main()
