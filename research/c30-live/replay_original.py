"""Run RISK23 in a writable copy of its hashed private archive."""
import argparse
import json
import os
import runpy
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from stage_inputs import ANCHOR, LABEL

VARIANT = 'rev_decay_ratio175_cash_dailypositivetwice'
RUN_NAME = 'linear__baseline__weighted_atr__target_both__pair__' + VARIANT
SIGNAL_MARK = 'fn,captured=install(sc,source,resume=checkpoint'
FORWARD = 'A30_forward/research/c26-lock/forward/replay-forward.py'
CONTINUATION = """
from replay_original import append_inert_session
append_inert_session(sc, e)
"""


def append_inert_session(sc, engine):
    """An exchange date with no executable prices, after all verified closes."""
    trade_date = os.environ['C30_PLAN_DATE']
    assert trade_date > sc['D'][-1].strftime('%Y-%m-%d')
    sc['D'] = sc['D'].append(pd.DatetimeIndex([trade_date]))
    sc['m'].D = sc['m'].D.append(pd.DatetimeIndex([trade_date]))
    n, z = sc['N'], sc['z']
    for key, value in tuple(sc.items()):
        if not isinstance(value, np.ndarray) or value.ndim == 0:
            continue
        if len(value) not in (n, z + 1):
            continue
        if key in ('O', 'H', 'L', 'C'):
            row = np.full_like(value[-1:], np.nan)
        elif key in ('EXEC', 'VALID', 'LOCK_UP', 'LOCK_DOWN'):
            row = np.zeros_like(value[-1:])
        else:
            # Carried prior marks support the inert valuation only. There is
            # no OHLC or volume record of the planned session.
            row = value[-1:]
        sc[key] = np.concatenate((value, row))
    for key in ('CHIP_BONUSES', 'CHIP_EXIT_MAP', 'RISK_GATES'):
        for name, value in sc[key].items():
            if isinstance(value, np.ndarray) and len(value) == z + 1:
                sc[key][name] = np.concatenate((value, value[-1:]))
    sc['N'], sc['z'] = n + 1, z + 1
    engine._C26_PRICES = sc['P']
    engine._C26_RET = np.vstack([engine._C26_RET, np.full_like(engine._C26_RET[-1], np.nan)])


