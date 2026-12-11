import test from 'node:test';
import assert from 'node:assert/strict';
import {coreRiskIntent,settleCoreRisk} from './fixed-preopen-core-risk.mjs';
import {buildFixedDay,settleFixedAccount} from './fixed-preopen-account.mjs';
const h={code:'1111',sleeve:'core',shares:10,mark:92,avg:100.14275,pending_shares:0,core_state:{stage:false,block:false,gap_done:false,tail_done:false,amplified:false,restored:0,held_sessions:10,cycle:[10,1001.4275,1001.4275,1001.4275,0]}};
const f={rs5:-.04,rs5_decay:0,prior_return:0,reference:100};
const m={open:92,high:94,low:80,close:90,lower:80,upper:110};
test('warning partial followed by hard stop preserves exact integer inventory and cycle cash',()=>{
 const r=settleCoreRisk(h,coreRiskIntent(h,f),m,'OHLC');
 assert.deepEqual(r.events.map(e=>[e.reason,e.shares,e.price]),[['warning_partial',5,92],['hard_stop',5,85.5]]);
 assert.equal(r.shares,0);assert.equal(r.core_state.cycle[0],0);assert.equal(r.core_state.block,true);
});
test('partial blocked warning preserves pending and active shares, then unlocks next day',()=>{
 const r=settleCoreRisk(h,coreRiskIntent(h,f),{open:90,high:90.2,low:90,close:90.2,lower:90,upper:110},'OHLC');
 assert.equal(r.shares,10);assert.equal(r.pending_shares,5);assert.equal(r.events[0].status,'NOT_FILLED');
 const next={...h,mark:90.2,pending_shares:r.pending_shares,core_state:r.core_state};
 const a=settleCoreRisk(next,coreRiskIntent(next,{...f,reference:90.2}),{open:85,high:88,low:85,close:88,lower:81.2,upper:99.2},'OLHC');
 assert.deepEqual(a.events.map(e=>[e.reason,e.shares]),[['deferred_next_open',5],['hard_stop',5]]);
 assert.equal(a.shares,0);
});
test('amplified holding activates cycle stop even before restoration',()=>{
 const x={...h,mark:100,core_state:{...h.core_state,amplified:true}};
 const r=settleCoreRisk(x,coreRiskIntent(x,{...f,rs5:0}),{open:100,high:101,low:85,close:90,lower:80,upper:110},'OHLC');
 assert.equal(r.events[0].reason,'cycle_stop');assert.equal(r.events[0].shares,10);
});
test('group reduction uses prior-weight opening gap and does not reuse freed cash',()=>{
 const hs=['1111','2222','3333'].map(code=>({...h,code,mark:98}));
 const account={as_of:'2026-12-09',cash:0,nav:2940,holdings:hs};
 const context=Object.fromEntries(hs.map(x=>[x.code,{...f,rs5:0}]));
 const plan=buildFixedDay({signalDate:account.as_of,tradeDate:'2026-12-10',account,candidates:[],coreContext:context});
 const market=Object.fromEntries(hs.map(x=>[x.code,{open:95,high:96,low:94,close:95,lower:90,upper:110}]));
 const r=settleFixedAccount({plan,marketDate:'2026-12-10',route:'OHLC',market});
 assert.deepEqual(r.events.map(e=>[e.reason,e.shares]),[['group',2],['group',2],['group',2]]);
 assert.ok(r.holdings.every(x=>x.shares===8&&x.core_state.gap_done));
 assert.equal(r.opening_buy_cash_used,0);
 assert.ok(Math.abs(r.cash-r.events.reduce((n,e)=>n+e.gross-e.fee,0))<1e-7);
});
