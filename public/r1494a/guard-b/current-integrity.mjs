// Verify every published session and fill; provenance alone cannot certify the ledger.
// This is a paper-model reconciliation, never brokerage execution readiness.
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const close=(a,b,t=.01)=>finite(a)&&finite(b)&&Math.abs(a-b)<t;
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
const arr=x=>Array.isArray(x)?x:[];
const key=h=>h.sleeve+':'+h.code;
const validHolding=h=>/^\d{4}$/.test(h?.code)&&['core','recovery','side','reversal'].includes(h.sleeve)&&Number.isSafeInteger(h.shares)&&h.shares>0&&finite(h.mark)&&h.mark>0&&close(h.market_value,h.shares*h.mark);
function holdingsMatch(a,b){
 return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&new Set(a.map(key)).size===a.length&&new Set(b.map(key)).size===b.length&&a.every(h=>{const x=b.find(z=>key(z)===key(h));return validHolding(h)&&validHolding(x??{})&&x.shares===h.shares&&close(x.mark,h.mark,1e-5)&&close(x.market_value,h.market_value)});
}
function accounting(d){
 return !!d&&Array.isArray(d.holdings)&&new Set(d.holdings.map(key)).size===d.holdings.length&&new Set(d.holdings.map(h=>h.code)).size<=8&&d.holdings.every(validHolding)&&finite(d.cash)&&d.cash>=0&&finite(d.nav)&&d.nav>0&&close(d.stock_value,d.holdings.reduce((v,h)=>v+h.market_value,0))&&close(d.nav,d.cash+d.stock_value);
}
export function physicalLedgerMatches(book,physical){
 if(!book||!physical||physical.execution_ready!==false||physical.orders_published!==false||physical.anchor!==book.anchor||physical.as_of!==book.as_of||!close(physical.seed,book.seed)||!Array.isArray(book.daily)||!Array.isArray(physical.daily)||book.daily.length!==physical.daily.length||!Array.isArray(book.orders)||!Array.isArray(physical.orders)||book.orders.length!==physical.orders.length)return false;
 if(!book.daily.every((d,i)=>{const p=physical.daily[i];return accounting(d)&&accounting(p)&&d.date===p.date&&close(d.cash,p.cash)&&close(d.stock_value,p.stock_value)&&close(d.nav,p.nav)&&close(d.daily_return,p.daily_return,1e-9)&&close(d.drawdown,p.drawdown,1e-9)&&holdingsMatch(d.holdings,p.holdings)}))return false;
 return book.orders.every((o,i)=>{const p=physical.orders[i];return p&&['id','date','code','sleeve','action','shares'].every(k=>p[k]===o[k])&&close(p.fee,o.fee)&&close(p.cash_after,o.cash_after)&&(o.action==='NOT_FILLED'?o.shares===0&&p.status==='not_filled':p.status==='filled'&&close(p.price,o.price,1e-6))});
}
export function currentIntegrity(coverage, original, integer, next, action, physical) {
 const errors=[],physicalErrors=[];
 const check=(ok,code)=>{if(!ok)errors.push(code)};
 const date=coverage?.full_market_last_verified, trade=coverage?.next_exchange_trade_date, hash=coverage?.sha256_gzip;
 check(validDate(date)&&validDate(trade)&&date<trade&&typeof hash==='string'&&/^[0-9a-f]{64}$/.test(hash)&&coverage?.private_storage_verified===true&&coverage.private_storage_as_of===date,'market_cache');
 const fresh=(x,day)=>!!x&&day===date&&x.trade_date===trade&&x.source_sha256===hash&&x.execution_ready===false&&x.orders_published===false;
 check(fresh(original,original?.signal_date)&&original.original_checkpoint_parity===true,'original_replay');
 check(fresh(integer,integer?.as_of)&&integer.status==='conditional_integer_ledger_ready','integer_ledger');
 check(fresh(next,next?.signal_date)&&next.status==='conditional_plan_ready','next_plan');
 check(fresh(action,action?.signal_date)&&action.status==='conditional_actions_ready','action_plan');
 // When newly captured frozen evidence exists, a same-date stale action plan
 // must not be certified merely because prices, holdings and cash still match.
 const sourceScreen=original?.next_core_source?.reversal_source_screen;
 if(sourceScreen?.status==='screen_available'){
  const matchScreen=x=>x?.status==='screen_available'&&x.schema===sourceScreen.schema&&x.execution_ready===false&&x.orders_published===false&&x.exact_entry_verified===false&&x.opening_screen===sourceScreen.opening_screen&&x.intraday_screen===sourceScreen.intraday_screen&&x.source_state?.episode_id===sourceScreen.source_state?.episode_id;
  check(matchScreen(next?.original_reversal_screen)&&matchScreen(action?.original_reversal_screen)&&next.original_reversal_watch===action.reversal_watch&&next.no_new_entry_signal===action.no_new_entry_signal,'original_reversal_screen_mismatch');
 }
 const physicalCurrent=fresh(physical,physical?.as_of)&&physical.signal_date===date&&physical.model_event_sequence_verified===true&&['opening_execution_reconciled','chronological_model_reconciled'].includes(physical.status);
 if(!physicalCurrent)physicalErrors.push('physical_provenance');
 for(const route of ['OHLC','OLHC']) {
  const source=arr(original?.paths).find(p=>p.route===route), book=arr(integer?.models).find(p=>p.route===route), plan=arr(action?.paths).find(p=>p.route===route), nextRoute=arr(next?.paths).find(p=>p.route===route), physicalRoute=arr(physical?.models).find(p=>p.route===route);
  const days=arr(book?.daily), rows=arr(source?.rows),last=days.at(-1),end=rows.at(-1);
  check(!!last&&last.date===date&&book.as_of===date&&end?.date===date&&rows.length===days.length&&days.every((d,i)=>d.date===rows[i].date&&validDate(d.date)&&(i===0||d.date>days[i-1].date)),route+'_sessions');
  check(days.length>0&&days.every(accounting),route+'_accounting');
  const positions=arr(plan?.positions);
  check(!!last&&!!plan&&close(last.cash,plan.model_cash)&&close(last.nav,plan.model_nav)&&positions.length===arr(last.holdings).length&&new Set(positions.map(key)).size===positions.length&&positions.every(h=>arr(last.holdings).some(x=>key(x)===key(h)&&x.shares===h.shares&&close(x.mark,h.prior_close,1e-5))),route+'_plan_inventory');
  check(!!nextRoute&&arr(nextRoute.holdings).length===positions.length&&positions.every(h=>arr(nextRoute.holdings).some(x=>key(x)===key(h)&&close(x.mark,h.prior_close,1e-5)&&close(x.base_stop,h.base_stop,1e-5))),route+'_next_plan_protection');
  if(source?.core_preopen_state?.restore_state_schema===1){
   const snapshots=arr(source.core_preopen_state.holdings);
   const core=positions.filter(h=>h.sleeve==='core'&&h.action==='CORE_LIFECYCLE_CONDITIONAL');
   check(core.every(h=>{
    const snapshot=snapshots.find(x=>x.code===h.code),cap=snapshot?.restore_state,rs=h.restoration?.quantity_basis;
    if(!cap||cap.source!=='frozen_run_recent_readonly_capture_v1')return false;
    if(h.restoration?.status==='unverified'||h.restoration?.reason==='pending_sell')return h.restoration.execution_ready===false&&h.restoration.orders_published===false;
    if(!rs||rs.source!==cap.source)return false;
    return close(rs.inner_target_quantity,cap.target_quantity,1e-10)&&close(rs.inner_current_quantity,snapshot.state?.quantity,1e-10)&&close(rs.inner_cash_at_close,cap.inner_cash_at_close,1e-9)&&close(rs.inner_units_to_prior_risk_equivalent_shares,cap.prior_outer_risk/cap.inner_nav_at_close*cap.account_scale,1e-7)&&rs.requires_cash_at_event===true&&h.restoration.execution_ready===false&&h.restoration.orders_published===false;
   }),route+'_restoration_capture_mismatch');
  }
  if(!physicalLedgerMatches(book,physicalRoute))physicalErrors.push(route+'_physical_ledger');
 }
 const modelReconciled=errors.length===0;
 const physicalReconciled=modelReconciled&&physicalErrors.length===0;
 return {modelReconciled,physicalReconciled,errors,physicalErrors,physicalReason:physicalReconciled?null:physical?.reason||physicalErrors.join('、')||'模型帳本未通過核對',tradeDate:trade,signalDate:date};
}
