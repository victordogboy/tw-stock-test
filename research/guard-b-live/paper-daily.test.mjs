import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {settlePaperDay} from '../../public/r1494a/guard-b/paper-daily.mjs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),dir='public/r1494a/guard-b/';
const plan=read(dir+'paper-plans/2026-12-09.json');
function fixture(route){
 const p=plan.paths.find(x=>x.route===route),date=plan.trade_date,trade='2026-12-10',sha='synthetic-test-only';
 const prior={date:plan.signal_date,holdings:p.positions.map(h=>({code:h.code,sleeve:h.sleeve,quantity:h.source_target_shares??h.target,mark:h.mark}))};
 const coverage={full_market_last_verified:date,next_exchange_trade_date:trade,sha256_gzip:sha,private_storage_verified:true,private_storage_as_of:date,days:[{date:plan.signal_date,state:'available'},{date,state:'available'}]};
 const src={route,rows:[prior,{...structuredClone(prior),date}],core_transactions:[],recovery_transactions:[]};
 const source={signal_date:date,trade_date:trade,source_sha256:sha,original_checkpoint_parity:true,limits_verified_against_vendor:true,execution_ready:false,orders_published:false,paths:[src]};
 const session={date,quotes:p.positions.map(h=>({code:h.code,date,open:h.mark,close:h.mark,reference:h.mark,lower:h.mark*.9,upper:h.mark*1.1,reference_source:'FinMind TaiwanStockPriceLimit',open_source:'dated_open_observation'})),prior_equivalent_holdings:prior.holdings,source_events:[],event_count:0,event_sequence_verified:true};
 return {source,src,coverage,session,run:()=>settlePaperDay(plan,route,session,source,coverage)};
}
for(const route of ['OHLC','OLHC']){
 test(route+' virtual transfer does not create a stock order; closing accounting',()=>{
  const f=fixture(route),b=f.run();
  assert.equal(b.status,'paper_day_reconciled');assert.ok(Math.abs(b.cash-plan.paths.find(x=>x.route===route).opening_cash)<.01);assert.ok(Math.abs(b.nav-b.cash-b.stock_value)<.001);
  assert.equal(b.holdings.find(h=>h.code==='2355').shares,756);assert.equal(b.events.length,0);
  const q=f.session.quotes.find(q=>q.code==='1476');q.open=q.upper;
  const limited=f.run();assert.equal(limited.events.length,0);assert.equal(limited.holdings.find(h=>h.code==='1476').shares,190);
 });
 test(route+' chronological full recovery exit, stale source and unsupported buy rejected',()=>{
  const f=fixture(route),h=f.session.prior_equivalent_holdings.find(x=>x.code==='3532');
  const e={code:h.code,sleeve:h.sleeve,action:'SELL',quantity:h.quantity,price:180,time:1,marks:{3532:180}};
  f.session.source_events=[e];f.session.event_count=1;f.src.recovery_transactions=[{...e,date:plan.trade_date}];
  const b=f.run();assert.equal(b.holdings.some(h=>h.code==='3532'),false);assert.equal(b.events.at(-1).shares,2482);
  f.session.event_sequence_verified=false;assert.throws(f.run,/dated evidence/);
  f.session.event_sequence_verified=true;f.source.source_sha256='bad';assert.throws(f.run,/date\/source/);
  f.source.source_sha256=f.coverage.sha256_gzip;f.src.recovery_transactions[0].action='BUY';assert.throws(f.run,/event proof/);
 });
}

