// Read-only projection of the frozen Guard B source. The integer execution
// model is intentionally not an input; its blocked plan cannot hide source data.
// Do not calculate a new allocation or manufacture a physical stock order.
import {buildNextSession} from './next-session.mjs';
import {recoveryDecision} from './action-plan.mjs';

const finite=x=>typeof x==='number'&&Number.isFinite(x);
const positive=x=>finite(x)&&x>0;
const near=(a,b,t=.02)=>finite(a)&&finite(b)&&Math.abs(a-b)<=t;
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
const code=x=>typeof x==='string'&&/^\d{4,6}$/.test(x);
const readOnly=x=>x?.execution_ready===false&&x?.orders_published===false;

export function buildOriginalSourceView(source,coverage,recovery,shared){
 const plan=buildNextSession(source,coverage,recovery),date=plan.signal_date,trade=plan.trade_date;
 const fail=x=>{throw Error('Guard B original view: '+x)};
 const cp=shared?.checkpoint_plan,shadow=shared?.shadow_replay;
 const sharedOK=shared?.signal_date===date&&shared.trade_date===trade&&shadow?.source_verified===true&&shadow.source_last===date&&shadow.replay_last===date&&shadow.pending_session===trade&&shadow.orders_published===false&&cp?.gate_open===plan.core_gate;
 const states=['episode_id','session_index','occupied_slots','side_first','side_pending','side_used','target','side_budget'];
 const screen=cp?.guard_reversal_source,ref=plan.original_reversal_screen;
 const screenOK=sharedOK&&screen?.status==='screen_available'&&readOnly(screen)&&ref?.status==='screen_available'&&states.every(k=>screen.source_state?.[k]===ref.source_state?.[k])&&screen.opening_screen===ref.opening_screen&&screen.intraday_screen===ref.intraday_screen;
 const w=screen?.original_runtime_watchlist;
 let watch=null;
 if(screenOK&&w?.scope==='original_runtime_watchlist'&&w.status==='source_watchlist_captured'&&readOnly(w)&&w.signal_date===date&&w.trade_date===trade&&w.prior_price_verified===true&&w.exact_entry_verified===false&&w.quantity_verified===false&&Number.isSafeInteger(w.slots)&&w.slots>=0&&w.slots<=8&&[w.original_rank,w.daily_rank,w.intraday_rank,w.candidates].every(Array.isArray)){
  const codes=[...new Set([...w.original_rank,...w.daily_rank,...w.intraday_rank])];
  const rows=w.candidates;
  const levelsOK=x=>['A_open','A61_daily','A55_C','A55_B','A61_C','A61_B'].includes(x.route)&&positive(x.price_cap)&&(!x.route.endsWith('_C')||positive(x.arm_price)&&x.arm_price<=x.reclaim_price)&&(!(/_[BC]$/.test(x.route))||positive(x.reclaim_price)&&x.reclaim_price<=x.price_cap);
  if(codes.length===rows.length&&codes.every((c,i)=>code(c)&&rows[i].code===c&&positive(rows[i].prior_mark)&&['original_rank','daily_rank','intraday_rank'].every(k=>rows[i][k]===(w[k].includes(c)?w[k].indexOf(c)+1:null))&&(!rows[i].original_price_observations||Array.isArray(rows[i].original_price_observations)&&rows[i].original_price_observations.every(levelsOK))))watch=w;
 }
 // Nominal original source limits are independent of the 12.5% historical
 // reconstruction scenario. Never turn them into physical orders.
 let sourceSizing=null;
 if(screenOK&&watch){
  const ss=screen.source_state;
  const h=ss.side_first<0&&(ss.repeat_allowed||!ss.side_used)?4:ss.side_first>=0&&ss.session_index===ss.side_first+1?3:0;
  if(Number.isFinite(ss.side_budget)&&ss.side_budget>=0&&h>0&&Number.isSafeInteger(watch.slots)&&watch.slots>0&&watch.slots<=h){
   sourceSizing={scope:'original_source_nominal_budget_ceiling',signal_date:date,trade_date:trade,
     original_tranche_fraction:ss.side_budget,original_tranche_slots:h,
     nominal_per_slot_fraction:ss.side_budget/h,source_inner_slots:watch.slots,
     exact_outer_quantity_verified:false,execution_ready:false,orders_published:false};
   const ev=watch.original_sizing_inputs;
   if(ev?.status==='prior_open_budget_captured'&&ev.signal_date===date&&ev.trade_date===trade&&readOnly(ev)&&ev.original_outer_quantity_verified===false&&ev.tranche_slots===h&&ev.opening_slots===watch.slots&&near(ev.tranche_fraction,ss.side_budget,1e-9)&&near(ev.prior_nav,ss.previous_nav,1e-7)&&near(ev.prior_cash,ss.cash,1e-7)&&finite(ev.opening_fraction)&&ev.opening_fraction>=0&&ev.opening_fraction<=1&&finite(ev.opening_per_slot_fraction)&&ev.opening_per_slot_fraction>=0&&ev.opening_per_slot_fraction<=sourceSizing.nominal_per_slot_fraction+1e-9&&near(ev.opening_budget_fraction,ev.opening_per_slot_fraction*watch.slots,1e-9)){
    sourceSizing.opening_inputs=ev;
    // The archived original-quantity projection converts raw source shares
    // to source units, then multiplies by the verified prior risk factor.
    // This does NOT select the prospective historical overlay policy.
    const state=cp.guard_b_source_state;
    if(state?.status==='shadow_state_reconciled'&&state.signal_date===date&&state.trade_date===trade&&readOnly(state)&&state.source==='Ratio175_2021_rebased_kernel'&&positive(state.quantity_scale)&&near(state.quantity_scale, state.reversal_cash_contract?.source_unit_scale,1e-9)&&positive(ev.prior_nav)&&near(ev.source_capital_basis_twd,ev.prior_nav*3e6,.02)&&ev.a65_risk_exponent===0){
      sourceSizing.raw_quantity_scale=state.quantity_scale;
    }
   }
  }
 }
 const t=cp?.guard_topup_source,f=t?.pending_flag_evidence,pre=t?.compiled_prefix_observations;
 const topup=sharedOK&&readOnly(t)&&t.signal_date===date&&t.trade_date===trade&&readOnly(f)&&f.status==='flags_captured'&&f.signal_date===date&&f.trade_date===trade&&readOnly(pre)&&pre.status==='observations_captured'&&pre.signal_date===date&&pre.trade_date===trade&&Array.isArray(f.held_codes)&&Array.isArray(pre.held)&&finite(f.target_fraction)&&f.target_fraction>=0&&f.target_fraction<=1&&positive(f.stock_cap)&&f.stock_cap<=1?{flags:f,holdings:pre.held}:null;
 const paths=plan.paths.map(p=>{
  const src=source.paths.find(x=>x.route===p.route),rows=src.rows,latest=rows.at(-1);
  // Verify each displayed original day, not just the latest account.
  for(const d of rows){
   if(!day(d.date)||!positive(d.nav_twd)||!finite(d.estimated_cash)||d.estimated_cash<0||!Array.isArray(d.holdings)||new Set(d.holdings.map(h=>h.code)).size!==d.holdings.length||d.holdings.some(h=>!code(h.code)||!positive(h.quantity)||!positive(h.mark))||!near(d.nav_twd,d.estimated_cash+d.holdings.reduce((s,h)=>s+h.quantity*h.mark,0)))fail('original daily accounting '+d.date);
  }
  const snaps=sharedOK?cp.snapshots:[],market=snaps?.at(-1)?.date===date?snaps.at(-1).market:null;
  const rec=p.holdings.filter(h=>h.sleeve==='recovery');
  const holdings=p.holdings.map(h=>{
   const c=plan.core_source_candidates.find(x=>x.code===h.code&&x.sleeve===h.sleeve);
   const core=src.core_preopen_state?.holdings?.find(x=>x.code===h.code);
   const rs=src.recovery_exit_state?.find(x=>x.code===h.code);
   let action='SOURCE_CONDITION_UNAVAILABLE',reason=null,basis=null;
   if(h.sleeve==='core'){
    if(c&&['HOLD','SELL_OPEN','SELL_LIMIT','SELL_MOC'].includes(c.method)){action=c.method;reason=c.reason||null;}
    if(positive(core?.state?.basis))basis=core.state.basis;
   }else if(h.sleeve==='recovery'){
    const event=recovery.historical_signals?.find(x=>x.date===rs?.signal_date&&x.accepted&&x.ranked.includes(h.code));
    const sig=snaps?.find(x=>x.date===rs?.signal_date)?.market;
    if(event&&positive(sig)&&positive(market)){
     const d=recoveryDecision({pending:rs.pending,market,signalMarket:sig,nextGate:plan.core_gate,coreCount:src.outer_state.core_count,recoveryCount:rec.length,heldSessions:h.holding_sessions});
     action=d.action;reason=d.open_reason;
    }
   }
   return {...h,action,reason,source_trigger:c?.trigger??null,source_basis:basis,
     topup_pending:!!(h.sleeve==='core'&&topup?.flags.enabled&&topup.flags.rebalance&&topup.flags.held_codes.includes(h.code))};
  });
  const tx=[...src.core_transactions.map(x=>({...x,sleeve:'core',model_quantity:x.equivalent_shares})),...src.recovery_transactions.map(x=>({...x,sleeve:'recovery',model_quantity:x.quantity})),...(src.research_reversal_transactions??[]).map(x=>({...x,sleeve:'reversal',model_quantity:x.equivalent_shares}))];
  if(tx.some(x=>!day(x.date)||x.date>date||x.date<=source.anchor||!code(x.code)||!positive(x.model_quantity)||!positive(x.price)||!['BUY','SELL'].includes(x.action)))fail('original transaction schema');
  const transactions=tx.sort((a,b)=>a.date.localeCompare(b.date)).map(x=>{
   const session=src.paper_sessions?.find(d=>d.date===x.date);
   const matches=session?.event_sequence_verified===true?session.source_events.filter(e=>e.code===x.code&&e.action===x.action&&near(e.price,x.price,1e-5)&&near(e.quantity,x.model_quantity,1e-5)):[];
   return {...x,model_time:matches.length===1?matches[0].time:null};
  });
  return {route:p.route,nav:latest.nav_twd,cash:latest.estimated_cash,holdings,transactions,daily:rows,
   recovery_candidates:p.recovery_candidates,recovery_inventory_allows:p.recovery_inventory_allows};
 });
 return {schema:1,scope:'original_guard_b_source_view',status:'original_source_current',signal_date:date,trade_date:trade,source_sha256:plan.source_sha256,
  execution_ready:false,orders_published:false,quantity_kind:'fractional_equivalent_model',core_gate:plan.core_gate,recovery_signal:plan.recovery_signal,
  reversal_watch:plan.original_reversal_watch,core_candidates:plan.core_source_candidates,watchlist:watch,source_sizing:sourceSizing,topup,paths,
  requires_session_market_data:true,integer_execution_verified:false};
}
