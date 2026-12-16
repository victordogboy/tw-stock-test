// Keep the frozen account intact. Only append synchronized, dated model rows.
export function appendReplay(history,plan){
 const q=plan?.checkpoint_plan,r=plan?.shadow_replay;
 if(plan?.status!=='checkpoint_plan_ready'||q?.mode!=='rebased_checkpoint_v1'||
    !r?.source_verified||r.missing_minute_count!==0||r.replay_last!==plan.signal_date||
    r.source_last!==plan.signal_date||r.signal_date!==plan.signal_date||r.trade_date!==plan.trade_date||
    !Array.isArray(q.snapshots)||!Array.isArray(q.shadow_orders))return history;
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
