import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {currentIntegrity} from '../../public/r1494a/guard-b/current-integrity.mjs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
test('current model agrees across both routes, without inventing physical evidence',()=>{
 const dir='public/r1494a/guard-b/';
 const args=[read('public/r1494a/c26/data/forward-status.json'),...['original-forward.json','integer-continuation.json','next-session.json','action-plan.json','physical-forward.json'].map(p=>read(dir+p))];
 const result=currentIntegrity(...args);
 assert.equal(result.modelReconciled,true,JSON.stringify(result.errors));
 assert.equal(result.physicalReconciled,args[5].status==='chronological_model_reconciled'||args[5].status==='opening_execution_reconciled');
 const bad=structuredClone(args[4]);bad.paths[0].model_cash+=1;
 assert.ok(currentIntegrity(...args.slice(0,4),bad,args[5]).errors.includes('OHLC_plan_inventory'));
});
