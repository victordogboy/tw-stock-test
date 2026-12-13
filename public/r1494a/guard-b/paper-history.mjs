// Verified combined paper account history, without changing the ten-year archive.
export function buildPaperHistory(base,seedPlan,journals,coverage,revalidations=[],verifyRevalidation){
 const fail=m=>{throw Error('paper history: '+m)},finite=x=>typeof x==='number'&&Number.isFinite(x),near=(x,y,t=.011)=>finite(x)&&finite(y)&&Math.abs(x-y)<=t;
 const calendar=coverage.days.filter(d=>['cached','available'].includes(d.state)&&d.date<=coverage.full_market_last_verified).map(d=>d.date);
 if(base.status!=='conditional_integer_ledger_ready'||base.execution_ready!==false||base.orders_published!==false||seedPlan.status!=='paper_plan_ready'||seedPlan.execution_ready!==false||seedPlan.orders_published!==false||base.trade_date!==seedPlan.signal_date||calendar.indexOf(seedPlan.signal_date)!==calendar.indexOf(base.as_of)+1)fail('seed checkpoint');
 const links=new Map();
 for(const record of revalidations){
  const prior=journals.find(j=>j.as_of===record?.as_of);
  if(!prior||typeof verifyRevalidation!=='function')fail('unverified journal source link');
  const hash=verifyRevalidation(prior,record),key=prior.as_of+':'+hash;
  if(links.has(key))fail('duplicate journal source link');
  links.set(key,true);
 }
 const models=['OHLC','OLHC'].map(route=>{
  const m=base.models.find(x=>x.route===route),p=seedPlan.paths.find(x=>x.route===route);
  if(!m||!p||m.daily.at(-1)?.date!==base.as_of||m.seed!==3000000)fail('seed account');
  let cash=m.seed,peak=m.seed,prev=m.seed;const lots=new Map(),orders=[],daily=[],ids=new Set();
  function event(e,date,id){
   if(e.date!==date||ids.has(id)||!['BUY','SELL','NOT_FILLED'].includes(e.action)||!Number.isSafeInteger(e.shares)||e.shares<0||!['core','recovery','side'].includes(e.sleeve))fail('event schema '+date);
   ids.add(id);const no=e.action==='NOT_FILLED'||e.status==='NOT_FILLED'||e.shares===0;
   const old=lots.get(e.code);
   if(no){if(e.shares!==0||!near(e.fee,0)||!near(e.cash_after,cash))fail('unfilled accounting');orders.push({...e,id,action:'NOT_FILLED',gross:0,price:null,fee:0});return;}
   const gross=e.shares*e.price,fee=gross*(e.action==='BUY'?.0014275:.0044275);
   if(!finite(e.price)||e.price<=0||!near(e.gross??gross,gross)||!near(e.fee,fee)||old&&old.sleeve!==e.sleeve)fail('fill schema '+date);
   if(e.action==='BUY'){cash-=gross+fee;lots.set(e.code,{shares:(old?.shares??0)+e.shares,cost:(old?.cost??0)+gross+fee,sleeve:e.sleeve});}
   else{if(!old||old.shares<e.shares)fail('oversell '+date);cash+=gross-fee;old.cost*=1-e.shares/old.shares;old.shares-=e.shares;if(!old.shares)lots.delete(e.code);}
   if(cash<-.001||lots.size>8||!near(e.cash_after,cash))fail('cash or slots '+date);
   orders.push({...e,id,gross,fee,action:e.action});
  }
  function day(date,holds,reportedCash,reportedNav){
   if(daily.length&&calendar.indexOf(date)!==calendar.indexOf(daily.at(-1).date)+1)fail('calendar '+date);
   if(holds.length!==lots.size||new Set(holds.map(h=>h.code)).size!==holds.length||!near(reportedCash,cash))fail('daily inventory '+date);
   const holdings=holds.map(h=>{
    const l=lots.get(h.code),avg=l?.cost/l?.shares;
    if(!l||l.shares!==h.shares||l.sleeve!==h.sleeve||!finite(h.mark)||h.mark<=0||h.avg!==undefined&&!near(h.avg,avg,1e-5))fail('lot mismatch '+date+' '+h.code);
    return {...h,avg,market_value:h.shares*h.mark};
   });
   const stock_value=holdings.reduce((a,h)=>a+h.market_value,0),nav=cash+stock_value;
   if(!near(reportedNav,nav))fail('NAV '+date);
   peak=Math.max(peak,nav);daily.push({date,cash,stock_value,nav,daily_return:nav/prev-1,drawdown:nav/peak-1,holdings:holdings.map(h=>({...h,weight:h.market_value/nav}))});prev=nav;
  }
  for(const d of m.daily){for(const [i,e] of m.orders.filter(e=>e.date===d.date).entries())event(e,d.date,'legacy:'+d.date+':'+i);day(d.date,d.holdings,d.cash,d.nav);}
  for(const [i,e] of p.previous_events.entries())event(e,seedPlan.signal_date,'seed:'+seedPlan.signal_date+':'+i);
  day(seedPlan.signal_date,p.positions,p.opening_cash,p.opening_nav);
  let lastPlanHash=seedPlan.source_sha256,lastJournalDate=null;
  for(const j of journals){
   const b=j.books?.find(x=>x.route===route);
   if(j.status!=='paper_day_reconciled'||j.execution_ready!==false||j.orders_published!==false||(j.plan_source_sha256!==lastPlanHash&&!(lastJournalDate&&links.has(lastJournalDate+':'+j.plan_source_sha256)))||!b||b.status!=='paper_day_reconciled'||b.as_of!==j.as_of||b.plan_source_sha256!==j.plan_source_sha256||b.market_source_sha256!==j.source_sha256||b.execution_ready!==false||b.orders_published!==false)fail('journal provenance');
   for(const e of b.events)event({...e,date:b.as_of},b.as_of,e.id);
   day(b.as_of,b.holdings,b.cash,b.nav);lastPlanHash=j.source_sha256;lastJournalDate=j.as_of;
  }
  return {route,seed:m.seed,as_of:daily.at(-1).date,daily,orders};
 });
 if(models.some(m=>m.as_of!==models[0].as_of))fail('route dates');
 return {schema:1,model:'Guard10-B',scope:'independent_integer_paper_history',status:'paper_history_ready',as_of:models[0].as_of,market_as_of:coverage.full_market_last_verified,trade_date:coverage.next_exchange_trade_date,source_sha256:coverage.sha256_gzip,execution_ready:false,orders_published:false,models,limitations:['Original verified integer history through 2026-12-07; independent paper checkpoint from 2026-12-08 onward.','Regular-session proxy, not broker or actual odd-lot fills.','Historical ten-year archive remains separate.']};
}
