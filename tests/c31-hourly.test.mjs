import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {validDate,currentPlan,readyPlan} from '../public/r1494a/c31/plan-state.mjs';
import {continuedHistory} from '../public/r1494a/c31/continuation.mjs';
import {refreshDecision} from '../research/a56-live/refresh-needed.mjs';
const read=path=>JSON.parse(fs.readFileSync('public/r1494a/'+path));
const plan=read('c31/plans/2026-12-17.json');
const coverage={full_market_last_verified:plan.signal_date,next_exchange_trade_date:plan.trade_date,
 days:plan.breadth.slice(1).map(row=>({date:row.date,state:'available'}))};
test('hourly schedule, no extra daily runs and delayed retry still proceeds',()=>{
 const yaml=fs.readFileSync('.github/workflows/c26-forward-eod.yml','utf8');
 assert.deepEqual([...yaml.matchAll(/- cron: '([^']+)'/g)].map(m=>m[1]),['7 * * * *']);
 assert.equal(refreshDecision({event:'schedule',now:new Date('2027-01-04T12:49Z'),c31:{current:false}}).reason,'c31_same_session_replay_pending');
 assert.equal(validDate('2027-01-04'),true);
 assert.equal(validDate('2027-02-29'),false);
});
test('published session closes and per-order continuation remain identical',()=>{
 assert.ok(currentPlan(plan,coverage));
 const history=JSON.parse(gunzipSync(fs.readFileSync('public/r1494a/c31/history.bin')));
 const result=continuedHistory(history,plan);
 assert.equal(result.daily.at(-1).date,'2026-12-16');
 assert.equal(result.replay.length,27);
 assert.equal(result.replay.filter(o=>o.filled).length,20);
 assert.equal(result.replay.at(-1).code,'3529');
 assert.equal(((result.daily.at(-1).nav-1)*100).toFixed(2),'6067.70');
});
test('no publication on wrong session, missing intermediate day, partial input or unresolved minutes',()=>{
 for(const alter of [(p,c)=>c.next_exchange_trade_date='2026-12-18',(p,c)=>c.days.splice(2,1),
  (p,c)=>c.days[2].state='partial',p=>p.shadow_replay.missing_minute_count=1,
  p=>p.checkpoint_plan.snapshots.pop(),p=>p.status='requires_full_replay',p=>p.breadth.pop()]){
  const p=structuredClone(plan),c=structuredClone(coverage);alter(p,c);assert.equal(currentPlan(p,c),false);
 }
 assert.equal(readyPlan({...plan,status:'verified_no_orders',orders:[]}),false);
});
