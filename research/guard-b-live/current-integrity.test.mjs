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

test('actual 12/08 capture cannot be substituted by stale or modified reversal and restoration evidence',()=>{
 const dir='public/r1494a/guard-b/';
 const args=[read('public/r1494a/c26/data/forward-status.json'),...['original-forward.json','integer-continuation.json','next-session.json','action-plan.json','physical-forward.json'].map(p=>read(dir+p))];
 const source=args[1];
 if(source.next_core_source?.reversal_source_screen?.status==='screen_available'&&args[4].original_reversal_screen){
  const bad=structuredClone(args[4]);bad.original_reversal_screen.status='unverified';
  assert.ok(currentIntegrity(...args.slice(0,4),bad,args[5]).errors.includes('original_reversal_screen_mismatch'));
 }
 if(source.paths[0].core_preopen_state?.restore_state_schema===1&&args[4].paths?.length){
  const bad=structuredClone(args[4]);const h=bad.paths[0].positions.find(h=>h.sleeve==='core');
  if(h){
   h.restoration.quantity_basis.inner_target_quantity+=.001;
   assert.ok(currentIntegrity(...args.slice(0,4),bad,args[5]).errors.includes('OHLC_restoration_capture_mismatch'));
  }
 }
 if(source.signal_date==='2026-12-07'&&source.next_core_source?.reversal_source_screen?.status==='screen_available'){
  const x=args[4];assert.equal(x.original_reversal_screen.source_state.episode_id,-1);
  assert.equal(x.original_reversal_screen.opening_screen,false);assert.equal(x.original_reversal_screen.intraday_screen,false);
  assert.equal(x.no_new_entry_signal,true);
  for(const path of x.paths){
   const h=path.positions.find(h=>h.code==='2355'&&h.sleeve==='core');
   assert.equal(h.restoration.status,'ineligible');
   assert.equal(h.restoration.prior_sale_price,70.9);
   assert.equal(h.restoration.quantity_basis.source,'frozen_run_recent_readonly_capture_v1');
  }
 }
});
