import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {replayPhysical} from './physical-ledger.mjs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
test('frozen checkpoint reconciles every daily NAV and cash',()=>{
 const cp=read('research/guard-b-live/integer-checkpoint.json'),expected=read('public/r1494a/guard-b/integer-model-ledger.json').models[0];
 const days=cp.days.map(d=>({date:d.date,marks:d.marks,events:d.events.map((e,i)=>({...e,sequence:i,shares:e.action==='NOT_FILLED'?0:Math.floor(e.quantity),marks:{...d.marks,[e.code]:e.price}}))}));
 const x=replayPhysical({anchor:cp.anchor,seed:cp.seed,days});for(const [i,d] of x.daily.entries()){assert.ok(Math.abs(d.nav-expected.daily[i].nav)<.001);assert.ok(Math.abs(d.cash-expected.daily[i].cash)<.001);}
});
const event=(id,sequence,code,sleeve,action,shares,price,marks={},lower=90,upper=110)=>({id,sequence,code,sleeve,action,shares,price,lower,upper,marks:{...marks,[code]:price}});
const run=(events,marks,seed=10000)=>replayPhysical({anchor:'2026-11-20',seed,days:[{date:'2026-11-23',events,marks}]});
test('cross-sleeve cap and passive drift',()=>{let r=run([event('a',0,'1111','core','BUY',20,100),event('b',1,'1111','recovery','BUY',20,100)],{'1111':100});assert.equal(r.orders[1].shares,9);r=run([event('a',0,'1111','core','BUY',29,100)],{'1111':200});assert.deepEqual(r.daily[0].passive_overweight,['1111']);});
test('limit-up and limit-down constraints',()=>{let r=run([event('a',0,'1111','core','BUY',20,100),event('b',1,'1111','core','SELL',20,90,{},90,110)],{'1111':90});assert.equal(r.orders[1].status,'blocked');assert.equal(r.daily[0].holdings[0].shares,20);r=run([event('a',0,'1111','core','BUY',10,110)],{});assert.equal(r.daily[0].cash,10000);});
test('eight-name hard cap',()=>{let marks={},es=[];for(let k=0;k<9;k++){let code=String(1100+k);marks[code]=100;es.push(event('a'+k,k,code,'core','BUY',1,100,{...marks}));}assert.equal(run(es,marks).orders.at(-1).reason,'position_count');});
test('oversell, unordered execution and missing causal marks rejected',()=>{assert.throws(()=>run([event('a',0,'1111','core','SELL',1,100)],{}));assert.throws(()=>run([event('a',0,'1111','core','BUY',1,100),event('b',0,'1111','side','BUY',1,100)],{'1111':100}));assert.throws(()=>run([event('a',0,'1111','core','BUY',1,100),event('b',1,'2222','recovery','BUY',1,100)],{'1111':100,'2222':100}));});
