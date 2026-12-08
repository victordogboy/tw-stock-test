/** Conditional paper actions only. Recovery exits use the original frozen rules. */
export function recoveryDecision({pending,market,signalMarket,nextGate,coreCount,recoveryCount,heldSessions}){
 if(!['','stop','time','market_failure','slot_guard'].includes(pending)||![market,signalMarket].every(x=>Number.isFinite(x)&&x>0)||typeof nextGate!=='boolean'||![coreCount,recoveryCount,heldSessions].every(Number.isSafeInteger)||coreCount<0||recoveryCount<1||heldSessions<1)throw Error('recovery exit input');
 const marketFail=market<signalMarket*.965,slots=nextGate&&coreCount+recoveryCount>8;
 const openReason=marketFail?'market_failure':slots?'slot_guard':pending||null;
 return {action:openReason?'SELL_OPEN_IF_TRADABLE':heldSessions+1>=15?'SELL_STOP_OR_CLOSE_IF_TRADABLE':'HOLD_WITH_STOP',open_reason:openReason,market_failed:marketFail,market_failure_threshold:signalMarket*.965,slot_guard:slots,next_holding_session:heldSessions+1,close_exit_due:!openReason&&heldSessions+1>=15,limit_down_policy:'RETAIN_PENDING_IF_NOT_TRADABLE'};
}
// Frozen outer risk allocation and physical stock exposure are distinct.
export function allocationDiagnostic(source,book,n,shared){
 const x=source.outer_state,row=source.rows?.at(-1);
 const values=[x?.nav,x?.cash,x?.risk,n.core_source_target,source.guard06_cap_next,source.guard10_floor_next,shared?.checkpoint_plan?.inner_target,book?.nav,book?.cash];
 if(!values.every(Number.isFinite)||x.nav<=0||book.nav<=0||x.cash<0||x.risk<0||book.cash<0||!Array.isArray(row?.holdings)||!Array.isArray(book?.holdings))return null;
 const sum=(rows,sleeve,key)=>rows.filter(h=>h.sleeve===sleeve).reduce((a,h)=>a+h[key],0);
 const rec=sum(row.holdings,'recovery','weight'),core=sum(row.holdings,'core','weight'),outer=x.risk/x.nav;
 if(![rec,core,outer].every(v=>Number.isFinite(v)&&v>=0&&v<=1)||Math.abs((x.cash+x.risk)/x.nav+rec-1)>1e-7||core>outer+1e-7)return null;
 const gate=n.core_gate,raw=n.core_source_target,inner=shared.checkpoint_plan.inner_target,cap=source.guard06_cap_next,floor=source.guard10_floor_next;
 if(typeof gate!=='boolean'||![raw,inner,cap,floor].every(v=>v>=0&&v<=1))return null;
 const target=Math.min(gate?Math.max(raw,floor):Math.min(raw,.2),rec>0?Math.max(0,1-rec-.05):1,gate?cap:1);
 return {scope:'prior_close_indicative_not_next_open_order',outer_risk_fraction:outer,outer_cash_fraction:x.cash/x.nav,actual_core_fraction:core,actual_recovery_fraction:rec,inner_core_fraction:outer>0?core/outer:0,source_inner_target:inner,source_outer_target:raw,guard06_cap:cap,guard10_floor:floor,coexistence_reserve:.05,indicative_outer_target:target,indicative_stock_target:gate?target*inner:0,integer_core_fraction:sum(book.holdings,'core','market_value')/book.nav,integer_recovery_fraction:sum(book.holdings,'recovery','market_value')/book.nav,integer_cash_fraction:book.cash/book.nav,execution_ready:false};
}
// A restoration is not a new source entry. Never infer a fill or its size.
// Exact frozen inner-engine sizing, NOT a broker order. The event cash
// must come from the chronological model, not the combined account cash.
export function restorationQuantity(kind,s,capture,price,cashAtEvent,upperLimit){
 const invalid=()=>({status:'unverified',execution_ready:false,orders_published:false});
 if(!['temporary','stage'].includes(kind)||!s||!capture||capture.source!=='frozen_run_recent_readonly_capture_v1'||![s.quantity,s.pending,s.restored,capture.target_quantity,price,cashAtEvent,upperLimit].every(Number.isFinite)||s.quantity<=0||s.pending<0||capture.target_quantity<0||cashAtEvent<0||price<=0||upperLimit<=0)return invalid();
 if(s.pending>1e-12||price>=upperLimit-1e-5)return {status:'blocked',inner_quantity:0,execution_ready:false,orders_published:false};
 const reduced=kind==='temporary'?s.gap_reduced:s.reduced;
 if(!Number.isFinite(reduced)||reduced<0)return invalid();
 if(kind==='stage'&&(!s.stage||s.restored>0))return invalid();
 const feePrice=price*1.0014275;
 let quantity=Math.min(reduced,Math.max(0,capture.target_quantity-s.quantity),cashAtEvent/feePrice);
 if(kind==='stage'&&s.tail_only){
  const a=s.cycle_risk;
  if(!Array.isArray(a)||a.length!==5||!a.every(Number.isFinite)||a[0]<=1e-12)return invalid();
  const realized=a[3]-a[4]-a[1];
  quantity=Math.min(quantity,Math.max(0,((.14*a[2]-realized)/.09-a[1])/feePrice));
 }
 return {status:'conditional_size',inner_quantity:quantity,fee_inclusive_cost:quantity*feePrice,execution_ready:false,orders_published:false};
}
function capturedRestorations(h,s){
 const st=s.state,c=s.restore_state,eps=1e-12,warning=s.net_mark<=-.07&&s.rs5<=-.03;
 const base={scope:'frozen_core_restore_eligibility',execution_ready:false,orders_published:false};
 const unverified=reason=>({...base,status:'unverified',reason});
 if(c.source!=='frozen_run_recent_readonly_capture_v1'||![c.target_quantity,c.original_quantity,c.prior_high,c.prior_close,c.last_session_index,c.inner_cash_at_close,c.inner_nav_at_close,c.prior_outer_risk,c.account_scale].every(Number.isFinite)||c.target_quantity<0||c.original_quantity<0||c.prior_high<=0||c.prior_close<=0||!Number.isInteger(c.last_session_index)||c.inner_cash_at_close<0||c.inner_nav_at_close<=0||c.prior_outer_risk<0||c.account_scale<=0||Math.abs(c.prior_close-h.mark)>1e-5)return unverified('frozen_capture_invalid');
 if(st.pending>eps)return {...base,status:'ineligible',reason:'pending_sell'};
 const branches=[];
 if(st.gap_reduced>eps){
  if(!Number.isInteger(c.temporary_sale_index)||c.temporary_sale_index>c.last_session_index||!Number.isFinite(c.temporary_sale_price)||c.temporary_sale_price<=0||typeof c.temporary_early!=='boolean')return unverified('temporary_sale_state_missing');
  const extra={kind:st.group_origin?'temporary_group_restore':'temporary_restore',prior_sale_price:c.temporary_sale_price,prior_close:c.prior_close,remaining_reduced_inner_units:st.gap_reduced};
  if(st.block&&!(st.restored>0&&!warning))branches.push({...extra,status:'ineligible',reason:'post_stop_block'});
  else if(c.temporary_early&&c.prior_close<c.temporary_sale_price)branches.push({...extra,status:'ineligible',reason:'prior_close_below_reduction_price'});
  else branches.push({...extra,status:'conditional',reason:'temporary_restore_cross',trigger_rule:c.temporary_early?'MAX_OFFICIAL_REFERENCE_AND_PRIOR_SALE':'OFFICIAL_REFERENCE',size_requires_original_target_and_cash:true});
 }
 if(st.stage&&st.reduced>eps&&st.restored===0){
  if(!Number.isInteger(c.staged_sale_index)||c.staged_sale_index>c.last_session_index)return unverified('staged_sale_state_missing');
  branches.push(warning||s.rs5<=0?{kind:'stage_restore',status:'ineligible',reason:'restore_rs_confirmation_failed'}:{kind:'stage_restore',status:'conditional',reason:'cross_prior_high',trigger_rule:'PRIOR_HIGH',trigger_price:c.prior_high,prior_high_verified:true,size_requires_original_target_and_cash:true});
 }
 const chosen=branches.find(x=>x.status==='conditional')||branches[0]||{status:'none',reason:'no_restore_inventory'};
 return {...base,...chosen,branches,quantity_basis:{source:c.source,inner_target_quantity:c.target_quantity,inner_current_quantity:st.quantity,inner_cash_at_close:c.inner_cash_at_close,inner_units_to_prior_risk_equivalent_shares:c.prior_outer_risk/c.inner_nav_at_close*c.account_scale,requires_cash_at_event:true}};
}
export function restorationDiagnostic(source,h,s,signal){
 const st=s?.state, base={scope:'frozen_core_restore_eligibility',execution_ready:false,orders_published:false};
 const result=(status,reason,extra={})=>({...base,status,reason,...extra});
 if(!st||![st.quantity,st.pending,st.gap_reduced,st.reduced].every(Number.isFinite)||st.quantity<=0||st.pending<0||st.gap_reduced<0||st.reduced<0)return result('unverified','lifecycle_state_missing');
 if(s.restore_state)return capturedRestorations(h,s);
 const warning=s.net_mark<=-.07&&s.rs5<=-.03;
 if(st.pending>1e-12)return result('ineligible','pending_sell');
 if(st.gap_reduced>1e-12){
  if(st.block&&!(st.restored>0&&!warning))return result('ineligible','post_stop_block');
  if(st.group_origin!==true)return result('unverified','temporary_restore_branch_requires_original_event');
  // A single matching group reduction in the active position history is enough
  // to confirm the prior sale price; ambiguous reductions must fail closed.
  const fills=(source.core_transactions??[]).filter(x=>x.code===h.code&&x.action==='SELL'&&x.date>=s.entry_date&&x.date<=signal);
  const matches=fills.filter(x=>Math.abs(x.shares-st.gap_reduced)<1e-9&&Number.isFinite(x.price)&&x.price>0);
  if(fills.length!==1||matches.length!==1)return result('unverified','group_reduction_sale_not_unique');
  const sale=matches[0];
  const extra={kind:'temporary_group_restore',prior_sale_date:sale.date,prior_sale_price:sale.price,prior_close:h.mark,remaining_reduced_inner_units:st.gap_reduced};
  if(!Number.isFinite(h.mark)||h.mark<=0)return result('unverified','prior_close_missing',extra);
  // KW early_restore='close', group_restore=None; no restore if yesterday's
  // close is below the previous risk-reduction sale price.
  if(h.mark<sale.price)return result('ineligible','prior_close_below_reduction_price',extra);
  return result('conditional','cross_max_reference_and_sale_price',{...extra,trigger_rule:'MAX_OFFICIAL_REFERENCE_AND_PRIOR_SALE',size_requires_original_target_and_cash:true});
 }
 if(st.stage&&st.reduced>1e-12&&st.restored===0){
  if(warning||s.rs5<=0)return result('ineligible','restore_rs_confirmation_failed',{kind:'stage_restore'});
  return result('conditional','cross_prior_high',{kind:'stage_restore',trigger_rule:'PRIOR_HIGH',size_requires_original_target_and_cash:true,prior_high_verified:false});
 }
 return result('none','no_restore_inventory');
}
export function corePreopen(source,plan,signal,digest){
 let snapshot=source.core_preopen_state;
 if(!snapshot&&signal==="2026-12-04"&&digest==="32817be636f2a4709ee5812b9c5caac55875c9ccc1ef0452c1aa089320b80e40"&&source.core_transactions?.length===3&&Object.keys(source.core_pending??{}).length===0){
  snapshot={date:"2026-12-04",simple_lifecycle:true,holdings:[{code:"2355",net_mark:-.0138856501901902,rs5:.1455382574978652,rs5_decay:-.009317346062678533,prior_return:-.040417191622745374,entry_date:"2026-12-02",entry_price:74.2},{code:"1476",net_mark:-.0476923942347807,rs5:-.08008976779634969,rs5_decay:.006576490065076657,prior_return:-.013140604467805517,entry_date:"2026-12-02",entry_price:392},{code:"5457",net_mark:.0105856328108155,rs5:-.07611027250982016,rs5_decay:-.0942034962479743,prior_return:-.047987593612141666,entry_date:"2026-12-02",entry_price:30.25}],source:"verified_recent_minute_replay_20261204"};
 }
 const holdings=plan.holdings.filter(h=>h.sleeve==="core");
 if(snapshot?.date!==signal||!(snapshot.full_lifecycle===true||snapshot.simple_lifecycle===true)||!Array.isArray(snapshot.holdings)||snapshot.holdings.length!==holdings.length||Object.keys(source.core_pending??{}).length)return null;
 const weightTotal=holdings.reduce((sum,h)=>sum+h.weight,0),result={};
 for(const h of holdings){
  const s=snapshot.holdings.find(x=>x.code===h.code);
  if(!s||s.entry_date!==h.entry_date||Math.abs(s.entry_price-h.entry_price)>1e-6||![s.net_mark,s.rs5,s.rs5_decay,s.prior_return,h.weight].every(Number.isFinite)||h.weight<=0)return null;
  const state=s.state;
  if(snapshot.full_lifecycle===true&&(!state||![state.quantity,state.basis,state.pending].every(Number.isFinite)||state.quantity<=0||state.basis<=0||state.pending!==0||!['stage','restored','block','gap_done','tail_done','tail_only','amplified'].every(k=>typeof state[k]===(k==='restored'?'number':'boolean'))||!Number.isInteger(s.entry_age_next)||s.entry_age_next<1||![s.rr3,s.prior_location].every(Number.isFinite)||typeof s.close_below_ema!=='boolean'))return null;
  const warn=s.net_mark<=-.07&&s.rs5<=-.03;
  const early=s.net_mark<=-.04&&s.rs5_decay<=-.06&&s.entry_age_next<=7&&!(state?.block||state?.stage||state?.gap_done);
  const tail=s.prior_return<=-.05&&state?.tail_done!==true;
  const group=holdings.length>=3&&s.net_mark<0&&!(state?.block||state?.stage||state?.gap_done);
  const guards=snapshot.full_lifecycle===true?{
   warning_partial:warn&&!state.stage?{fraction:.5,requires:'盤中跌破依均成本計算的 8% 警戒停損'}:null,
   early_gap:early?{fraction:.5,requires:'開盤相對官方參考價跌幅至少 1.5%，並觸及早期保護價'}:null,
   tail:tail?{fraction:.6,requires:'觸及依官方跌停價與持倉均成本計算的尾端保護價'}:null,
   group:group?{fraction:.25,requires:'核心持股過半市值開盤跌逾 1.5%；該股有未實現虧損且跌逾 1.5%，再觸及其開盤價下方 1%'}:null,
   hard_stop:{fraction:1,requires:'觸及原引擎依含費均成本計算的 15% 停損，須高於當日跌停價'},
   lifecycle:{stage:state.stage,block:state.block,gap_done:state.gap_done,restored:state.restored,amplified:state.amplified,tail_done:state.tail_done},
   price_requires_official_reference:true,shares_require_intraday_sequence:true
  }:null;
  result[h.code]={prior_net_return:s.net_mark,relative_strength5:s.rs5,relative_strength5_change:s.rs5_decay,prior_return:s.prior_return,core_value_weight:h.weight/weightTotal,warning_candidate:warn,early_loss_candidate:early,tail_candidate:tail,group_candidate:group,group_min_breadth:.5,group_gap:.015,group_trigger_open_drop:.01,group_reduce_fraction:.25,other_guard_inactive:!warn&&!early&&!tail&&!state?.amplified&&!state?.restored,guards,source:snapshot.source??"current_frozen_replay"};
 }
 return result;
}
// A verified original reversal episode requires a prospective sizing policy.
 // Do not silently turn a source transaction into an approved Guard B order.
