// Current independent paper account acceptance. The legacy fractional parity
// audit stays separate and is not used as a substitute for this check.
import assert from 'node:assert/strict';
import {paperIntegrity} from '../../public/r1494a/guard-b/paper-integrity.mjs';
const base='https://tw-stock-api.victordogboy.workers.dev/r1494a/';
const get=async path=>{const r=await fetch(base+path,{cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('HTTP '+r.status+' '+path);return r;};
const read=p=>get(p).then(r=>r.json());
const run=async()=>{
 const html=await get('?strategy=GuardB').then(r=>r.text()),asset=html.match(/\.\/guard-b\/dashboard\.mjs\?v=([A-Za-z0-9-]+)/);
 assert.ok(asset,'Guard B asset absent');
 assert.equal(asset[1],'20261209-paper-ledger-11','old cached Guard B dashboard');
 const dashboard=await get('guard-b/dashboard.mjs?v='+asset[1]).then(r=>r.text());
 assert.ok(dashboard.includes('paperIntegrity(c,paper,history,continuation).ok')&&dashboard.includes('每日整數股帳本：')&&dashboard.includes('Guard B primary paper account unavailable')&&dashboard.includes('data-guard="guardLedger"')&&dashboard.includes('read(\'./paper-history.json\')'),'primary paper pages not deployed');
 const [c,plan,history,continuation]=await Promise.all(['c26/data/forward-status.json','guard-b/paper-plan.json','guard-b/paper-history.json','guard-b/paper-continuation.json'].map(read));
 const daily=paperIntegrity(c,plan,history,continuation);assert.ok(daily.ok,JSON.stringify(daily.errors));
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