def original_reversal_watchlist(frame):
    """Read only the actual A65/A61 prior-close plans and ranking caches.
    Do not call open/intraday execution functions or change strategy state.
    """
    import types
    g,f=frame.f_globals,frame.f_locals
    base=dict(schema=1,scope='original_runtime_watchlist',execution_ready=False,orders_published=False,
              requires_session_market_data=True)
    try:
        t,sig=int(f['t']),int(f['sig'])
        signal=str(g['m'].D[sig].date());trade=str(g['D'][t].date())
        if signal>=trade or t not in g['A32_DATA']:
            return dict(base,status='no_ranked_session',signal_date=signal,trade_date=trade)
        env=g['A32_PICK'].__globals__
        c,q=env['c'],env['q']
        if not isinstance(c,types.ModuleType) or not isinstance(q,types.ModuleType) or c.__name__!='a61_cross_section' or q.__name__!='a61_intraday_rank':
            raise ValueError('unexpected wrapper modules')
        if c.m is not q.m or list(c.m.codes)!=list(g['K']):
            raise ValueError('universe alignment')
        # Exact original prior-close rank function; no execution helper called.
        model,strict,mode,n,cap=c.CFG61
        rank_model,width,rank_mode=q.CFG
        cfg=env['CFG']
        held={str(g['K'][j]) for j in np.flatnonzero((f['qty']+f['side'])>1e-13)}
        h=4 if f['side_first']<0 and (g['A32_REPEAT'] or not f['side_used']) else 3 if f['side_first']>=0 and t==f['side_first']+1 else 0
        slots=max(0,min(h,8-len(held)))
        d=g['A32_DATA'][t]
        if str(d['date'])!=trade or not np.allclose(d['prev'],g['P'][sig],rtol=1e-10,atol=1e-8):
            raise ValueError('rank prior date/price mismatch')
        def codes(indices):
            ans=[str(g['K'][int(j)]) for j in indices]
            if len(ans)!=len(set(ans)):raise ValueError('duplicate rank')
            return ans
        old_rank=codes(c.m.ranked[t][:slots])
        old_open=bool(c.old_preselected(d,slots,held)) if slots else False
        daily=codes(c.plans(t,model,strict,min(int(n),slots),held)) if slots and t in c.raw else []
        intra=codes(q.lists[rank_model][t][:int(width)]) if rank_mode!='control' and t in q.lists[rank_model] else []
        # Read the exact prior-close trigger definitions from the frozen
        # A55 and A61 rank routes. These are observations, not authorizations.
        # A65 delay and core/side execution still control eligibility.
        original_open_branch=mode=='control' or old_open
        open_filter=None
        if not original_open_branch:
            filter_env=env['orig_open'].__globals__
            if callable(filter_env.get('allow')) and 'FILTER' in filter_env:
                rule,threshold,fraction=filter_env['FILTER']
                open_filter=bool(filter_env['allow'](t,rule,threshold))
        # Capture the frozen kernel's actual A51/A32 budget inputs before
        # the inert session executes. This is only the nominal ceiling;
        # same-session cash, liquidity and outer Guard B remain separate.
        sizing=None
        try:
            nav=float(f['prev_nav']);cash=float(f['cash']);tranche=float(f['a60_budget'])
            fee=float(g['BUY_COST']);fraction=float(g['A51_FRAC'])
            if h>0 and slots>0 and nav>0 and cash>=0 and 0<=fraction<=1 and 0<=fee<1:
                free=max(0.,cash-float(f['target'])*nav)
                open_budget=min(tranche*slots/h*fraction,free/nav/(1+fee))
                if f['z79_on']:
                    open_budget=min(open_budget,max(0.,float(g['Z80_CAP'])*nav-float(f['z80_old'])-float(f['z80_new']))/nav)
                if g['Z87_BLOCK'][t]:open_budget=0.
                nominal=tranche/h
                sizing=dict(status='prior_open_budget_captured',signal_date=signal,trade_date=trade,
                    prior_nav=nav,prior_cash=cash,tranche_fraction=tranche,tranche_slots=h,opening_slots=slots,
                    opening_fraction=fraction,buy_fee=fee,opening_budget_fraction=open_budget,
                    opening_per_slot_fraction=open_budget/slots,nominal_intraday_per_slot_fraction=nominal,
                    minimum_ticket_fraction=float(g['A63_SIDE']),a65_risk_exponent=float(cfg[6]),
                    prior_crisis_active=bool(f['z79_on']),prior_crisis_cap=float(g['Z80_CAP']),
                    prior_crisis_old=float(f['z80_old']),prior_crisis_new=float(f['z80_new']),
                    prior_standing_blocked=bool(g['Z87_BLOCK'][t]),
                    intraday_liquidity_rule=dict(window_completed_bars=3,missing_bar_volume_lots=0,
                        volume_unit='lots',shares_per_lot=1000,B_fraction=.025,C_fraction=.05,
                        execution_price='next_minute_open',same_day_actual_state_required=True),
                    source_capital_basis_twd=nav*3e6,requires_session_market_data=True,
                    execution_ready=False,orders_published=False,original_outer_quantity_verified=False)
        except (KeyError,TypeError,ValueError,AttributeError,IndexError,OverflowError,ZeroDivisionError):
            sizing=None
        rows=[]
        for code in dict.fromkeys(old_rank+daily+intra):
            j=list(g['K']).index(code);p=float(d['prev'][j]);conditions=[]
            if code not in held:
                origin=c.m.origin.get((t,j))
                if original_open_branch and code in old_rank and origin is not None and origin[0]>=.01:
                    a_cap=float(c.m.tickdown(p*(1+c.m.buy_cap)))
                    condition=dict(route='A_open',price_cap=a_cap,eligibility='prior_rebound_ge_1pct; source_first_eligible_order_only')
                    if sizing and np.isfinite(origin[1]) and origin[1]>0 and a_cap>0:
                        prev_volume=float(origin[1]);liq_cap=int(np.floor(.001*prev_volume))
                        notional_cap=int(np.floor(sizing['opening_per_slot_fraction']*sizing['source_capital_basis_twd']/a_cap))
                        condition.update(previous_volume_date=str(origin[2]),previous_volume=prev_volume,
                            original_previous_volume_share_cap=liq_cap,
                            original_inner_pre_resize_share_cap=max(0,min(notional_cap,liq_cap)),
                            source_capital_basis_twd=sizing['source_capital_basis_twd'])
                    conditions.append(condition)
                elif not original_open_branch and code in daily:
                    conditions.append(dict(route='A61_daily',price_cap=float(c.m.tickdown(p*(1+cap))),prior_filter_passed=open_filter))
                def intraday_levels(label,arm,fl,cp,refs):
                    conditions.append(dict(route=label+'_C',arm_price=float(c.m.tickdown(p*arm)),reclaim_price=float(c.m.tickup(p*fl)),price_cap=float(c.m.tickdown(p*cp))))
                    if refs:
                        _,floor,ceiling=refs[0]
                        conditions.append(dict(route=label+'_B',reclaim_price=float(floor),price_cap=float(ceiling)))
                if code in old_rank and rank_mode in ('control','merge'):
                    intraday_levels('A55',.925,.94,.965,c.m.carry.get((t,j),[]))
                if code in intra and rank_mode!='control':
                    intraday_levels('A61',.9125,.9225,.9525,q.carry[rank_model].get((t,j),[]))
            rows.append(dict(code=code,prior_mark=p,already_held=code in held,
                             original_rank=old_rank.index(code)+1 if code in old_rank else None,
                             daily_rank=daily.index(code)+1 if code in daily else None,
                             intraday_rank=intra.index(code)+1 if code in intra else None,
                             original_price_observations=conditions))
        return dict(base,status='source_watchlist_captured',signal_date=signal,trade_date=trade,
                    prior_price_verified=True,slots=slots,prior_held_codes=sorted(held),
                    daily_model=str(model),daily_mode=str(mode),daily_open_cap=float(cap),
                    intraday_model=str(rank_model),intraday_mode=str(rank_mode),
                    a65_model=str(cfg[0]),a65_path=str(cfg[2]),minimum_episode_age=int(cfg[7]),
                    current_episode_age=int(env['ages'].get(t,0)),old_open_preselected=old_open,
                    original_rank=old_rank,daily_rank=daily,intraday_rank=intra,candidates=rows,
                    original_sizing_inputs=sizing,
                    # Open eligibility, minute liquidity, risk resizing and outer
                    # Guard B allocation still require original execution.
                    exact_entry_verified=False,quantity_verified=False)
    except (KeyError,TypeError,ValueError,AttributeError,IndexError,OverflowError):
        return dict(base,status='source_watchlist_unavailable')


