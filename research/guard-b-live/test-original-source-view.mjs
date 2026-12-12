import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {buildOriginalSourceView} from '../../public/r1494a/guard-b/original-source-view.mjs';
const read=p=>JSON.parse(fs.readFileSync('public/r1494a/'+p,'utf8'));
const source=read('guard-b/original-forward.json'),coverage=read('c26/data/forward-status.json'),recovery=read('guard-b/recovery-forward.json'),shared=read('c31/forward.json');
const view=()=>buildOriginalSourceView(source,coverage,recovery,shared);
test('original source is independently current and accounts reconcile',()=>{
 const v=view();
 assert.equal(v.status,'original_source_current');
 assert.equal(v.signal_date,coverage.full_market_last_verified);assert.equal(v.trade_date,coverage.next_exchange_trade_date);
 assert.equal(v.integer_execution_verified,false);assert.equal(v.orders_published,false);assert.equal(v.execution_ready,false);
 for(const p of v.paths){const s=source.paths.find(x=>x.route===p.route);assert.equal(p.daily.length,s.rows.length);assert.equal(p.nav,s.rows.at(-1).nav_twd);assert.equal(p.cash,s.rows.at(-1).estimated_cash);assert.deepEqual(p.holdings.map(h=>h.model_quantity),s.rows.at(-1).holdings.map(h=>h.quantity));assert.equal(p.transactions.length,s.core_transactions.length+s.recovery_transactions.length+(s.research_reversal_transactions?.length??0));}
});
test('stale shared diagnostics do not hide independently verified source ledger',()=>{
 const v=buildOriginalSourceView(source,coverage,recovery,{...shared,signal_date:'1900-01-01'});
 assert.equal(v.watchlist,null);assert.equal(v.topup,null);assert.equal(v.paths.length,2);
});
test('source date and historical cash corruption cannot publish original view',()=>{
 assert.throws(()=>buildOriginalSourceView({...source,signal_date:'1900-01-01'},coverage,recovery,shared));
 const bad=structuredClone(source);bad.paths[0].rows[0].estimated_cash+=1000;
 assert.throws(()=>buildOriginalSourceView(bad,coverage,recovery,shared),/original daily accounting/);
});
test('known 12/14 original source: 12/10 addition and current conditions retained',()=>{
 if(source.signal_date!=='2026-12-11')return;
 const v=view();
 assert.equal(v.watchlist?.candidates.length,8);
 assert.equal(v.watchlist.candidates.flatMap(x=>x.original_price_observations??[]).length,11);
 assert.equal(v.topup?.flags.enabled,true);
 for(const p of v.paths){const tx=p.transactions.find(x=>x.date==='2026-12-10'&&x.code==='1476'&&x.action==='BUY');assert.ok(tx&&Math.abs(tx.model_quantity-792.9061)<.001);assert.equal(tx.price,387.5);assert.equal(tx.model_time,0);assert.ok(Math.abs(p.holdings.find(h=>h.code==='1476').model_quantity-947.561)<.001);assert.equal(p.holdings.filter(h=>h.action==='SELL_OPEN_IF_TRADABLE').length,3);}
});

import {referenceReversalSizing} from '../../public/r1494a/guard-b/reference-sizing.mjs';
test('reference sizing uses prior risk pool, fee, independent capital and alternative candidate limits',()=>{
 const v=view(),r=referenceReversalSizing(v,'OLHC',3000000);
 assert.equal(r.execution_ready,false);assert.equal(r.reservations_created,false);assert.equal(r.original_quantity_verified,false);
 assert.ok(r.shared_pool_ceiling<=r.scaled_cash+1e-8);
 assert.ok(r.maximum_concurrent_candidates<=8-v.paths.find(x=>x.route==='OLHC').holdings.length);
 for(const x of r.rows){assert.ok(Number.isSafeInteger(x.reference_shares));assert.ok(x.worst_case_cost<=x.reservation_ceiling+1e-7);assert.ok(x.routes.every(o=>o.worst_case_cost<=x.reservation_ceiling+1e-7));}
 const double=referenceReversalSizing(v,'OLHC',6000000);assert.ok(Math.abs(double.ticket_budget-r.ticket_budget*2)<1e-7);
 assert.throws(()=>referenceReversalSizing(v,'OLHC',0));
 if(v.signal_date==='2026-12-11'){assert.equal(r.rows.length,8);assert.equal(r.maximum_concurrent_candidates,3);assert.ok(Math.abs(r.ticket_budget-187169.64680687673)<.01);assert.deepEqual(r.rows.map(x=>[x.code,x.reference_shares]),[["2355",2962],["3691",1618],["3105",347],["3714",2724],["2357",261],["5904",2911],["1101",8362],["2890",5433]]);}
});

