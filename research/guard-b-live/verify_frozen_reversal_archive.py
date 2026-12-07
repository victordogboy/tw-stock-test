"""Reproduce Guard10-B's original fixed-ticket overlay from the immutable V2
archive and recovered Ratio175 holdings. No network, no new market database.
Historical research reproduction only; not a prospective selection engine.
Usage: python verify_frozen_reversal_archive.py MASTER.zip RECOVERED.zip
"""
import hashlib,io,json,sys,zipfile
from pathlib import Path
import numpy as np
import pandas as pd

BUY=1.0014275
SELL=.9955725
MASTER_SHA='a737be2169d859aa410e662747d70dc776c7fcef4775447225dd5b046094f7e0'
RECOVERY_SHA='92cc98235b25bd2385850b251bf66ae19746b43e55c0f6a80fd5d80844c99eff'
TOL=1e-9

def require(condition,reason):
    if not condition:raise ValueError(reason)

def read(z,suffix):
    names=[n for n in z.namelist() if n.endswith(suffix)]
    require(len(names)==1,'archive member '+suffix)
    return pd.read_csv(z.open(names[0]),dtype={'code':str})

def nested(z,fragment):
    names=[n for n in z.namelist() if n.startswith('01_ENGINE/original_archives/') and fragment in n]
    require(len(names)==1,'nested archive '+fragment)
    return zipfile.ZipFile(io.BytesIO(z.read(names[0])))

def overlay_episode(sh,group,marks):
    """Replicate handoff.py's causal daily fixed-ticket rule.
    Each buy uses prior modified inner NAV; no current-day close or exit return
    is used to determine its size. Baseline is the frozen unmodified ledger.
    """
    require(len(group)>0 and (group.sell_date>=group.buy_date).all(),'episode calendar')
    require(not group.code.duplicated().any(),'ambiguous episode stock lots')
    start,end=group.buy_date.min(),group.sell_date.max()
    ds=sh.loc[start:end].index
    require(len(ds)>0 and ds[0]==start and ds[-1]==end,'missing sessions')
    prev=float(sh.loc[:start].iloc[-2].nav)
    q=group.quantity_buy.to_numpy(dtype=float).copy()
    orig=q.copy();cum=0.;mincash=float('inf');mincon=float('inf')
    px=group.buy_price.to_numpy(dtype=float);sx=group.sell_price.to_numpy(dtype=float)
    require((np.isfinite(np.r_[orig,px,sx])&(np.r_[orig,px,sx]>0)).all(),'invalid source orders')
    for d in ds:
        buy=group.buy_date.eq(d).to_numpy();sell=group.sell_date.eq(d).to_numpy()
        q[buy]=.125*prev/(px[buy]*BUY)
        flow=(-buy.astype(float)*px*BUY+sell.astype(float)*sx*SELL)*(q-orig)
        con=float(sh.loc[d,'min_cash'])+cum+np.minimum(flow,0).sum()
        cum+=flow.sum()
        value=sum((q[j]-orig[j])*marks[d,r.code] for j,r in enumerate(group.itertuples()) if r.buy_date<=d<r.sell_date)
        prev=float(sh.loc[d,'nav'])+cum+value
        mincash=min(mincash,float(sh.loc[d,'cash'])+cum);mincon=min(mincon,con)
        require(prev>0 and np.isfinite(prev),'invalid modified NAV')
    require(mincash>=-TOL and mincon>=-TOL,'insufficient episode cash')
    return dict(new_profit=float(sum(q*(sx*SELL-px*BUY))),new_cost=float(sum(q*px*BUY)),min_cash=float(mincash),min_conservative=float(mincon))

def verify(master,recovered):
    for p,sha in [(master,MASTER_SHA),(recovered,RECOVERY_SHA)]:
        require(hashlib.sha256(Path(p).read_bytes()).hexdigest()==sha,'archive hash mismatch')
    with zipfile.ZipFile(master) as z,zipfile.ZipFile(recovered) as c:
        with nested(z,'Guard_10') as a,nested(z,'AlphaCapital') as b:
            h=read(c,'original_stock_holdings.csv');h=h[h.sleeve=='reversal']
            o=read(c,'original_reversal_orders.csv')
            known=read(c,'guard10_known_22_fit_reconciliation.csv')
            expected=read(a,'handoff_full_episode_sizing.csv')
            require(len(o)==72 and (o.action=='BUY').sum()==36 and (o.action=='SELL').sum()==36 and len(known)==22,'order coverage')
            require(not h.duplicated(['date','code']).any(),'duplicate holding')
            qty={};inventory_err=0.
            for d in sorted(set(h.date)|set(o.date)):
                for r in o[o.date==d].itertuples():
                    require(r.action in ('BUY','SELL') and np.isfinite(r.quantity) and r.quantity>0,'order schema')
                    qty[r.code]=qty.get(r.code,0.)+(r.quantity if r.action=='BUY' else -r.quantity)
                    require(qty[r.code]>=-TOL,'oversold')
                actual={r.code:r.quantity for r in h[h.date==d].itertuples()}
                live={c:q for c,q in qty.items() if q>1e-12}
                require(live.keys()==actual.keys(),'holding code mismatch')
                inventory_err=max(inventory_err,max([abs(q-actual[c]) for c,q in live.items()]+[0.]))
            require(inventory_err<TOL and not any(q>1e-12 for q in qty.values()),'inventory parity')
            marks=h.set_index(['date','code']).mark.to_dict()
            side_value=h.assign(value=h.quantity*h.mark).groupby('date').value.sum()
            routes=[]
            for route in ['OHLC','OLHC']:
                sh=read(b,f'K_0.055_1.8_0.14_{route}_shadow.csv').set_index('date')
                err=float(abs(sh.side_value-side_value.reindex(sh.index,fill_value=0.)).max())
                require(err<TOL,'side mark parity')
                episodes=[]
                for episode,group in known.groupby('episode'):
                    calc=overlay_episode(sh,group,marks)
                    match=expected[(expected.route==route)&(expected['mode']=='fixed')&(expected.pct==.125)&(expected.episode==episode)]
                    require(len(match)==1,'expected research row')
                    errors={k:abs(v-float(match.iloc[0][k])) for k,v in calc.items()}
                    require(max(errors.values())<TOL,'fixed overlay parity')
                    episodes.append(dict(episode=episode,buy_count=len(group),max_error=max(errors.values())))
                routes.append(dict(route=route,daily_side_value_max_error=err,episodes=episodes))
            return dict(schema=1,scope='frozen_historical_source_and_fixed_overlay_parity',source_buys=36,source_sells=36,overlay_buys=22,unchanged_original_buys=14,inventory_max_error=float(inventory_err),routes=routes,execution_ready=False,orders_published=False,prospective_reversal_verified=False)

if __name__=='__main__':
    print(json.dumps(verify(*sys.argv[1:]),indent=2,allow_nan=False))
