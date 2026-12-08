import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {recoveryDecision,buildActionPlan,allocationDiagnostic,restorationDiagnostic,restorationQuantity,pendingReversalPolicy} from '../../public/r1494a/guard-b/action-plan.mjs';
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

import {openingProtection,afterProtection} from '../../public/r1494a/guard-b/core-opening-risk.mjs';
test('core opening protection follows frozen risk priority and group breadth, not individual gaps alone',()=>{
 const date='2026-12-07',seed={net_mark:-.0138856501901902,rs5:.1455382574978652,rs5_decay:-.009317346062678533,prior_return:-.040417191622745374,entry_age_next:4,basis:74.2*1.0014275,quantity:1,pending:0,stage:false,block:false,gap_done:false,tail_done:false,restored:0,amplified:false};
 const h=(code,shares,weight,extra={})=>({code,sleeve:'core',source_method:'HOLD',shares,risk_seed:{...seed,weight,...extra}});
 const positions=[h('2355',1008,.449),h('1476',190,.431,{basis:392*1.0014275,net_mark:-.047,rs5:-.08}),h('5457',668,.12,{basis:30.25*1.0014275,net_mark:.01})];
 const q=(code,reference,lower,upper,open)=>({code,date,reference,lower,upper,open,reference_source:'FinMind TaiwanStockPriceLimit',open_source:'dated_open_observation'});
 const market=[q('2355',73.6,66.3,80.9,71.6),q('1476',375.5,338,413,377),q('5457',30.75,27.7,33.8,29.8)];
 const a=openingProtection({positions,market,tradeDate:date});
 assert.equal(a.status,'conditional_levels_ready');assert.equal(a.execution_ready,false);
 assert.equal(a.group_active,true);
 const g=a.initial.find(x=>x.code==='2355');
 assert.equal(g.kind,'group');assert.ok(Math.abs(g.level-70.9)<1e-8);assert.equal(g.illustrative_shares,252);assert.equal(g.opening_touch,false);
 const b=openingProtection({positions,market:[market[0],market[1],{...market[2],open:30.75}],tradeDate:date});
 assert.equal(b.group_active,false);assert.equal(b.initial[0].kind,'hard_stop');
 assert.equal(openingProtection({positions,market:market.slice(0,2),tradeDate:date}).status,'blocked');
 assert.equal(openingProtection({positions,market:market.map(x=>({...x,date:'2026-12-04'})),tradeDate:date}).status,'blocked');
});
test('tail candidate loses to the higher hard stop; price-limit evidence is mandatory',()=>{
 const date='2026-12-08',positions=[{code:'2355',sleeve:'core',source_method:'HOLD',shares:756,risk_seed:{net_mark:-.089,rs5:.066,rs5_decay:-.079,prior_return:-.089,entry_age_next:4,weight:1,basis:74.3059205,quantity:1,pending:0,stage:false,block:false,gap_done:true,tail_done:false,restored:0,amplified:false}}];
 const market=[{code:'2355',date,reference:67,lower:60.3,upper:73.7,open:67,reference_source:'FinMind TaiwanStockPriceLimit',open_source:'dated_open_observation'}];
 const result=openingProtection({positions,market,tradeDate:date});
 assert.equal(result.initial[0].kind,'hard_stop');assert.ok(Math.abs(result.initial[0].level-63.5)<1e-8);
 assert.equal(openingProtection({positions,market:[{...market[0],reference_source:'estimated'}],tradeDate:date}).status,'blocked');
});

