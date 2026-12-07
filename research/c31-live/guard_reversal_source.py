"""Guard B source reversal eligibility only, never next-session executions.
The pending session has no actual OHLC; final captured state is diagnostic,
not the original kernel's exact intraday state at each decision.
"""
from math import isfinite

def reversal_source(raw):
    base=dict(schema=1,scope='pending_session_source_reversal_screen',execution_ready=False,orders_published=False)
    if not isinstance(raw,dict):
        return dict(base,status='unverified',reason='capture_missing')
    flags=('ranked_day_present','enabled','excluded_episode','opening_route','repeat_allowed','risk_blocked','side_pending','side_used','side_exited','standing_blocked')
    ints=('episode_id','core_entrants','pending_core_buys','side_first','session_index','occupied_slots')
    floats=('target','target_limit','cash','previous_nav','side_budget')
    if not all(type(raw.get(k)) is bool for k in flags) or not all(type(raw.get(k)) is int for k in ints) or not all(type(raw.get(k)) in (int,float) and isfinite(raw[k]) for k in floats):
        return dict(base,status='unverified',reason='capture_schema')
    if not 0<=raw['occupied_slots']<=8 or min(raw['core_entrants'],raw['pending_core_buys'],raw['session_index'])<0 or raw['previous_nav']<=0 or not 0<=raw['target']<=1 or not 0<=raw['target_limit']<=1:
        return dict(base,status='unverified',reason='capture_range')
    h=4 if raw['side_first']<0 and (raw['repeat_allowed'] or not raw['side_used']) else 3 if raw['side_first']>=0 and raw['session_index']==raw['side_first']+1 else 0
    slots=min(h,8-raw['occupied_slots'])
    common=raw['enabled'] and raw['ranked_day_present'] and raw['episode_id']>=0 and not raw['risk_blocked'] and not raw['standing_blocked'] and raw['target']<raw['target_limit'] and not raw['core_entrants'] and not raw['side_pending'] and not raw['side_exited'] and slots>0 and raw['cash']>0 and raw['side_budget']>0
    opening=common and raw['opening_route'] and not raw['excluded_episode'] and not raw['pending_core_buys'] and raw['cash']>raw['target']*raw['previous_nav']
    return dict(base,status='screen_available',source_state=raw,available_slots=slots,opening_screen=bool(opening),intraday_screen=bool(common),
                exact_entry_verified=False,requires_session_market_data=True,reason='diagnostic_only_not_a_fill')
