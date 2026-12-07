/** Verified conditional research model; never a broker order generator. */
export function buildNextSession(p,c,r){
 const fail=m=>{throw Error('Guard B plan: '+m)};
 const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
 if(!p||!c||!r||!date(p.signal_date)||!date(p.trade_date)||p.trade_date<=p.signal_date||p.model!=='Guard10-B'||p.scope!=='frozen_order_conditional_replay'||p.original_checkpoint_parity!==true||p.execution_ready!==false||p.orders_published!==false||p.limits_verified_against_vendor!==true||p.signal_date!==c.full_market_last_verified||p.trade_date!==c.next_exchange_trade_date||p.source_sha256!==c.sha256_gzip||c.private_storage_verified!==true||c.private_storage_as_of!==p.signal_date)fail('source/date/parity');
 if(r.model!=='Guard10-B'||r.scope!=='frozen_recovery_signal_only'||r.original_checkpoint_parity!==true||r.signal_date!==p.signal_date||r.trade_date!==p.trade_date||r.source_sha256!==p.source_sha256||r.latest?.date!==p.signal_date||typeof r.latest.accepted!=='boolean')fail('recovery signal');
 const core=p.next_core_source;
 if(typeof core?.gate!=='boolean'||typeof core.reversal_watch!=='boolean'||!Array.isArray(core.candidates)||!Number.isFinite(core.outer_target)||core.outer_target<0||core.outer_target>1||!Array.isArray(p.paths)||p.paths.length!==2||!['OHLC','OLHC'].every(k=>p.paths.some(x=>x.route===k)))fail('core signal/path');
 const coreEntries=core.candidates.filter(x=>typeof x.method==='string'&&x.method.startsWith('BUY_'));
 const paths=p.paths.map(x=>{
  const rows=x.rows,last=rows?.at(-1);
  if(!Array.isArray(rows)||!rows.length||last?.date!==p.signal_date||rows.some((d,i)=>!date(d.date)||d.date<= (i?rows[i-1].date:p.anchor)||d.date>p.signal_date)||!Number.isFinite(last.nav_twd)||last.nav_twd<=0||!Number.isFinite(last.estimated_cash)||last.estimated_cash<0||!Array.isArray(last.holdings)||last.holdings.length>8||new Set(last.holdings.map(h=>h.code)).size!==last.holdings.length||!Array.isArray(x.next_recovery_candidates)||typeof x.next_recovery_allowed_by_inventory!=='boolean')fail('account snapshot');
  const positive=n=>Number.isFinite(n)&&n>0;
  let value=0;
  const holdings=last.holdings.map(h=>{
   if(!/^\d{4}$/.test(h.code)||!['core','recovery'].includes(h.sleeve)||!positive(h.quantity)||!positive(h.mark)||!positive(h.weight)||h.weight>.300000001||!date(h.entry_date??h.last_buy_date)||(h.entry_date??h.last_buy_date)>p.signal_date||!positive(h.entry_price??h.last_buy_price)||!positive(h.stop))fail('holding protection');
   value+=h.quantity*h.mark;
   if(Math.abs(h.quantity*h.mark/last.nav_twd-h.weight)>1e-7)fail('weight mismatch');
   const entry=h.entry_date??h.last_buy_date;
   const elapsed=h.sleeve==='recovery'?rows.filter(d=>d.date>=entry).length:null;
   return {code:h.code,sleeve:h.sleeve,model_quantity:h.quantity,entry_date:entry,entry_price:h.entry_price??h.last_buy_price,mark:h.mark,weight:h.weight,base_stop:h.stop,holding_sessions:elapsed,exit_rule:h.sleeve==='recovery'?'RECOVERY_NET_STOP_MARKET_FAILURE_OR_15_SESSIONS':'CORE_FROZEN_RISK_RULES_AND_SOURCE_EXIT',fixed_take_profit:null};
  });
  if(Math.abs(last.nav_twd-last.estimated_cash-value)>.02)fail('cash reconciliation');
  if(![x.guard06_cap_next,x.guard10_floor_next].every(n=>Number.isFinite(n)&&n>=0&&n<=1))fail('allocation bounds');
  return {route:x.route,model_nav:last.nav_twd,model_cash:last.estimated_cash,holdings,guard06_cap:x.guard06_cap_next,guard10_floor:x.guard10_floor_next,recovery_candidates:x.next_recovery_candidates,recovery_inventory_allows:x.next_recovery_allowed_by_inventory,core_pending:x.core_pending};
 });
 const screen=core.reversal_source_screen;
 const screenValid=screen?.schema===1&&screen.scope==='pending_session_source_reversal_screen'&&screen.status==='screen_available'&&screen.exact_entry_verified===false&&screen.execution_ready===false&&screen.orders_published===false&&typeof screen.opening_screen==='boolean'&&typeof screen.intraday_screen==='boolean';
 const reversalScreen=screenValid?screen:{schema:1,status:'unverified',reason:'original_reversal_source_missing_or_invalid',execution_ready:false,orders_published:false};
 // A positive source screen is not an entry, but must prevent "no new signal".
 const reversalPossible=core.reversal_watch||Boolean(screenValid&&(screen.opening_screen||screen.intraday_screen));
 const noNew=coreEntries.length===0&&!reversalPossible&&!r.latest.accepted&&paths.every(x=>x.recovery_candidates.length===0);
 return {schema:1,model:'Guard10-B',scope:'verified_conditional_next_session',status:'conditional_plan_ready',signal_date:p.signal_date,trade_date:p.trade_date,source_sha256:p.source_sha256,original_checkpoint_parity:true,minute_stock_days:p.minute_stock_days,price_limit_pairs:p.price_limit_pairs,execution_ready:false,orders_published:false,physical_account_verified:false,independent_core_verified:false,quantity_kind:'fractional_equivalent_model',no_new_entry_signal:noNew,core_gate:core.gate,core_source_target:core.outer_target,core_source_candidates:core.candidates,original_reversal_watch:reversalPossible,original_reversal_screen:reversalScreen,recovery_signal:r.latest,paths};
}
