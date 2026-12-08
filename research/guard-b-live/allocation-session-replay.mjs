// Hypothetical research continuation only. No production order, timing or actual quote authorization.
export function replayAllocationSession(state,plan,market,calendar){
 const fail=m=>{throw Error('allocation continuation: '+m)},finite=x=>typeof x==='number'&&Number.isFinite(x),positive=x=>finite(x)&&x>0;
 if([state,plan,market].some(x=>x?.hypothetical!==true||x.execution_ready!==false||x.orders_published!==false)||!['OHLC','OLHC'].includes(state.route)||plan.route!==state.route||market.route!==state.route)fail('research provenance');
 if(!Array.isArray(calendar)||calendar.some((d,i)=>typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d)||(i&&d<=calendar[i-1])))fail('calendar');
 const idx=calendar.indexOf(state.as_of);
 if(idx<0||calendar[idx+1]!==plan.trade_date||plan.signal_date!==state.as_of||market.trade_date!==plan.trade_date||market.phase!=='hypothetical_next_session_match')fail('noncausal or missing session');
 if(!Array.isArray(state.holdings)||!finite(state.cash)||state.cash<0||!positive(state.peak_nav)||!positive(state.nav))fail('state');
 const holds=new Map(state.holdings.map(h=>[h.code,{...h}]));
 if(holds.size!==state.holdings.length||holds.size>8||[...holds.values()].some(h=>!/^\d{4}$/.test(h.code)||!['core','recovery','reversal','side'].includes(h.sleeve)||!Number.isSafeInteger(h.shares)||h.shares<=0||!positive(h.mark)))fail('holdings');
 const previous=state.cash+[...holds.values()].reduce((s,h)=>s+h.shares*h.mark,0);
 if(Math.abs(previous-state.nav)>.01||state.peak_nav+1e-6<state.nav)fail('prior account');
 if(!Array.isArray(plan.targets)||new Set(plan.targets.map(t=>t.code)).size!==plan.targets.length)fail('targets');
 for(const t of plan.targets){const h=holds.get(t.code);if(!h||h.sleeve!=='core'||!Number.isSafeInteger(t.target_shares)||t.target_shares<0||t.actual_model_shares!==h.shares)fail('stale inventory or unsupported target');}
 const marks=market.marks,close=market.close_marks;
 if(!marks||!close||[...holds.keys()].some(c=>!positive(marks[c])||!positive(close[c])))fail('missing mark');
 for(const t of plan.targets){const q=market.quotes?.[t.code];if(q&&(q.kind!=='hypothetical_odd_lot_match'||q.trade_date!==market.trade_date||q.price!==marks[t.code]||!positive(q.lower)||!positive(q.upper)||q.upper<=q.lower||q.price<q.lower||q.price>q.upper||!Number.isSafeInteger(q.available_shares)||q.available_shares<0))fail('invalid quote');}
 let cash=state.cash;const nav=()=>cash+[...holds.values()].reduce((s,h)=>s+h.shares*marks[h.code],0),start=nav(),events=[];
 // Research assumption: sell first, then explicit source target order.
 const ordered=plan.targets.slice().sort((a,b)=>Number(a.target_shares>=holds.get(a.code).shares)-Number(b.target_shares>=holds.get(b.code).shares));
 for(const t of ordered){
  const h=holds.get(t.code),delta=t.target_shares-h.shares,wanted=Math.abs(delta),action=delta<0?'SELL':'BUY',q=market.quotes?.[t.code];
  const record=(reason,shares=0,price=null,fee=0)=>events.push({code:t.code,action,requested_shares:wanted,simulated_shares:shares,remaining_shares:wanted-shares,target_shares:t.target_shares,price,fee,cash_after:cash,reason});
  if(!wanted){record('no_delta');continue}
  if(!q){record('no_scenario_quote');continue}
  if(action==='BUY'&&q.price>=q.upper-1e-8){record('limit_up_blocked');continue}
  if(action==='SELL'&&q.price<=q.lower+1e-8){record('limit_down_blocked');continue}
  const rate=action==='BUY'?.0014275:.0044275;
  let shares=Math.min(wanted,q.available_shares);
  if(action==='BUY'){
   const byCash=Math.floor(cash/(q.price*(1+rate))+1e-10);
   const byWeight=Math.max(0,Math.floor((.30*nav()-h.shares*q.price)/(q.price*(1+.30*rate))+1e-10));
   const other=[...holds.values()].filter(x=>x.code!==h.code).reduce((m,x)=>Math.max(m,x.shares*marks[x.code]),0);
   const byOther=Math.max(0,Math.floor((nav()-other/.30)/(q.price*rate)+1e-10));
   shares=Math.min(shares,byCash,byWeight,byOther);
  }else shares=Math.min(shares,h.shares);
  if(shares<=0){record('cash_weight_or_liquidity_blocked');continue}
  const fee=shares*q.price*rate;
  cash+=action==='SELL'?shares*q.price-fee:-shares*q.price-fee;
  h.shares+=action==='BUY'?shares:-shares;
  if(!h.shares)holds.delete(h.code);
  if(cash< -1e-7||action==='BUY'&&[...holds.values()].some(x=>x.shares*marks[x.code]>.30*nav()+1e-7))fail('post-fill cap');
  record(shares===wanted?'simulated_complete':'simulated_partial_no_reallocation',shares,q.price,fee);
 }
 const fees=events.reduce((s,e)=>s+e.fee,0);
 if(Math.abs(nav()-(start-fees))>.0001)fail('execution accounting');
 const holdings=[...holds.values()].map(h=>({...h,mark:close[h.code],market_value:h.shares*close[h.code]}));
 const stock_value=holdings.reduce((s,h)=>s+h.market_value,0),end=cash+stock_value,peak=Math.max(state.peak_nav,end);
 if(!positive(end))fail('close NAV');
 return {schema:1,scope:'research_allocation_session',route:state.route,as_of:plan.trade_date,hypothetical:true,execution_ready:false,orders_published:false,production_policy_changed:false,cash,stock_value,nav:end,peak_nav:peak,daily_return:end/state.nav-1,drawdown:end/peak-1,fees,events,holdings,closing_cap_breaches:holdings.filter(h=>h.market_value>end*.30+1e-7).map(h=>h.code),unfilled_policy:'expire_and_recompute_next_signal',priority:'sell_first_then_source_order_research_only'};
}
export function seedAllocationState(audit,route){
 if(audit?.model!=='GuardB-Ratio175-v1'||audit.execution_ready!==false||audit.orders_published!==false||audit.status!=='confirmed_model_events_reconciled_allocation_pending')throw Error('candidate provenance');
 const b=audit.models.find(m=>m.route===route)?.ledger;
 if(!b||b.as_of!==audit.signal_date||b.execution_ready!==false)throw Error('candidate ledger');
 return {route,as_of:b.as_of,hypothetical:true,execution_ready:false,orders_published:false,cash:b.cash,nav:b.nav,peak_nav:b.nav/(1+b.drawdown),holdings:b.holdings.map(h=>({...h}))};
}
