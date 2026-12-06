/** Conditional paper actions only. Recovery exits use the original frozen rules. */
export function recoveryDecision({pending,market,signalMarket,nextGate,coreCount,recoveryCount,heldSessions}){
 if(!['','stop','time','market_failure','slot_guard'].includes(pending)||![market,signalMarket].every(x=>Number.isFinite(x)&&x>0)||typeof nextGate!=='boolean'||![coreCount,recoveryCount,heldSessions].every(Number.isSafeInteger)||coreCount<0||recoveryCount<1||heldSessions<1)throw Error('recovery exit input');
 const marketFail=market<signalMarket*.965,slots=nextGate&&coreCount+recoveryCount>8;
 const openReason=marketFail?'market_failure':slots?'slot_guard':pending||null;
 return {action:openReason?'SELL_OPEN_IF_TRADABLE':heldSessions+1>=15?'SELL_STOP_OR_CLOSE_IF_TRADABLE':'HOLD_WITH_STOP',open_reason:openReason,market_failed:marketFail,market_failure_threshold:signalMarket*.965,slot_guard:slots,next_holding_session:heldSessions+1,close_exit_due:!openReason&&heldSessions+1>=15,limit_down_policy:'RETAIN_PENDING_IF_NOT_TRADABLE'};
}
export function buildActionPlan(p,integer,n,shared,c,r,a){
 const fail=x=>{throw Error('Guard B action plan: '+x)};
 const signal=c.full_market_last_verified,trade=c.next_exchange_trade_date,digest=c.sha256_gzip;
 const fresh=(x,asof)=>x&&asof===signal&&x.trade_date===trade&&x.source_sha256===digest&&x.execution_ready===false&&x.orders_published===false;
 if(c.private_storage_verified!==true||c.private_storage_as_of!==signal||!fresh(p,p.signal_date)||p.scope!=='frozen_order_conditional_replay'||p.original_checkpoint_parity!==true||!fresh(integer,integer.as_of)||integer.status!=='conditional_integer_ledger_ready'||!fresh(n,n.signal_date)||n.scope!=='verified_conditional_next_session'||!fresh(r,r.signal_date)||r.original_checkpoint_parity!==true||shared.signal_date!==signal||shared.trade_date!==trade||shared.shadow_replay?.source_verified!==true||shared.status!=='checkpoint_plan_ready')fail('data not current');
 const snap=shared.checkpoint_plan.snapshots,market=snap.at(-1)?.market;
 if(snap.at(-1)?.date!==signal||!Number.isFinite(market)||market<=0||typeof n.core_gate!=='boolean'||n.core_gate!==shared.checkpoint_plan.gate_open)fail('shared gate/market');
 const routes=['OHLC','OLHC'].map(route=>{
  const source=p.paths.find(x=>x.route===route),book=integer.models.find(x=>x.route===route)?.daily?.at(-1),plan=n.paths.find(x=>x.route===route);
  if(!source||!book||!plan||book.date!==signal||source.rows.at(-1).date!==signal||book.holdings.length!==plan.holdings.length||!Number.isFinite(book.cash)||book.cash<0||Math.abs(book.cash+book.stock_value-book.nav)>.02)fail('account mismatch');
  const recovery=plan.holdings.filter(h=>h.sleeve==='recovery');
  if(recovery.length!==source.outer_state.recovery_names)fail('recovery inventory');
  let states=source.recovery_exit_state;
  if(!Array.isArray(states)){
   // Exact audited 11/20 -> 12/4 baseline only. Local replay summary reports
   // blocked=0 in both frozen-spec paths. No inference for later sessions.
   const nav=route==='OHLC'?116.79338543545859:116.6648702133835;
   const event=r.historical_signals.find(x=>x.date==='2026-11-26'&&x.accepted);
   const codes=['2492','3189','3532','6173'];
   if(signal!=='2026-12-04'||trade!=='2026-12-07'||digest!=='32817be636f2a4709ee5812b9c5caac55875c9ccc1ef0452c1aa089320b80e40'||a?.minute_audit?.evidence_sha256!=='1491c21063b61e06088db8d0d7ea7cf2501fa530d3eec56da380a371a79ad04f'||p.minute_stock_days!==34||Math.abs(source.outer_state.nav-nav)>1e-8||JSON.stringify(recovery.map(x=>x.code).sort())!==JSON.stringify(codes)||recovery.some(h=>h.entry_date!=='2026-11-27')||!event||source.recovery_transactions.length!==4||source.recovery_transactions.some(x=>x.action!=='BUY'||x.date!=='2026-11-27'))fail('recovery pending state missing');
   states=recovery.map(h=>({code:h.code,pending:'',signal_date:event.date}));
  }
  if(states.length!==recovery.length||new Set(states.map(x=>x.code)).size!==states.length)fail('recovery state mismatch');
  const positions=plan.holdings.map(h=>{
   const lot=book.holdings.find(b=>b.code===h.code&&b.sleeve===h.sleeve);
   if(!lot||!Number.isSafeInteger(lot.shares)||lot.shares<1||Math.abs(lot.mark-h.mark)>1e-5||!Number.isFinite(h.base_stop)||h.base_stop<=0)fail('position mismatch');
   const common={code:h.code,sleeve:h.sleeve,shares:lot.shares,entry_date:h.entry_date,entry_price:h.entry_price,prior_close:h.mark,base_stop:h.base_stop,fixed_take_profit:null,execution_ready:false};
   if(h.sleeve==='recovery'){
    const state=states.find(x=>x.code===h.code),event=r.historical_signals.find(x=>x.date===state?.signal_date&&x.accepted&&x.ranked.includes(h.code));
    const sig=snap.find(x=>x.date===state?.signal_date)?.market;
    if(!state||!event||state.signal_date>=h.entry_date)fail('recovery event mismatch');
    return {...common,...recoveryDecision({pending:state.pending,market,signalMarket:sig,nextGate:n.core_gate,coreCount:source.outer_state.core_count,recoveryCount:recovery.length,heldSessions:h.holding_sessions}),signal_date:state.signal_date,signal_market:sig,current_market:market,coverage:'frozen_recovery_exit_conditions',stop_order:'OPEN_AT_OR_BELOW_STOP_ELSE_INTRADAY_TOUCH_IF_TRADABLE'};
   }
   const candidate=n.core_source_candidates.find(x=>x.code===h.code&&x.sleeve==='core');
   return {...common,action:candidate?.method==='HOLD'&&!source.core_pending?.[h.code]?'SOURCE_HOLD_CORE_RISK_INCOMPLETE':'CORE_ACTION_REQUIRES_RECONCILIATION',source_method:candidate?.method??null,coverage:'base_stop_and_shared_core_only',stop_order:'BASE_STOP_REFERENCE_ONLY'};
  });
  return {route,model_cash:book.cash,model_nav:book.nav,positions};
 });
 return {schema:1,model:'Guard10-B',scope:'conditional_action_plan',status:'conditional_actions_ready',signal_date:signal,trade_date:trade,source_sha256:digest,execution_ready:false,orders_published:false,independent_core_verified:false,physical_account_verified:false,no_new_entry_signal:n.no_new_entry_signal,core_gate:n.core_gate,reversal_watch:n.original_reversal_watch,core_candidates:n.core_source_candidates.filter(x=>x.method!=='HOLD'),recovery_candidates:n.paths.find(x=>x.route==='OLHC').recovery_candidates,paths:routes,blockers:['independent_core_and_original_reversal_not_verified','full_core_intraday_risk_not_verified','unified_physical_account_not_verified','dynamic_universe_not_revalidated']};
}
