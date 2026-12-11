"""C31 daily continuation anchored at the frozen 2026-11-20 close.

This is a rebased recent-state model, not exact 2016 hidden-state parity.
Retain that distinction in every published plan.
"""
import math
import numpy as np
from overlay_checkpoint import ANCHOR, ANCHOR_SHADOW_NAV, continue_latches

ANCHOR_OUTER_NAV=61.82832602697845
ANCHOR_CORRECTED_SHADOW=54.90019514000881
ANCHOR_WEIGHT=.812888188905223

def number(x):
    return float(x) if x is not None and math.isfinite(float(x)) else None

def outer_step(cash,held,reached,prior_target,target,on,ret,exposure):
    opening=cash+held
    weight_start=held/opening
    held*=1+on*ret
    total=cash+held
    if target!=prior_target:reached=None
    delta=target*total-held
    fill=fee=0.
    if reached!=target and abs(delta)>.075*total:
        rate=on*exposure*(.0014275 if delta>=0 else .0044275)
        order=delta/(1+np.sign(delta)*target*rate)
        fill=float(np.clip(order,-.20*total,.20*total))
        fee=abs(fill)*rate
        cash-=fill+fee
        held+=fill
        if abs(fill-order)<1e-12:reached=target
    return cash,held,reached,dict(nav=cash+held,weight_start=weight_start,
                                  weight_end=held/(cash+held),target=target,
                                  transfer=fill/total,fee=fee/opening)

