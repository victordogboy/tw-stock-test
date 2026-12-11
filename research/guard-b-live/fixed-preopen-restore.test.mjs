import test from 'node:test';
import assert from 'node:assert/strict';
import {authorizeCoreRestore} from './fixed-preopen-restore.mjs';
import {buildFixedDay,settleFixedAccount} from './fixed-preopen-account.mjs';
const h={code:'1111',sleeve:'core',shares:5,pending_shares:0,mark:100,avg:100,core_state:{stage:true,block:true,gap_done:false,tail_done:false,amplified:false,restored:0,held_sessions:5,target_shares:10,reduced:5,reduced_session:4,cycle:[5,500,1000,1000,460]}};
const f={rs5:.01,rs5_decay:0,prior_return:0,reference:100,prior_high:101,prior_net_mark:-.04};
const candidate=authorizeCoreRestore({holding:h,features:f,limitPrice:102});
const account={as_of:'2026-12-09',cash:1500,nav:2000,holdings:[h]};
const make=()=>buildFixedDay({signalDate:account.as_of,tradeDate:'2026-12-10',account,candidates:[candidate],coreContext:{'1111':f},stockCap:1});
test('restore authorization uses prior RS and known high and caps reduced inventory',()=>{
 assert.equal(candidate.trigger_price,101);assert.equal(candidate.max_shares,5);
 assert.equal(authorizeCoreRestore({holding:h,features:{...f,rs5:0},limitPrice:102}),null);
 assert.equal(authorizeCoreRestore({holding:{...h,pending_shares:1},features:f,limitPrice:102}),null);
 assert.equal(authorizeCoreRestore({holding:h,features:f,limitPrice:100}),null);
});
test('fixed restoration updates cost and schedules risk without using later sale proceeds',()=>{
 const plan=make();
 const r=settleFixedAccount({plan,marketDate:'2026-12-10',route:'OHLC',market:{'1111':{open:100,high:103,low:98,close:102,lower:90,upper:110}}});
 assert.equal(r.events[0].reason,'restore');assert.equal(r.events[0].shares,plan.buys[0].fixed_shares);
 assert.equal(r.holdings[0].shares,5+plan.buys[0].fixed_shares);
 assert.equal(r.holdings[0].core_state.restored,1);assert.equal(r.holdings[0].core_state.reduced,0);
 assert.ok(Math.abs(r.cash-(1500-r.events[0].gross-r.events[0].fee))<1e-7);
});
test('risk before restoration cancels frozen buy; no synthetic refill',()=>{
 const plan=make();
 const r=settleFixedAccount({plan,marketDate:'2026-12-10',route:'OLHC',market:{'1111':{open:100,high:103,low:84,close:102,lower:80,upper:110}}});
 assert.equal(r.events[0].action,'SELL');assert.equal(r.events[0].shares,5);
 assert.equal(r.events[1].reason,'restore_cancelled_by_lifecycle');assert.equal(r.events[1].shares,0);
 assert.equal(r.holdings.length,0);
});
test('gap restoration requires prior close confirmation',()=>{
 const g={...h,core_state:{...h.core_state,stage:false,block:false,reduced:0,gap_reduced:5,gap_reduced_session:4,gap_early:true,gap_sale_price:101}};
 assert.equal(authorizeCoreRestore({holding:g,features:f,limitPrice:102}),null);
 const a=authorizeCoreRestore({holding:{...g,mark:101},features:f,limitPrice:102});
 assert.equal(a.restore_mode,'gap_restore');assert.equal(a.trigger_price,101);
});
