"""Execute the original Ratio175 policy on the existing private daily feed.

The C30 runtime starts in 2021; C31's frozen shadow started in 2016.
Publish a separately labeled rebased continuation plan only after recent
state, date and minute coverage checks. Never label it exact frozen parity.
"""
import argparse
import gzip
import json
import os
import sys
from pathlib import Path
import numpy as np
import pandas as pd

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'research/c30-live'))
import stage_inputs
import replay_original
from continuation_plan import build

ANCHOR='2026-11-20'
REFERENCE=[["2026-09-21",1.0,7,0,1.0,8],["2026-09-22",1.019782725186,8,0,1.0,1],["2026-09-23",1.02735566864,8,0,1.0,0],["2026-09-24",1.050317584517,8,0,1.0,0],["2026-09-29",1.0349892641,8,0,1.0,0],["2026-09-30",1.033530911268,8,0,1.0,0],["2026-10-01",1.029616589327,8,0,1.0,0],["2026-10-02",1.043511500014,8,0,1.0,0],["2026-10-05",1.098272682178,8,0,1.0,0],["2026-10-06",1.082108905669,8,0,1.0,0],["2026-10-07",1.090426607461,8,0,1.0,0],["2026-10-08",1.089196466449,8,0,1.0,0],["2026-10-12",1.082366442015,8,0,1.0,0],["2026-10-13",1.058088819106,8,0,1.0,0],["2026-10-14",1.092793245279,8,0,1.0,1],["2026-10-15",1.025224760637,8,0,1.0,0],["2026-10-16",1.012546260251,7,0,.7,0],["2026-10-19",1.001400950482,5,0,1.0,2],["2026-10-20",.994427898704,5,0,.7,0],["2026-10-21",1.008734566286,3,0,.35,0],["2026-10-22",.990497864107,3,0,.7,0],["2026-10-27",.995663408668,1,0,.0315,0],["2026-10-28",.998686862921,1,0,.0315,0],["2026-10-29",.987868998546,1,0,.7,0],["2026-10-30",.983723043502,1,0,.063,0],["2026-11-02",.981111887312,1,0,.0315,0],["2026-11-03",.980519441913,0,0,.0315,0],["2026-11-04",.980519441913,0,0,.019845,0],["2026-11-05",.980519441913,0,0,.019845,0],["2026-11-06",.992491687709,0,4,.00297675,0],["2026-11-09",1.013871683783,0,5,.00297675,0],["2026-11-10",1.032356257023,0,1,.19845,0],["2026-11-11",1.059975565352,0,1,.19845,0],["2026-11-12",1.05900985527,0,1,.2205,0],["2026-11-13",1.087854621203,0,0,.19845,0],["2026-11-16",1.087854621203,0,0,.2205,0],["2026-11-17",1.087228831638,0,3,.0297675,0],["2026-11-18",1.086521826531,0,0,.0297675,0],["2026-11-19",1.086521826531,0,0,.0297675,0],["2026-11-20",1.086521826531,0,0,0.,0]]

def compare(trace):
    cols=['date','nav','core_names','side_names','target','planned_entrants']
    ref=pd.DataFrame(REFERENCE,columns=cols).set_index('date')
    actual=trace.set_index('date').reindex(ref.index)[cols[1:]].copy()
    if actual.isna().any().any() or actual.nav.iloc[0]<=0:
        raise ValueError('reference_calendar')
    actual.nav=actual.nav/actual.nav.iloc[0]
    return dict(reference_days=len(ref),
                max_normalized_nav_error=float(np.max(abs(actual.nav-ref.nav))),
                position_mismatch_days=int(((actual.core_names!=ref.core_names)|(actual.side_names!=ref.side_names)).sum()),
                target_mismatch_days=int((abs(actual.target-ref.target)>1e-10).sum()),
                entrant_mismatch_days=int((actual.planned_entrants!=ref.planned_entrants).sum()))

def substitute_proxy(bundle, report, archived):
    # The 2019 label is only the existing runtime column key; its values
    # are replaced by the original C31 proxy. No C30 candidate is imported.
    file=bundle/'c30_research/rs_broad/root_stage2.csv'
    bench=pd.read_csv(file)
    values={r['date']:r['market'] for r in archived['daily']}
    values.update({r['date']:r['market_index'] for r in report['breadth']})
    values[report['trade_date']]=values[report['signal_date']]
    idx=bench.date.map(values)
    if idx.isna().any() or not np.isfinite(idx).all() or (idx<=0).any():
        raise ValueError('C31 proxy history missing for runtime calendar')
    bench[stage_inputs.LABEL]=idx/idx.iloc[0]
    bench.to_csv(file,index=False)

