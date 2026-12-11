import test from 'node:test';
import assert from 'node:assert/strict';
import {settleFixedResearchDay} from './fixed-preopen-settlement.mjs';
import {freezeReservations} from './fixed-preopen-reservations.mjs';
const base={scope:'research_fixed_preopen_reservations',execution_ready:false,orders_published:false,orders:[{code:'1111',fixed_shares:10,limit_price:105,reserved_budget:1100}]};
const order={...base.orders[0],method:'BUY_STOP_LIMIT',trigger_price:100};
const m={open:95,high:110,low:90,close:98,lower:85,upper:115};
const run=(route,market,o=order)=>settleFixedResearchDay({plan:base,orders:[o],market:{'1111':market},route}).events[0];
test('breakout and gaps respect fixed cap, no invented limit-up fill',()=>{
 for(const route of ['OHLC','OLHC']){
  assert.equal(run(route,m).price,100);
  assert.equal(run(route,{...m,open:110,high:114,low:106,close:108}).shares,0);
  assert.equal(run(route,{...m,open:110,high:114,low:99,close:101}).price,105);
  assert.equal(run(route,{...m,high:99}).shares,0);
  assert.equal(run(route,{open:115,high:115,low:115,close:115,lower:85,upper:115}).shares,0);
 }
});
test('capped opening order expires if opening price exceeds cap',()=>{
 assert.equal(run('OHLC',{...m,open:110,high:114,low:99,close:101},{...order,method:'BUY_OPEN_CAPPED'}).shares,0);
 assert.equal(run('OHLC',m,{...order,method:'BUY_OPEN_CAPPED'}).price,95);
});
test('reject changed quantity and invalid official daily bounds',()=>{
 assert.throws(()=>run('OHLC',m,{...order,fixed_shares:11}),/frozen authorization/);
 assert.throws(()=>run('OHLC',{...m,upper:105}),/official daily evidence/);
});
test('unfilled reservation does not release cash or slot to another order',()=>{
 const plan=freezeReservations({cash:1000,nav:1000,holdings:[],maxPositions:2,stockCap:1,candidates:[
 {code:'1111',kind:'NEW_ENTRY',limit_price:100,max_budget:600},{code:'2222',kind:'NEW_ENTRY',limit_price:100,max_budget:600},{code:'3333',kind:'NEW_ENTRY',limit_price:1,max_budget:100}]});
 const orders=plan.orders.map(o=>({...o,method:'BUY_OPEN_CAPPED'}));
 const x=settleFixedResearchDay({plan,orders,route:'OHLC',market:{'1111':{open:110,high:110,low:99,close:99,lower:90,upper:120},'2222':{open:90,high:100,low:90,close:100,lower:80,upper:120}}});
 assert.deepEqual(x.events.map(e=>[e.code,e.requested_shares,e.shares]),[['1111',5,0],['2222',3,3]]);
 assert.equal(plan.skipped[0].code,'3333');
 assert.ok(x.total_cost<=plan.reserved_cash);
});
