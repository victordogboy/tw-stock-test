import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {replayAllocationScenario} from './allocation-execution-scenario.mjs';
const audit=JSON.parse(fs.readFileSync('public/r1494a/guard-b/candidate-ratio175/2026-12-09.json','utf8'));
function exampleScenario(audit,route){
 const m=audit.models.find(x=>x.route===route);
 return {mode:'research_next_session_odd_lot',hypothetical:true,trade_date:audit.trade_date,marks:Object.fromEntries(m.ledger.holdings.map(h=>[h.code,h.mark])),quotes:Object.fromEntries(m.allocation.targets.map(t=>[t.code,{kind:'hypothetical_odd_lot_match',trade_date:audit.trade_date,price:t.prior_close_reference,lower:t.prior_close_reference*.9,upper:t.prior_close_reference*1.1,available_shares:t.unexecuted_delta_shares}]))};
}
for(const route of ['OHLC','OLHC']){
 test(route+' candidate target conversion and accounting',()=>{const s=exampleScenario(audit,route),r=replayAllocationScenario(audit,route,s);assert.deepEqual(r.events.map(e=>e.simulated_shares),[767,194,1154]);assert.ok(r.events.every(e=>e.remaining_shares===0));assert.equal(r.execution_ready,false);assert.equal(r.orders_published,false);assert.ok(Math.abs(r.cash-1274244.264638959)<.01);});
 test(route+' unavailable, locked or partial odd-lot quotes do not create fills',()=>{const s=exampleScenario(audit,route);delete s.quotes['2355'];assert.equal(replayAllocationScenario(audit,route,s).events[0].simulated_shares,0);const q=exampleScenario(audit,route);q.quotes['2355'].upper=q.quotes['2355'].price;assert.equal(replayAllocationScenario(audit,route,q).events[0].reason,'limit_up_blocked');const p=exampleScenario(audit,route);p.quotes['2355'].available_shares=1;assert.equal(replayAllocationScenario(audit,route,p).events[0].simulated_shares,1);});
 test(route+' invalid date and unsupported actual fills rejected',()=>{const s=exampleScenario(audit,route);assert.throws(()=>replayAllocationScenario(audit,route,{...s,trade_date:audit.signal_date}));assert.throws(()=>replayAllocationScenario(audit,route,{...s,hypothetical:false}));});
}