def inspect_topup_branch(bundle):
    """Inspect the locked simulator in its private runtime, not market records."""
    import ast
    import hashlib
    expected='741862f102438f8f10fcf40cf2f9b47edb8fece004e0175ae3f1be7e94bd4ad5'
    base=dict(schema=1,source_sha256=expected,rule_verified=False,
              execution_ready=False,orders_published=False)
    sources=[p for p in bundle.rglob('C26_SIMULATOR_FROZEN.py')
             if hashlib.sha256(p.read_bytes()).hexdigest()==expected]
    if not sources:
        return dict(base,status='locked_source_not_found')
    tree=ast.parse(sources[0].read_bytes())
    fn=next((n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=='simulate'),None)
    if fn is None:
        return dict(base,status='simulate_not_found')
    parents={child:node for node in ast.walk(fn) for child in ast.iter_child_nodes(node)}
    def summary(expr):
        return dict(names=sorted({n.id for n in ast.walk(expr) if isinstance(n,ast.Name)}),
                    operators=sorted({type(n).__name__ for n in ast.walk(expr)
                                      if isinstance(n,(ast.operator,ast.cmpop,ast.boolop,ast.unaryop))}))
    hits=[]
    for node in ast.walk(fn):
        if not isinstance(node,ast.Constant) or node.value!='topup':
            continue
        cur=node
        chain=[]
        while cur in parents:
            cur=parents[cur]
            if isinstance(cur,(ast.If,ast.IfExp,ast.For,ast.While)):
                chain.append(cur)
        conditions=[dict(line=n.lineno,**summary(n.test if isinstance(n,(ast.If,ast.IfExp,ast.While)) else n.iter)) for n in chain]
        # Include only structural dependencies, not private source text,
        # licensed arrays, prices or any hypothetical fill.
        scope=next((n for n in chain if isinstance(n,ast.If)),None)
        assignments=[]
        if scope is not None:
            for n in ast.walk(scope):
                if isinstance(n,(ast.Assign,ast.AugAssign,ast.AnnAssign)) and n.value is not None:
                    targets=n.targets if isinstance(n,ast.Assign) else [n.target]
                    assignments.append(dict(line=n.lineno,targets=sorted({x.id for t in targets for x in ast.walk(t) if isinstance(x,ast.Name)}),**summary(n.value)))
        outer=next((n for n in chain if isinstance(n,ast.If) and
                    {'FC09_TOPUP','rebalance'}<=set(summary(n.test)['names'])),None)
        full=[]
        if outer is not None:
            for n in sorted(ast.walk(outer),key=lambda x:getattr(x,'lineno',0)):
                if isinstance(n,(ast.Assign,ast.AugAssign,ast.AnnAssign)) and n.value is not None:
                    targets=n.targets if isinstance(n,ast.Assign) else [n.target]
                    names=sorted({x.id for t in targets for x in ast.walk(t) if isinstance(x,ast.Name)})
                    full.append(dict(line=n.lineno,targets=names,assignment_kind=type(n).__name__,
                                     update_operator=type(n.op).__name__ if isinstance(n,ast.AugAssign) else None,
                                     calls=sorted({x.func.id for x in ast.walk(n.value) if isinstance(x,ast.Call) and isinstance(x.func,ast.Name)}),
                                     **summary(n.value)))
        # Explicitly detect dependencies that prevent a pre-open fixed-size
        # order from being an exact copy of the original opening procedure.
        deps={name for item in full for name in item['names']}
        order_dependent=any('room' in x['targets'] and 'spent' in x['names'] and x['assignment_kind']=='AugAssign' for x in full)
        cap_expr=next((n.value for n in ast.walk(outer) if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='cap' for t in n.targets)),None) if outer is not None else None
        spent_expr=next((n.value for n in ast.walk(outer) if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='spent' for t in n.targets)),None) if outer is not None else None
        spent_is_min=bool(isinstance(spent_expr,ast.Call) and isinstance(spent_expr.func,ast.Name) and spent_expr.func.id=='min' and
                          len(spent_expr.args)==3 and all(isinstance(x,ast.Name) for x in spent_expr.args) and
                          {x.id for x in spent_expr.args}=={'cap','cash','room'} and not spent_expr.keywords)
        cap_names=set(summary(cap_expr)['names']) if cap_expr is not None else set()
        hits.append(dict(line=node.lineno,conditions=conditions,assignments=assignments[:60],
                         complete_topup_branch_assignments=full[:80],
                         dependency_checks=dict(open_price_or_nav=bool(deps&{'O','price_open','navopen'}),
                                                sequential_room_update=order_dependent,
                                                spent_is_min_of_cap_cash_room=spent_is_min,
                                                cap_uses_open_nav_and_inventory={'navopen','qty','O','EV_STOCKCAP_NOW'}<=cap_names,
                                                preopen_fixed_quantity_equivalence_proven=False)))
    return dict(base,status='branch_structure_captured' if hits else 'topup_marker_not_found',
                source_sha_verified=True,markers=hits[:12])

