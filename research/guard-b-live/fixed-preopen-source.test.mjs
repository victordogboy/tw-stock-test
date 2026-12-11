import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {readSourceSignals,compileKnownEntryInputs} from './fixed-preopen-source.mjs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const input={coverage:read('public/r1494a/c26/data/forward-status.json'),next:read('public/r1494a/guard-b/next-session.json'),shared:read('public/r1494a/c31/forward.json'),original:read('public/r1494a/guard-b/original-forward.json'),recovery:read('public/r1494a/guard-b/recovery-forward.json'),ledger:read('public/r1494a/guard-b/paper-ledger.json')};
const date=input.coverage.full_market_last_verified;
const aligned=[input.next,input.shared,input.original,input.recovery,input.ledger].every(x=>x.signal_date===date);
test('read-only source manifest preserves real integer holdings and blocks uncovered branches',{skip:!aligned},()=>{
 for(const route of ['OHLC','OLHC']){
  const s=readSourceSignals({...input,route}),b=input.ledger.books.find(x=>x.route===route);
  assert.equal(s.cash,b.cash);assert.equal(s.nav,b.nav);
  assert.deepEqual(s.observations.map(x=>[x.code,x.shares]),b.holdings.map(x=>[x.code,x.shares]));
  assert.equal(s.execution_ready,false);assert.equal(s.orders_published,false);
  if(input.next.original_reversal_screen.opening_screen||input.next.original_reversal_screen.intraday_screen)assert.ok(s.blockers.includes('original_reversal_requires_verified_candidate_and_entry_rule'));
 }
});
test('stale prior-day source cannot authorize next day',{skip:!aligned},()=>{
 assert.throws(()=>readSourceSignals({...input,route:'OHLC',next:{...input.next,signal_date:'2000-01-01'}}),/provenance/);
});

import {buildFixedDay} from './fixed-preopen-account.mjs';
const synthetic={scope:'fixed_research_source_signal_manifest',signal_date:'2026-12-09',trade_date:'2026-12-10',execution_ready:false,orders_published:false,blockers:[],core_gate:true,prior_market:100,core_candidates:[{code:'1111',method:'BUY_STOP_BREAKOUT',trigger:100,reference:100,budget_fraction:.10}],recovery_candidates:[{code:'2222',reference:50,budget_fraction:.10}]};
const account={as_of:'2026-12-09',cash:10000,nav:10000,holdings:[]};
const features={'1111':{as_of:account.as_of,prior_return:.02},'2222':{as_of:account.as_of,prior_return:0}};
test('dated source entries compile into the existing fixed reservation engine',()=>{
 const input=compileKnownEntryInputs({manifest:synthetic,account,priceCaps:{'1111':102,'2222':51},features});
 assert.equal(input.candidates[0].method,'BUY_STOP_LIMIT');assert.equal(input.candidates[0].trigger_price,100);
 assert.equal(input.candidates[1].entry_protection.signal_market,100);
 const plan=buildFixedDay({signalDate:input.signal_date,tradeDate:input.trade_date,account,candidates:input.candidates});
 assert.deepEqual(plan.buys.map(x=>[x.code,x.fixed_shares]),[['1111',9],['2222',19]]);
 assert.equal(plan.reservation.reserved_cash,2000);
});
test('source compilation fails closed on unresolved branches, stale features and price caps',()=>{
 const run=(m=synthetic,f=features,c={'1111':102,'2222':51})=>compileKnownEntryInputs({manifest:m,account,features:f,priceCaps:c});
 assert.throws(()=>run({...synthetic,blockers:['reversal']}),/uncovered source branch/);
 assert.throws(()=>run(synthetic,{'1111':{...features['1111'],as_of:'2026-12-08'},'2222':features['2222']}),/entry evidence/);
 assert.throws(()=>run(synthetic,features,{'1111':99,'2222':51}),/breakout cap/);
});
