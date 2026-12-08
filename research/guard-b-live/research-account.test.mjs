import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {reconcileResearchAccount} from './research-account.mjs';
import {extendIntegerInput} from './integer-continuation.mjs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const dir='public/r1494a/guard-b/';
function fixture(){
 const cp=read('research/guard-b-live/integer-checkpoint.json'),opening=read('research/guard-b-live/opening-checkpoint.json'),p=read(dir+'original-forward.json'),coverage=read('public/r1494a/c26/data/forward-status.json'),shared=read('public/r1494a/c31/forward.json');
 // Reuse the actual no-side source and prefix, but only as an adapter fixture.
 const research={...p,model:'Guard10-B-OriginalReversal-Research',scope:'research_conditional_end_of_day_only',policy:'research_original_reversal_quantity_v1',research_only:true,production_policy_changed:false,whole_account_intraday_verified:false,paths:p.paths.map(x=>({...x,research_reversal_transactions:[],research_reversal_timing:{unresolved_event_days:[]}}))};
 return {cp,opening,coverage,shared,research};
}
test('research-only adapter preserves actual verified 12/07 no-side paper ledger',()=>{
 const {cp,opening,coverage,shared,research}=fixture();
 if(research.signal_date!=='2026-12-07')return;
 const actual=read(dir+'physical-forward.json');
 assert.equal(shared.checkpoint_plan.guard_b_source_state.reversal_cash_contract.status,'daily_source_cash_reconciled');
 const v=reconcileResearchAccount(cp,research,coverage,shared,opening);
 assert.equal(v.status,'conditional_research_event_reconciled');
 assert.equal(v.execution_ready,false);assert.equal(v.orders_published,false);
 for(const m of v.models)assert.equal(m.daily.at(-1).nav,actual.models.find(x=>x.route===m.route).daily.at(-1).nav);
 assert.throws(()=>extendIntegerInput(cp,research,coverage,'OLHC'),/unverified source/);
});
test('explicit research adapter adds a synthetic side round trip after real prefix and refuses unresolved time or transfers',()=>{
 const {cp,opening,coverage,shared,research}=fixture();
 if(research.signal_date!=='2026-12-07')return;
 // Artificial continuation, not actual orders or live quotes for these dates.
 const dates=['2026-12-08','2026-12-09'],trade='2026-12-10',code='9999';
 const qty=25,price=100,flows=[-qty*price*1.0014275,qty*price*.9955725];
 Object.assign(research,{signal_date:dates[1],trade_date:trade});
 Object.assign(coverage,{full_market_last_verified:dates[1],next_exchange_trade_date:trade,private_storage_as_of:dates[1]});
 coverage.days=coverage.days.filter(d=>d.date<dates[0]).concat(dates.map(date=>({date,state:'available'})));
 const source=shared.checkpoint_plan.guard_b_source_state;
 Object.assign(source,{signal_date:dates[1],trade_date:trade});
 Object.assign(shared,{signal_date:dates[1],trade_date:trade});
 const known=[];
 for(let i=0;i<2;i++){
  const date=dates[i],action=i?'SELL':'BUY',source_index=shared.checkpoint_plan.shadow_orders.length;
  const x={date,code,sleeve:'reversal',side:action,filled:true,price,quantity:qty/source.reversal_cash_contract.source_unit_scale,minute:0};
  shared.checkpoint_plan.shadow_orders.push(x);
  const e={source_index,code,action,quantity:qty,price,source_minute:0,cash_flow:flows[i],timing_known:true};
  source.reversal_cash_contract.daily.push({date,source_events:[e]});
  source.daily.push({date,holdings:i?[]:[{code,sleeve:'reversal'}]});
  known.push({...e,date});
  research.fill_limit_evidence.push({date,code,lower:90,upper:110});
 }
 for(const route of research.paths){
  const last=route.rows.at(-1);
  let cash=last.estimated_cash;
  const marks=Object.fromEntries(last.holdings.map(h=>[h.code,h.mark]));
  for(let i=0;i<2;i++){
   const e=known[i],date=e.date;
   cash+=flows[i];
   route.rows.push({...last,date,estimated_cash:cash,holdings:[...last.holdings,...(i?[]:[{code,sleeve:'reversal',quantity:qty,mark:price}])]});
   route.research_reversal_transactions.push({...e,shares:qty,equivalent_shares:qty});
   route.intraday_execution_evidence.push({date,events:[{code,action:e.action,sleeve:'side',quantity:qty,price,time:0,marks:{...marks,[code]:price}}]});
  }
 }
 const v=reconcileResearchAccount(cp,research,coverage,shared,opening);
 for(const m of v.models){
  assert.equal(m.orders.at(-2).sleeve,'side');assert.equal(m.orders.at(-2).shares,25);
  assert.equal(m.orders.at(-1).action,'SELL');
  assert.ok(!m.daily.at(-1).holdings.some(h=>h.code===code));
  assert.ok(Math.abs(m.daily.at(-1).cash-m.daily.at(-3).cash-flows[0]-flows[1])<.001);
 }
 const bad=structuredClone(research);bad.paths[0].research_reversal_timing.unresolved_event_days=[dates[0]];
 assert.throws(()=>reconcileResearchAccount(cp,bad,coverage,shared,opening),/timing unresolved/);
 const drift=structuredClone(research);drift.paths[0].rows.at(-1).estimated_cash+=100;
 assert.throws(()=>reconcileResearchAccount(cp,drift,coverage,shared,opening),/unexplained cash transfer/);
 const mismatch=structuredClone(research);mismatch.paths[0].research_reversal_transactions[0].source_minute=1;
 assert.throws(()=>reconcileResearchAccount(cp,mismatch,coverage,shared,opening),/source order mismatch/);
});