def inspect_reversal_rank_contract(bundle):
    """Read the SHA-locked source's rank consumers, not raw vendor records."""
    import ast
    import hashlib
    expected='741862f102438f8f10fcf40cf2f9b47edb8fece004e0175ae3f1be7e94bd4ad5'
    out=dict(schema=1,source_sha256=expected,execution_ready=False,orders_published=False,rule_verified=False)
    paths=[p for p in bundle.rglob('C26_SIMULATOR_FROZEN.py') if hashlib.sha256(p.read_bytes()).hexdigest()==expected]
    if not paths:
        return dict(out,status='locked_source_not_found')
    tree=ast.parse(paths[0].read_bytes())
    def names(n):
        return sorted({x.id for x in ast.walk(n) if isinstance(x,ast.Name)})
    def keys(n):
        return sorted({x.slice.value for x in ast.walk(n) if isinstance(x,ast.Subscript) and isinstance(x.slice,ast.Constant) and isinstance(x.slice.value,str) and len(x.slice.value)<=40})
    def calls(n):
        return sorted({x.func.id if isinstance(x.func,ast.Name) else x.func.attr for x in ast.walk(n) if isinstance(x,ast.Call) and isinstance(x.func,(ast.Name,ast.Attribute))})
    # Record assignments reading A32_DATA and subsequent consumers of the
    # assigned local names, preserving line numbers and structural evidence.
    scopes=[]
    for fn in [n for n in ast.walk(tree) if isinstance(n,ast.FunctionDef)]:
        roots=[n for n in ast.walk(fn) if isinstance(n,(ast.Assign,ast.AnnAssign)) and n.value is not None and 'A32_DATA' in names(n.value)]
        if not roots:
            continue
        aliases=set()
        for n in roots:
            for target in (n.targets if isinstance(n,ast.Assign) else [n.target]):
                aliases.update(names(target))
        relevant=[]
        for n in sorted(ast.walk(fn),key=lambda n:getattr(n,'lineno',0)):
            expr=n.value if isinstance(n,(ast.Assign,ast.AnnAssign,ast.AugAssign)) else n.test if isinstance(n,(ast.If,ast.While)) else n.iter if isinstance(n,ast.For) else None
            if expr is None:
                continue
            v=set(names(expr))
            if not v&({'A32_DATA'}|aliases):
                continue
            targets=names(n.targets[0]) if isinstance(n,ast.Assign) and n.targets else names(n.target) if isinstance(n,(ast.AnnAssign,ast.AugAssign,ast.For)) else []
            relevant.append(dict(line=n.lineno,kind=type(n).__name__,targets=targets,names=sorted(v),keys=keys(expr),calls=calls(expr),operators=sorted({type(x).__name__ for x in ast.walk(expr) if isinstance(x,(ast.operator,ast.cmpop,ast.boolop,ast.unaryop))})))
            if isinstance(n,(ast.Assign,ast.AnnAssign)) and v&aliases and len(aliases)<30:
                aliases.update(targets)
        scopes.append(dict(function=fn.name,rank_aliases=sorted(aliases),consumers=relevant[:80]))
    topup_loops=[]
    fn=next((n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=='simulate'),None)
    if fn:
        for n in ast.walk(fn):
            if isinstance(n,ast.If) and {'FC09_TOPUP','rebalance'}<=set(names(n.test)):
                for loop in ast.walk(n):
                    if isinstance(loop,ast.For):
                        topup_loops.append(dict(line=loop.lineno,iterator_names=names(loop.iter),iterator_calls=calls(loop.iter),keyword_names=[k.arg for c in ast.walk(loop.iter) if isinstance(c,ast.Call) for k in c.keywords],reverse_constants=[k.value.value for c in ast.walk(loop.iter) if isinstance(c,ast.Call) for k in c.keywords if k.arg=='reverse' and isinstance(k.value,ast.Constant) and type(k.value.value) is bool]))
    return dict(out,status='rank_consumers_captured' if scopes else 'rank_consumers_not_found',source_sha_verified=True,scopes=scopes[:12],topup_loops=topup_loops[:12])