def compiled_guard_contract(frame):
    """Inspect the ACTUAL compiled kernel and helpers, without invoking trades."""
    import dis
    import types
    g,f=frame.f_globals,frame.f_locals
    def describe(code):
        # Nested code objects can contain ranking/filter lambdas.
        def nested(c):
            return [c]+[v for x in c.co_consts if isinstance(x,types.CodeType) for v in nested(x)]
        all_codes=nested(code)
        return dict(global_names=sorted({n for c in all_codes for n in c.co_names}),
                    local_names=sorted({n for c in all_codes for n in c.co_varnames}),
                    referenced_fields=sorted({x for c in all_codes for x in c.co_consts if isinstance(x,str) and x in ('prev','date','t','open','high','low','close','volume','minute','price','rank','shares')}),
                    comparisons=sorted({str(i.argval) for c in all_codes for i in dis.get_instructions(c) if i.opname=='COMPARE_OP'}))
    result=dict(schema=1,scope='actual_compiled_kernel_diagnostic',execution_ready=False,orders_published=False,rule_verified=False)
    functions={}
    for name in ('A32_PICK','A51_PICK','A68_LIMIT','EV_CORR_ALLOW'):
        fn=g.get(name)
        if isinstance(getattr(fn,'__code__',None),types.CodeType):
            functions[name]=describe(fn.__code__)
    result['functions']=functions
    result['kernel_has_reversal_calls']={name:name in frame.f_code.co_names for name in ('A32_PICK','A51_PICK','A32_DATA')}
    result['status']='compiled_helpers_captured' if functions else 'compiled_helpers_missing'
    # R1 archived prefix capture: only prior mark/rank/age and actual held
    # indices. No authorization from the inert session's final state.
    try:
        import math
        sig,t=int(f['sig']),int(f['t'])
        if not 0<=sig<len(g['m'].D) or str(g['m'].D[sig].date())>=str(g['D'][t].date()):raise ValueError('signal boundary')
        order=g.get('A64_ORDER')
        if order not in ('rank','weight'):order=str(order)[:40]
        held=[]
        for j in np.flatnonzero(f['qty']>1e-13):
            prior=float(g['P'][sig,j]);nav=float(f['prev_nav']);weight=float(f['qty'][j])*prior/nav
            rank=int(f['rank'][j]);age=int(f['held'][j])
            if not all(math.isfinite(v) for v in (prior,nav,weight)) or prior<=0 or nav<=0:raise ValueError('invalid prior mark')
            held.append(dict(code=str(g['K'][j]),rank=rank,held_sessions=age,prior_weight=weight,
                             source_exit_pending=bool(j in f['to_sell'] or j in f['pending_sell']),
                             finite_candidate_score=bool(np.isfinite(f['cand'][j]))))
        result['topup_prefix']=dict(status='observations_captured',signal_date=str(g['m'].D[sig].date()),trade_date=str(g['D'][t].date()),
            a64_order=order,held=held,fc09_enabled=bool(g['FC09_TOPUP']),
            a64_scope=str(g['A64_SCOPE']),a64_rank=int(g['A64_RANK']),a64_small=float(g['A64_SMALL']),
            a64_corr=bool(g['A64_CORR']),a67_enabled=bool(g['A67_TOPUP']>0),minimum_topup_nav=float(g['MIN_TOPUP_NAV']),
            exact_preorder_capture=False,execution_ready=False,orders_published=False)
    except (KeyError,TypeError,ValueError,IndexError,AttributeError,ZeroDivisionError,OverflowError):
        result['topup_prefix']=dict(status='capture_unavailable',execution_ready=False,orders_published=False)
    return result


