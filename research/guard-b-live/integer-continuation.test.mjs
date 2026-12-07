import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {extendIntegerInput,orderChronology} from './integer-continuation.mjs';
import {replayLedger} from './integer-replay.mjs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const a=read('research/guard-b-live/integer-checkpoint.json'),p=read('public/r1494a/guard-b/original-forward.json'),c=read('public/r1494a/c26/data/forward-status.json');
test('reject a mismatched source digest',()=>assert.throws(()=>extendIntegerInput(a,p,{...c,sha256_gzip:'bad'})));
test('initial known checkpoint and no-trade continuation',()=>{
 if(p.signal_date!==a.sessions.at(-1)||p.source_sha256!==c.sha256_gzip)return;
 const model=replayLedger(extendIntegerInput(a,p,c));
 assert.ok(Math.abs(model.daily.at(-1).nav-3290811.1854979144)<.001);
 const x=structuredClone(p),y=structuredClone(c);x.signal_date=p.trade_date;x.trade_date='2026-12-08';y.full_market_last_verified=x.signal_date;y.private_storage_as_of=x.signal_date;y.next_exchange_trade_date=x.trade_date;y.days.push({date:x.signal_date,state:'available'});
 for(const r of x.paths)r.rows.push({...structuredClone(r.rows.at(-1)),date:x.signal_date});
 assert.equal(replayLedger(extendIntegerInput(a,x,y)).as_of,x.signal_date);
 x.paths[1].rows.at(-1).holdings[0].quantity+=1;
 assert.throws(()=>extendIntegerInput(a,x,y),/unexplained portfolio/);
});

test('mixed sleeve orders use unique proved timing and reject fabricated or tied events',()=>{
 const core={code:'2355',sleeve:'core',action:'BUY',price:70,qty:20};
 const rec={code:'3532',sleeve:'recovery',action:'SELL',price:164,qty:100};
 const events=[core,rec],p=(x,time)=>({...x,quantity:x.qty,time});
 assert.deepEqual(orderChronology(events,{events:[p(rec,.25),p(core,1)]}),[rec,core]);
 assert.throws(()=>orderChronology(events,null),/chronology missing/);
 assert.throws(()=>orderChronology(events,{events:[p(rec,1),p(core,1)]}),/invalid event chronology/);
 assert.throws(()=>orderChronology(events,{events:[p(rec,2),p(core,1)]}),/invalid event chronology/);
 assert.throws(()=>orderChronology(events,{events:[p(rec,.25),{...p(core,1),quantity:21}]}),/fill mismatch/);
 assert.throws(()=>orderChronology(events,{events:[p(rec,.25),p(core,1)]},{checkpoint:true}),/checkpoint chronology/);
});
