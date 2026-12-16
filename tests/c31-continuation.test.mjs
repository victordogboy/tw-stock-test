import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {appendReplay} from '../public/r1494a/c31/continuation.mjs';
const p=JSON.parse(fs.readFileSync(new URL('../public/r1494a/c31/plans/2026-12-16.json',import.meta.url)));
const h={daily:[{date:'2026-12-01',nav:61.82832602697845}]};
test('append only post-flat orders and snapshots',()=>{
 const result=appendReplay(h,p);
 assert.equal(result.daily.length,11);
 assert.equal(result.replay.length,26);
 assert.equal(result.replay.filter(o=>o.filled).length,19);
 assert.equal(result.daily.at(-1).date,'2026-12-15');
 assert.equal(appendReplay(result,p),result);
});
test('fail closed on incomplete replay, discontinuity or future order',()=>{
 for(const change of [x=>x.shadow_replay.missing_minute_count++,x=>x.checkpoint_plan.snapshots.pop(),x=>x.checkpoint_plan.snapshots[8].nav++,x=>x.checkpoint_plan.shadow_orders[0].date=x.trade_date]){
  const copy=structuredClone(p);change(copy);assert.equal(appendReplay(h,copy),h);
 }
});
