"""Bounded diagnostic from frozen pending-session rank object, not an order.
Do not infer a candidate schema from tuple/mapping fields or publish raw arrays.
"""
import math
import re
from numbers import Integral, Real

def _shape(x, depth=0):
    if x is None:
        return {'type':'none'}
    name=type(x).__name__
    if depth>=3:
        return {'type':name}
    if isinstance(x,dict):
        return {'type':name,'length':len(x),'key_types':sorted({type(k).__name__ for k in list(x)[:16]}),
                'value_samples':[_shape(v,depth+1) for v in list(x.values())[:3]]}
    if isinstance(x,(list,tuple)) or name=='ndarray':
        if name=='ndarray' and getattr(x,'ndim',0)==0:
            return {'type':name,'dimensions':0}
        return {'type':name,'length':len(x),'samples':[_shape(v,depth+1) for v in list(x)[:3]]}
    return {'type':name}

def pending_rank_evidence(kernel,signal,trade):
    base=dict(schema=1,signal_date=signal,trade_date=trade,execution_ready=False,
              orders_published=False,rule_verified=False)
    rank=kernel.get('side_ranked')
    symbols=kernel.get('guard_rank_symbols')
    result=dict(base,scope='pending_reversal_rank_object',rank_shape=_shape(rank),
                candidate_codes=[],status='rank_schema_unverified')
    if rank is None:
        result['status']='rank_absent'
        return result
    if isinstance(rank,dict):
        # Field names and aligned-vector statistics only. Do not rank scores
        # without establishing the actual source comparator and masks.
        result['mapping_fields']=[]
        for key,v in rank.items():
            if not isinstance(key,str) or not re.fullmatch(r'[A-Za-z0-9_]{1,40}',key):
                continue
            item=dict(field=key,shape=_shape(v))
            if isinstance(v,Integral) and not isinstance(v,bool):
                item['integer_value']=int(v)
            elif isinstance(v,str) and re.fullmatch(r'\d{4}-\d{2}-\d{2}',v):
                item['date_value']=v
                item['matches_signal_date']=v==signal
            elif type(v).__name__=='ndarray' and getattr(v,'ndim',0)==1:
                item['universe_aligned']=isinstance(symbols,list) and len(v)==len(symbols)
                item['finite_count']=sum(isinstance(x,Real) and math.isfinite(x) for x in v)
            result['mapping_fields'].append(item)
        result['symbol_count']=len(symbols) if isinstance(symbols,list) else None
        proof=kernel.get('guard_rank_prev_comparison')
        if isinstance(proof,dict) and proof.get('signal_date')==signal and proof.get('pending_date')==trade and type(proof.get('signal_index')) is int and proof['signal_index']>=0 and type(proof.get('pending_index')) is int and proof['pending_index']>=0 and signal<trade:
            result['prev_comparison']=proof
            comparisons=proof.get('comparisons',{})
            result['prev_matches_prior_row']=any(v.get('all_close') is True and v.get('compared')==result['symbol_count'] and v.get('total')==result['symbol_count'] for v in comparisons.values())
        else:
            result['prev_matches_prior_row']=False
        # Matching a prior price vector establishes its timing, not the
        # timing of the later selection or order trigger.
        result['ranking_semantics_verified']=False
        result['prior_day_feature_provenance_verified']=False
        r=kernel.get('guard_a59_prefix_rank')
        if isinstance(r,dict) and r.get('signal_date')==signal and r.get('trade_date')==trade and r.get('runtime_rank_exact_match') is True and result['prev_matches_prior_row'] is True:
            codes=r.get('candidate_codes')
            if isinstance(codes,list) and len(codes)<=4 and len(set(codes))==len(codes) and all(isinstance(c,str) and re.fullmatch(r'\d{4,6}',c) and c in symbols for c in codes):
                result.update(status='runtime_rank_matches_prior_prefix',candidate_codes=codes,ranking_semantics_verified=True,prior_day_feature_provenance_verified=True)
        if isinstance(r,dict):
            result['runtime_rank_comparison']=r
        return result
    # Only a flat, integer index vector can be mapped without guessing fields.
    if not isinstance(symbols,list) or not isinstance(rank,(list,tuple)) and type(rank).__name__!='ndarray':
        return result
    if type(rank).__name__=='ndarray' and getattr(rank,'ndim',0)!=1:
        return result
    if len(rank)>len(symbols) or not all(isinstance(i,Integral) and not isinstance(i,bool) and 0<=i<len(symbols) for i in rank):
        return result
    idx=[int(i) for i in rank]
    codes=[symbols[i] for i in idx]
    if len(set(codes))!=len(codes) or not all(isinstance(c,str) and re.fullmatch(r'\d{4,6}',c) for c in codes):
        return result
    return dict(result,status='flat_index_vector_mapped',candidate_codes=codes,
                ranking_semantics_verified=False,prior_day_feature_provenance_verified=False)

def pending_topup_evidence(kernel,signal,trade):
    base=dict(schema=1,signal_date=signal,trade_date=trade,execution_ready=False,
              orders_published=False,rule_verified=False,scope='pending_topup_flag_and_inventory')
    flag=kernel.get('guard_topup_enabled');rebalance=kernel.get('next_open_rebalance')
    target=kernel.get('guard_pending_target');cap=kernel.get('entry_stockcap')
    idx=kernel.get('guard_topup_held_indices');symbols=kernel.get('guard_rank_symbols')
    if type(flag) is not bool or type(rebalance) is not bool or not all(isinstance(x,Real) and math.isfinite(x) and 0<=x<=1 for x in (target,cap)) or not isinstance(idx,list) or not isinstance(symbols,list) or not all(type(i) is int and 0<=i<len(symbols) for i in idx):
        return dict(base,status='capture_missing_or_invalid')
    codes=[symbols[i] for i in idx]
    if len(set(codes))!=len(codes) or not all(isinstance(c,str) and re.fullmatch(r'\d{4,6}',c) for c in codes):
        return dict(base,status='capture_missing_or_invalid')
    return dict(base,status='flags_captured',enabled=flag,rebalance=rebalance,
                target_fraction=float(target),stock_cap=float(cap),held_codes=codes,
                candidate_order_verified=False,fixed_quantity_equivalence_verified=False)
