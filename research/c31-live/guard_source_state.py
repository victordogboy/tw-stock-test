"""Read-only daily source contract for Guard B. Does not alter Ratio175 trades.
Reconciles actual shadow inventory to its model fills; never treats a virtual
capital transfer as a stock order. The next session has no execution prices.
"""
import math
from collections import defaultdict

def build_guard_source(trace, positions, plan, anchor, signal, trade):
    rows = {str(x.date): x for x in trace.itertuples()}
    sessions = [x['date'] for x in plan['snapshots']]
    def fail(reason):
        raise ValueError(reason)
    def close(a,b):
        return math.isclose(float(a),float(b),rel_tol=1e-8,abs_tol=1e-10)
    if not sessions or sessions != sorted(set(sessions)) or sessions[-1] != signal or not anchor < sessions[0] <= signal < trade:
        fail('source_calendar')
    if [d for d in rows if anchor < d <= signal] != sessions or trade not in rows or rows[anchor].core_names or rows[anchor].side_names:
        fail('source_anchor_or_calendar')
    scale = float(plan['snapshots'][0]['shadow_nav']) / float(rows[sessions[0]].nav)
    if not math.isfinite(scale) or scale <= 0:
        fail('source_unit_scale')
    orders = defaultdict(list)
    for o in plan['shadow_orders']:
        if o['date'] not in sessions or o['sleeve'] not in ('core','reversal') or o['side'] not in ('BUY','SELL'):
            fail('source_order_schema')
        if o['filled']:
            q,p = float(o['quantity']),float(o['price'])
            if not (math.isfinite(q) and math.isfinite(p) and q>0 and p>0):
                fail('source_fill_schema')
            orders[o['date']].append((o['sleeve'],str(o['code']),o['side'],q))
    inventory = defaultdict(float)
    daily = []
    for d,s in zip(sessions,plan['snapshots']):
        t=rows[d]
        if d not in positions:
            fail('source_daily_holdings_missing')
        for sleeve,code,action,q in orders[d]:
            key=(sleeve,code)
            inventory[key] += q if action=='BUY' else -q
            if inventory[key] < -1e-9:
                fail('source_oversell')
        actual={}
        for h in positions[d]:
            key=(h['sleeve'],str(h['code']))
            q,mark,basis=map(float,(h['q'],h['p'],h['entry']))
            if key in actual or key[0] not in ('core','reversal') or not all(math.isfinite(x) and x>0 for x in (q,mark,basis)):
                fail('source_inventory_schema')
            actual[key]=(q,mark,basis)
        live={k:q for k,q in inventory.items() if q>1e-12}
        if set(live)!=set(actual) or any(not close(q,actual[k][0]) for k,q in live.items()):
            fail('source_unexplained_inventory_change')
        values={sleeve:sum(q*m for (sl,_),(q,m,b) in actual.items() if sl==sleeve) for sleeve in ('core','reversal')}
        counts={sleeve:sum(sl==sleeve for sl,_ in actual) for sleeve in values}
        if counts['core']!=int(t.core_names) or counts['reversal']!=int(t.side_names) or counts['core']!=s['shadow_core'] or counts['reversal']!=s['shadow_side']:
            fail('source_position_count')
        if not close(values['core'],t.core_value) or not close(values['reversal'],t.side_value) or not close(t.cash+sum(values.values()),t.nav) or not close(t.nav*scale,s['shadow_nav']):
            fail('source_nav_or_cash')
        daily.append(dict(date=d,nav=float(t.nav)*scale,cash=float(t.cash)*scale,
            core_value=values['core']*scale,reversal_value=values['reversal']*scale,
            holdings=[dict(sleeve=sl,code=c,quantity=q*scale,mark=m,basis=b) for (sl,c),(q,m,b) in sorted(actual.items())]))
    # Keep this proof separate from the source inventory contract: it never
    # certifies a Guard B reweighted episode or the true intraday sequence.
    from guard_reversal_cash import reversal_cash_contract
    try:
        cash_contract=reversal_cash_contract(daily,plan['shadow_orders'],float(rows[anchor].cash)*scale,scale)
    except ValueError as exc:
        cash_contract=dict(schema=1,status='blocked',reason=str(exc),execution_ready=False,orders_published=False)
    return dict(reversal_cash_contract=cash_contract,schema=1,status='shadow_state_reconciled',anchor=anchor,signal_date=signal,trade_date=trade,
        quantity_scale=scale,source='Ratio175_2021_rebased_kernel',historical_2016_parity=False,
        independent_guard_engine=False,execution_ready=False,orders_published=False,daily=daily)