for(const route of ['OHLC','OLHC']){
 test(route+' frozen new-entry budget and contemporaneous cash/position limits',()=>{
  const f=fixture(route),copy=structuredClone(plan),p=copy.paths.find(x=>x.route===route),date=plan.trade_date;
  p.entries=[{code:'2330',sleeve:'core',kind:'NEW_ENTRY',method:'BUY_OPEN',reference_price:100,max_budget:10014.275,expires:date}];
  f.session.quotes.push({code:'2330',date,open:100,close:102,reference:100,lower:90,upper:110,reference_source:'FinMind TaiwanStockPriceLimit',open_source:'dated_open_observation'});
  const e={code:'2330',sleeve:'core',action:'BUY',quantity:200,price:100,time:0,marks:Object.fromEntries(f.session.quotes.map(q=>[q.code,q.open]))};
  f.src.core_transactions=[{...e,date,equivalent_shares:e.quantity}];f.session.source_events=[e];f.session.event_count=1;
  const run=()=>settlePaperDay(copy,route,f.session,f.source,f.coverage);
  const b=run();assert.equal(b.holdings.find(h=>h.code==='2330').shares,100);assert.equal(b.events.at(-1).status,'MODEL_PARTIAL');
  assert.ok(Math.abs(b.nav-b.cash-b.stock_value)<.01);
  p.entries=[];assert.throws(run,/unplanned source buy/);
 });
 test(route+' restoration updates actual cost rather than original equivalent inventory',()=>{
  const f=fixture(route),copy=structuredClone(plan),p=copy.paths.find(x=>x.route===route),date=plan.trade_date,h=p.positions.find(x=>x.code==='2355');
  p.entries=[{code:h.code,sleeve:'core',kind:'RESTORATION',method:'PRIOR_HIGH',reference_price:h.mark,max_budget:50000,expires:date}];
  const e={code:h.code,sleeve:'core',action:'BUY',quantity:50,price:h.mark,time:1,marks:Object.fromEntries(f.session.quotes.map(q=>[q.code,q.open]))};
  f.src.core_transactions=[{...e,date,equivalent_shares:e.quantity}];f.session.source_events=[e];f.session.event_count=1;
  const b=settlePaperDay(copy,route,f.session,f.source,f.coverage),lot=b.holdings.find(h=>h.code===h.code&&h.code==='2355');
  assert.equal(lot.shares,806);assert.ok(lot.avg<h.avg);assert.ok(Math.abs(b.nav-b.cash-b.stock_value)<.01);
 });
}

for(const route of ['OHLC','OLHC']) test(route+' rejects resurrected virtual allocation',()=>{
 const f=fixture(route),copy=structuredClone(plan),p=copy.paths.find(x=>x.route===route);
 p.allocation=[{id:'bad',code:'2355',sleeve:'core',action:'BUY',requested_shares:767,prior_shares:756,target_shares:1523,expires:plan.trade_date,status:'PENDING_MODEL_FILL'}];
 assert.throws(()=>settlePaperDay(copy,route,f.session,f.source,f.coverage),/virtual allocation/);
});

import {paperIntegrity} from '../../public/r1494a/guard-b/paper-integrity.mjs';
test('current ledger acceptance rejects stale, virtual allocation and one-route corruption',()=>{
 const c=read('public/r1494a/c26/data/forward-status.json'),p=read(dir+'paper-plan.json'),h=read(dir+'paper-history.json'),s=read(dir+'paper-continuation.json');
 if(p.signal_date!==c.full_market_last_verified)return; // pre-publication on a newly ingested day; post-publication check is mandatory
 const valid=paperIntegrity(c,p,h,s);assert.ok(valid.ok,JSON.stringify(valid.errors));
 const stale=structuredClone(p);stale.trade_date='2000-01-01';assert.equal(paperIntegrity(c,stale,h,s).ok,false);
 const bad=structuredClone(p);bad.paths[0].allocation=[{code:'2355',requested_shares:767}];assert.ok(paperIntegrity(c,bad,h,s).errors.includes('OHLC_virtual_allocation'));
 const corrupt=structuredClone(h);corrupt.models[1].daily.at(-1).holdings[0].shares+=1;assert.ok(paperIntegrity(c,p,corrupt,s).errors.includes('OLHC_inventory'));
});

