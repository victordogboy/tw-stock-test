import {buildBlockedSnapshot} from './blocked-snapshot.mjs';
import {recoveryDecision,corePreopen,restorationDiagnostic} from './action-plan.mjs';
function partialRisk(c,blocked,b,a,n,original,shared,recovery,buildBlockedSnapshot,recoveryDecision,corePreopen,restorationDiagnostic){
 const fail=m=>{throw Error('partial risk: '+m)},date=c.full_market_last_verified,trade=c.next_exchange_trade_date,sha=c.sha256_gzip;
 const fresh=x=>x?.signal_date===date&&x.trade_date===trade&&x.source_sha256===sha&&x.execution_ready===false&&x.orders_published===false;
 if(!fresh(blocked)||blocked.status!=='blocked'||blocked.blocker!=null||!fresh(original)||original.original_checkpoint_parity!==true||original.limits_verified_against_vendor!==true||!fresh(recovery)||recovery.original_checkpoint_parity!==true||!fresh(n)||shared.signal_date!==date||shared.trade_date!==trade||shared.status!=='checkpoint_plan_ready'||shared.shadow_replay?.source_verified!==true||typeof n.core_gate!=='boolean'||n.core_gate!==shared.checkpoint_plan?.gate_open)fail('source provenance');
 const snaps=shared.checkpoint_plan.snapshots,market=snaps.at(-1)?.market;
 if(snaps.at(-1)?.date!==date||!Number.isFinite(market)||market<=0)fail('market');
 const paths=['OHLC','OLHC'].map(route=>{
  const s=buildBlockedSnapshot(c,blocked,b,a,n,route),src=original.paths.find(x=>x.route===route),plan=n.paths.find(x=>x.route===route);
  const states=src?.recovery_exit_state,rec=s.rows.filter(h=>h.sleeve==='recovery');
  if(!Array.isArray(states)||states.length!==rec.length||src.outer_state.recovery_names!==rec.length||new Set(states.map(x=>x.code)).size!==states.length||src.outer_state.core_count!==s.rows.filter(h=>h.sleeve==='core').length)fail('inventory');
  const coreRisk=corePreopen(src,plan,date,sha);
  const coreRows=s.rows.filter(h=>h.sleeve==='core'),coreValue=coreRows.reduce((v,h)=>v+h.shares*h.mark,0);
  const positions=s.rows.map(h=>{
   const ref=plan.holdings.find(x=>x.code===h.code),common={code:h.code,sleeve:h.sleeve,shares:h.shares,base_stop:h.base_stop_reference,execution_ready:false,orders_published:false};
   if(h.sleeve==='core'){
    const candidate=n.core_source_candidates.find(x=>x.code===h.code&&x.sleeve==='core');
    const fallback={...common,action:'CORE_SOURCE_OBSERVATION',source_method:candidate?.method??null,conditional_sell_shares:null,reason:'core_allocation_and_intraday_sequence_pending'};
    const risk=coreRisk?.[h.code],capture=src.core_preopen_state?.holdings?.find(x=>x.code===h.code),st=capture?.state;
    if(candidate?.method!=='HOLD'||!risk?.guards||!st||!Number.isFinite(coreValue)||coreValue<=0||!Number.isFinite(st.basis)||Math.abs(st.basis-h.avg)>.01||st.pending!==0)return fallback;
    // The captured inner state informs source conditions; its quantities do not
    // represent physical shares. Use the independently reconciled stock count.
    const risk_seed={net_mark:capture.net_mark,rs5:capture.rs5,rs5_decay:capture.rs5_decay,prior_return:capture.prior_return,entry_age_next:capture.entry_age_next,weight:ref.weight,basis:st.basis,quantity:st.quantity,pending:st.pending,stage:st.stage,block:st.block,gap_done:st.gap_done,tail_done:st.tail_done,restored:st.restored,amplified:st.amplified,cycle_risk:st.cycle_risk??null};
    return {...fallback,action:'CORE_INITIAL_RISK_OBSERVATION',core_preopen:risk,risk_seed,restoration:restorationDiagnostic(src,ref,capture,date),reason:'existing_core_initial_protection_only',conditional_sell_shares:null};
   }
   const state=states.find(x=>x.code===h.code),event=recovery.historical_signals.find(x=>x.date===state?.signal_date&&x.accepted&&x.ranked.includes(h.code)),sig=snaps.find(x=>x.date===state?.signal_date)?.market;
   if(!state||!event||state.signal_date>=ref.entry_date)fail('recovery event');
   const decision=recoveryDecision({pending:state.pending,market,signalMarket:sig,nextGate:n.core_gate,coreCount:src.outer_state.core_count,recoveryCount:rec.length,heldSessions:ref.holding_sessions});
   return {...common,...decision,conditional_sell_shares:h.shares,reason:'existing_recovery_position_exit_only'};
  });
  return {route,model_cash:s.cash,model_nav:s.nav,positions};
 });
 return {schema:1,model:'Guard10-B',scope:'partial_holding_risk_observation',status:'partial_risk_ready',signal_date:date,trade_date:trade,source_sha256:sha,execution_ready:false,orders_published:false,production_policy_changed:false,allocation_orders_published:false,paths,limitations:['Existing recovery exit conditions and qualifying core initial protection states are reconstructed.','Core initial protection requires dated official reference and opening prices; subsequent intraday events and allocation remain unresolved.','No new entry or allocation orders are authorized.']};
}
export function buildPartialRisk(c,blocked,b,a,n,original,shared,recovery){return partialRisk(c,blocked,b,a,n,original,shared,recovery,buildBlockedSnapshot,recoveryDecision,corePreopen,restorationDiagnostic);}
