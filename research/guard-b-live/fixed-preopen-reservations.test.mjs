import test from 'node:test';
import assert from 'node:assert/strict';
import {freezeReservations} from './fixed-preopen-reservations.mjs';
const candidate=(code,max_budget=600,limit_price=100,kind='NEW_ENTRY')=>({code,max_budget,limit_price,kind});
test('prior-day cash and slot limits; no later candidate replaces a reserved slot',()=>{
 const x=freezeReservations({cash:1000,nav:1000,holdings:[],maxPositions:2,stockCap:1,candidates:[candidate('1111'),candidate('2222'),candidate('3333',100,1)]});
 assert.deepEqual(x.orders.map(o=>[o.code,o.fixed_shares,o.reserved_budget]),[['1111',5,600],['2222',3,400]]);
 assert.equal(x.reserved_cash,1000);assert.equal(x.unreserved_cash,0);
 assert.deepEqual(x.skipped,[{code:'3333',reason:'no_preopen_slot'}]);
 assert.equal(x.execution_ready,false);assert.equal(x.orders_published,false);
});
test('topup uses existing position cap and needs no new slot',()=>{
 const x=freezeReservations({cash:1000,nav:2000,holdings:[{code:'1111',shares:10,mark:100}],stockCap:.8,maxPositions:1,candidates:[candidate('1111',1000,110,'TOPUP'),candidate('2222')]});
 assert.equal(x.orders[0].reserved_budget,500);assert.equal(x.orders[0].fixed_shares,4);
 assert.equal(x.skipped[0].reason,'no_preopen_slot');
 assert.ok(x.orders[0].worst_case_cost<=x.orders[0].reserved_budget);
});
test('reject double authorization and accounting mismatch',()=>{
 assert.throws(()=>freezeReservations({cash:1000,nav:1000,holdings:[],candidates:[candidate('1111'),candidate('1111')]}),/invalid candidate/);
 assert.throws(()=>freezeReservations({cash:1000,nav:2000,holdings:[],candidates:[]}),/opening reconciliation/);
});