for(const route of ['OHLC','OLHC']) test(route+' unapproved same-name core addition remains unfilled and later exit uses source proportion',()=>{
 const f=fixture(route),copy=structuredClone(plan),p=copy.paths.find(x=>x.route===route),date=plan.trade_date,h=p.positions.find(x=>x.code==='2355'),original=f.session.prior_equivalent_holdings.find(x=>x.code===h.code).quantity;
 p.entries=[];
 const marks=Object.fromEntries(f.session.quotes.map(q=>[q.code,q.open]));
 const buy={code:h.code,sleeve:'core',action:'BUY',quantity:original,price:h.mark,time:0,marks};
 f.src.core_transactions=[{...buy,date,equivalent_shares:buy.quantity}];f.session.source_events=[buy];f.session.event_count=1;
 const run=()=>settlePaperDay(copy,route,f.session,f.source,f.coverage);
 const first=run();assert.equal(first.holdings.find(x=>x.code===h.code).shares,h.shares);assert.equal(first.cash,p.opening_cash);assert.equal(first.events.at(-1).reason,'source_addition_not_authorized_preopen');assert.equal(first.events.at(-1).shares,0);assert.equal(first.events.at(-1).status,'NOT_FILLED');
 const sell={...buy,action:'SELL',time:1};f.src.core_transactions.push({...sell,date,equivalent_shares:sell.quantity});f.session.source_events.push(sell);f.session.event_count=2;
 const second=run();assert.equal(second.events.at(-1).shares,Math.floor(h.shares/2));assert.equal(second.holdings.find(x=>x.code===h.code).shares,h.shares-Math.floor(h.shares/2));assert.ok(Math.abs(second.nav-second.cash-second.stock_value)<.01);
});

import './checkpoint-difference.test.mjs';
import {makeCheckpointRevalidation,verifyCheckpointRevalidation} from './checkpoint-difference.mjs';
import {buildPaperHistory} from '../../public/r1494a/guard-b/paper-history.mjs';
test('actual journal fixture: source revalidation preserves both economic accounts and rejects any edit',()=>{
 const previous=read(dir+'paper-journal/2026-12-11.json'),replayed=structuredClone(previous);
 const sha='e'.repeat(64);replayed.source_sha256=sha;for(const b of replayed.books)b.market_source_sha256=sha;
 const proof=makeCheckpointRevalidation(previous,replayed);
 assert.equal(verifyCheckpointRevalidation(previous,proof),sha);
 for(const route of ['OHLC','OLHC']){
  const tampered=structuredClone(proof);tampered.revalidated_checkpoint.books.find(b=>b.route===route).cash+=1;
  assert.throws(()=>verifyCheckpointRevalidation(previous,tampered),/identical dated economic content/);
 }
 const wrong=structuredClone(proof);wrong.current_source_sha256='f'.repeat(64);
 assert.throws(()=>verifyCheckpointRevalidation(previous,wrong),/evidence mismatch/);
});
test('synthetic source revision of dated real journal chain needs explicit proof; unchanged transactions',()=>{
 const base=read(dir+'paper-seed-integer.json'),seed=read(dir+'paper-plans/2026-12-09.json'),coverage=read('public/r1494a/c26/data/forward-status.json');
 const journals=['09','10','11'].map(day=>read(dir+'paper-journal/2026-12-'+day+'.json'));
 const original=buildPaperHistory(base,seed,journals,coverage);
 const previous=journals[1],replayed=structuredClone(previous),sha='f'.repeat(64);
 replayed.source_sha256=sha;for(const b of replayed.books)b.market_source_sha256=sha;
 const proof=makeCheckpointRevalidation(previous,replayed),next=structuredClone(journals[2]);
 next.plan_source_sha256=sha;for(const b of next.books)b.plan_source_sha256=sha;
 const chain=[journals[0],previous,next];
 assert.throws(()=>buildPaperHistory(base,seed,chain,coverage),/journal provenance/);
 assert.deepEqual(buildPaperHistory(base,seed,chain,coverage,[proof],verifyCheckpointRevalidation),original);
 assert.throws(()=>buildPaperHistory(base,seed,chain,coverage,[proof]),/unverified journal source link/);
 const tampered=structuredClone(proof);tampered.revalidated_checkpoint.books[0].holdings[0].shares++;
 assert.throws(()=>buildPaperHistory(base,seed,chain,coverage,[tampered],verifyCheckpointRevalidation),/identical dated economic content/);
});