test('original tranche budget is not historical overlay 12.5 percent',()=>{
 const v=view();
 if(v.signal_date==='2026-12-11'){
  assert.equal(v.source_sizing.original_tranche_fraction,.55);
  assert.equal(v.source_sizing.original_tranche_slots,4);
  assert.equal(v.source_sizing.nominal_per_slot_fraction,.1375);
  assert.equal(v.source_sizing.exact_outer_quantity_verified,false);
  const reference=referenceReversalSizing(v,'OLHC',3000000);
  assert.equal(reference.ticket_fraction,.125);
  assert.equal(reference.original_quantity_verified,false);
 }
 const stale=buildOriginalSourceView(source,coverage,recovery,{...shared,signal_date:'1900-01-01'});
 assert.equal(stale.source_sizing,null);
});

import {originalOpeningReference} from '../../public/r1494a/guard-b/reference-sizing.mjs';
test('original opening raw quantity is converted without treating it as an executable order',()=>{
 const v=view();
 if(v.signal_date==='2026-12-11'&&v.trade_date==='2026-12-14'){
  for(const route of ['OHLC','OLHC']){
   const r=originalOpeningReference(v,route,3000000);assert.equal(r.length,1);
   assert.equal(r[0].code,'3691');assert.equal(r[0].raw_source_share_cap,2187);
   assert.equal(r[0].reference_shares,48);assert.equal(r[0].original_outer_quantity_verified,false);
   assert.equal(r[0].orders_published,false);assert.ok(Math.abs(r[0].worst_case_cost-5551.91406)<.00001);
  }
  const invalid=structuredClone(v);invalid.watchlist.candidates.find(x=>x.code==='3691').original_price_observations.find(x=>x.route==='A_open').original_inner_pre_resize_share_cap++;
  assert.equal(originalOpeningReference(invalid,'OLHC',3000000).length,0);
  const stale=structuredClone(v);stale.source_sizing.opening_inputs.signal_date='1900-01-01';assert.deepEqual(originalOpeningReference(stale,'OLHC',3000000),[]);
 }
});

import {originalIntradayTicket} from '../../public/r1494a/guard-b/original-intraday-sizing.mjs';
const ticketState={previous_nav:20, cash:14,tranche_fraction:.55,tranche_slots:4,opening_fill_count:0,occupied_slots:2,buy_fee:.0014275,minimum_ticket_fraction:0,standing_blocked:false,crisis_active:true,crisis_cap:.04,crisis_old:0,crisis_new:0,source_branch_allowed:true,risk_exponent:0};
test('original B/C sizing follows A55 median completed volume and crisis caps',()=>{
 const B=originalIntradayTicket({state:ticketState,condition:{route:'A55_B',price_cap:100},completedMinuteVolumesLots:[12,20,18]});
 const C=originalIntradayTicket({state:ticketState,condition:{route:'A61_C',price_cap:100},completedMinuteVolumesLots:[12,20,18]});
 assert.equal(B.median_volume_lots,18);assert.equal(B.raw_pre_fill_shares,450);assert.equal(C.raw_pre_fill_shares,900);assert.equal(C.source_cash_share_cap,6000);
 assert.equal(C.per_slot_fraction,.01);assert.equal(C.outer_quantity_verified,false);
 const cap=originalIntradayTicket({state:ticketState,condition:{route:'A55_C',price_cap:100},completedMinuteVolumesLots:[200,250,300]});
 assert.equal(cap.raw_pre_fill_shares,6000);
 const missing=originalIntradayTicket({state:ticketState,condition:{route:'A55_C',price_cap:100},completedMinuteVolumesLots:[null,20,null]});assert.equal(missing.raw_pre_fill_shares,0);
 const after=originalIntradayTicket({state:{...ticketState,opening_fill_count:1,opening_rank_slots:4,occupied_slots:3,crisis_new:.2},condition:{route:'A55_C',price_cap:100},completedMinuteVolumesLots:[200,250,300]});assert.equal(after.slots,3);assert.equal(after.rank_slots,4);assert.ok(Math.abs(after.per_slot_fraction-.01)<1e-9);assert.equal(after.raw_pre_fill_shares,6000);
 for(const patch of [{standing_blocked:true},{source_branch_allowed:false},{occupied_slots:8}])assert.equal(originalIntradayTicket({state:{...ticketState,...patch},condition:{route:'A55_C',price_cap:100},completedMinuteVolumesLots:[200]}).raw_pre_fill_shares,0);
 assert.throws(()=>originalIntradayTicket({state:{...ticketState,risk_exponent:1},condition:{route:'A55_C',price_cap:100},completedMinuteVolumesLots:[200]}));
 assert.throws(()=>originalIntradayTicket({state:ticketState,condition:{route:'A55_C',price_cap:100},completedMinuteVolumesLots:[-1]}));
});

