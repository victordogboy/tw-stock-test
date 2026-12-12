// Exact A55/A61 inner ticket sizing arithmetic, verified against the
// archived A55 pick() and compiled simulator. No outer allocation policy,
// synthetic minute bars, or trade authorization is supplied by this module.
const pos=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const nonneg=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
export function originalIntradayTicket({state,condition,completedMinuteVolumesLots}){
 if(!state||!pos(state.previous_nav)||!nonneg(state.cash)||!nonneg(state.tranche_fraction)||!Number.isSafeInteger(state.tranche_slots)||state.tranche_slots<=0||!Number.isSafeInteger(state.opening_fill_count)||state.opening_fill_count<0||state.opening_fill_count>state.tranche_slots||!Number.isSafeInteger(state.occupied_slots)||state.occupied_slots<0||state.occupied_slots>8||!nonneg(state.buy_fee)||state.buy_fee>=1||!nonneg(state.minimum_ticket_fraction)||typeof state.standing_blocked!=='boolean'||typeof state.crisis_active!=='boolean'||typeof state.source_branch_allowed!=='boolean'||state.risk_exponent!==0)throw Error('original intraday state');
 if(state.crisis_active&&(!nonneg(state.crisis_cap)||!nonneg(state.crisis_old)||!nonneg(state.crisis_new)))throw Error('crisis state');
 if(state.opening_fill_count&&(!Number.isSafeInteger(state.opening_rank_slots)||state.opening_rank_slots<1||state.opening_rank_slots>state.tranche_slots||state.opening_fill_count>state.opening_rank_slots))throw Error('opening rank slots');
 const route=condition?.route;
 if(!['A55_B','A55_C','A61_B','A61_C'].includes(route)||!pos(condition.price_cap))throw Error('intraday route');
 // A55 uses up to 3 completed bars, missing bars as 0. The caller must
 // explicitly supply missing observations as null (not fabricated volume).
 if(!Array.isArray(completedMinuteVolumesLots)||completedMinuteVolumesLots.length<1||completedMinuteVolumesLots.length>3||completedMinuteVolumesLots.some(x=>x!==null&&!nonneg(x)))throw Error('completed minute volumes in lots');
 const vols=completedMinuteVolumesLots.map(x=>x??0).sort((a,b)=>a-b),n=vols.length;
 const median=n%2?vols[(n-1)/2]:(vols[n/2-1]+vols[n/2])/2;
 const slots=Math.max(0,Math.min(state.tranche_slots-state.opening_fill_count,8-state.occupied_slots));
 let budget=slots?Math.min(state.tranche_fraction*slots/state.tranche_slots,state.cash/state.previous_nav/(1+state.buy_fee)):0;
 if(state.crisis_active)budget=Math.min(budget,Math.max(0,state.crisis_cap*state.previous_nav-state.crisis_old-state.crisis_new)/state.previous_nav);
 if(state.standing_blocked||!state.source_branch_allowed)budget=0;
 const perSlot=slots?budget/slots:0,rankSlots=state.opening_fill_count?state.opening_rank_slots:slots;
 const fraction=route.endsWith('_B')?.025:.05;
 const cashShares=Math.floor(perSlot*state.previous_nav*3e6/condition.price_cap);
 const volumeShares=Math.floor(fraction*median*1000);
 const rawShares=Math.max(0,Math.min(cashShares,volumeShares));
 return {scope:'original_inner_intraday_ticket_calculation',route,slots,rank_slots:rankSlots,source_budget_fraction:budget,per_slot_fraction:perSlot,source_cash_share_cap:cashShares,source_volume_share_cap:volumeShares,median_volume_lots:median,volume_fraction:fraction,raw_pre_fill_shares:rawShares,minimum_ticket_fraction:state.minimum_ticket_fraction,requires_actual_price_and_minimum_ticket_check:true,execution_ready:false,orders_published:false,outer_quantity_verified:false};
}
