import {test} from 'node:test';import assert from 'node:assert/strict';
import {refreshDecision} from '../research/a56-live/refresh-needed.mjs';
const sample={event:'schedule',cron:'7,22,37,52 * * * *',queue:{state:'completed'},status:{model_version:'A56',source:{as_of:'2026-11-16',next_trade_date:'2026-11-17'},model_archive:{as_of:'2026-11-16'}},now:new Date('2026-11-17T16:48:00Z')};
test('a completed old request cannot suppress a newly completed exchange day',()=>{
 assert.equal(refreshDecision(sample).reason,'next_completed_session_due');
 assert.equal(refreshDecision({...sample,now:new Date('2026-11-17T11:59:00Z')}).proceed,false);
 assert.equal(refreshDecision({...sample,now:new Date('2026-11-17T12:00:00Z')}).proceed,true);
});
test('missing status and failed HTTP results trigger source checks instead of silent skips',()=>{
 for(const x of [{queue:null},{status:null},{queue:{state:'failed'}},{queue:{state:'queued'}},{queue:{state:'running'}}])assert.equal(refreshDecision({...sample,...x}).proceed,true);
});
test('a lagging account replays even if the source was already staged by the device',()=>{
 const s=structuredClone(sample);s.status.source.as_of='2026-11-17';s.status.source.next_trade_date='2026-11-18';
 assert.equal(refreshDecision(s).reason,'account_behind_verified_source');
});
test('verified latest session and weekend/holiday exchange boundaries do not cause redundant replay',()=>{
 const s=structuredClone(sample);s.status.model_archive.as_of='2026-11-17';s.status.source={as_of:'2026-11-17',next_trade_date:'2026-11-18'};
 assert.equal(refreshDecision(s).proceed,false);
 s.now=new Date('2026-11-22T16:00:00Z');s.status.source={as_of:'2026-11-20',next_trade_date:'2026-11-23'};s.status.model_archive.as_of='2026-11-20';assert.equal(refreshDecision(s).proceed,false);
 assert.equal(refreshDecision({...s,event:'push'}).proceed,true);
});

test('the schedule retries C30 even when A56 has already caught up',()=>{
 const s=structuredClone(sample);
 s.status.model_archive.as_of='2026-11-17';
 s.status.source={as_of:'2026-11-17',next_trade_date:'2026-11-18'};
 s.c30={signalDate:'2026-11-16',sourceDate:'2026-11-17'};
 assert.equal(refreshDecision(s).reason,'c30_behind_verified_source');
 s.c30.signalDate=s.c30.sourceDate;
 assert.equal(refreshDecision(s).proceed,false);
});

test('C31 retries when both other strategy accounts have reached the shared date',()=>{
 const status={model_version:'A56',source:{as_of:'2026-11-30',next_trade_date:'2026-12-01'},model_archive:{as_of:'2026-11-30'}};
 const c30={sourceDate:'2026-11-30',signalDate:'2026-11-30'};
 const c31={sourceDate:'2026-11-30',signalDate:'2026-11-27'};
 const input={...sample,now:new Date('2026-11-30T19:20:00Z'),status,c30,c31};
 assert.equal(refreshDecision(input).reason,'c31_behind_verified_source');
 assert.equal(refreshDecision({...input,c31:c30}).proceed,false);
});

test('same-day C31 requires a replay even if all source dates match',()=>{
 const s={...sample,now:new Date('2026-12-02T03:07:00Z'),status:{model_version:'A56',source:{as_of:'2026-12-01',next_trade_date:'2026-12-02'},model_archive:{as_of:'2026-12-01'}},c31:{signalDate:'2026-12-01',sourceDate:'2026-12-01',status:'requires_full_replay'}};
 assert.equal(refreshDecision(s).reason,'c31_same_session_replay_pending');
 assert.equal(refreshDecision({...s,c31:{...s.c31,status:'verified_no_orders'}}).proceed,false);
 assert.equal(refreshDecision({...s,now:new Date('2026-12-02T03:22:00Z')}).proceed,false);
});
