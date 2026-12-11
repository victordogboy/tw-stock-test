import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFixedDay,settleFixedAccount,recoveryExitIntent,recoveryExitFill} from './fixed-preopen-account.mjs';
const h={code:'1111',sleeve:'recovery',shares:10,mark:100,avg:100.14275,recovery_state:{held_sessions:10,signal_market:100}};
const context={prior_market:100,next_core_gate:false,prior_core_count:0,prior_recovery_count:1};
const m=(o,lo,c,lower=80,upper=120)=>({open:o,high:Math.max(o,c),low:lo,close:c,lower,upper});
test('original recovery prior-day market failure and slot guard',()=>{
 assert.equal(recoveryExitIntent(h,{...context,prior_market:96.49}).open_reason,'market_failure');
 assert.equal(recoveryExitIntent(h,{...context,prior_market:96.5}).open_reason,null);
 assert.equal(recoveryExitIntent(h,{...context,next_core_gate:true,prior_core_count:8}).open_reason,'slot_guard');
 assert.equal(recoveryExitIntent(h,{...context,next_core_gate:false,prior_core_count:8}).open_reason,null);
});
test('recovery exit priority, gap stop, intraday stop and 15th session',()=>{
 const i=recoveryExitIntent(h,context);
 assert.equal(recoveryExitFill(h,i,m(89,88,95)).price,89);
 assert.equal(recoveryExitFill(h,i,m(100,90,95)).price,90.6);
 assert.equal(recoveryExitFill(h,i,m(100,95,98)).status,'HOLD');
 const due=recoveryExitIntent({...h,recovery_state:{...h.recovery_state,held_sessions:14}},context);
 assert.equal(recoveryExitFill(h,due,m(100,95,98)).reason,'time');
 assert.equal(recoveryExitFill(h,due,m(100,90,98)).reason,'stop');
 assert.equal(recoveryExitFill(h,{...due,open_reason:'market_failure'},m(100,90,98)).price,100);
});
test('recovery state rolls through blocked open and later next open',()=>{
 const a={as_of:'2026-12-09',cash:1000,nav:2000,holdings:[h]};
 const p=buildFixedDay({signalDate:a.as_of,tradeDate:'2026-12-10',account:a,candidates:[],recoveryContext:{...context,prior_market:90}});
 const r=settleFixedAccount({plan:p,marketDate:'2026-12-10',route:'OHLC',market:{'1111':m(90,90,95,90,110)}});
 assert.equal(r.holdings[0].pending_shares,10);assert.equal(r.holdings[0].recovery_state.held_sessions,11);
 const p2=buildFixedDay({signalDate:r.as_of,tradeDate:'2026-12-11',account:r,candidates:[],recoveryContext:context});
 const r2=settleFixedAccount({plan:p2,marketDate:'2026-12-11',route:'OLHC',market:{'1111':m(91,90,95,86,105)}});
 assert.equal(r2.holdings.length,0);assert.equal(r2.events[0].reason,'deferred');assert.equal(r2.events[0].shares,10);
 assert.ok(Math.abs(r2.cash-(1000+910*.9955725))<1e-7);
});
test('automatic recovery lifecycle disallows explicit conflicting sale and invalid context',()=>{
 const a={as_of:'2026-12-09',cash:1000,nav:2000,holdings:[h]};
 const p={signalDate:a.as_of,tradeDate:'2026-12-10',account:a,candidates:[],recoveryContext:context};
 assert.throws(()=>buildFixedDay({...p,sells:[{code:'1111',method:'SELL_OPEN',fixed_shares:10}]}),/overlaps/);
 assert.throws(()=>buildFixedDay({...p,recoveryContext:{...context,prior_recovery_count:2}}),/inventory mismatch/);
});
