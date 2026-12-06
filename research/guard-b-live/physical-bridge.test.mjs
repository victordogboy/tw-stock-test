import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {physicalInput} from './physical-bridge.mjs';
import {extendIntegerInput} from './integer-continuation.mjs';
import {replayPhysical} from './physical-ledger.mjs';
const dir='public/r1494a/guard-b/',read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
test('opening-only baseline uses actual opens and rejects absent evidence',()=>{
 const a=read('research/guard-b-live/integer-checkpoint.json'),p=read(dir+'original-forward.json'),c=read('public/r1494a/c26/data/forward-status.json'),s=read('public/r1494a/c31/forward.json'),e=read('research/guard-b-live/opening-checkpoint.json');
 if(p.signal_date!=='2026-12-04'||s.checkpoint_plan?.guard_b_source_state?.status!=='shadow_state_reconciled')return;
 const x=extendIntegerInput(a,p,c,'OLHC'),f=physicalInput(x,p,s,c,e,'OLHC');
 assert.equal(f.days[7].events[0].marks['3532'],228);
 assert.ok(Math.abs(replayPhysical(f).daily.at(-1).nav-3290811.1854979144)<.001);
 const q=structuredClone(s);q.checkpoint_plan.guard_b_source_state.daily[0].holdings.push({sleeve:'reversal'});
 assert.throws(()=>physicalInput(x,p,q,c,e,'OLHC'),/reversal/);
 const bad=structuredClone(p);delete bad.paths[1].open_execution_evidence;
 assert.throws(()=>physicalInput(x,bad,s,c,{...e,days:[]},'OLHC'),/unproven/);
});
