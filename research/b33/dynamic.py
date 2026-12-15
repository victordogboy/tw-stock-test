"""Stage28 daily retention and cross-sectional return thresholds."""
import numpy as np
import pandas as pd

def benchmark(frame, dates, members=(), anchor=''):
    frame=frame[frame.stock_id.str.fullmatch('[1-9][0-9]{3}',na=False)]
    cl=frame.pivot(index='date',columns='stock_id',values='close').reindex(dates)
    money=frame.pivot(index='date',columns='stock_id',values='trading_money_twd').reindex_like(cl)
    liquidity=money.rolling(20).mean().where(cl>0)
    ret=cl.pct_change(fill_method=None)
    bad=ret.abs().gt(.12)|ret.isna()
    returns={n:cl.pct_change(n,fill_method=None).where(bad.rolling(n).sum()==0) for n in (20,60)}
    pool=set(members)
    rows=[]
    for date in dates:
        if date<=anchor:continue
        row=liquidity.loc[date]
        ranked=row[(row>0)&np.isfinite(row)].sort_values(ascending=False,kind='stable').index
        pool.intersection_update(ranked[:400])
        pool.update([s for s in ranked if s not in pool][:200-len(pool)])
        ids=sorted(pool)
        result=dict(date=date,n=len(ids))
        for n,values in returns.items():
            valid=values.loc[date,ids].dropna()
            result['n'+str(n)]=len(valid)
            result[f'rs{n}_p60']=np.percentile(valid,60) if len(valid)>=100 else np.nan
        rows.append(result)
    return pd.DataFrame(rows),sorted(pool)
