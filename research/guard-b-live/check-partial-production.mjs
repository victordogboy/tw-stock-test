// Read-only production check of the partial ledger view; not an execution acceptance.
import assert from 'node:assert/strict';
const base='https://tw-stock-api.victordogboy.workers.dev/r1494a/';
const get=async path=>{const r=await fetch(base+path,{cache:'no-store',signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('HTTP '+r.status+' '+path);return r;};
const html=await get('?strategy=GuardB').then(r=>r.text());
const asset=html.match(/\.\/guard-b\/dashboard\.mjs\?v=([A-Za-z0-9-]+)/);
assert.ok(asset,'Guard B asset absent');
assert.ok(!['20261208-partial-ledger-1','20261208-partial-risk-2'].includes(asset[1]),'Old partial dashboard asset is still served');
const dashboard=await get('guard-b/dashboard.mjs?v='+asset[1]).then(r=>r.text());
assert.ok(dashboard.includes('renderBlockedSnapshot')&&dashboard.includes('盤前持股已核對・交易計畫受阻'),'partial view is not deployed');
const module=await get('guard-b/blocked-snapshot.mjs?v=20261208-1').then(r=>r.text());
const {buildBlockedSnapshot}=await import('data:text/javascript;base64,'+Buffer.from(module).toString('base64'));
const read=p=>get(p).then(r=>r.json());
const history=await read('guard-b/paper-history.json');
assert.equal(history.status,'paper_history_ready');assert.equal(history.execution_ready,false);assert.equal(history.orders_published,false);
assert.ok(dashboard.includes("read('./paper-history.json')")&&dashboard.includes('獨立整數股模型帳本截至'),'paper history tabs not deployed');
for(const m of history.models){const last=m.daily.at(-1);assert.equal(last.date,history.as_of);assert.ok(Math.abs(last.nav-last.cash-last.stock_value)<.01);if(history.as_of==='2026-12-08'){assert.equal(m.daily.length,12);assert.equal(m.orders.length,11);assert.equal(last.holdings.length,6);assert.ok(Math.abs(last.cash-1439763.6046387502)<.01);}}
console.log(JSON.stringify({paper_history_as_of:history.as_of,days:history.models[1].daily.length,orders:history.models[1].orders.length,asset:asset[1]}));
const [c,p,b,n]=await Promise.all(['c26/data/forward-status.json','guard-b/action-plan.json','guard-b/last-verified-integer-continuation.json','guard-b/next-session.json'].map(read));
assert.equal(p.execution_ready,false);
assert.equal(p.orders_published,false);
if(p.status==='blocked'){
 const a=await read('guard-b/candidate-ratio175/'+p.trade_date+'.json');
 const risk=await read('guard-b/partial-risk.json');
 const paper=await read('guard-b/paper-plan.json');
 assert.equal(paper.status,'paper_plan_ready');assert.equal(paper.policy,'guardb_paper_next_open_v1');assert.equal(paper.source_sha256,p.source_sha256);assert.equal(paper.trade_date,p.trade_date);assert.equal(paper.orders_published,false);assert.equal(paper.execution_ready,false);
 assert.ok(dashboard.includes('整數股條件模型計畫（開盤待撮合）')&&dashboard.includes('NEXT_SESSION_OPEN_PROXY'),'paper plan view not deployed');
 assert.equal(risk.status,'partial_risk_ready');assert.equal(risk.signal_date,p.signal_date);assert.equal(risk.trade_date,p.trade_date);assert.equal(risk.source_sha256,p.source_sha256);assert.equal(risk.execution_ready,false);assert.equal(risk.orders_published,false);assert.ok(dashboard.includes('conditional_sell_shares')&&dashboard.includes('partial-risk.json'),'recovery risk table absent');
 assert.ok(dashboard.includes('CORE_INITIAL_RISK_OBSERVATION')&&dashboard.includes('coreInfo')&&dashboard.includes('openingProtection({positions,market,tradeDate:s.trade})'),'core initial observation view absent');
 for(const route of ['OHLC','OLHC']){
  const s=buildBlockedSnapshot(c,p,b,a,n,route);
  assert.equal(s.execution_ready,false);assert.equal(s.orders_published,false);
  const r=risk.paths.find(x=>x.route===route);assert.equal(r.positions.length,s.rows.length);for(const h of s.rows){const d=r.positions.find(x=>x.code===h.code&&x.sleeve===h.sleeve);assert.equal(d.shares,h.shares);assert.equal(d.base_stop,h.base_stop_reference);assert.equal(d.conditional_sell_shares,h.sleeve==='recovery'?h.shares:null);}
  const cores=r.positions.filter(x=>x.sleeve==='core'&&x.action==='CORE_INITIAL_RISK_OBSERVATION');
  if(s.date==='2026-12-08'){
   assert.equal(cores.length,3);assert.deepEqual(cores.map(x=>x.base_stop).sort((a,b)=>a-b),[25.75,63.5,335.5]);
   assert.equal(cores.find(x=>x.code==='2355').restoration.reason,'prior_close_below_reduction_price');
   assert.ok(cores.every(x=>x.risk_seed&&x.conditional_sell_shares===null));
  }
  const pp=paper.paths.find(x=>x.route===route);
  assert.equal(pp.opening_cash,s.cash);assert.equal(pp.opening_nav,s.nav);
  assert.equal(pp.allocation.length,s.rows.filter(h=>h.delta!==0).length);
  for(const o of pp.allocation){const h=s.rows.find(h=>h.code===o.code);assert.equal(o.requested_shares,Math.abs(h.delta));assert.equal(o.prior_shares,h.shares);assert.equal(o.target_shares,h.target);assert.equal(o.status,'PENDING_MODEL_FILL');}
  console.log(JSON.stringify({route,date:s.date,trade:s.trade,positions:s.rows.length,core_observations:cores.length,allocation_pending:pp.allocation.map(o=>[o.code,o.requested_shares]),cash:s.cash,nav:s.nav,paper_plan_ready:true,execution_ready:false,asset:asset[1]}));
  const invalid=structuredClone(a);invalid.trade_date=b.trade_date;
  assert.throws(()=>buildBlockedSnapshot(c,p,b,invalid,n,route));
 }
}else{
 console.log('Formal plan no longer blocked; partial-view data test not applicable. Full acceptance is separate.');
}
