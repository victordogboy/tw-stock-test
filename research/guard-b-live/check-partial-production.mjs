// Current independent paper account acceptance. The legacy fractional parity
// audit stays separate and is not used as a substitute for this check.
import assert from 'node:assert/strict';
import {paperIntegrity} from '../../public/r1494a/guard-b/paper-integrity.mjs';
import {observeBlockedPaper} from '../../public/r1494a/guard-b/paper-daily.mjs';
const base='https://tw-stock-api.victordogboy.workers.dev/r1494a/';
const get=async path=>{const r=await fetch(base+path,{cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('HTTP '+r.status+' '+path);return r;};
const read=p=>get(p).then(r=>r.json());
const run=async()=>{
 const html=await get('?strategy=GuardB').then(r=>r.text()),asset=html.match(/\.\/guard-b\/dashboard\.mjs\?v=([A-Za-z0-9-]+)/);
 assert.ok(asset,'Guard B asset absent');
 assert.equal(asset[1],'20261212-threshold-observation-2','old cached Guard B dashboard');
 const dashboard=await get('guard-b/dashboard.mjs?v='+asset[1]).then(r=>r.text());
 // Deployment acceptance must fetch the changed assets, not merely the old
 // read-only dashboard contract. No future session or simulated fill is used.
 assert.ok(dashboard.includes('original-minute-observation.mjs?v=20261212-2')&&dashboard.includes('同根K先後不明')&&dashboard.includes('次根已完成K開盤'),'new threshold dashboard not deployed');
 const minuteModule=await get('guard-b/original-minute-observation.mjs?v=20261212-2').then(r=>r.text());
 assert.ok(minuteModule.includes('function thresholdEvidence')&&minuteModule.includes('same_bar_order_unknown')&&minuteModule.includes('next_completed_open'),'new threshold observation module not deployed');
 console.log(JSON.stringify({threshold_dashboard_deployed:true,threshold_observation_module_deployed:true,orders_published:false}));
 assert.ok(dashboard.includes('paperIntegrity(c,paper,history,continuation).ok')&&dashboard.includes('每日整數股帳本：')&&dashboard.includes('Guard B primary paper account unavailable')&&dashboard.includes('data-guard="guardLedger"')&&dashboard.includes('read(\'./paper-history.json\')'),'primary paper pages not deployed');
 const [c,plan,history,continuation]=await Promise.all(['c26/data/forward-status.json','guard-b/paper-plan.json','guard-b/paper-history.json','guard-b/paper-continuation.json'].map(read));
 const daily=paperIntegrity(c,plan,history,continuation);
 if(continuation.status==='blocked'){
  assert.ok(!daily.ok,'blocked plan must never pass full acceptance');
  assert.ok(dashboard.includes('original_runtime_watchlist')&&dashboard.includes('候選觀察；非委託')&&dashboard.includes('待原引擎計算'),'original watchlist display not deployed');
  assert.ok(dashboard.includes('observeBlockedPaper')&&dashboard.includes('partial_observation:true')&&dashboard.includes('新進場與加碼尚未驗證'),'partial dashboard asset not deployed');
  const date=c.full_market_last_verified;
  const [ledger,prior,next,shared,source,recovery]=await Promise.all(['guard-b/paper-ledger.json','guard-b/paper-plans/'+date+'.json','guard-b/next-session.json','c31/forward.json','guard-b/original-forward.json','guard-b/recovery-forward.json'].map(read));
  const obs=observeBlockedPaper(prior,ledger,history,c,next,shared,source,recovery,continuation);
  assert.equal(obs.status,'partial_observation_ready');
  assert.equal(obs.execution_ready,false);assert.equal(obs.orders_published,false);
  assert.ok(dashboard.includes('guardOriginalCompareTable')&&dashboard.includes('原始等效股數')&&dashboard.includes('不自動補買或覆蓋帳本'),'original model comparison not deployed');
  const watch=shared.checkpoint_plan?.guard_reversal_source?.original_runtime_watchlist;
  if(watch?.status==='source_watchlist_captured'){
   assert.equal(watch.signal_date,date);assert.equal(watch.trade_date,obs.trade_date);
   assert.equal(watch.scope,'original_runtime_watchlist');assert.equal(watch.prior_price_verified,true);
   assert.equal(watch.execution_ready,false);assert.equal(watch.orders_published,false);
   assert.equal(watch.exact_entry_verified,false);assert.equal(watch.quantity_verified,false);
   const codes=watch.candidates.map(x=>x.code);
   assert.deepEqual(codes,[...new Set([...watch.original_rank,...watch.daily_rank,...watch.intraday_rank])]);
   for(const row of watch.candidates){
    assert.match(row.code,/^\d{4,6}$/);assert.ok(Number.isFinite(row.prior_mark)&&row.prior_mark>0);
    for(const [key,list] of [['original_rank',watch.original_rank],['daily_rank',watch.daily_rank],['intraday_rank',watch.intraday_rank]])assert.equal(row[key],list.includes(row.code)?list.indexOf(row.code)+1:null);
   }
   const routes=['A_open','A61_daily','A55_C','A55_B','A61_C','A61_B'];
   const flattened=watch.candidates.flatMap(row=>(row.original_price_observations??[]).map(x=>({code:row.code,...x})));
   for(const x of flattened){
    assert.ok(routes.includes(x.route));assert.ok(Number.isFinite(x.price_cap)&&x.price_cap>0);
    if(x.route.endsWith('_C')){assert.ok(Number.isFinite(x.arm_price)&&x.arm_price>0&&x.arm_price<=x.reclaim_price);}
    if(x.route.endsWith('_B')||x.route.endsWith('_C'))assert.ok(Number.isFinite(x.reclaim_price)&&x.reclaim_price>0&&x.reclaim_price<=x.price_cap);
   }
   if(date==='2026-12-11'&&obs.trade_date==='2026-12-14'){
    assert.equal(flattened.length,11);
    assert.deepEqual(flattened.filter(x=>x.route==='A_open').map(x=>[x.code,x.price_cap]),[['3691',115.5]]);
    assert.deepEqual(flattened.filter(x=>x.route.endsWith('_C')).map(x=>[x.code,x.arm_price,x.reclaim_price,x.price_cap]),[['2355',55.5,56.5,57.9],['3691',104,106,108.5],['3105',470.5,478.5,491],['3714',65.7,66.9,68.6],['2357',684,692,714],['5904',61.5,62.3,64.2],['1101',21.4,21.7,22.35],['2890',32.95,33.35,34.4]]);
    assert.deepEqual(flattened.filter(x=>x.route.endsWith('_B')).map(x=>[x.code,x.reclaim_price,x.price_cap]),[['2355',61.2,63.1],['3105',522,538]]);
   }
   assert.ok(dashboard.includes('original_price_observations')&&dashboard.includes('先觸及 ')&&dashboard.includes('收復 '),'route price renderer not deployed');
   const top=shared.checkpoint_plan?.guard_topup_source;
   if(top?.pending_flag_evidence?.status==='flags_captured'){
    assert.equal(top.signal_date,date);assert.equal(top.trade_date,obs.trade_date);
    assert.equal(top.execution_ready,false);assert.equal(top.orders_published,false);
    assert.ok(dashboard.includes('原始加碼：開盤後計算'),'original topup renderer not deployed');
   }
   console.log(JSON.stringify({date,original_price_conditions_verified:true,count:flattened.length,topup_observation_available:top?.pending_flag_evidence?.status==='flags_captured'}));
   console.log(JSON.stringify({date,trade:obs.trade_date,original_watchlist_verified:true,slots:watch.slots,codes,price_observations:watch.candidates.reduce((n,x)=>n+(x.original_price_observations?.length??0),0),orders_published:false}));
  }else{
   console.log(JSON.stringify({date,original_watchlist_verified:false,status:watch?.status??'not_available'}));
   if(date==='2026-12-11'&&obs.trade_date==='2026-12-14')throw Error('current known source watchlist not deployed');
  }
  for(const p of obs.paths){
   const book=ledger.books.find(b=>b.route===p.route);
   assert.equal(p.opening_nav,book.nav);assert.equal(p.opening_cash,book.cash);
   assert.deepEqual(p.entries,[]);assert.deepEqual(p.allocation,[]);
   assert.deepEqual(p.positions.map(h=>[h.code,h.shares]),book.holdings.map(h=>[h.code,h.shares]));
   const raw=source.paths.find(x=>x.route===p.route).rows.at(-1);
   assert.equal(raw.date,date);
   const originalQuantity=new Map(raw.holdings.map(h=>[h.code,h.quantity]));
   const differences=p.positions.filter(h=>Math.abs(h.shares-(originalQuantity.get(h.code)??0))>=1).map(h=>({code:h.code,integer:h.shares,equivalent:originalQuantity.get(h.code)??0}));
   console.log(JSON.stringify({route:p.route,original_comparison_verified:true,differences,source_nav:raw.nav_twd,paper_nav:book.nav}));
   console.log(JSON.stringify({route:p.route,date,trade:obs.trade_date,positions:p.positions.length,cash:p.opening_cash,nav:p.opening_nav,partial_observation_ready:true,paper_plan_ready:false,full_acceptance_errors:daily.errors,broker_execution_verified:false}));
  }
  return;
 }
 assert.ok(daily.ok,JSON.stringify(daily.errors));
 const fresh=x=>x.source_sha256===c.sha256_gzip&&x.trade_date===c.next_exchange_trade_date&&x.execution_ready===false&&x.orders_published===false;
 assert.ok([plan,history,continuation].every(fresh),'mixed source revisions');
 assert.equal(plan.status,'paper_plan_ready');assert.equal(history.status,'paper_history_ready');assert.ok(['awaiting_trade_session','paper_next_plan_ready'].includes(continuation.status),continuation.reason);
 assert.equal(plan.signal_date,c.full_market_last_verified);assert.equal(history.as_of,plan.signal_date);assert.equal(continuation.as_of,plan.signal_date);
 for(const route of ['OHLC','OLHC']){
  const p=plan.paths.find(x=>x.route===route),m=history.models.find(x=>x.route===route),d=m.daily.at(-1);
  assert.equal(d.date,history.as_of);assert.equal(m.as_of,history.as_of);
  assert.ok(Math.abs(d.cash-p.opening_cash)<.01&&Math.abs(d.nav-p.opening_nav)<.01&&Math.abs(d.cash+d.stock_value-d.nav)<.01);
  assert.equal(d.holdings.length,p.positions.length);
  for(const h of p.positions){const x=d.holdings.find(x=>x.code===h.code&&x.sleeve===h.sleeve);assert.ok(x&&x.shares===h.shares&&Math.abs(x.avg-h.avg)<1e-5&&Math.abs(x.mark-h.mark)<1e-5);assert.equal(h.risk.shares,h.shares);}
  for(const o of p.allocation){const h=p.positions.find(x=>x.code===o.code&&x.sleeve===o.sleeve);assert.ok(h);assert.equal(o.requested_shares,Math.abs(h.delta));assert.equal(o.prior_shares,h.shares);assert.equal(o.target_shares,h.target);assert.equal(o.status,'PENDING_MODEL_FILL');}
  if(plan.signal_date==='2026-12-08'){assert.equal(m.daily.length,12);assert.equal(m.orders.length,11);assert.deepEqual(p.allocation,[]);assert.deepEqual(p.positions.filter(h=>h.sleeve==='core').map(h=>[h.code,h.shares,h.delta]),[['2355',756,0],['1476',190,0],['5457',1135,0]]);assert.equal(plan.plan_revision,'2026-12-09-virtual-allocation-correction');}
  console.log(JSON.stringify({route,date:d.date,trade:plan.trade_date,positions:d.holdings.length,days:m.daily.length,orders:m.orders.length,pending:p.allocation.map(o=>[o.code,o.requested_shares]),cash:d.cash,nav:d.nav,asset:asset[1],paper_plan_ready:true,broker_execution_verified:false}));
 }
};
// Cloudflare deployment can be briefly behind GitHub. Retest the full contract,
// not just HTTP status. A persistent mismatch remains a failed acceptance.
let error;
for(let i=0;i<5;i++){try{await run();error=null;break;}catch(e){error=e;console.error('production attempt',i+1,e.message);if(i<4)await new Promise(r=>setTimeout(r,5000));}}
if(error)throw error;