export function pendingReversalPolicy(shared,c){
 const plan=shared?.checkpoint_plan,source=plan?.guard_b_source_state;
 if(shared?.status!=='checkpoint_plan_ready'||shared.signal_date!==c?.full_market_last_verified||shared.trade_date!==c?.next_exchange_trade_date||shared.shadow_replay?.source_verified!==true||source?.status!=='shadow_state_reconciled'||source.signal_date!==shared.signal_date||source.trade_date!==shared.trade_date)return null;
 const dates=[...new Set([...(plan.shadow_orders??[]).filter(o=>o.filled===true&&o.sleeve==='reversal').map(o=>o.date),...(source.daily??[]).filter(d=>d.holdings?.some(h=>h.sleeve==='reversal')).map(d=>d.date)])].filter(d=>typeof d==='string'&&d>source.anchor&&d<=shared.signal_date).sort();
 return dates.length?{code:'original_reversal_policy_undefined',first_event_date:dates[0],event_dates:dates,source_cash_reconciled:source.reversal_cash_contract?.status==='daily_source_cash_reconciled'}:null;
}
export function buildActionPlan(p,integer,n,shared,c,r,a){
 const fail=x=>{throw Error('Guard B action plan: '+x)};
 const signal=c.full_market_last_verified,trade=c.next_exchange_trade_date,digest=c.sha256_gzip;
 if(pendingReversalPolicy(shared,c))fail('original_reversal_policy_undefined');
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
  const preopen=corePreopen(source,plan,signal,digest);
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
   const risk=preopen?.[h.code],hold=candidate?.method==='HOLD'&&!source.core_pending?.[h.code];
   if(hold&&risk?.guards){
    const s=source.core_preopen_state.holdings.find(x=>x.code===h.code),st=s.state;
    const risk_seed={net_mark:s.net_mark,rs5:s.rs5,rs5_decay:s.rs5_decay,prior_return:s.prior_return,entry_age_next:s.entry_age_next,weight:h.weight,basis:st.basis,quantity:st.quantity,pending:st.pending,stage:st.stage,block:st.block,gap_done:st.gap_done,tail_done:st.tail_done,restored:st.restored,amplified:st.amplified,cycle_risk:st.cycle_risk??null};
    return {...common,action:'CORE_LIFECYCLE_CONDITIONAL',source_method:candidate.method,shared_stop:candidate.stop,coverage:'frozen_core_lifecycle_snapshot',stop_order:'FROZEN_CORE_INTRADAY_SEQUENCE_REQUIRED',core_preopen:risk,risk_seed,restoration:restorationDiagnostic(source,h,s,signal)};
   }
   if(hold&&risk?.other_guard_inactive&&Number.isFinite(candidate.stop)&&candidate.stop<=h.base_stop)
    return {...common,action:'CORE_CONDITIONAL_HOLD',source_method:candidate.method,shared_stop:candidate.stop,coverage:'current_single_entry_core_conditions',stop_order:'BASE_STOP_OR_CONDITIONAL_GROUP_REDUCTION',core_preopen:risk};
   return {...common,action:hold?'SOURCE_HOLD_CORE_RISK_INCOMPLETE':'CORE_ACTION_REQUIRES_RECONCILIATION',source_method:candidate?.method??null,coverage:'base_stop_and_shared_core_only',stop_order:'BASE_STOP_REFERENCE_ONLY'};
  });
  return {route,model_cash:book.cash,model_nav:book.nav,allocation:allocationDiagnostic(source,book,n,shared),positions};
 });
 return {schema:1,model:'Guard10-B',scope:'conditional_action_plan',status:'conditional_actions_ready',signal_date:signal,trade_date:trade,source_sha256:digest,execution_ready:false,orders_published:false,independent_core_verified:false,physical_account_verified:false,no_new_entry_signal:n.no_new_entry_signal,core_gate:n.core_gate,reversal_watch:n.original_reversal_watch,original_reversal_screen:n.original_reversal_screen??{schema:1,status:'unverified',reason:'source_missing',execution_ready:false,orders_published:false},core_candidates:n.core_source_candidates.filter(x=>x.method!=='HOLD'),recovery_candidates:n.paths.find(x=>x.route==='OLHC').recovery_candidates,paths:routes,blockers:['independent_core_and_original_reversal_not_verified','full_core_intraday_risk_not_verified','unified_physical_account_not_verified','dynamic_universe_not_revalidated']};
}
