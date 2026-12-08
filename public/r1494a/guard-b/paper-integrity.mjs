// Independent integer paper account acceptance; legacy virtual parity is separate.
export function paperIntegrity(c,plan,history,continuation){
 const errors=[],check=(ok,id)=>{if(!ok)errors.push(id)},arr=x=>Array.isArray(x)?x:[],near=(a,b,t=.01)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<t;
 const date=c?.full_market_last_verified,trade=c?.next_exchange_trade_date,hash=c?.sha256_gzip;
 const fresh=x=>x&&typeof hash==='string'&&/^[0-9a-f]{64}$/.test(hash)&&x.source_sha256===hash&&x.trade_date===trade&&x.execution_ready===false&&x.orders_published===false;
 check(typeof date==='string'&&typeof trade==='string'&&date<trade&&c.private_storage_verified===true&&c.private_storage_as_of===date,'market');
 check(fresh(plan)&&plan.status==='paper_plan_ready'&&plan.signal_date===date,'plan');
 check(fresh(history)&&history.status==='paper_history_ready'&&history.as_of===date,'history');
 check(fresh(continuation)&&continuation.as_of===date&&continuation.signal_date===date&&['awaiting_trade_session','paper_next_plan_ready'].includes(continuation.status),'continuation');
 const key=h=>h.sleeve+':'+h.code;
 check(arr(plan?.paths).length===2&&arr(history?.models).length===2,'route_count');
 for(const route of ['OHLC','OLHC']){
  const p=arr(plan?.paths).find(x=>x.route===route),m=arr(history?.models).find(x=>x.route===route),last=arr(m?.daily).at(-1);
  if(!p||!m||!last){errors.push(route+'_missing');continue;}
  const holdings=arr(last.holdings),positions=arr(p.positions);
  check(last.date===date&&m.as_of===date&&near(last.cash,p.opening_cash)&&near(last.nav,p.opening_nav)&&near(last.cash+last.stock_value,last.nav)&&near(last.stock_value,holdings.reduce((v,h)=>v+h.market_value,0))&&last.cash>=0,route+'_account');
  check(Array.isArray(p.positions)&&Array.isArray(last.holdings)&&positions.length===holdings.length&&positions.length<=8&&new Set(positions.map(key)).size===positions.length&&new Set(positions.map(h=>h.code)).size===positions.length&&new Set(holdings.map(key)).size===holdings.length&&positions.every(h=>holdings.some(x=>key(x)===key(h)&&Number.isSafeInteger(h.shares)&&h.shares>0&&x.shares===h.shares&&near(x.avg,h.avg,1e-5)&&near(x.mark,h.mark,1e-5)&&near(x.market_value,h.shares*h.mark)&&h.risk?.shares===h.shares&&h.risk?.execution_ready===false&&h.risk?.orders_published===false)),route+'_inventory');
  check(Array.isArray(p.allocation)&&p.allocation.length===0&&positions.every(h=>h.target===h.shares&&h.delta===0),route+'_virtual_allocation');
  const entries=p.entries??[];
  check(Array.isArray(entries)&&new Set(entries.map(e=>e.code+':'+e.sleeve)).size===entries.length&&entries.every(e=>['NEW_ENTRY','RESTORATION'].includes(e.kind)&&e.expires===trade&&Number.isFinite(e.max_budget)&&e.max_budget>0&&(e.kind==='NEW_ENTRY'?!positions.some(h=>h.code===e.code)&&plan.no_new_entry_signal!==true:positions.some(h=>h.code===e.code&&h.sleeve===e.sleeve&&h.risk?.restoration?.status==='conditional'))),route+'_entry_authorization');
 }
 return {ok:errors.length===0,errors,signalDate:date,tradeDate:trade};
}
