import test from 'node:test';
import assert from 'node:assert/strict';
import {newEntryProtection} from './fixed-preopen-entry-protection.mjs';
import {buildFixedDay,settleFixedAccount} from './fixed-preopen-account.mjs';
const e={code:'1111',shares:100,price:100,fill_time:0};
const m={open:100,high:100,low:80,close:100,lower:80,upper:120};
test('entry-day net hard stop uses original 15% and 10% thresholds',()=>{
 const core=newEntryProtection({entry:e,market:m,route:'OHLC',sleeve:'core',priorReturn:0});
 const rec=newEntryProtection({entry:e,market:m,route:'OHLC',sleeve:'recovery',priorReturn:0});
 assert.equal(core.events[0].price,85.5);assert.equal(rec.events[0].price,90.6);
 assert.equal(core.remaining_shares,0);assert.equal(rec.remaining_shares,0);
});
test('pre-entry low never causes a stop after later entry',()=>{
 const r=newEntryProtection({entry:{...e,fill_time:2},market:{open:90,low:80,high:100,close:95,lower:80,upper:110},route:'OLHC',sleeve:'core',priorReturn:0});
 assert.equal(r.events.length,0);assert.equal(r.remaining_shares,100);
});
test('fixed integer account books entry-day stop and never reuses released cash',()=>{
 const account={as_of:'2026-12-09',cash:10000,nav:10000,holdings:[]};
 const plan=buildFixedDay({signalDate:account.as_of,tradeDate:'2026-12-10',account,stockCap:1,candidates:[{code:'1111',kind:'NEW_ENTRY',method:'BUY_OPEN_CAPPED',limit_price:100,max_budget:10000,entry_protection:{sleeve:'core',prior_return:0}},{code:'2222',kind:'NEW_ENTRY',method:'BUY_OPEN_CAPPED',limit_price:100,max_budget:10000}]});
 const r=settleFixedAccount({plan,marketDate:'2026-12-10',route:'OHLC',market:{'1111':m}});
 assert.deepEqual(r.events.map(x=>[x.action,x.shares]),[['BUY',99],['SELL',99]]);
 assert.equal(r.holdings.length,0);assert.equal(plan.reservation.skipped[0].code,'2222');
 assert.ok(r.opening_buy_cash_used<=account.cash);
 assert.ok(Math.abs(r.nav-(10000-9900*1.0014275+99*85.5*.9955725))<1e-7);
});
test('limit-down protection retains unsettled shares and retries recovery at next tradable open',()=>{
 const account={as_of:'2026-12-09',cash:10000,nav:10000,holdings:[]};
 const plan=buildFixedDay({signalDate:account.as_of,tradeDate:'2026-12-10',account,stockCap:1,candidates:[{code:'1111',kind:'NEW_ENTRY',method:'BUY_OPEN_CAPPED',limit_price:100,max_budget:10000,entry_protection:{sleeve:'recovery',prior_return:0}}]});
 const r=settleFixedAccount({plan,marketDate:'2026-12-10',route:'OHLC',market:{'1111':{open:100,high:100,low:90.6,close:90.6,lower:90.6,upper:110}}});
 assert.equal(r.events.at(-1).status,'NOT_FILLED');assert.equal(r.holdings[0].pending_shares,99);
 const next=buildFixedDay({signalDate:r.as_of,tradeDate:'2026-12-11',account:r,candidates:[]});
 const locked=settleFixedAccount({plan:next,marketDate:'2026-12-11',route:'OHLC',market:{'1111':{open:82,high:90,low:82,close:90,lower:82,upper:99}}});
 assert.equal(locked.holdings[0].pending_shares,99);
 assert.equal(locked.events.at(-1).shares,0);
 const next2=buildFixedDay({signalDate:locked.as_of,tradeDate:'2026-12-14',account:locked,candidates:[]});
 const sold=settleFixedAccount({plan:next2,marketDate:'2026-12-14',route:'OLHC',market:{'1111':{open:89,high:92,low:88,close:91,lower:81,upper:99}}});
 assert.equal(sold.events.at(-1).price,89);assert.equal(sold.events.at(-1).shares,99);
 assert.equal(sold.holdings.length,0);assert.ok(Math.abs(sold.cash-(locked.cash+99*89*.9955725))<1e-7);
});

test('core pending exit unlocks only after three exchange ticks; does not free preopen slot',()=>{
 const account={as_of:'2026-12-09',cash:1000,nav:2000,holdings:[{code:'1111',shares:10,pending_shares:10,sleeve:'core',mark:100,avg:110}]};
 const plan=buildFixedDay({signalDate:account.as_of,tradeDate:'2026-12-10',account,maxPositions:1,stockCap:1,candidates:[{code:'2222',kind:'NEW_ENTRY',method:'BUY_OPEN_CAPPED',limit_price:100,max_budget:1000}]});
 assert.equal(plan.buys.length,0);
 for(const route of ['OHLC','OLHC']){
  const r=settleFixedAccount({plan,marketDate:'2026-12-10',route,market:{'1111':{open:90,high:90.3,low:90,close:90.2,lower:90,upper:110}}});
  assert.equal(r.events[0].price,90.3);assert.equal(r.events[0].shares,10);assert.equal(r.holdings.length,0);
  const blocked=settleFixedAccount({plan,marketDate:'2026-12-10',route,market:{'1111':{open:90,high:90.2,low:90,close:90.2,lower:90,upper:110}}});
  assert.equal(blocked.events[0].shares,0);assert.equal(blocked.holdings[0].pending_shares,10);
 }
});
test('pending overlapping orders and partial-pending state fail closed',()=>{
 const account={as_of:'2026-12-09',cash:1000,nav:2000,holdings:[{code:'1111',shares:10,pending_shares:5,sleeve:'core',mark:100,avg:110}]};
 const input={signalDate:account.as_of,tradeDate:'2026-12-10',account,candidates:[]};
 assert.throws(()=>buildFixedDay(input),/partial pending/);
 account.holdings[0].pending_shares=10;
 assert.throws(()=>buildFixedDay({...input,candidates:[{code:'1111',kind:'TOPUP',method:'BUY_OPEN_CAPPED',limit_price:100,max_budget:100}]}),/overlapping/);
});
