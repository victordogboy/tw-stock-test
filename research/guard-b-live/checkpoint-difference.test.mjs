import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkpointDifference} from './checkpoint-difference.mjs';
const make=hash=>({status:'paper_day_reconciled',source_sha256:hash,execution_ready:false,orders_published:false,books:['OHLC','OLHC'].map(route=>({route,market_source_sha256:hash,execution_ready:false,orders_published:false,events:[{shares:1,fee:0.1}],holdings:[{shares:1}],cash:100}))});
const a='a'.repeat(64),b='b'.repeat(64);
test('source refresh is distinguished from an actual journal change, without authorization',()=>{const x=checkpointDifference(make(a),make(b));assert.equal(x.classification,'source_hash_only');assert.deepEqual(x.paths,['/books/0/market_source_sha256','/books/1/market_source_sha256','/source_sha256']);});
test('both routes preserve exact cash, holdings, event fields and flags',()=>{for(const i of [0,1])for(const change of [x=>x.cash++,x=>x.holdings[0].shares++,x=>x.events[0].fee+=.01,x=>x.orders_published=true,x=>delete x.events]){const n=make(b);change(n.books[i]);assert.equal(checkpointDifference(make(a),n).classification,'content_changed');}});
test('invalid provenance, missing routes and plan changes are not source-only',()=>{for(const n of [make('bad'),{...make(b),books:[]},{...make(b),books:[make(b).books[0],make(b).books[0]]},{...make(b),status:'paper_plan_ready'}])assert.equal(checkpointDifference(make(a),n).classification,'content_changed');});
test('JSON key ordering is not economic content; extra fields are detected',()=>{const n=make(a);assert.equal(checkpointDifference(n,Object.fromEntries(Object.entries(n).reverse())).classification,'serialization_only');assert.deepEqual(checkpointDifference(n,{...n,extra:true}).paths,['/extra']);});
