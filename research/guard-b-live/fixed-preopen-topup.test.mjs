import test from 'node:test';
import assert from 'node:assert/strict';
import {authorizeCoreTopups} from './fixed-preopen-topup.mjs';
import {buildFixedDay,settleFixedAccount} from './fixed-preopen-account.mjs';
const h={code:'1111',sleeve:'core',shares:5,mark:100,avg:100,pending_shares:0,core_state:{stage:false,block:false,gap_done:false,tail_done:false,amplified:false,restored:0,held_sessions:5,target_shares:5,cycle:[5,500,500,500,0]}};
const account={as_of:'2026-12-09',cash:1500,nav:2000,holdings:[h]};
const signal={signal_date:account.as_of,enabled:true,rebalance:true,target_fraction:.6,stock_cap:.6,ordered_codes:['1111'],limits:{'1111':105}};
const f={rs5:.02,rs5_decay:0,prior_return:0,reference:100};
const make=()=>buildFixedDay({signalDate:account.as_of,tradeDate:'2026-12-10',account,candidates:authorizeCoreTopups({account,signal,limits:signal.limits}),topupSignal:signal,coreContext:{'1111':f},stockCap:.6});
test('topup uses prior-close target room and frozen cap, not later cash',()=>{
 const [c]=authorizeCoreTopups({account,signal,limits:signal.limits});
 assert.equal(c.max_budget,675);assert.equal(c.max_shares,6);
 assert.deepEqual(authorizeCoreTopups({account,signal:{...signal,rebalance:false},limits:signal.limits}),[]);
 const a={...account,holdings:[h,{...h,code:'2222'}],nav:2500};
 const s={...signal,ordered_codes:['1111','2222'],limits:{'1111':105,'2222':105}};
 const cs=authorizeCoreTopups({account:a,signal:s,limits:s.limits});
 assert.ok(cs.reduce((n,c)=>n+c.max_budget,0)<=500);
});
test('topup executes frozen shares at qualifying open and updates target',()=>{
 const plan=make();
 const r=settleFixedAccount({plan,marketDate:'2026-12-10',route:'OHLC',market:{'1111':{open:100,high:103,low:98,close:102,lower:90,upper:110}}});
 assert.equal(r.events[0].reason,'topup');assert.equal(r.events[0].shares,6);
 assert.equal(r.holdings[0].shares,11);assert.equal(r.holdings[0].core_state.target_shares,11);
 assert.equal(r.holdings[0].core_state.cycle[0],11);
});
test('topup is not chased and cannot bypass prior-date authorization',()=>{
 const plan=make();
 const r=settleFixedAccount({plan,marketDate:'2026-12-10',route:'OLHC',market:{'1111':{open:106,high:108,low:100,close:102,lower:90,upper:110}}});
 assert.equal(r.events[0].shares,0);assert.equal(r.holdings[0].shares,5);
 assert.equal(r.opening_buy_cash_used,0);
 const c=authorizeCoreTopups({account,signal,limits:signal.limits});
 assert.throws(()=>buildFixedDay({signalDate:account.as_of,tradeDate:'2026-12-10',account,candidates:c,coreContext:{'1111':f}}),/topup authorization/);
});
test('new core position initializes independently and continues through next session',()=>{
 const a={as_of:'2026-12-09',cash:10000,nav:10000,holdings:[]};
 const p=buildFixedDay({signalDate:a.as_of,tradeDate:'2026-12-10',account:a,stockCap:1,candidates:[{code:'1111',kind:'NEW_ENTRY',method:'BUY_OPEN_CAPPED',limit_price:100,max_budget:1000,entry_protection:{sleeve:'core',prior_return:0}}]});
 const r=settleFixedAccount({plan:p,marketDate:'2026-12-10',route:'OHLC',market:{'1111':{open:100,high:105,low:98,close:102,lower:90,upper:110}}});
 assert.equal(r.holdings[0].core_state.held_sessions,1);assert.equal(r.holdings[0].core_state.cycle[0],9);
 const next=buildFixedDay({signalDate:r.as_of,tradeDate:'2026-12-11',account:r,candidates:[],coreContext:{'1111':{...f,reference:102}}});
 const r2=settleFixedAccount({plan:next,marketDate:'2026-12-11',route:'OLHC',market:{'1111':{open:102,high:105,low:99,close:104,lower:92,upper:112}}});
 assert.equal(r2.holdings[0].core_state.held_sessions,2);assert.equal(r2.holdings[0].shares,9);
});