test('confirmed group reduction reschedules remaining core protection and cannot be inferred from a price touch',()=>{
 const position={risk_seed:{net_mark:-.04,rs5:.1,rs5_decay:0,prior_return:0,entry_age_next:4,weight:1,basis:74.3059205,quantity:1,pending:0,stage:false,block:false,gap_done:false,tail_done:false,restored:0,amplified:false,cycle_risk:[1,74.3059205,74.3059205,74.3059205,0]}};
 const quote={open:71.6,reference:73.6,lower:66.3,upper:80.9};
 const event={kind:'group',quantity:.25,price:70.9,status:'filled',model_event_verified:true};
 const result=afterProtection({position,quote,groupActive:true,event});
 assert.equal(result.status,'conditional_transition_ready');assert.equal(result.state.quantity,.75);assert.equal(result.state.gap_done,true);
 assert.equal(result.next_protection.kind,'hard_stop');assert.ok(Math.abs(result.next_protection.level-63.5)<1e-8);
 assert.equal(result.execution_ready,false);
 assert.equal(afterProtection({position,quote,groupActive:true,event:{...event,model_event_verified:false}}).status,'blocked');
 assert.equal(afterProtection({position,quote,groupActive:true,event:{...event,quantity:.5}}).status,'blocked');
 const locked=afterProtection({position,quote,groupActive:true,event:{...event,price:66.3,status:'blocked'}});
 assert.equal(locked.state.quantity,1);assert.equal(locked.state.gap_done,false);assert.equal(locked.temporary_locked,true);
});
test('hard stop blocked at limit retains pending shares; unlock requires three ticks',()=>{
 const position={risk_seed:{net_mark:0,rs5:0,rs5_decay:0,prior_return:0,entry_age_next:4,weight:1,basis:100,quantity:1,pending:0,stage:false,block:false,gap_done:false,tail_done:false,restored:0,amplified:true,cycle_risk:[1,100,100,100,0]}};
 const quote={open:84,reference:90,lower:81,upper:99};
 const event={kind:'hard_stop',quantity:1,price:81,status:'blocked',model_event_verified:true};
 const result=afterProtection({position,quote,groupActive:false,event});
 assert.equal(result.status,'conditional_transition_ready');assert.equal(result.state.pending,1);assert.equal(result.state.quantity,0);assert.equal(result.next_protection,null);
 assert.ok(Math.abs(result.pending_unlock_level-81.3)<1e-8);
 assert.equal(result.state.cycle_risk[0],1);
});

test('group reduction restoration uses the prior sale, not the new-entry watch',()=>{
 const h={code:'2355',mark:67},state={quantity:.075,pending:0,gap_reduced:.025,reduced:0,group_origin:true,block:false,restored:0};
 const snapshot={entry_date:'2026-12-02',net_mark:-.089,rs5:.066,state};
 const sell={code:'2355',date:'2026-12-07',action:'SELL',shares:.025,price:70.9};
 const source={core_transactions:[sell]};
 const a=restorationDiagnostic(source,h,snapshot,'2026-12-07');
 assert.equal(a.status,'ineligible');assert.equal(a.reason,'prior_close_below_reduction_price');assert.equal(a.prior_sale_price,70.9);
 const b=restorationDiagnostic(source,{...h,mark:71},snapshot,'2026-12-07');
 assert.equal(b.status,'conditional');assert.equal(b.trigger_rule,'MAX_OFFICIAL_REFERENCE_AND_PRIOR_SALE');assert.equal(b.execution_ready,false);
 assert.equal(restorationDiagnostic({core_transactions:[sell,{...sell,shares:.001}]},h,snapshot,'2026-12-07').status,'unverified');
});
test('current 12/08 Guard B restoration diagnosis is reproduced from actual frozen snapshots',()=>{
 const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),dir='public/r1494a/guard-b/';
 const p=read(dir+'original-forward.json'),i=read(dir+'integer-continuation.json'),n=read(dir+'next-session.json'),s=read('public/r1494a/c31/forward.json'),c=read('public/r1494a/c26/data/forward-status.json'),r=read(dir+'recovery-forward.json'),a=read(dir+'audit-20261207.json');
 if(p.signal_date!=='2026-12-07'||i.status!=='conditional_integer_ledger_ready')return;
 const x=buildActionPlan(p,i,n,s,c,r,a);
 for(const route of x.paths){
  const core=route.positions.filter(h=>h.sleeve==='core');
  const g=core.find(h=>h.code==='2355');
  assert.equal(g.restoration.reason,'prior_close_below_reduction_price');assert.equal(g.restoration.prior_sale_price,70.9);assert.equal(g.restoration.prior_close,67);
  assert.ok(core.filter(h=>h.code!=='2355').every(h=>h.restoration.status==='none'));
 }
});