def build(report,trace,kernel,protection,positions):
    audit=report['shadow_replay']
    if any(audit[k] for k in ('position_mismatch_days','target_mismatch_days','entrant_mismatch_days','missing_minute_count')):
        raise ValueError('recent state or minute coverage mismatch')
    rows=report['overlay_diagnostic']['feature_rows']
    records=trace.set_index('date')
    anchor=records.loc[ANCHOR]
    if int(anchor.core_names)+int(anchor.side_names)!=0 or abs(anchor.cash-anchor.nav)>1e-9:
        raise ValueError('shadow anchor is not flat')
    scale=ANCHOR_SHADOW_NAV/float(anchor.nav)
    corrected_delta=ANCHOR_CORRECTED_SHADOW-ANCHOR_SHADOW_NAV
    cash=ANCHOR_OUTER_NAV*(1-ANCHOR_WEIGHT)
    held=ANCHOR_OUTER_NAV*ANCHOR_WEIGHT
    reached=None
    prior_target=1.
    prior_gate=0
    shadow_closes=[]
    snapshots=[]
    prev_shadow=ANCHOR_CORRECTED_SHADOW
    for i,row in enumerate(rows[1:],1):
        day=row['date']
        prev=records.loc[rows[i-1]['date']]
        current=records.loc[day]
        if int(prev.core_names)+int(prev.side_names)==0:
            prior_gate=int(report['breadth'][i-1]['passes'])
        target=continue_latches(rows[:i],shadow_closes)['target']
        shadow=float(current.nav)*scale
        if abs(current.cash+current.core_value+current.side_value-current.nav)>1e-8:
            raise ValueError('shadow close does not reconcile')
        corrected=shadow+corrected_delta
        ret=corrected/prev_shadow-1
        expo=float((current.core_value+current.side_value)/current.nav)
        cash,held,reached,state=outer_step(cash,held,reached,prior_target,target,prior_gate,ret,expo)
        state.update(date=day,prior=prior_gate,
                     daily_return=state['nav']/(snapshots[-1]['nav'] if snapshots else ANCHOR_OUTER_NAV)-1,
                     shadow_nav=shadow,shadow_core=int(current.core_names),shadow_side=int(current.side_names),
                     market=report['breadth'][i]['market_index'])
        snapshots.append(state)
        shadow_closes.append(dict(date=day,nav=shadow))
        prev_shadow=corrected
        prior_target=target
    day=records.loc[report['signal_date']]
    next_day=records.loc[report['trade_date']]
    if int(day.core_names)+int(day.side_names)==0:
        prior_gate=int(report['breadth'][-1]['passes'])
    next_target=continue_latches(rows,shadow_closes)['target']
    allocation=held/(cash+held)
    inner_target=float(next_day.target)
    if not (0<=allocation<=1 and 0<=inner_target<=1 and 0<=next_target<=1):
        raise ValueError('allocation outside bounds')
    candidates=[]
    for row in kernel['plans']:
        _,signal,execution,code,category,method,prior,level,stop,take,fallback,reason,*ohlc=row
        if execution!=report['trade_date']:continue
        if signal!=report['signal_date'] or any(number(x) is not None for x in ohlc):
            raise ValueError('pending plan contains future execution data')
        code=str(code)
        info=protection.get((code,'core'),{})
        trigger=number(info.get('execution_trigger')) if method=='BUY_STOP_BREAKOUT' else number(level)
        if method=='BUY_STOP_BREAKOUT' and trigger is None:
            raise ValueError('missing actual breakout trigger')
        ref=trigger if trigger is not None else number(prior)
        priority=kernel.get('entry_priority',{}).get(code,{}) if method.startswith('BUY_') else {}
        candidates.append(dict(code=code,sleeve='core',category=category,method=method,prior=number(prior),
                               trigger=trigger,reference=ref,stop=number(info.get('standing_stop') or info.get('standing_stop_reference') or stop),
                               atr_stop=number(info.get('atr_stop_reference')),atr_stop_active=bool(info.get('atr_stop_active_at_reference')),
                               take=number(take),take_mode=info.get('take_mode','strategy_exit'),fallback=fallback,
                               reason=reason,**priority))
    for (code,sleeve),info in protection.items():
        if sleeve=='reversal':
            candidates.append(dict(code=code,sleeve=sleeve,category='SELL_OR_HOLD',method='HOLD',
                                   stop=number(info.get('standing_stop')),take_mode='strategy_exit'))
    stockcap=number(kernel.get('entry_stockcap'))
    if stockcap is None or not 0<stockcap<=1:raise ValueError('missing engine entry cap')
    holdings=[]
    for h in positions.get(report['signal_date'],[]):
        holdings.append(dict(code=h['code'],sleeve=h['sleeve'],mark=h['p'],
                             shadow_weight=h['q']*h['p']/float(day.nav)))
    # A virtual sleeve is not actual equity exposure; outer start weight
    # multiplies the original inner target. Actual opens may change budgets.
    return dict(mode='rebased_checkpoint_v1',gate_open=bool(prior_gate),
                outer_opening_weight=allocation,outer_next_target=next_target,
                inner_target=inner_target,stockcap=stockcap,
                new_entry_fraction=allocation*min(inner_target,1/8,stockcap) if prior_gate else 0.,
                gross_core_target_fraction=allocation*inner_target if prior_gate else 0.,
                shadow_holdings=holdings,shadow_closes=shadow_closes,snapshots=snapshots,
                candidates=candidates,conditional_only=True,
                guard_topup_source=guard_topup_diagnostic(kernel,holdings,candidates,report['signal_date'],report['trade_date']),
                historical_nav_exact=False,missing_minutes=0,
                reversal_watch=bool(kernel.get('side_ranked') is not None and not kernel['next_buy_intents']))

def pending_core_order_evidence(rows,signal_date,trade_date):
    """Read-only pending-session intents, never execution or sizing."""
    orders=[]
    base=dict(schema=1,signal_date=signal_date,trade_date=trade_date,
              source='original_core_order_log_price_less_pending_session',
              rule_verified=False,execution_ready=False,orders_published=False)
    for row in rows:
        if str(row.get('date'))!=trade_date:
            continue
        if str(row.get('signal_date'))!=signal_date or row.get('filled') not in (False,0,'False','false','0'):
            return dict(base,status='capture_blocked',reason='pending_date_or_fill_state',orders=[],topup_intent_count=None)
        level=number(row.get('level'))
        orders.append(dict(code=str(row['code']),side=str(row['action']),
                           method=str(row['type']),reason=str(row['reason']),
                           reference_level=level if level is not None and level>0 else None,
                           filled=False,execution_price=None,execution_quantity=None))
    return dict(base,status='pending_intents_observed' if orders else 'no_pending_order_log_rows',
                orders=orders,topup_intent_count=sum(o['side']=='BUY' and 'topup' in o['reason'].lower() for o in orders))