def main():
    cli=argparse.ArgumentParser()
    cli.add_argument('bundle',type=Path)
    cli.add_argument('report',type=Path)
    cli.add_argument('raw',type=Path)
    cli.add_argument('coverage',type=Path)
    cli.add_argument('contexts',type=Path)
    cli.add_argument('--minute-gaps',type=Path)
    a=cli.parse_args()
    bundle,reportfile=a.bundle.resolve(),a.report.resolve()
    report=json.loads(reportfile.read_text())
    if report['status']!='requires_full_replay':
        return
    evidence=dict(mode='ratio175_2021_runtime_diagnostic',verified=False,
                  signal_date=report['signal_date'],trade_date=report['trade_date'],
                  status='running',orders_published=False)
    phase='restore'
    try:
        archived=json.loads(gzip.decompress((ROOT/'public/r1494a/c31/history.bin').read_bytes()))
        phase='stage_shared_finmind'
        staged=stage_inputs.stage(bundle,a.raw.resolve(),a.coverage.resolve(),a.contexts.resolve(),through=report['signal_date'])
        if staged['trade_date']!=report['trade_date']:
            raise ValueError('trade date mismatch')
        evidence.update(source_verified=True,source_days=len(staged['replayed_dates']),
                        source_last=staged['signal_date'])
        phase='install_c31_proxy'
        substitute_proxy(bundle,report,archived)
        phase='run_ratio175'
        replay_original.VARIANT='rev_decay_ratio175'
        replay_original.RUN_NAME='linear__baseline__weighted_atr__target_both__pair__rev_decay_ratio175'
        result=replay_original.run_original(bundle,report['trade_date'])
        trace=result['t']
        phase='verify_boundary'
        if trace.date.iloc[-1]!=report['trade_date'] or trace.date.iloc[-2]!=report['signal_date']:
            raise ValueError('unexpected replay end')
        sc=result['sc']
        if np.any(sc['VALID'][-1]) or np.any(sc['EXEC'][sc['z']]):
            raise ValueError('pending session had execution data')
        phase='compare_frozen_shadow'
        evidence.update(compare(trace))
        day=trace.iloc[-2]
        if abs(float(day.cash+day.core_value+day.side_value-day.nav))>1e-8:
            raise ValueError('shadow cash does not reconcile')
        kernel=result['kernel']
        if not kernel or kernel['side_trace'][-1][0]!=report['trade_date']:
            raise ValueError('missing frozen kernel capture')
        missing=pd.read_csv(result['OUT']/'missing.csv')
        missing=missing[(missing.date>ANCHOR)&(missing.date<report['trade_date'])]
        stop_gaps=[dict(date=date,code=str(code),reason='standing_stop') for date,code,_,status,*_ in sc['Z87_LOG']
                   if ANCHOR<date<report['trade_date'] and status=='missing']
        tasks=missing[['date','code']].to_dict('records')+stop_gaps
        if a.minute_gaps:
            a.minute_gaps.write_text(json.dumps({'missing_minutes':tasks}))
        evidence.update(status='replayed_unverified_2016_checkpoint',
                        replay_last=report['signal_date'],pending_session=report['trade_date'],
                        core_count=int(day.core_names),reversal_count=int(day.side_names),
                        pending_intents=sum(row[2]==report['trade_date'] for row in kernel['plans']),
                        missing_minute_count=len(tasks))
        report['shadow_replay']=evidence
        phase='build_checkpoint_plan'
        plan=build(report,trace,kernel,kernel['protection'],result['positions'])
        # Export only post-anchor model orders; never pending-session prices.
        from replay_original import numeric
        orders=[]
        core_order_rows=pd.read_csv(result['OUT']/'core_orders.csv.gz',dtype={'code':str})
        # Pending-session order intents are diagnostic only; do not alter
        # existing frozen historical orders or assert future fills.
        from continuation_plan import pending_core_order_evidence
        try:
            pending_evidence=pending_core_order_evidence(core_order_rows.to_dict('records'),report['signal_date'],report['trade_date'])
        except (KeyError,TypeError,ValueError):
            pending_evidence=dict(schema=1,status='capture_blocked',reason='pending_order_schema',orders=[],topup_intent_count=None,rule_verified=False,execution_ready=False,orders_published=False)
        plan['guard_topup_source']['pending_order_evidence']=pending_evidence
        try:
            plan['guard_topup_source']['locked_branch_evidence']=inspect_topup_branch(bundle)
        except (OSError,ValueError,TypeError,SyntaxError):
            plan['guard_topup_source']['locked_branch_evidence']=dict(schema=1,status='capture_blocked',rule_verified=False,execution_ready=False,orders_published=False)
        for o in core_order_rows.itertuples():
            if ANCHOR<o.date<report['trade_date']:
                orders.append(dict(date=o.date,signal=o.signal_date,code=o.code,sleeve='core',
                                   side=o.action,type=o.type,level=numeric(o.level),price=numeric(o.price),quantity=numeric(o.shares),filled=bool(o.filled),
                                   reason=o.reason))
        previous=dict(zip(trace.date.iloc[1:],trace.date.iloc[:-1]))
        for date,minute,code,action,price,qty,value,target_weight in sc['A32_ORDERS']:
            if ANCHOR<date<report['trade_date']:
                orders.append(dict(date=date,signal=previous[date],code=str(code),sleeve='reversal',
                                   side=action,type='OPEN' if minute==0 else 'INTRADAY',minute=int(minute),
                                   price=float(price),quantity=float(qty),filled=True,reason='reversal'))
        plan['shadow_orders']=sorted(orders,key=lambda o:o['date'])
        from guard_reversal_source import reversal_source
        plan['guard_reversal_source']=reversal_source(kernel.get('guard_reversal_source'))
        original_watchlist=kernel.get('guard_original_watchlist')
        if isinstance(original_watchlist,dict):
            plan['guard_reversal_source']['original_runtime_watchlist']=original_watchlist
        compiled=kernel.get('guard_compiled_contract')
        if isinstance(compiled,dict):
            plan['guard_reversal_source']['compiled_runtime_contract']=compiled
            plan['guard_topup_source']['compiled_prefix_observations']=compiled.get('topup_prefix')

        from pending_signal_evidence import pending_rank_evidence, pending_topup_evidence
        # This export does not change the original screen or plan eligibility.
        # Do not fail a previously functioning C31 publication on diagnostic error.
        try:
            plan['guard_reversal_source']['pending_rank_evidence']=pending_rank_evidence(kernel,report['signal_date'],report['trade_date'])
            plan['guard_topup_source']['pending_flag_evidence']=pending_topup_evidence(kernel,report['signal_date'],report['trade_date'])
            plan['guard_reversal_source']['locked_rank_contract']=inspect_reversal_rank_contract(bundle)
        except (TypeError, ValueError, KeyError, AttributeError, IndexError):
            for key, field in [('guard_reversal_source','pending_rank_evidence'),('guard_topup_source','pending_flag_evidence')]:
                plan[key][field]=dict(schema=1,status='capture_blocked',rule_verified=False,execution_ready=False,orders_published=False)
        from continuation_plan import attach_holding_costs
        attach_holding_costs(plan,result['positions'],plan['shadow_orders'],report['signal_date'])
        # Separate Guard B source contract; a failed contract must not change C31 readiness.
        from guard_source_state import build_guard_source
        try:
            plan['guard_b_source_state']=build_guard_source(trace,result['positions'],plan,ANCHOR,report['signal_date'],report['trade_date'])
        except Exception as exc:
            plan['guard_b_source_state']=dict(schema=1,status='blocked',signal_date=report['signal_date'],trade_date=report['trade_date'],error_type=type(exc).__name__,execution_ready=False,orders_published=False)
            print('Guard B shadow state contract blocked:',type(exc).__name__,flush=True)
        report['checkpoint_plan']=plan
        report['status']='checkpoint_plan_ready'
        evidence.update(status='checkpoint_plan_ready',orders_published=False)
    except Exception as exc:
        # Do not expose raw vendor data, local paths, or credentials.
        evidence.update(status='blocked',phase=phase,error_type=type(exc).__name__)
        report.pop('checkpoint_plan',None)
        report['status']='requires_full_replay'
        print('C31 Ratio175 diagnostic blocked:',phase,type(exc).__name__,flush=True)
    finally:
        os.chdir(ROOT)
        report['shadow_replay']=evidence
        reportfile.write_text(json.dumps(report,allow_nan=False))
        print('C31_RATIO175_DIAGNOSTIC',json.dumps(evidence,allow_nan=False),flush=True)

if __name__=='__main__':
    main()