test('frozen restore sizing uses target headroom and inner event cash, not outer account cash',()=>{
 const s={quantity:.75,pending:0,gap_reduced:.25,reduced:.25,stage:false,restored:0,tail_only:false};
 const c={source:'frozen_run_recent_readonly_capture_v1',target_quantity:.9};
 const result=restorationQuantity('temporary',s,c,70,100,77);
 assert.equal(result.status,'conditional_size');assert.ok(Math.abs(result.inner_quantity-.15)<1e-12);
 const limited=restorationQuantity('temporary',s,c,70,5,77);
 assert.ok(Math.abs(limited.inner_quantity-5/(70*1.0014275))<1e-12);
 assert.equal(restorationQuantity('temporary',s,c,77,100,77).inner_quantity,0);
 assert.equal(restorationQuantity('temporary',{...s,pending:.01},c,70,100,77).inner_quantity,0);
 assert.equal(restorationQuantity('temporary',s,{...c,source:'estimated'},70,100,77).status,'unverified');
 const tail={...s,stage:true,tail_only:true,cycle_risk:[.75,75,100,100,15]};
 assert.equal(restorationQuantity('stage',tail,c,70,100,77).inner_quantity,0);
 const regular={...tail,tail_only:false};
 assert.ok(Math.abs(restorationQuantity('stage',regular,c,70,100,77).inner_quantity-.15)<1e-12);
});
test('captured restore branches are independently checked and can coexist',()=>{
 const h={code:'2355',mark:71},state={quantity:.75,pending:0,gap_reduced:.25,reduced:.1,group_origin:true,block:false,restored:0,stage:true};
 const c={source:'frozen_run_recent_readonly_capture_v1',target_quantity:1,original_quantity:1,prior_high:73,prior_close:71,last_session_index:10,inner_cash_at_close:100,inner_nav_at_close:200,prior_outer_risk:40,account_scale:10000,temporary_sale_index:9,temporary_sale_price:70.9,temporary_early:true,staged_sale_index:8};
 const x=restorationDiagnostic({},h,{state,restore_state:c,net_mark:-.04,rs5:.06},'2026-12-07');
 assert.equal(x.status,'conditional');assert.equal(x.branches.length,2);assert.ok(x.branches.every(b=>b.status==='conditional'));
 assert.equal(x.branches[1].trigger_price,73);assert.equal(x.quantity_basis.inner_units_to_prior_risk_equivalent_shares,2000);
 const a=restorationDiagnostic({}, {...h,mark:67},{state:{...state,stage:false},restore_state:{...c,prior_close:67},net_mark:-.08,rs5:.06},'2026-12-07');
 assert.equal(a.status,'ineligible');assert.equal(a.reason,'prior_close_below_reduction_price');
});

test('new original reversal source event explicitly blocks production allocation without replacing archived history',()=>{
 const c={full_market_last_verified:'2026-12-09',next_exchange_trade_date:'2026-12-10'};
 const shared={signal_date:'2026-12-09',trade_date:'2026-12-10',status:'checkpoint_plan_ready',shadow_replay:{source_verified:true},checkpoint_plan:{shadow_orders:[{date:'2026-12-08',sleeve:'reversal',filled:true},{date:'2026-12-09',sleeve:'reversal',filled:true}],guard_b_source_state:{status:'shadow_state_reconciled',anchor:'2026-11-20',signal_date:'2026-12-09',trade_date:'2026-12-10',daily:[],reversal_cash_contract:{status:'daily_source_cash_reconciled'}}}};
 assert.deepEqual(pendingReversalPolicy(shared,c),{code:'original_reversal_policy_undefined',first_event_date:'2026-12-08',event_dates:['2026-12-08','2026-12-09'],source_cash_reconciled:true});
 assert.throws(()=>buildActionPlan({}, {}, {}, shared,c,{},{}),/original_reversal_policy_undefined/);
 assert.equal(pendingReversalPolicy(shared,{...c,full_market_last_verified:'2026-12-10'}),null);
 shared.checkpoint_plan.shadow_orders=[];
 assert.equal(pendingReversalPolicy(shared,c),null);
 shared.checkpoint_plan.guard_b_source_state.daily=[{date:'2026-12-09',holdings:[{sleeve:'reversal'}]}];
 assert.equal(pendingReversalPolicy(shared,c).first_event_date,'2026-12-09');
});
