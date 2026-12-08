// Read-only, dated, partial model ledger. Never converts allocation targets to orders.
export function buildBlockedSnapshot(c,p,b,a,n,route="OLHC"){
 const fail=m=>{throw Error("部分帳本核對："+m)},finite=x=>typeof x==="number"&&Number.isFinite(x),near=(x,y,t=.011)=>finite(x)&&finite(y)&&Math.abs(x-y)<=t;
 const date=c.full_market_last_verified,trade=c.next_exchange_trade_date,sha=c.sha256_gzip;
 const fresh=x=>x?.signal_date===date&&x.trade_date===trade&&x.source_sha256===sha&&x.execution_ready===false&&x.orders_published===false;
 if(c.private_storage_verified!==true||c.private_storage_as_of!==date||!fresh(p)||p.status!=="blocked"||!fresh(a)||a.model!=="GuardB-Ratio175-v1"||a.status!=="confirmed_model_events_reconciled_allocation_pending"||a.production_policy_changed!==false||!fresh(n)||n.status!=="conditional_plan_ready"||n.original_checkpoint_parity!==true)fail("來源或日期不一致");
 const sessions=c.days.filter(d=>["cached","available"].includes(d.state)&&d.date<=date).map(d=>d.date);
 if(b.status!=="conditional_integer_ledger_ready"||b.execution_ready!==false||b.orders_published!==false||b.as_of!==a.prior_verified_ledger_date||b.trade_date!==date||sessions.at(-1)!==date||sessions.at(-2)!==b.as_of)fail("前日帳本不一致");
 const prev=b.models.find(m=>m.route===route),model=a.models.find(m=>m.route===route),next=n.paths.find(m=>m.route===route),last=prev?.daily?.at(-1),ledger=model?.ledger;
 if(!last||last.date!==b.as_of||!ledger||ledger.as_of!==date||ledger.execution_ready!==false||!next||!near(last.cash+last.stock_value,last.nav)||!near(ledger.cash+ledger.stock_value,ledger.nav))fail("帳本格式");
 const holds=new Map(last.holdings.map(h=>[h.code,{...h}]));
 let cash=last.cash;
 const events=ledger.verified_model_events;
 if(!Array.isArray(events)||!events.length)fail("無獨立事件");
 for(const e of events){
  const h=holds.get(e.code);
  if(e.date!==date||e.action!=="SELL"||!h||h.sleeve!==e.sleeve||!Number.isSafeInteger(e.shares)||e.shares<1||e.shares!==h.shares||!finite(e.lower)||!finite(e.upper)||!(e.price>e.lower&&e.price<=e.upper)||e.model_time_not_tick_verified!==true||!near(e.fee,e.price*e.shares*.0044275))fail("事件不一致");
  cash+=e.price*e.shares-e.fee;holds.delete(e.code);
  if(!near(cash,e.cash_after))fail("現金事件不一致");
 }
 if(!near(cash,ledger.cash)||holds.size!==ledger.holdings.length||holds.size!==next.holdings.length||holds.size>8)fail("現金或庫存差異");
 const lots=new Map();
 for(const e of prev.orders){
  if(e.action==="NOT_FILLED")continue;
  if(!Number.isSafeInteger(e.shares)||e.shares<=0||!near(e.gross,e.price*e.shares)||!finite(e.fee))fail("歷史成交格式");
  const key=e.sleeve+":"+e.code,lot=lots.get(key);
  if(e.action==="BUY")lots.set(key,{shares:(lot?.shares??0)+e.shares,cost:(lot?.cost??0)+e.gross+e.fee,first:lot?.first??e.price});
  else if(e.action==="SELL"&&lot&&lot.shares>=e.shares){lot.cost*=1-e.shares/lot.shares;lot.shares-=e.shares;if(!lot.shares)lots.delete(key);}
  else fail("歷史成本不一致");
 }
 const targets=model.allocation.targets;
 if(!Array.isArray(targets)||new Set(targets.map(t=>t.code)).size!==targets.length)fail("目標格式");
 const rows=ledger.holdings.map(h=>{
  const old=holds.get(h.code),ref=next.holdings.find(x=>x.code===h.code),lot=lots.get(h.sleeve+":"+h.code),t=targets.find(x=>x.code===h.code);
  if(!old||old.sleeve!==h.sleeve||old.shares!==h.shares||!Number.isSafeInteger(h.shares)||h.shares<1||!ref||ref.sleeve!==h.sleeve||!near(ref.mark,h.mark,1e-5)||!near(ref.base_stop,h.base_stop_reference,1e-5)||!near(h.market_value,h.shares*h.mark)||!lot||lot.shares!==h.shares||lot.cost<=0)fail("持股與成本不一致 "+h.code);
  if(t&&(h.sleeve!=="core"||t.actual_model_shares!==h.shares||t.target_shares!==Math.floor(ref.model_quantity)||t.unexecuted_delta_shares!==t.target_shares-h.shares||t.action_status!=="target_only_not_order"))fail("配置目標不一致 "+h.code);
  if(!t&&Math.abs(ref.model_quantity-h.shares)>=1)fail("未解釋的股數差額 "+h.code);
  const avg=lot.cost/h.shares;
  return {...h,first:lot.first,avg,target:t?.target_shares??h.shares,delta:t?.unexecuted_delta_shares??0,net_pnl:(h.mark*.9955725-avg)*h.shares,net_rate:h.mark*.9955725/avg-1,holding_sessions:ref.holding_sessions};
 });
 if(rows.length!==new Set(rows.map(x=>x.code)).size||targets.some(t=>!rows.some(h=>h.code===t.code))||!near(rows.reduce((v,h)=>v+h.market_value,0),ledger.stock_value))fail("市值差異");
 return {date,trade,route,cash,nav:ledger.nav,rows,events,source_no_new_entry:n.no_new_entry_signal===true,execution_ready:false,orders_published:false};
}
