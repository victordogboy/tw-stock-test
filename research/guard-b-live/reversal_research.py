"""Explicit research-only original-quantity reversal continuation.
Reconstruct the original source sleeve independently of the Guard B core overlay.
The frozen core engine posts reversal cash flows at the close, so this is an
EOD conditional experiment, NOT a unified physical execution model.
"""
from collections import defaultdict
from math import isfinite,isclose

BUY=1.0014275
SELL=.9955725
POLICY='research_original_reversal_quantity_v1'

def build_research_side(source, days, marks, limits, scale):
    contract=source.get('reversal_cash_contract')
    if not isinstance(contract,dict) or contract.get('status')!='daily_source_cash_reconciled' or contract.get('execution_ready') is not False or contract.get('orders_published') is not False:
        raise ValueError('research reversal cash contract missing')
    if not isclose(float(contract['source_unit_scale']),scale,rel_tol=1e-10):
        raise ValueError('research reversal scale mismatch')
    if [r['date'] for r in contract['daily']]!=list(days):
        raise ValueError('research reversal calendar mismatch')
    if [r['date'] for r in source['snapshots']]!=list(days):
        raise ValueError('research reversal snapshot calendar mismatch')
    q=defaultdict(float);positions={};flows={};values={};counts={};orders=[];used=set()
    for d,row,ss in zip(days,contract['daily'],source['snapshots']):
        flow=0.
        for e in row['source_events']:
            n=e['source_index'];code=str(e['code']);qty=float(e['quantity']);p=float(e['price']);act=e['action']
            if type(n) is not int or n in used or not 0<=n<len(source['orders']):
                raise ValueError('research reversal event identity')
            o=source['orders'][n]
            if o['date']!=d or o['sleeve']!='reversal' or o.get('filled') is not True or str(o['code'])!=code or o['side']!=act or o.get('minute')!=e['source_minute'] or not isclose(float(o['quantity'])*scale,qty,rel_tol=1e-9) or not isclose(float(o['price']),p,abs_tol=1e-8):
                raise ValueError('research reversal source order mismatch')
            if act not in ('BUY','SELL') or not all(isfinite(x) and x>0 for x in (qty,p)):
                raise ValueError('research reversal fill schema')
            r,u,l=limits[d,code]
            if not 0<l<=r<=u or not l<=p<=u or (act=='BUY' and p>=u-1e-7) or (act=='SELL' and p<=l+1e-7):
                raise ValueError('research reversal price limit')
            used.add(n);q[code]+=qty if act=='BUY' else -qty
            if q[code]<-1e-9:raise ValueError('research reversal oversell')
            x=qty*p*(-BUY if act=='BUY' else SELL)
            if not isclose(x,float(e['cash_flow']),rel_tol=1e-9,abs_tol=1e-9):raise ValueError('research reversal event cash')
            flow+=x;orders.append(dict(date=d,code=code,action=act,shares=qty,price=p,source_minute=e['source_minute'],source_index=n,source=POLICY))
        live={c:v for c,v in q.items() if v>1e-12}
        val=sum(v*marks[d,c] for c,v in live.items())
        if not all(isfinite(marks[d,c]) and marks[d,c]>0 for c in live) or not isclose(val,float(row['source_reversal_value']),rel_tol=1e-9,abs_tol=1e-8) or not isclose(flow,float(row['source_reversal_cash_flow']),rel_tol=1e-9,abs_tol=1e-8) or len(live)!=row['source_reversal_count'] or len(live)!=ss['shadow_side']:
            raise ValueError('research reversal close mismatch')
        positions[d]=live;flows[d]=flow;values[d]=val;counts[d]=len(live)
    expected={i for i,o in enumerate(source['orders']) if o['sleeve']=='reversal' and o.get('filled') is True}
    if used!=expected:raise ValueError('research reversal missing event')
    return dict(policy=POLICY,positions=positions,flows=flows,values=values,counts=counts,orders=orders,scope='conditional_end_of_day_only',execution_ready=False,orders_published=False)

def handoff_floors(index, positions, prior_active, market, indices):
    """Original 10-session handoff: all inputs precede the target session."""
    active={index[d] for d in prior_active if d in index}
    active.update(index[d] for d,h in positions.items() if h)
    return [float(any(j in active for j in range(i-10,i)) and (i-1 in active or market[i-1]/market[i-4]-1>0)) for i in indices]


def reversal_event_time(event, bars, *, tolerance=1e-5):
    """Source A51/A32/Z87 use a minute offset from 09:00 and that bar's open.
    Never convert the daily fallback (-1) to an intraday timestamp.
    Missing/zero-volume bars and price disagreements are not execution proof.
    """
    minute=event.get('source_minute')
    if type(minute) is not int or not 0<=minute<=270 or bars is None:
        return None
    stamp=f'{(540+minute)//60:02d}:{(540+minute)%60:02d}:00'
    rows=bars[bars['minute']==stamp]
    if len(rows)!=1:return None
    row=rows.iloc[0]
    p=float(row['open']);volume=float(row['volume']);fill=float(event['price'])
    if not all(isfinite(v) and v>0 for v in (p,volume,fill)) or abs(p-fill)>tolerance:
        return None
    return minute/270*3
