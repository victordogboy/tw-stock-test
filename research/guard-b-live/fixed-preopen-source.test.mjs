import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {readSourceSignals} from './fixed-preopen-source.mjs';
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
