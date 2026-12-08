import fs from 'node:fs';
import assert from 'node:assert/strict';
import {paperIntegrity} from '../../public/r1494a/guard-b/paper-integrity.mjs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),dir='public/r1494a/guard-b/';
const c=read('public/r1494a/c26/data/forward-status.json'),p=read(dir+'paper-plan.json'),h=read(dir+'paper-history.json'),s=read(dir+'paper-continuation.json'),o=read(dir+'original-forward.json');
const daily=paperIntegrity(c,p,h,s);assert.ok(daily.ok,JSON.stringify(daily.errors));
const date=c.full_market_last_verified,trade=c.next_exchange_trade_date,sha=c.sha256_gzip;
for(const x of [p,h,s])assert.ok(x.source_sha256===sha&&x.trade_date===trade&&x.execution_ready===false&&x.orders_published===false,'paper account stale');
assert.equal(p.status,'paper_plan_ready');assert.equal(h.status,'paper_history_ready');assert.ok(['awaiting_trade_session','paper_next_plan_ready'].includes(s.status),s.reason);
assert.equal(p.signal_date,date);assert.equal(h.as_of,date);assert.equal(s.as_of,date);
assert.deepEqual(p,read(dir+'paper-plans/'+trade+'.json'),'published plan differs from frozen plan');
for(const route of ['OHLC','OLHC']){
 const q=p.paths.find(x=>x.route===route),m=h.models.find(x=>x.route===route),d=m.daily.at(-1);
 assert.ok(q&&d&&d.date===date&&m.as_of===date);
 assert.ok(Math.abs(d.cash-q.opening_cash)<.01&&Math.abs(d.nav-q.opening_nav)<.01&&Math.abs(d.cash+d.stock_value-d.nav)<.01);
 assert.equal(q.positions.length,d.holdings.length);
 assert.deepEqual(q.allocation,[],'virtual equivalent exposure must never create a stock order');
 assert.ok(q.positions.every(v=>v.target===v.shares&&v.delta===0),'physical target differs from ledger without explicit order');
 for(const v of q.positions){const b=d.holdings.find(x=>x.code===v.code&&x.sleeve===v.sleeve);assert.ok(b&&b.shares===v.shares&&Math.abs(b.avg-v.avg)<1e-5&&Math.abs(b.mark-v.mark)<1e-5);}
 const src=o.paths.find(x=>x.route===route),session=src?.paper_sessions?.find(x=>x.date===date);
 assert.ok(o.signal_date===date&&o.source_sha256===sha&&session?.event_sequence_verified===true&&session.quotes.length>=q.positions.length,'current session evidence missing');
 console.log('GUARD_B_PAPER_ACCOUNT',JSON.stringify({route,date,trade,nav:d.nav,cash:d.cash,positions:d.holdings.length,orders:m.orders.length,settlement_status:s.status,session_evidence:true,broker_execution_verified:false}));
}
