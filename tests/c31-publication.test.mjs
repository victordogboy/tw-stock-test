import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {publish,audit,sessionDue} from '../research/c31-live/publication.mjs';

const plan=JSON.parse(readFileSync('public/r1494a/c31/plans/2026-12-17.json'));
const coverage={full_market_last_verified:plan.signal_date,next_exchange_trade_date:plan.trade_date,
 days:plan.breadth.slice(1).map(row=>({date:row.date,state:'cached'}))};
test('C31 publishes once, preserves the previous plan on partial data and refuses revised same-day signals',t=>{
 const root=mkdtempSync(join(tmpdir(),'c31-test-'));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const file=join(root,'forward.json');
 const old=readFileSync('public/r1494a/c31/plans/2026-12-16.json','utf8');
 writeFileSync(file,old);
 assert.equal(publish({...plan,status:'requires_full_replay'},coverage,root),false);
 assert.equal(readFileSync(file,'utf8'),old);
 assert.equal(publish(plan,coverage,root),true);
 assert.equal(audit(plan,coverage,root),true);
 assert.equal(publish(plan,coverage,root),true);
 const changed=structuredClone(plan);
 changed.checkpoint_plan.candidates[0].method='BUY_OPEN';
 assert.equal(publish(changed,coverage,root),false);
 assert.deepEqual(JSON.parse(readFileSync(file)),plan);
 assert.equal(audit(plan,{...coverage,next_exchange_trade_date:'2026-12-18'},root),false);
});
test('allow the current plan until 20:00 Taipei and wait for actual next session on weekends',()=>{
 assert.equal(sessionDue('2026-12-17',Date.parse('2026-12-17T11:59Z')),false);
 assert.equal(sessionDue('2026-12-17',Date.parse('2026-12-17T12:00Z')),true);
 assert.equal(sessionDue('2026-12-21',Date.parse('2026-12-20T16:00Z')),false);
 assert.equal(sessionDue('2026-12-17',Date.parse('2026-12-17T16:00Z')),true);
});
