import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {recoveryDecision,buildActionPlan,allocationDiagnostic} from '../../public/r1494a/guard-b/action-plan.mjs';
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
test('partial sale and added shares require exact lifecycle state before conditional core actions',()=>{
 const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),dir='public/r1494a/guard-b/';
 const p=read(dir+'original-forward.json'),i=read(dir+'integer-continuation.json'),n=read(dir+'next-session.json'),s=read('public/r1494a/c31/forward.json'),c=read('public/r1494a/c26/data/forward-status.json'),r=read(dir+'recovery-forward.json'),a=read(dir+'audit-20261207.json');
 if(p.signal_date!=='2026-12-07'||i.status!=='conditional_integer_ledger_ready')return;
 const copied=structuredClone(p);
 for(const route of copied.paths){
  const held=route.rows.at(-1).holdings.filter(h=>h.sleeve==='core');
  route.core_preopen_state={date:p.signal_date,simple_lifecycle:false,full_lifecycle:true,holdings:held.map(h=>({code:h.code,net_mark:-.06,rs5:-.02,rs5_decay:-.07,rr3:-.03,prior_return:-.06,prior_location:.5,close_below_ema:true,entry_age_next:5,entry_date:h.last_buy_date,entry_price:h.last_buy_price,state:{quantity:1,basis:10,pending:0,stage:false,restored:0,block:false,gap_done:false,tail_done:false,tail_only:false,amplified:false}}))};
 }
 const x=buildActionPlan(copied,i,n,s,c,r,a);
 for(const route of x.paths){const core=route.positions.filter(h=>h.sleeve==='core');assert.equal(core.filter(h=>h.action==='CORE_LIFECYCLE_CONDITIONAL').length,3);assert.ok(core.every(h=>h.core_preopen.guards.group?.fraction===.25&&h.core_preopen.guards.hard_stop.fraction===1));}
 copied.paths[0].core_preopen_state.holdings[0].state.pending=1;
 assert.ok(buildActionPlan(copied,i,n,s,c,r,a).paths[0].positions.some(h=>h.action==='SOURCE_HOLD_CORE_RISK_INCOMPLETE'));
});

test('outer allocated risk is not the core stock target; reserve, cap and gate remain separate',()=>{
 const source={outer_state:{nav:100,cash:20,risk:20},rows:[{holdings:[{sleeve:'recovery',weight:.6},{sleeve:'core',weight:.05}]}],guard06_cap_next:1,guard10_floor_next:0};
 const book={nav:100,cash:35,holdings:[{sleeve:'recovery',market_value:60},{sleeve:'core',market_value:5}]};
 const n={core_gate:true,core_source_target:1},shared={checkpoint_plan:{inner_target:.3}};
 const a=allocationDiagnostic(source,book,n,shared);
 assert.ok(a);assert.equal(a.outer_risk_fraction,.2);assert.equal(a.actual_core_fraction,.05);
 assert.equal(a.inner_core_fraction,.25);assert.ok(Math.abs(a.indicative_outer_target-.35)<1e-12);
 assert.ok(Math.abs(a.indicative_stock_target-.105)<1e-12);assert.equal(a.execution_ready,false);
 assert.equal(allocationDiagnostic({...source,guard06_cap_next:.2},book,n,shared).indicative_outer_target,.2);
 assert.equal(allocationDiagnostic(source,book,{...n,core_gate:false},shared).indicative_stock_target,0);
 assert.equal(allocationDiagnostic({...source,outer_state:{nav:100,cash:10,risk:20}},book,n,shared),null);
});