def guard_topup_diagnostic(kernel, holdings, candidates, signal_date, trade_date):
    """Read-only pending-session evidence; no top-up formula or order inferred."""
    rebalance=kernel.get('next_open_rebalance')
    pending=kernel.get('pending_limit_buys')
    entrants=kernel.get('next_buy_intents')
    held=sorted(str(h['code']) for h in holdings if h['sleeve']=='core')
    buy_codes=sorted({str(x['code']) for x in candidates if x['method'].startswith('BUY_')})
    # A HOLD row only describes exit protection; it does not prove that an
    # existing position cannot be topped up by the frozen source engine.
    return dict(schema=1,scope='pending_core_topup_diagnostic',
                signal_date=signal_date,trade_date=trade_date,
                status='state_captured_rule_unverified' if isinstance(rebalance,bool) and pending is not None and entrants is not None else 'capture_missing',
                next_open_rebalance=rebalance if isinstance(rebalance,bool) else None,
                pending_limit_buy_count=len(pending) if pending is not None else None,
                entrant_count=len(entrants) if entrants is not None else None,
                held_core_codes=held,explicit_buy_codes=buy_codes,
                held_without_explicit_buy=sorted(set(held)-set(buy_codes)),
                topup_rule_verified=False,execution_ready=False,orders_published=False)

def attach_holding_costs(plan,positions,orders,signal_date):
    """Read-only post-anchor shadow fills; never use C30 or a future session.
    Average cost uses proportional cost release on reductions; first fill
    remains the start of the currently open position, not a prior closed lot.
    """
    lots={}
    buy_fee=.0014275
    for o in orders:
        if not o.get('filled') or not ANCHOR<o['date']<=signal_date:
            continue
        key=(str(o['code']),o['sleeve'])
        qty,price=number(o.get('quantity')),number(o.get('price'))
        if qty is None or price is None or min(qty,price)<=0:
            raise ValueError('invalid shadow fill for cost export')
        if o['side']=='BUY':
            lot=lots.setdefault(key,dict(qty=0.,cost=0.,first_buy_date=o['date'],first_buy_price=price))
            lot['qty']+=qty
            lot['cost']+=qty*price*(1+buy_fee)
            lot['last_buy_date']=o['date']
            lot['last_buy_price']=price
        elif o['side']=='SELL':
            lot=lots.get(key)
            if not lot or qty>lot['qty']+1e-9:
                # Cannot reconstruct this stock's cost; do not substitute a price.
                lots.pop(key,None)
                continue
            remaining=max(0.,lot['qty']-qty)
            if remaining<=1e-12:
                lots.pop(key,None)
            else:
                lot['cost']*=remaining/lot['qty']
                lot['qty']=remaining
    actual={(str(h['code']),h['sleeve']):h for h in positions.get(signal_date,[])}
    for h in plan['shadow_holdings']:
        key=(str(h['code']),h['sleeve'])
        lot,holding=lots.get(key),actual.get(key)
        if not lot or not holding or not math.isclose(lot['qty'],holding['q'],rel_tol=1e-7,abs_tol=1e-12):
            h['cost_status']='unreconciled'
            continue
        basis=lot['cost']/lot['qty']
        h.update(cost_status='shadow_fills_reconciled',first_buy_date=lot['first_buy_date'],
                 first_buy_price=lot['first_buy_price'],last_buy_date=lot['last_buy_date'],
                 last_buy_price=lot['last_buy_price'],average_buy_price=basis/(1+buy_fee),
                 cost_basis=basis)
    plan['holding_cost_schema']=1
