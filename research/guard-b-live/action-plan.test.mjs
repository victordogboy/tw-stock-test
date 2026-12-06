import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {recoveryDecision,buildActionPlan} from '../../public/r1494a/guard-b/action-plan.mjs';
const base={"pending":"","market":1,"signalMarket":1,"nextGate":true,"coreCount":3,"recoveryCount":4,"heldSessions":6};
test('frozen recovery exit branches',()=>{for(const [over,want] of [[{},"HOLD_WITH_STOP"],[{"market":0.96},"SELL_OPEN_IF_TRADABLE"],[{"market":0.965},"HOLD_WITH_STOP"],[{"coreCount":5},"SELL_OPEN_IF_TRADABLE"],[{"nextGate":false,"coreCount":5},"HOLD_WITH_STOP"],[{"pending":"stop"},"SELL_OPEN_IF_TRADABLE"],[{"heldSessions":14},"SELL_STOP_OR_CLOSE_IF_TRADABLE"]])assert.equal(recoveryDecision({...base,...over}).action,want);assert.throws(()=>recoveryDecision({...base,pending:'unknown'}));});
test('published plan cannot pass with false freshness or execution status',()=>{
 const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),dir='public/r1494a/guard-b/';
 const p=read(dir+'original-forward.json'),i=read(dir+'integer-continuation.json'),n=read(dir+'next-session.json'),s=read('public/r1494a/c31/forward.json'),c=read('public/r1494a/c26/data/forward-status.json'),r=read(dir+'recovery-forward.json'),a=read(dir+'audit-20261207.json');
 assert.throws(()=>buildActionPlan(p,i,n,s,{...c,sha256_gzip:'bad'},r,a));
 assert.throws(()=>buildActionPlan(p,{...i,execution_ready:true},n,s,c,r,a));
 if(c.full_market_last_verified==='2026-12-04'&&i.status==='conditional_integer_ledger_ready'){
  const v=buildActionPlan(p,i,n,s,c,r,a);
  assert.equal(v.execution_ready,false);assert.equal(v.orders_published,false);assert.equal(v.no_new_entry_signal,true);assert.equal(v.paths[1].positions.length,7);
  assert.equal(v.paths[1].positions.filter(x=>x.action==='HOLD_WITH_STOP').length,4);
 }
});

test('current simple core holdings preserve conditional group risk',()=>{const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),dir='public/r1494a/guard-b/';const p=read(dir+'original-forward.json'),i=read(dir+'integer-continuation.json'),n=read(dir+'next-session.json'),s=read('public/r1494a/c31/forward.json'),c=read('public/r1494a/c26/data/forward-status.json'),r=read(dir+'recovery-forward.json'),a=read(dir+'audit-20261207.json');if(c.full_market_last_verified!=='2026-12-04'||i.status!=='conditional_integer_ledger_ready')return;const x=buildActionPlan(p,i,n,s,c,r,a),core=x.paths[1].positions.filter(h=>h.sleeve==='core');assert.equal(core.filter(h=>h.action==='CORE_CONDITIONAL_HOLD').length,3);assert.equal(core.filter(h=>h.core_preopen.group_candidate).length,2);assert.equal(x.execution_ready,false);});
