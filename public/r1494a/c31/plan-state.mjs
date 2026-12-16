// Shared by the hourly job, publication checks and the dashboard.
export function validDate(value) {
  return /^20\d\d-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0,10) === value;
}

export function readyPlan(plan) {
  if (plan?.model !== 'C31' || !validDate(plan.signal_date) ||
      !validDate(plan.trade_date) || plan.trade_date <= plan.signal_date ||
      !verifiedBreadth(plan)) return false;
  if (plan.status === 'verified_no_orders')
    return verifiedFlat(plan);
  if (plan.status === 'verified_sizing_inputs')
    return Array.isArray(plan.orders) && plan.orders.length > 0 && plan.account?.as_of === plan.signal_date;
  const q=plan.checkpoint_plan, r=plan.shadow_replay;
  return plan.status === 'checkpoint_plan_ready' && q?.mode === 'rebased_checkpoint_v1' &&
    q.holding_cost_schema === 1 && r?.source_verified === true && r.missing_minute_count === 0 &&
    q.missing_minutes === 0 && r.signal_date === plan.signal_date && r.trade_date === plan.trade_date &&
    r.replay_last === plan.signal_date && r.source_last === plan.signal_date &&
    Array.isArray(q.shadow_orders) && Array.isArray(q.candidates) && Array.isArray(q.shadow_holdings) &&
    Array.isArray(q.snapshots) && q.snapshots.at(-1)?.date === plan.signal_date;
}

export function currentPlan(plan, coverage) {
  if (!readyPlan(plan) || coverage?.full_market_last_verified !== plan.signal_date ||
      coverage.next_exchange_trade_date !== plan.trade_date || !Array.isArray(coverage.days)) return false;
  const sessions=coverage.days.filter(row=>row.date>plan.anchor);
  return sessions.length>0 && sessions.length===plan.breadth.length-1 &&
    sessions.every((row,i)=>row.date===plan.breadth[i+1].date && ['available','cached'].includes(row.state));
}

export function verifiedBreadth(plan){
 const rows=plan?.breadth;
 return Array.isArray(rows) && rows.length>1 && rows[0].date===plan.anchor &&
  rows.at(-1).date===plan.signal_date &&
  rows.every((r,i)=>/^\d{4}-\d{2}-\d{2}$/.test(r.date) && (!i||r.date>rows[i-1].date) &&
   Number.isInteger(r.eligible) && r.eligible>0 && Number.isInteger(r.above) &&
   r.above>=0 && r.above<=r.eligible);
}
export function potentialGate(row,plan){
 if(plan.gate_version!==2)return 5*row.above>=row.eligible;
 if(!Number.isFinite(row.heat110)||!Number.isFinite(row.momentum40)||!Number.isFinite(row.market_index)||row.market_index<=0)return true;
 return 5*row.above>=row.eligible&&row.heat110<=.025&&row.momentum40<=.075;
}
export function verifiedFlat(p){
 return p?.status==='verified_no_orders' && Array.isArray(p.orders) && p.orders.length===0 &&
  verifiedBreadth(p) && p.breadth.every(r=>!potentialGate(r,p));
}
