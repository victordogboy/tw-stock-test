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

test('sell intent persists across unobserved days, locked retries, partial retries and eventual fill',()=>{
 const input={"anchor":"2026-11-20","seed":10000,"days":[{"date":"2026-11-23","events":[{"id":"buy","sequence":0,"code":"1111","sleeve":"core","action":"BUY","price":100,"lower":90,"upper":110,"marks":{"1111":100},"shares":20}],"marks":{"1111":100}},{"date":"2026-11-24","events":[{"id":"stop","sequence":0,"code":"1111","sleeve":"core","action":"SELL","price":90,"lower":90,"upper":110,"marks":{"1111":90},"shares":20}],"marks":{"1111":90}},{"date":"2026-11-25","events":[],"marks":{"1111":95}},{"date":"2026-11-26","events":[{"id":"retry1","sequence":0,"code":"1111","sleeve":"core","action":"SELL","price":90,"lower":90,"upper":110,"marks":{"1111":90},"shares":20,"retry_of":"2026-11-24:stop"}],"marks":{"1111":90}},{"date":"2026-11-27","events":[{"id":"retry2","sequence":0,"code":"1111","sleeve":"core","action":"SELL","price":100,"lower":90,"upper":110,"marks":{"1111":100},"shares":10,"retry_of":"2026-11-24:stop"}],"marks":{"1111":100}},{"date":"2026-11-30","events":[{"id":"retry3","sequence":0,"code":"1111","sleeve":"core","action":"SELL","price":100,"lower":90,"upper":110,"marks":{"1111":100},"shares":10,"retry_of":"2026-11-24:stop"}],"marks":{}}]};const r=replayPhysical(input);
 assert.equal(r.daily[1].pending_sells[0].shares,20);
 assert.equal(r.daily[2].pending_sells[0].shares,20);
 assert.equal(r.daily[2].holdings[0].shares,20);
 assert.equal(r.daily[3].pending_sells[0].last_attempt_date,'2026-11-26');
 assert.equal(r.daily[4].pending_sells[0].shares,10);
 assert.equal(r.pending_sells.length,0);assert.equal(r.daily.at(-1).holdings.length,0);
 for(const change of [d=>{delete d[3].events[0].retry_of},d=>{d[3].events[0].retry_of='wrong'},d=>{d[3].events[0].shares=21}]){
  const x=JSON.parse(JSON.stringify(input));change(x.days);assert.throws(()=>replayPhysical(x));
 }
});

test('three-sleeve shared account preserves reserved exits, aggregate cap and chronology across days',()=>{
 const days=[
  {date:'2026-11-23',events:[event('core',0,'1111','core','BUY',20,100),event('side',1,'1111','side','BUY',20,100),event('recovery',2,'2222','recovery','BUY',25,100,{'1111':100})],marks:{'1111':100,'2222':100}},
  {date:'2026-11-24',events:[event('blocked',0,'1111','side','SELL',9,90,{'2222':100}),event('other',1,'2222','recovery','SELL',25,100,{'1111':90})],marks:{'1111':90}},
  {date:'2026-11-25',events:[{...event('unlock',0,'1111','side','SELL',9,100),retry_of:'2026-11-24:blocked'},event('restore',1,'1111','core','BUY',20,100),event('recover',2,'3333','recovery','BUY',20,100,{'1111':100})],marks:{'1111':100,'3333':100}}
 ];
 const r=replayPhysical({anchor:'2026-11-20',seed:10000,days});
 assert.equal(r.orders[1].shares,9);
 assert.equal(r.daily[1].pending_sells[0].shares,9);
 assert.equal(r.daily[1].holdings.find(h=>h.sleeve==='side').shares,9);
 assert.equal(r.pending_sells.length,0);
 assert.equal(r.daily[2].holdings.some(h=>h.sleeve==='side'),false);
 assert.ok(r.daily.every(d=>d.cash>=0&&Math.abs(d.nav-d.cash-d.stock_value)<1e-8));
 assert.ok(r.daily[2].aggregate_weights['1111']<=.3+1e-9);
 assert.ok(r.orders.every(o=>o.cash_after>=0));
});
test('three-sleeve account cannot spend cash from a later sale or exceed eight aggregate names',()=>{
 const marks={},es=[];
 for(let i=0;i<8;i++){const code=String(1100+i);marks[code]=100;es.push(event('entry'+i,i,code,['core','side','recovery'][i%3],'BUY',10,100,{...marks}));}
 const nine=event('ninth',8,'2222','side','BUY',1,100,marks);
 const exit=event('exit',9,'1100','core','SELL',10,100,marks);
 const enter=event('after',10,'2222','side','BUY',10,100,marks);
 const end={...marks,'2222':100};delete end['1100'];
 const r=run([...es,nine,exit,enter],end);
 assert.equal(r.orders[8].reason,'position_count');assert.equal(r.orders[9].status,'filled');assert.equal(r.orders[10].status,'filled');
 assert.equal(r.daily[0].holdings.length,8);
});
