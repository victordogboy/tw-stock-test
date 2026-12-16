import {readyPlan,verifiedBreadth,potentialGate} from './plan-state.mjs';
export function continuedHistory(history,plan) {
 return appendReplay(extendFlatHistory(history,plan),plan);
}

function extendFlatHistory(history,plan){
 const last=history.daily.at(-1);
 if (!verifiedBreadth(plan)||plan.anchor!==last.date||last.prior!==0||last.core_names!==0||last.side_names!==0) return history;
 // The prior session's close controls the earliest possible opening of the gate.
 // The first session that closes above the threshold is still a verified flat session.
 const crossing=plan.breadth.findIndex(r=>potentialGate(r,plan));
 const verified=plan.breadth.slice(1,crossing<0?undefined:crossing+1);
 const closes=verified.map(({date,market_index})=>({
  date, nav:last.nav, market:Number.isFinite(market_index)?market_index:null, daily_return:0, prior:0, core_names:0, side_names:0, flatContinuation:true
 }));
 return {...history,daily:[...history.daily,...closes]};
}
// Keep the frozen account intact. Only append synchronized, dated model rows.
export function appendReplay(history,plan){
 const q=plan?.checkpoint_plan;
 if(!readyPlan(plan)||plan.status!=='checkpoint_plan_ready')return history;
 const last=history.daily.at(-1),dates=plan.breadth.filter(x=>x.date>last.date);
 const extra=q.snapshots.filter(s=>s.date>last.date);
 if(!extra.length||extra.length!==dates.length||extra.at(-1).date!==plan.signal_date)return history;
 let prev=last;
 for(const [i,s] of extra.entries()){
  if(s.date!==dates[i].date||s.date<=prev.date||!Number.isFinite(s.nav)||s.nav<=0||
     !Number.isFinite(s.daily_return)||Math.abs(s.nav/prev.nav-1-s.daily_return)>1e-8||
     !(s.shadow_nav>0)||![s.shadow_core,s.shadow_side].every(n=>Number.isInteger(n)&&n>=0))return history;
  prev=s;
 }
 const days=new Set(extra.map(s=>s.date));
 const replay=q.shadow_orders.filter(o=>o.date>last.date);
 if(replay.some(o=>!days.has(o.date)||!(o.signal<o.date)||!['core','reversal'].includes(o.sleeve)||
   !['BUY','SELL'].includes(o.side)||typeof o.filled!=='boolean'||(o.filled&&!(o.price>0&&o.quantity>0))))return history;
 return {...history,replay,frozenThrough:last.date,daily:[...history.daily,...extra.map(s=>({
  ...s,core_names:s.shadow_core,side_names:s.shadow_side,estimate:true
 }))]};
}
