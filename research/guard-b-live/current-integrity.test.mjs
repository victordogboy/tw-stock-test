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

test('matching dates and hashes do not certify altered historical holdings or execution events',()=>{
 const dir='public/r1494a/guard-b/';
 const args=[read('public/r1494a/c26/data/forward-status.json'),...['original-forward.json','integer-continuation.json','next-session.json','action-plan.json','physical-forward.json'].map(p=>read(dir+p))];
 const base=currentIntegrity(...args);
 if(!base.physicalReconciled)return;
 const bad=structuredClone(args[5]);bad.models[0].orders[0].shares+=1;
 const result=currentIntegrity(...args.slice(0,5),bad);
 assert.equal(result.modelReconciled,true);assert.equal(result.physicalReconciled,false);
 assert.ok(result.physicalErrors.includes('OHLC_physical_ledger'));
 const missing=structuredClone(args[5]);missing.models[1].daily.pop();
 assert.equal(currentIntegrity(...args.slice(0,5),missing).physicalReconciled,false);
 const broken=structuredClone(args[2]);broken.models[0].daily[0].cash+=1;
 assert.ok(currentIntegrity(...args.slice(0,2),broken,...args.slice(3)).errors.includes('OHLC_accounting'));
 const stop=structuredClone(args[4]);stop.paths[0].positions[0].base_stop+=1;
 assert.ok(currentIntegrity(...args.slice(0,4),stop,args[5]).errors.includes('OHLC_next_plan_protection'));
});
