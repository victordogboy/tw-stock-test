import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {settlePaperDay} from '../../public/r1494a/guard-b/paper-daily.mjs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),dir='public/r1494a/guard-b/';
const plan=read(dir+'paper-plans/2026-12-09.json');
function fixture(route){
 const p=plan.paths.find(x=>x.route===route),date=plan.trade_date,trade='2026-12-10',sha='synthetic-test-only';
 const prior={date:plan.signal_date,holdings:p.positions.map(h=>({code:h.code,sleeve:h.sleeve,quantity:h.target,mark:h.mark}))};
 const coverage={full_market_last_verified:date,next_exchange_trade_date:trade,sha256_gzip:sha,private_storage_verified:true,private_storage_as_of:date,days:[{date:plan.signal_date,state:'available'},{date,state:'available'}]};
 const src={route,rows:[prior,{...structuredClone(prior),date}],core_transactions:[],recovery_transactions:[]};
 const source={signal_date:date,trade_date:trade,source_sha256:sha,original_checkpoint_parity:true,limits_verified_against_vendor:true,execution_ready:false,orders_published:false,paths:[src]};
 const session={date,quotes:p.positions.map(h=>({code:h.code,date,open:h.mark,close:h.mark,reference:h.mark,lower:h.mark*.9,upper:h.mark*1.1,reference_source:'FinMind TaiwanStockPriceLimit',open_source:'dated_open_observation'})),prior_equivalent_holdings:prior.holdings,source_events:[],event_count:0,event_sequence_verified:true};
 return {source,src,coverage,session,run:()=>settlePaperDay(plan,route,session,source,coverage)};
}
for(const route of ['OHLC','OLHC']){
 test(route+' opening allocation, closing accounting, no carry of unfilled buy',()=>{
  const f=fixture(route),b=f.run();
  assert.equal(b.status,'paper_day_reconciled');assert.ok(Math.abs(b.cash-1274244.264638959)<.01);assert.ok(Math.abs(b.nav-b.cash-b.stock_value)<.001);
  assert.equal(b.holdings.find(h=>h.code==='2355').shares,1523);
  const q=f.session.quotes.find(q=>q.code==='1476');q.open=q.upper;
  const limited=f.run();assert.equal(limited.events.find(e=>e.code==='1476').shares,0);assert.equal(limited.holdings.find(h=>h.code==='1476').shares,190);
 });
 test(route+' chronological full recovery exit, stale source and unsupported buy rejected',()=>{
  const f=fixture(route),h=f.session.prior_equivalent_holdings.find(x=>x.code==='3532');
  const e={code:h.code,sleeve:h.sleeve,action:'SELL',quantity:h.quantity,price:180,time:1,marks:{3532:180}};
  f.session.source_events=[e];f.session.event_count=1;f.src.recovery_transactions=[{...e,date:plan.trade_date}];
  const b=f.run();assert.equal(b.holdings.some(h=>h.code==='3532'),false);assert.equal(b.events.at(-1).shares,2482);
  f.session.event_sequence_verified=false;assert.throws(f.run,/dated evidence/);
  f.session.event_sequence_verified=true;f.source.source_sha256='bad';assert.throws(f.run,/date\/source/);
  f.source.source_sha256=f.coverage.sha256_gzip;f.src.recovery_transactions[0].action='BUY';assert.throws(f.run,/new entry/);
 });
}
