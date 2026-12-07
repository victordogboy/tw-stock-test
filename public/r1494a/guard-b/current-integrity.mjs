// Check the current published model separately from the archived initial audit.
// This checks accounting and provenance, never brokerage fills or order readiness.
export function currentIntegrity(coverage, original, integer, next, action, physical) {
 const errors=[];
 const check=(ok,code)=>{if(!ok)errors.push(code)};
 const date=coverage?.full_market_last_verified, trade=coverage?.next_exchange_trade_date, hash=coverage?.sha256_gzip;
 check(coverage?.private_storage_verified===true&&coverage.private_storage_as_of===date,'market_cache');
 check(original?.signal_date===date&&original.trade_date===trade&&original.source_sha256===hash&&original.original_checkpoint_parity===true,'original_replay');
 check(integer?.status==='conditional_integer_ledger_ready'&&integer.as_of===date&&integer.trade_date===trade&&integer.source_sha256===hash,'integer_ledger');
 check(next?.status==='conditional_plan_ready'&&next.signal_date===date&&next.trade_date===trade&&next.source_sha256===hash,'next_plan');
 check(action?.status==='conditional_actions_ready'&&action.signal_date===date&&action.trade_date===trade&&action.source_sha256===hash,'action_plan');
 for(const route of ['OHLC','OLHC']) {
  const source=original?.paths?.find(p=>p.route===route), book=integer?.models?.find(p=>p.route===route), plan=action?.paths?.find(p=>p.route===route);
  const last=book?.daily?.at(-1), end=source?.rows?.at(-1);
  check(!!last&&last.date===date&&book.as_of===date&&end?.date===date&&source.rows.length===book.daily.length&&book.daily.every((d,i)=>d.date===source.rows[i].date),route+'_sessions');
  check(!!last&&Number.isFinite(last.cash)&&last.cash>=0&&Number.isFinite(last.stock_value)&&Math.abs(last.cash+last.stock_value-last.nav)<.01&&last.holdings.every(h=>Number.isSafeInteger(h.shares)&&h.shares>0&&h.market_value>=0),route+'_accounting');
  check(!!last&&!!plan&&Math.abs(last.cash-plan.model_cash)<.01&&Math.abs(last.nav-plan.model_nav)<.01&&plan.positions.length===last.holdings.length&&plan.positions.every(h=>last.holdings.some(x=>x.code===h.code&&x.sleeve===h.sleeve&&x.shares===h.shares)),route+'_plan_inventory');
 }
 const modelReconciled=errors.length===0;
 const physicalReconciled=modelReconciled&&['opening_execution_reconciled','chronological_model_reconciled'].includes(physical?.status)&&physical.as_of===date&&physical.source_sha256===hash;
 return {modelReconciled,physicalReconciled,errors,physicalReason:physicalReconciled?null:physical?.reason||'成交時序／股數尚未取得獨立證明',tradeDate:trade,signalDate:date};
}
