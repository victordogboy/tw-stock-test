// Research-only conversion of frozen close targets to hypothetical integer fills.
// No production policy or actual odd-lot quote provenance is asserted.
export function replayAllocationScenario(audit,route,scenario){
 const fail=m=>{throw Error('allocation scenario: '+m)};
 const finite=x=>typeof x==='number'&&Number.isFinite(x);
 if(audit?.model!=='GuardB-Ratio175-v1'||audit.status!=='confirmed_model_events_reconciled_allocation_pending'||audit.execution_ready!==false||audit.orders_published!==false||audit.production_policy_changed!==false||scenario?.trade_date!==audit.trade_date||scenario?.mode!=='research_next_session_odd_lot'||scenario?.hypothetical!==true)fail('candidate scope/date');
 const model=audit.models.find(m=>m.route===route),ledger=model?.ledger;
 if(!ledger||ledger.as_of!==audit.signal_date||model.allocation?.status!=='unexecuted_target_gap'||!finite(ledger.cash)||ledger.cash<0||!Array.isArray(ledger.holdings))fail('base ledger');
 const holds=new Map(ledger.holdings.map(h=>[h.code,{...h}]));
 if(holds.size!==ledger.holdings.length||holds.size>8||ledger.holdings.some(h=>!Number.isSafeInteger(h.shares)||h.shares<=0||!finite(h.mark)||h.mark<=0))fail('inventory');
 const targets=model.allocation.targets;
 if(!Array.isArray(targets)||new Set(targets.map(t=>t.code)).size!==targets.length)fail('targets');
 const marks=scenario.marks;
 if(!marks||[...holds.keys()].some(c=>!finite(marks[c])||marks[c]<=0))fail('same-scenario marks missing');
 let cash=ledger.cash;
 const nav=()=>cash+[...holds.values()].reduce((s,h)=>s+h.shares*marks[h.code],0);
 const startNav=nav(),events=[];
 if(!finite(startNav)||startNav<=0)fail('NAV');
 for(const t of targets){
  const h=holds.get(t.code);
  if(!h||h.sleeve!=='core'||t.actual_model_shares!==h.shares||!Number.isSafeInteger(t.target_shares)||t.target_shares<h.shares||t.unexecuted_delta_shares!==t.target_shares-h.shares||t.action_status!=='target_only_not_order')fail('unsupported target or inventory mismatch');
  const wanted=t.target_shares-h.shares,q=scenario.quotes?.[t.code];
  const record=(reason,shares=0,price=null,fee=0)=>events.push({code:t.code,target_shares:t.target_shares,requested_shares:wanted,simulated_shares:shares,remaining_shares:wanted-shares,price,fee,cash_after:cash,reason});
  if(!wanted){record('no_delta');continue}
  if(!q){record('no_scenario_quote');continue}
  if(q.trade_date!==audit.trade_date||q.kind!=='hypothetical_odd_lot_match'||![q.price,q.lower,q.upper].every(finite)||q.lower<=0||q.upper<=q.lower||q.price<q.lower||q.price>q.upper||q.price!==marks[t.code]||!Number.isSafeInteger(q.available_shares)||q.available_shares<0)fail('invalid quote or inconsistent mark');
  if(q.price>=q.upper-1e-8){record('limit_up_blocked');continue}
  const rate=.0014275;
  const byCash=Math.floor(cash/(q.price*(1+rate))+1e-10);
  const byWeight=Math.max(0,Math.floor((.30*nav()-h.shares*q.price)/(q.price*(1+.30*rate))+1e-10));
  const shares=Math.min(wanted,q.available_shares,byCash,byWeight);
  if(shares<=0){record('cash_weight_or_liquidity_blocked');continue}
  const fee=shares*q.price*rate;
  cash-=shares*q.price+fee;h.shares+=shares;
  if(cash< -1e-7||h.shares*q.price>nav()*.30+1e-7)fail('post-fill cap');
  record(shares===wanted?'simulated_complete':'simulated_partial_no_reallocation',shares,q.price,fee);
 }
 const totalFees=events.reduce((s,e)=>s+e.fee,0);
 if(Math.abs(nav()-(startNav-totalFees))>.0001)fail('accounting');
 return {schema:1,scope:'research_allocation_execution_scenario',route,signal_date:audit.signal_date,trade_date:audit.trade_date,hypothetical:true,execution_ready:false,orders_published:false,production_policy_changed:false,priority:'source_target_order_research_only',cash,nav:nav(),fees:totalFees,events,holdings:[...holds.values()].map(h=>({...h,mark:marks[h.code],market_value:h.shares*marks[h.code]}))};
}
