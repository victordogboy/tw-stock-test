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
test('limit-down protection retains unsettled shares and blocks unsupported next session',()=>{
 const account={as_of:'2026-12-09',cash:10000,nav:10000,holdings:[]};
 const plan=buildFixedDay({signalDate:account.as_of,tradeDate:'2026-12-10',account,stockCap:1,candidates:[{code:'1111',kind:'NEW_ENTRY',method:'BUY_OPEN_CAPPED',limit_price:100,max_budget:10000,entry_protection:{sleeve:'recovery',prior_return:0}}]});
 const r=settleFixedAccount({plan,marketDate:'2026-12-10',route:'OHLC',market:{'1111':{open:100,high:100,low:90.6,close:90.6,lower:90.6,upper:110}}});
 assert.equal(r.events.at(-1).status,'NOT_FILLED');assert.equal(r.holdings[0].pending_shares,99);
 assert.throws(()=>buildFixedDay({signalDate:r.as_of,tradeDate:'2026-12-11',account:r,candidates:[]}),/unlock scheduler/);
});