def run_original(bundle, trade_date):
    path_read = Path.read_text

    def staged_read(path, *args, **kwargs):
        source = path_read(path, *args, **kwargs)
        if str(path).endswith(FORWARD):
            assert source.count(SIGNAL_MARK) == 1
            return source.replace(SIGNAL_MARK, CONTINUATION + SIGNAL_MARK)
        if path.name == 'c30_market_root.py':
            marker = "    for i,c in enumerate(contexts[1:],start=len(f['F5'])):"
            assert source.count(marker) == 1
            return source.replace(marker, "    contexts.append(contexts[-1])\n" + marker)
        return source

    if not Path('/mnt/data/R1748_FC08_work').exists():
        raise RuntimeError('The private /mnt/data archive is not mounted')
    os.chdir(bundle / 'lock/workspace')
    os.environ.update(C30_REV_COMPLETE='1', C30_REV_VALIDATION='1', C30_RISK18='1',
                      C30_RISK19='1', C30_RISK20='1', C30_REV_WARNING_TAIEX='1',
                      C30_REV_GATE='.06,.10', C30_PLAN_DATE=trade_date)
    driver = bundle / 'c30_research/c30_improve_replay.py'
    sys.argv = [str(driver), LABEL, VARIANT]
    sys.path.insert(0, str(driver.parent))
    captured = {}
    positions = {}

    def trace_close(frame, event, _):
        if event != 'line':
            return trace_close
        namespace = frame.f_globals
        traces = namespace['A32_TRACE']
        if not traces:
            return trace_close
        date, *_ = traces[-1]
        if ANCHOR < date < trade_date and date not in positions:
            state = frame.f_locals
            # The engine has recorded NAV, fills and holdings at this line.
            prices = state['px']
            positions[date] = [
                dict(code=str(namespace['K'][j]), sleeve=sleeve, q=float(quantities[j]),
                     entry=float(bases[j]), p=float(prices[j]), start=date, last=date)
                for sleeve, quantities, bases in (
                    ('core', state['qty'], state['basis']), ('reversal', state['side'], state['side_entry']))
                for j in np.flatnonzero(quantities > 1e-13)
            ]
        return trace_close

    def trace_calls(frame, event, _):
        if event == 'call' and frame.f_code.co_name == 'simulate' and 'ROOT_REFILL_EVENTS' in frame.f_globals:
            return trace_close
        return None

    def capture(frame, event, result):
        if (event == 'return' and frame.f_code.co_name == 'simulate'
                and 'ROOT_REFILL_EVENTS' in frame.f_globals and isinstance(result, dict)):
            captured.update(result)
            captured['next_buy_intents'] = frame.f_locals['entrants'].copy()
            captured['pending_limit_buys'] = [int(j) for j in frame.f_locals['pending_buy']]
            captured['next_open_rebalance'] = bool(frame.f_locals['rebalance'])
            captured['side_ranked'] = frame.f_globals['A32_DATA'].get(frame.f_locals['t'])
            # Read-only capture from the price-less pending session. The
            # raw rank object is inspected separately; no entry is inferred.
            gg, ff = frame.f_globals, frame.f_locals
            captured['guard_rank_symbols'] = [str(x) for x in gg['K']]
            captured['guard_pending_target'] = float(ff['target'])
            flag = gg.get('FC09_TOPUP')
            captured['guard_topup_enabled'] = bool(flag) if isinstance(flag, (bool, np.bool_)) or (isinstance(flag, (int, np.integer)) and flag in (0, 1)) else None
            captured['guard_topup_held_indices'] = [int(j) for j in np.flatnonzero(ff['qty'] > 1e-13)]
            # Compare the rank object's prev vector to verified earlier rows.
            # Export aggregate evidence only; never expose vendor arrays.
            try:
                rt, rs = int(ff['t']), int(ff['sig'])
                prev = captured['side_ranked']
                if isinstance(prev, dict) and 'prev' in prev and 0<=rs<len(gg['m'].D) and str(gg['m'].D[rs].date())<str(gg['D'][rt].date()):
                    vector = np.asarray(prev['prev'], dtype=float)
                    comparison = {}
                    for label, row in [('signal_mark', gg['P'][rs]), ('signal_close', gg['C'][rt-1]), ('previous_mark', gg['P'][int(ff['a'])+rt-1] if 'a' in ff else gg['P'][rs])]:
                        row = np.asarray(row, dtype=float)
                        if row.shape != vector.shape or vector.ndim != 1:
                            continue
                        valid = np.isfinite(row) & np.isfinite(vector)
                        comparison[label] = dict(compared=int(valid.sum()),
                            total=int(vector.size), identical_finite_mask=bool(np.array_equal(np.isfinite(row), np.isfinite(vector))),
                            max_abs_error=float(np.max(np.abs(row[valid]-vector[valid]))) if valid.any() else None,
                            all_close=bool(valid.all() and np.allclose(row,vector,rtol=1e-10,atol=1e-8)))
                    captured['guard_rank_prev_comparison'] = dict(
                        signal_index=rs, pending_index=rt, signal_date=str(gg['m'].D[rs].date()),
                        pending_date=str(gg['D'][rt].date()), comparisons=comparison)
                    # A59 rank, checked against the archived 2,645-session prefix.
                    # The actual wrapper may use a different rank context: compare
                    # to its underlying ranked[t] before reporting any candidate.
                    p0=np.asarray(gg['P'][rs],float);base=np.asarray(gg['BASE'][rs],bool)
                    if rs>=65 and p0.shape==vector.shape and np.allclose(p0,vector,rtol=1e-10,atol=1e-8):
                        with np.errstate(divide='ignore',invalid='ignore'):
                            loss=1-p0/gg['P'][rs-5];strong=gg['P'][rs-5]/gg['P'][rs-65]-1
                        ii=np.flatnonzero(base&np.isfinite(p0)&(p0>0)&np.isfinite(strong)&(loss>=.03))
                        derived=[int(j) for j in ii[np.argsort(-strong[ii],kind='stable')][:4]]
                        actual=[];visited=set();stack=[gg.get('A32_PICK'),gg.get('A51_PICK')]
                        while stack and len(visited)<16:
                            fn=stack.pop()
                            if not callable(fn) or id(fn) in visited:continue
                            visited.add(id(fn));env=getattr(fn,'__globals__',{})
                            ranks=env.get('ranked')
                            if isinstance(ranks,dict) and rt in ranks:
                                row=np.asarray(ranks[rt]);
                                if row.ndim==1 and np.issubdtype(row.dtype,np.integer):actual.append([int(j) for j in row])
                            stack.extend(env.get(k) for k in ('orig_intra','orig_open','pick','preopen') if callable(env.get(k)))
                            for cell in getattr(fn,'__closure__',None) or ():
                                try:
                                    v=cell.cell_contents
                                    if callable(v):stack.append(v)
                                except ValueError:pass
                        matched=bool(actual) and all(x==derived for x in actual)
                        captured['guard_a59_prefix_rank']=dict(signal_date=str(gg['m'].D[rs].date()),trade_date=str(gg['D'][rt].date()),
                            status='runtime_rank_matches_prior_prefix' if matched else 'runtime_rank_not_verified',
                            candidate_codes=[str(gg['K'][j]) for j in derived] if matched else [],
                            derived_count=len(derived),runtime_rank_contexts=len(actual),runtime_rank_exact_match=matched,
                            execution_ready=False,orders_published=False)
            except (KeyError, TypeError, ValueError, IndexError, AttributeError):
                captured['guard_rank_prev_comparison'] = None
            captured['pending_sell_count'] = len(frame.f_locals['pending_sell'])
            captured['open_budget'] = float(frame.f_locals['a60_budget'])
            captured['entry_stockcap'] = float(frame.f_locals['EV_STOCKCAP_NOW'])
            captured['opening_conditions'] = {
                'riskBlocksReversal': bool(frame.f_locals['z79_on'] and frame.f_globals['Z79_SIDE'] != 'off'),
                'openingRoute': bool(frame.f_globals['A51_OPEN']),
                'excludedEpisode': bool(frame.f_globals['A32_EID'][frame.f_locals['t']] == frame.f_globals['A51_EXCLUDE']),
                'reversalLimit': float(frame.f_globals['A44_LIMIT']),
            }
            captured['side_trace'] = frame.f_globals['A32_TRACE'].copy()
            captured['guard_original_watchlist']=original_reversal_watchlist(frame)
            try:
                captured['guard_compiled_contract']=compiled_guard_contract(frame)
            except (KeyError,TypeError,ValueError,AttributeError,RuntimeError):
                captured['guard_compiled_contract']=dict(status='capture_blocked',rule_verified=False,execution_ready=False,orders_published=False)
            # Guard B-specific read-only source evidence; do not change C30/C31
            # execution, existing reversal_watch or the frozen simulator.
            try:
                gg,ff=frame.f_globals,frame.f_locals
                tt=int(ff['t'])
                captured['guard_reversal_source'] = dict(
                    episode_id=int(gg['A32_EID'][tt]), ranked_day_present=tt in gg['A32_DATA'],
                    enabled=bool(gg['A32_ON']), excluded_episode=bool(gg['A32_EID'][tt]==gg['A51_EXCLUDE']),
                    opening_route=bool(gg['A51_OPEN']), repeat_allowed=bool(gg['A32_REPEAT']),
                    risk_blocked=bool(ff['z79_on'] and gg['Z79_SIDE']!='off'),
                    target=float(ff['target']), target_limit=float(gg['A44_LIMIT']),
                    core_entrants=len(ff['entrants']), pending_core_buys=len(ff['pending_buy']),
                    side_pending=bool(ff['side_pending']), side_used=bool(ff['side_used']),
                    side_exited=bool(ff['side_exited']), side_first=int(ff['side_first']),
                    session_index=tt, occupied_slots=int(np.count_nonzero((ff['qty']+ff['side'])>1e-13)),
                    cash=float(ff['cash']), previous_nav=float(ff['prev_nav']),
                    side_budget=float(ff['a60_budget']), standing_blocked=bool(gg['Z87_BLOCK'][tt]))
            except (KeyError,TypeError,ValueError,AttributeError):
                captured['guard_reversal_source']=None
            # Read-only export from the actual frozen kernel; the pending
            # session has no executable OHLC. A hypothetical reference fill
            # is never added to orders, positions, or the account.
            g, f = frame.f_globals, frame.f_locals
            t, sig = int(f['t']), int(f['sig'])
            cfg = f['cfg']
            # Read only the signal-close ranking and actual candidate queue.
            ranking = f.get('rank')
            scores = f.get('cand')
            captured['entry_priority'] = {}
            for index, j in enumerate(f['entrants'], 1):
                captured['entry_priority'][str(g['K'][j])] = dict(
                    execution_priority=index,
                    signal_rank=int(ranking[j]) if ranking is not None else None,
                    signal_score=numeric(scores[j]) if scores is not None else None)
            protection = {}
            standing = {}
            date = str(g['D'][t].date())
            for d, code, sleeve, new, prior, level, *_ in g['Z88_PLAN']:
                if d == date and not new:
                    standing[(str(code), 'reversal' if sleeve == 'side' else sleeve)] = numeric(level)
            for row in result['plans']:
                _, signal, execution, code, category, method, prior, level, stop, take, *_ = row
                if execution != date:
                    continue
                code = str(code)
                j = next(k for k, c in enumerate(g['K']) if str(c) == code)
                info = dict(standing_stop=standing.get((code, 'core')),
                            take_mode='fixed_atr' if cfg.get('protect') and cfg.get('tp_atr', 0) > 0 else 'strategy_exit',
                            atr_stop_enabled=bool(cfg.get('protect')))
                if category != 'NEW_ENTRY' and cfg.get('protect') and f['basis'][j] > 0:
                    info['atr_stop_active'] = bool(not g['STOP_MODE'] or g['stop_gate'](
                        sig, j, int(f['held'][j]), float(g['P'][sig,j])/float(f['basis'][j])-1))
                if category == 'NEW_ENTRY' or method.startswith('BUY_'):
                    # For market/close entries, prior close is only a scenario,
                    # never an asserted execution price.
                    ref = float(level) if numeric(level) is not None and level > 0 else float(g['P'][sig,j])
                    ap = max(.005, min(.25, float(g['atr'][sig,j])))
                    info.update(reference_fill=ref,
                                reference_kind='planned_level' if numeric(level) is not None and level > 0 else 'prior_close_scenario',
                                atr_ratio=ap, atr_multiple=float(cfg.get('stop_atr', 2.8)),
                                standing_stop_reference=numeric(g['Z88_LEVEL'](
                                    'core', float(g['P'][sig,j]), ref, float(g['atr'][sig,j]),
                                    float(g['EMA20'][sig,j]), float(g['RS5'][sig,j]),
                                    float(f['z87_peak'][j]), 0., bool(g['Z85_RISK'][t]), True, t, j)))
                    if method == 'BUY_STOP_BREAKOUT':
                        # Plan logger uses fixed break_atr; execution uses BUY_LEVEL.
                        # Export both to expose any disagreement without altering frozen rows.
                        info['execution_trigger'] = numeric(g['tick_up'](
                            float(g['P'][sig,j])*(1+float(g['BUY_LEVEL'][sig,j])*ap)))
                    if cfg.get('protect'):
                        active = not g['STOP_MODE'] or bool(g['stop_gate'](
                            sig, j, 0, float(g['P'][sig,j])/(ref*(1+g['BUY_COST']))-1))
                        info.update(atr_stop_reference=numeric(g['tick_down'](
                            ref*(1-cfg.get('stop_atr', 2.8)*ap))),
                                    atr_stop_active_at_reference=bool(active),
                                    atr_gate_mode=int(g['STOP_MODE']),
                                    held_days_at_reference=0)
                protection[(code, 'core')] = info
            for (code, sleeve), level in standing.items():
                if sleeve == 'reversal':
                    protection[(code, sleeve)] = dict(standing_stop=level, take_mode='strategy_exit')
            captured['protection'] = protection


    previous_profile, previous_trace = sys.getprofile(), sys.gettrace()
    Path.read_text = staged_read
    sys.setprofile(capture)
    sys.settrace(trace_calls)
    try:
        state = runpy.run_path(str(driver), run_name='__main__')
        state['kernel'] = captured
        state['positions'] = positions
        return state
    finally:
        sys.settrace(previous_trace)
        sys.setprofile(previous_profile)
        Path.read_text = path_read


