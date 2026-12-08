import {buildBlockedSnapshot} from './blocked-snapshot.mjs';
import {recoveryDecision} from './action-plan.mjs';
function partialRisk(c,blocked,b,a,n,original,shared,recovery,buildBlockedSnapshot,recoveryDecision){
 const fail=m=>{throw Error('partial risk: '+m)},date=c.full_market_last_verified,trade=c.next_exchange_trade_date,sha=c.sha256_gzip;
 const fresh=x=>x?.signal_date===date&&x.trade_date===trade&&x.source_sha256===sha&&x.execution_ready===false&&x.orders_published===false;
 if(!fresh(blocked)||blocked.status!=='blocked'||blocked.blocker!=null||!fresh(original)||original.original_checkpoint_parity!==true||original.limits_verified_against_vendor!==true||!fresh(recovery)||recovery.original_checkpoint_parity!==true||!fresh(n)||shared.signal_date!==date||shared.trade_date!==trade||shared.status!=='checkpoint_plan_ready'||shared.shadow_replay?.source_verified!==true||typeof n.core_gate!=='boolean'||n.core_gate!==shared.checkpoint_plan?.gate_open)fail('source provenance');
 const snaps=shared.checkpoint_plan.snapshots,market=snaps.at(-1)?.market;
 if(snaps.at(-1)?.date!==date||!Number.isFinite(market)||market<=0)fail('market');
 const paths=['OHLC','OLHC'].map(route=>{
  const s=buildBlockedSnapshot(c,blocked,b,a,n,route),src=original.paths.find(x=>x.route===route),plan=n.paths.find(x=>x.route===route);
  const states=src?.recovery_exit_state,rec=s.rows.filter(h=>h.sleeve==='recovery');
  if(!Array.isArray(states)||states.length!==rec.length||src.outer_state.recovery_names!==rec.length||new Set(states.map(x=>x.code)).size!==states.length||src.outer_state.core_count!==s.rows.filter(h=>h.sleeve==='core').length)fail('inventory');
  const positions=s.rows.map(h=>{
   const ref=plan.holdings.find(x=>x.code===h.code),common={code:h.code,sleeve:h.sleeve,shares:h.shares,base_stop:h.base_stop_reference,execution_ready:false,orders_published:false};
   if(h.sleeve==='core'){
    const candidate=n.core_source_candidates.find(x=>x.code===h.code&&x.sleeve==='core');
    return {...common,action:'CORE_SOURCE_OBSERVATION',source_method:candidate?.method??null,conditional_sell_shares:null,reason:'core_allocation_and_intraday_sequence_pending'};
   }
   const state=states.find(x=>x.code===h.code),event=recovery.historical_signals.find(x=>x.date===state?.signal_date&&x.accepted&&x.ranked.includes(h.code)),sig=snaps.find(x=>x.date===state?.signal_date)?.market;
   if(!state||!event||state.signal_date>=ref.entry_date)fail('recovery event');
   const decision=recoveryDecision({pending:state.pending,market,signalMarket:sig,nextGate:n.core_gate,coreCount:src.outer_state.core_count,recoveryCount:rec.length,heldSessions:ref.holding_sessions});
   return {...common,...decision,conditional_sell_shares:h.shares,reason:'existing_recovery_position_exit_only'};
  });
  return {route,model_cash:s.cash,model_nav:s.nav,positions};
 });
 return {schema:1,model:'Guard10-B',scope:'partial_holding_risk_observation',status:'partial_risk_ready',signal_date:date,trade_date:trade,source_sha256:sha,execution_ready:false,orders_published:false,production_policy_changed:false,allocation_orders_published:false,paths,limitations:['Only existing recovery position exit conditions are reconstructed.','Core source HOLD is an observation, not a verified complete risk instruction.','No new entry or allocation orders are authorized.']};
}
export function buildPartialRisk(c,blocked,b,a,n,original,shared,recovery){return partialRisk(c,blocked,b,a,n,original,shared,recovery,buildBlockedSnapshot,recoveryDecision);}
