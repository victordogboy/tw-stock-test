"""Read-only Ratio175 cash and reversal ledger proof; no sizing policy change.
Source orders may be emitted in engine-processing order rather than time order.
A negative minute is unresolved timing, not a fabricated closing execution.
"""
from collections import defaultdict
from math import isclose,isfinite

BUY=1.0014275
SELL=.9955725

def reversal_cash_contract(daily,orders,anchor_cash,scale=1.):
    if not daily or not isfinite(scale) or scale<=0 or not isfinite(anchor_cash) or anchor_cash<0:
        raise ValueError('reversal_cash_input')
    dates=[d['date'] for d in daily]
    if dates!=sorted(set(dates)):raise ValueError('reversal_cash_calendar')
    byday=defaultdict(list)
    for n,o in enumerate(orders):
        if not o.get('filled'):continue
        d=o['date'];sl=o['sleeve'];code=str(o['code']);act=o['side'];qty=float(o['quantity'])*scale;price=float(o['price'])
        if d not in dates or sl not in ('core','reversal') or act not in ('BUY','SELL') or not all(isfinite(x) and x>0 for x in (qty,price)):
            raise ValueError('reversal_cash_order')
        minute=o.get('minute') if sl=='reversal' else None
        if sl=='reversal' and (type(minute) is not int or not -1<=minute<=270):raise ValueError('reversal_source_minute')
        byday[d].append((n,sl,code,act,qty,price,minute))
    q=defaultdict(float);cash=float(anchor_cash);max_cash_error=0.;max_value_error=0.;max_qty_error=0.;result=[]
    for row in daily:
        d=row['date'];side_flow=0.;events=[]
        for n,sl,code,act,qty,price,minute in byday[d]:
            k=(sl,code);q[k]+=qty if act=='BUY' else -qty
            if q[k]<-1e-9*scale:raise ValueError('reversal_cash_oversell')
            flow=qty*price*(-BUY if act=='BUY' else SELL);cash+=flow
            if sl=='reversal':
                side_flow+=flow;events.append(dict(source_index=n,code=code,action=act,quantity=qty,price=price,source_minute=minute,cash_flow=flow,timing_known=minute>=0))
        actual={}
        for h in row['holdings']:
            k=(h['sleeve'],str(h['code']));qty=float(h['quantity']);mark=float(h['mark'])
            if k in actual or k[0] not in ('core','reversal') or not all(isfinite(x) and x>0 for x in (qty,mark)):raise ValueError('reversal_cash_holding')
            actual[k]=(qty,mark)
        live={k:v for k,v in q.items() if v>1e-12*scale}
        if live.keys()!=actual.keys():raise ValueError('reversal_cash_inventory_keys')
        err=max([abs(v-actual[k][0]) for k,v in live.items()]+[0.]);max_qty_error=max(max_qty_error,err)
        if any(not isclose(v,actual[k][0],rel_tol=1e-8,abs_tol=1e-10*scale) for k,v in live.items()):raise ValueError('reversal_cash_inventory_qty')
        values={sl:sum(v*m for (s,c),(v,m) in actual.items() if s==sl) for sl in ('core','reversal')}
        actual_cash=float(row['cash']);nav=float(row['nav'])
        if not all(isfinite(x) for x in (actual_cash,nav,float(row['core_value']),float(row['reversal_value']),cash)) or actual_cash<-1e-8*scale or nav<=0:raise ValueError('reversal_cash_invalid_account')
        err=abs(actual_cash-cash);max_cash_error=max(max_cash_error,err)
        if err>1.01e-7*scale+1e-10*abs(actual_cash):raise ValueError('reversal_cash_fee_reconciliation')
        value_error=max(abs(values['core']-float(row['core_value'])),abs(values['reversal']-float(row['reversal_value'])),abs(actual_cash+sum(values.values())-nav));max_value_error=max(max_value_error,value_error)
        if value_error>1e-8*scale+1e-10*abs(nav):raise ValueError('reversal_cash_mark_reconciliation')
        minutes=[e['source_minute'] for e in events];known=all(m>=0 for m in minutes);ordered=known and minutes==sorted(minutes)
        result.append(dict(date=d,source_reversal_cash_flow=side_flow,source_reversal_value=values['reversal'],source_reversal_count=sum(k[0]=='reversal' for k in actual),source_events=events,source_timing_complete=known,source_list_time_ordered=ordered,source_intraday_execution_verified=False))
    return dict(schema=1,status='daily_source_cash_reconciled',source_unit_scale=scale,scope='original_ratio175_source_only',max_cash_error=max_cash_error,max_value_error=max_value_error,max_inventory_error=max_qty_error,execution_ready=False,orders_published=False,independent_guard_reversal_verified=False,daily=result)
