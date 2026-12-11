import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFixedDay,settleFixedAccount} from './fixed-preopen-account.mjs';
const a={as_of:'2026-12-09',cash:1000,nav:2000,holdings:[{code:'1111',shares:10,mark:100,avg:90}]};
const c=(code,max_budget=1000)=>({code,kind:'NEW_ENTRY',method:'BUY_OPEN_CAPPED',limit_price:100,max_budget});
const m=(open,close=open,lower=80,upper=120)=>({open,high:Math.max(open,close),low:Math.min(open,close),close,lower,upper});
const p=(sells=[{code:'1111',method:'SELL_OPEN',fixed_shares:10}],candidates=[c('2222'),c('3333')])=>buildFixedDay({signalDate:a.as_of,tradeDate:'2026-12-10',account:a,candidates,sells,maxPositions:2,stockCap:1});
test('sell proceeds and freed slots cannot finance or replace same-day buys',()=>{
 const plan=p();
 const r=settleFixedAccount({plan,marketDate:'2026-12-10',route:'OHLC',market:{'1111':m(100),'2222':m(90)}});
 assert.equal(plan.buys[0].fixed_shares,9);
 assert.equal(plan.reservation.skipped[0].code,'3333');
 assert.deepEqual(r.events.map(e=>[e.action,e.code,e.shares]),[['BUY','2222',9],['SELL','1111',10]]);
 assert.ok(r.opening_buy_cash_used<=a.cash);
 assert.ok(Math.abs(r.cash-(1000-810*1.0014275+1000*.9955725))<1e-8);
 assert.ok(Math.abs(r.nav-(r.cash+810))<1e-8);
 const tomorrow=buildFixedDay({signalDate:r.as_of,tradeDate:'2026-12-11',account:r,candidates:[],sells:[]});
 assert.equal(tomorrow.opening.cash,r.cash);
 assert.equal(tomorrow.opening.holdings[0].shares,9);
});
test('locked sell is not filled, skipped buy does not change holdings',()=>{
 const r=settleFixedAccount({plan:p(),marketDate:'2026-12-10',route:'OLHC',market:{'1111':m(80),'2222':m(110)}});
 assert.equal(r.events[0].shares,0);assert.equal(r.events[1].shares,0);
 assert.equal(r.cash,a.cash);assert.equal(r.holdings[0].shares,10);
 assert.equal(r.nav,1800);
});
test('explicit sell stop and limit are modeled only at tradable prices',()=>{
 for(const method of ['SELL_STOP','SELL_LIMIT']){
  const plan=p([{code:'1111',method,fixed_shares:5,trigger_price:method==='SELL_STOP'?95:105}],[]);
  const r=settleFixedAccount({plan,marketDate:'2026-12-10',route:'OHLC',market:{'1111':{open:100,high:110,low:90,close:100,lower:80,upper:120}}});
  assert.equal(r.events[0].price,method==='SELL_STOP'?95:105);assert.equal(r.holdings[0].shares,5);
 }
});
test('reject same-name overlap, changed order semantics and stale settlement date',()=>{
 assert.throws(()=>p([{code:'1111',method:'SELL_OPEN',fixed_shares:1}],[{...c('1111'),kind:'TOPUP'}]),/same-name/);
 const plan=p();const market={'1111':m(100),'2222':m(90)};
 assert.throws(()=>settleFixedAccount({plan,marketDate:'2026-12-11',route:'OHLC',market}),/date/);
 plan.buys[0].method='BUY_LIMIT';
 assert.throws(()=>settleFixedAccount({plan,marketDate:'2026-12-10',route:'OHLC',market}),/reservation mismatch/);
});