import {observeOriginalMinute} from '../../public/r1494a/guard-b/original-minute-observation.mjs';
test('live bridge uses only current dated completed bars, share units, and rejects gaps or duplicates',()=>{
 const tradeDate='2026-12-14',code='3691',now=Date.parse(tradeDate+'T09:03:21+08:00');
 const conditions=[{route:'A55_B',price_cap:110},{route:'A55_C',price_cap:108.5}];
 const bars=[12000,20000,18000,999999].map((volume_shares,i)=>({date:tradeDate,stock_id:code,minute:'09:0'+i+':00',open:100,high:101,low:99,close:100,volume_shares}));
 const args={tradeDate,code,conditions,bars,now};
 const r=observeOriginalMinute(args);
 assert.equal(r.status,'completed_bars_observed');assert.equal(r.as_of_minute,'09:02:00');assert.equal(r.median_volume_shares,18000);assert.deepEqual(r.rows.map(x=>x.source_liquidity_share_cap),[450,900]);
 assert.equal(r.actual_state_verified,false);assert.ok(r.rows.every(x=>x.ticket===null));assert.equal(r.orders_published,false);
 assert.equal(observeOriginalMinute({...args,stale:true}).status,'stale_provider');
 assert.equal(observeOriginalMinute({...args,bars:bars.filter(b=>b.minute!=='09:01:00')}).status,'missing_completed_bar');
 assert.equal(observeOriginalMinute({...args,bars:[...bars,bars[1]]}).status,'duplicate_bar');
 assert.equal(observeOriginalMinute({...args,now:Date.parse('2026-12-13T09:03:21+08:00')}).status,'not_open');
 assert.equal(observeOriginalMinute({...args,now:Date.parse('2026-12-15T09:03:21+08:00')}).status,'expired');
 assert.equal(observeOriginalMinute({...args,bars:bars.map(b=>({...b,date:'2026-12-11'}))}).status,'missing_completed_bar');
 assert.equal(observeOriginalMinute({...args,bars:bars.map(b=>({...b,stock_id:'2355'}))}).status,'missing_completed_bar');
 const sourceSha='a'.repeat(64),stateProof={scope:'verified_original_intraday_state',source_sha256:sourceSha,trade_date:tradeDate,as_of_minute:'09:02:00',original_state_verified:true,orders_published:false,state:ticketState};
 const proof=observeOriginalMinute({...args,sourceSha,stateProof});
 assert.equal(proof.actual_state_verified,true);assert.equal(proof.rows[0].ticket.raw_pre_fill_shares,450);assert.equal(proof.rows[1].ticket.raw_pre_fill_shares,900);
 assert.equal(observeOriginalMinute({...args,sourceSha,stateProof:{...stateProof,as_of_minute:'09:01:00'}}).actual_state_verified,false);
 assert.equal(observeOriginalMinute({...args,sourceSha,stateProof:{...stateProof,source_sha256:'b'.repeat(64)}}).actual_state_verified,false);
});


test('completed threshold evidence distinguishes ordered arm, same-bar ambiguity, gap and next completed open',()=>{
 const tradeDate='2026-12-14',code='3691',now=Date.parse(tradeDate+'T09:04:21+08:00');
 const conditions=[{route:'A55_C',arm_price:104,reclaim_price:106,price_cap:108.5},{route:'A55_B',reclaim_price:106,price_cap:108.5}];
 const bar=(i,open,high,low,close)=>({date:tradeDate,stock_id:code,minute:'09:0'+i+':00',open,high,low,close,volume_shares:20000});
 const bars=[bar(0,105,107,103,105),bar(1,105,105,104,105),bar(2,105,107,105,106),bar(3,109,110,108,109),bar(4,101,120,90,110)];
 const args={tradeDate,code,conditions,bars,now};
 const r=observeOriginalMinute(args),c=r.rows[0].threshold_evidence,b=r.rows[1].threshold_evidence;
 assert.equal(c.arm_minute,'09:00:00');assert.equal(c.reclaim_minute,'09:02:00');assert.equal(c.same_bar_ambiguous,true);
 assert.deepEqual(c.next_completed_open,{minute:'09:03:00',price:109,within_price_cap:false});
 assert.equal(c.fill_verified,false);assert.equal(c.condition_verified,false);assert.equal(r.orders_published,false);
 assert.equal(b.reclaim_minute,'09:00:00');
 const unfinished=observeOriginalMinute({...args,now:Date.parse(tradeDate+'T09:03:21+08:00')});assert.equal(unfinished.rows[0].threshold_evidence.next_completed_open,null);
 const same=observeOriginalMinute({...args,now:Date.parse(tradeDate+'T09:01:21+08:00')});assert.equal(same.rows[0].threshold_evidence.status,'same_bar_order_unknown');
 const gap=observeOriginalMinute({...args,bars:bars.slice(1)});assert.equal(gap.rows[0].threshold_evidence.status,'prefix_incomplete');
 assert.equal(observeOriginalMinute({...args,bars:[...bars,bars[0]]}).status,'duplicate_bar');
});
