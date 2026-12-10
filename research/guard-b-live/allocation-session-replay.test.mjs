import {test} from 'node:test';
import fs from 'node:fs';
import {replayAllocationSession,seedAllocationState} from './allocation-session-replay.mjs';
const a=JSON.parse(fs.readFileSync('public/r1494a/guard-b/candidate-ratio175/2026-12-09.json','utf8'));
const cal=['2026-12-08','2026-12-09','2026-12-10','2026-12-11'];
function exampleMarket(state,trade_date){
 const marks=Object.fromEntries(state.holdings.map(h=>[h.code,h.mark]));
 return {route:state.route,trade_date,phase:'hypothetical_next_session_match',hypothetical:true,execution_ready:false,orders_published:false,marks,close_marks:{...marks},quotes:Object.fromEntries(Object.entries(marks).map(([c,p])=>[c,{kind:'hypothetical_odd_lot_match',trade_date,price:p,lower:p*.9,upper:p*1.1,available_shares:10000}]))};
}
function examplePlan(state,trade_date,targets){
 return {route:state.route,signal_date:state.as_of,trade_date,hypothetical:true,execution_ready:false,orders_published:false,targets:targets.map(([code,target_shares])=>({code,target_shares,actual_model_shares:state.holdings.find(h=>h.code===code).shares}))};
}
function runAssertions(a,route){
 const assert=(ok,msg)=>{if(!ok)throw Error(route+': '+msg)};
 const state=seedAllocationState(a,route),p=examplePlan(state,cal[1],a.models.find(m=>m.route===route).allocation.targets.map(t=>[t.code,t.target_shares])),market=exampleMarket(state,cal[1]);
 const r=replayAllocationSession(state,p,market,cal);
 assert(r.events.every(e=>!e.remaining_shares)&&Math.abs(r.cash-1274244.264638959)<.01,'baseline');
 const p2=examplePlan(r,cal[2],[["2355",0],["1476",190],["5457",3000]]),m2=exampleMarket(r,cal[2]);m2.quotes["2355"].lower=m2.quotes["2355"].price;m2.quotes["1476"].available_shares=50;
 const s=replayAllocationSession(r,p2,m2,cal);
 assert(s.events[0].reason==='limit_down_blocked'&&s.events[1].simulated_shares===50&&s.events[2].simulated_shares===711,'sell first/partial/blocked '+JSON.stringify(s.events));
 const p3=examplePlan(s,cal[3],[["2355",0],["1476",190]]),m3=exampleMarket(s,cal[3]);const t=replayAllocationSession(s,p3,m3,cal);
 assert(!t.holdings.some(h=>h.code==='2355')&&t.holdings.find(h=>h.code==='1476').shares===190,'new plan from actual holdings');
 let threw=false;try{replayAllocationSession(r,p,market,cal)}catch{threw=true}assert(threw,'duplicate date');
 let stale=examplePlan(s,cal[3],[["1476",190]]);stale.targets[0].actual_model_shares=384;threw=false;try{replayAllocationSession(s,stale,m3,cal)}catch{threw=true}assert(threw,'stale quantity');
 const low={...state,cash:100,nav:100+state.holdings.reduce((v,h)=>v+h.shares*h.mark,0)};const limited=replayAllocationSession(low,p,market,cal);assert(limited.cash>=0&&limited.events.some(e=>e.remaining_shares>0),'cash constraints');
 const cap=examplePlan(state,cal[1],[["1476",100000]]);const capped=replayAllocationSession(state,cap,market,cal);assert(capped.events[0].remaining_shares>0&&capped.closing_cap_breaches.length===0,'weight cap');
 return {route,base:{cash:r.cash,nav:r.nav,fees:r.fees},second:{cash:s.cash,nav:s.nav,events:s.events.map(e=>[e.code,e.action,e.simulated_shares,e.reason])},third:{cash:t.cash,nav:t.nav,holdings:t.holdings.map(h=>[h.code,h.shares])},cashLimited:limited.cash,capLimited:capped.events[0].simulated_shares};
}
for(const route of ['OHLC','OLHC'])test(route+' three-session causal research continuation',()=>runAssertions(a,route));