def numeric(value):
    return float(value) if pd.notna(value) and np.isfinite(value) else None

def main():
    cli = argparse.ArgumentParser()
    cli.add_argument('bundle', type=Path)
    cli.add_argument('stage', type=Path)
    cli.add_argument('output', type=Path)
    args = cli.parse_args()
    bundle, output = args.bundle.resolve(), args.output.resolve()
    staged = json.loads(args.stage.read_text())
    trade_date = staged['trade_date']
    retained = run_original(bundle, trade_date)
    trace = retained['t']
    ref = pd.read_csv(bundle / 'anchor/daily.csv.gz')
    if trace.date.iloc[-1] != trade_date or trace.date.iloc[-2] != staged['signal_date']:
        raise ValueError('C30 replay calendar does not end on the verified and inert dates')
    pd.testing.assert_frame_equal(trace[trace.date <= ANCHOR].reset_index(drop=True), ref,
                                  check_exact=False, atol=1e-10, rtol=0)
    missing = pd.read_csv(retained['OUT'] / 'missing.csv')
    missing = missing[(missing.date > ANCHOR) & (missing.date < trade_date)]
    sc = retained['sc']
    stop_gaps = [dict(date=date, code=code, reason='standing_stop') for date, code, _, status, *_ in sc['Z87_LOG']
                 if ANCHOR < date < trade_date and status == 'missing']
    if len(missing) or stop_gaps:
        output.write_text(json.dumps({'readiness': 'blocked',
                                      'missing_minutes': missing.to_dict('records') + stop_gaps}))
        return
    kernel = retained['kernel']
    if not kernel or kernel['side_trace'][-1][0] != trade_date:
        raise ValueError('The RISK23 execution trace did not reach the intended next session')
    i = sc['N'] - 1
    if np.any(sc['VALID'][i]) or np.any(sc['EXEC'][sc['z']]):
        raise ValueError('C30 plan must never admit execution on its pending session')
    rows = []
    for row in retained['kernel']['plans']:
        _, signal, execution, code, category, method, prior, level, stop, take, fallback, reason, *ohlc = row
        if execution == trade_date:
            if signal != staged['signal_date'] or not all(np.isnan(x) for x in ohlc):
                raise ValueError('C30 plan boundary used unexpected execution prices')
            rows.append(dict(code=str(code), sleeve='core', category=category, method=method,
                             prior=prior, level=level, stop=stop, take=take, fallback=fallback, reason=reason,
                             protection=kernel['protection'].get((str(code), 'core'), {})))
    for date, code, action, reason, minute, price in sc['A38_LOG']:
        if date == trade_date:
            if action != 'DEFER' or minute != 0 or not np.isnan(price):
                raise ValueError('C30 open replay has a future reversal fill')
            rows.append(dict(code=str(code), sleeve='reversal', category='SELL_OR_HOLD',
                             method='SELL_OPEN', reason=reason, fallback='DEFER_LOCKED_EXIT',
                             protection=kernel['protection'].get((str(code), 'reversal'), {})))
    day = trace.iloc[-2]
    held = retained['hold']
    if not held.empty:
        held = held[held.date == staged['signal_date']]
    last = retained['risk'].iloc[-1]
    target = float(trace.target.iloc[-1])
    if day.core_names + day.side_names > 8 or abs(day.cash + day.core_value + day.side_value - day.nav)>1e-9:
        raise ValueError('C30 verified closing cash and holdings do not reconcile')
    _, _, _, _, _, _, _, side_first, side_used, side_pending = kernel['side_trace'][-1]
    snapshots, orders = [], []
    index = pd.read_csv(bundle / 'c30_research' / 'c30_database_results' / 'benchmark.csv').set_index('date').TAIEX
    for o in pd.read_csv(retained['OUT'] / 'core_orders.csv.gz', dtype={'code': str}).itertuples():
        if ANCHOR < o.date < trade_date:
            orders.append(dict(date=o.date, signal=o.signal_date, code=o.code, side=o.action, sleeve='core',
                               type=o.type, level=numeric(o.level), price=numeric(o.price), quantity=numeric(o.shares),
                               notional=numeric(o.notional), realized=numeric(o.realized), reason=o.reason, filled=bool(o.filled)))
    prior = dict(zip(trace.date.iloc[1:], trace.date.iloc[:-1]))
    for date, minute, code, action, price, qty, value, target_weight in sc['A32_ORDERS']:
        if ANCHOR < date < trade_date:
            orders.append(dict(date=date, signal=prior[date], code=code, side=action, sleeve='reversal',
                               type='OPEN' if minute == 0 else 'INTRADAY', price=float(price), quantity=float(qty),
                               notional=float(value), reason='reversal', filled=True))
    orders.sort(key=lambda o: o['date'])
    visited = {}
    for row in trace.itertuples():
        if not ANCHOR < row.date < trade_date:
            continue
        holdings = retained['positions'].get(row.date)
        if holdings is None:
            raise ValueError('C30 session has no audited close trace')
        for holding in holdings:
            hkey = (holding['sleeve'], holding['code'])
            previous = visited.get(hkey)
            if previous:
                holding['start'] = previous['start']
                if not any(o['date'] == row.date and (o['sleeve'], o['code']) == hkey
                           and o['side'] == 'BUY' and o['filled'] for o in orders):
                    holding['last'] = previous['last']
        visited = {(h['sleeve'], h['code']): h for h in holdings}
        if abs(sum(h['q']*h['p'] for h in holdings) + row.cash - row.nav) > 1e-8:
            raise ValueError('C30 stock-level holdings do not reconcile')
        snapshots.append(dict(date=row.date, nav=float(row.nav), cash=float(row.cash), core=float(row.core_value),
                              side=float(row.side_value), coreCount=int(row.core_names), sideCount=int(row.side_names),
                              target=float(row.target), holdings=holdings, benchmark=float(index[row.date])))
    conditions = kernel['opening_conditions']
    reversal_watch = (sc['A32_EID'][i] >= 0 and not conditions['riskBlocksReversal'] and not conditions['excludedEpisode']
                      and target < conditions['reversalLimit'] and not kernel['next_buy_intents']
                      and not kernel['pending_limit_buys'] and not side_pending and not side_used and side_first < 0)
    result = dict(lock_id='A89_C30_RISK23_buffer250_partial_2019', anchor=ANCHOR, **staged,
                  readiness='verified_replay', no_execution_prices=True, anchor_days=len(ref),
                  target=target, risk={k: bool(last[k]) for k in ('risk', 'block', 'active')},
                  position_count=int(day.core_names + day.side_names), nav=float(day.nav), cash=float(day.cash),
                  reversal=dict(warning=bool(sc['A32_EID'][i] >= 0), used=bool(side_used),
                                pending=bool(side_pending), active_position=bool(side_first >= 0)),
                  execution=dict(rebalance=kernel['next_open_rebalance'], pending_limit_buys=len(kernel['pending_limit_buys'])),
                  protection_schema=2,
                  entry_limits_schema=1,
                  entry_limits=dict(new_position_fraction=1/8,stock_cap_fraction=float(kernel['entry_stockcap']),max_positions=8),
                  holding_protection=[dict(code=code, sleeve=sleeve, **info) for (code,sleeve),info in kernel['protection'].items() if info.get('standing_stop') is not None],
                  reversal_watch=bool(reversal_watch), engine_plan=rows, snapshots=snapshots, orders=orders,
                  holdings=held.to_dict('records'), recorded_at=pd.Timestamp.now(tz='UTC').isoformat())
    output.write_text(json.dumps(result, allow_nan=False, indent=2))


if __name__ == '__main__':
    main()
