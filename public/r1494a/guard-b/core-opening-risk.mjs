// Frozen run_recent initial protection selection for EXISTING core holdings.
// This is not the complete intraday scheduler. No synthetic opening/limit prices,
// restoration fills, source orders, corporate-action adjustments or broker fills.
const SELL=.9955725;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const positive=x=>finite(x)&&x>0;
const tick=p=>p<10?.01:p<50?.05:p<100?.1:p<500?.5:p<1000?1:5;
const up=p=>Math.ceil(p/tick(p)-1e-9)*tick(p);
function selectProtection(s,q,groupActive){
 const gap=q.open/q.reference-1;
  const warning=s.net_mark<=-.07&&s.rs5<=-.03&&!s.stage;
  let raw=s.basis*(warning?.92:.85)/SELL,kind=warning?'warning_partial':'hard_stop',fraction=warning?.5:1;
  const promote=(p,k,f)=>{if(p>raw){raw=p;kind=k;fraction=f}};
  if(s.restored>0&&s.pending<=1e-12){
   const a=s.cycle_risk;
   if(!Array.isArray(a)||a.length!==5||!a.every(finite)||!positive(a[0])||!positive(a[2]))throw Error('cycle_risk_missing');
   promote((a[3]-a[4]-.14*a[2])/(a[0]*SELL),'cycle_stop',1);
  }
  if(s.prior_return<=-.05&&!s.tail_done&&!s.gap_day_today)promote(Math.min(s.basis*.90/SELL,q.lower*1.01),'tail',.6);
  if(!s.gap_done&&!s.gap_day_today&&s.pending<=1e-12&&s.restored>0&&s.rs5<=-.03&&s.net_mark<=-.04)promote(Math.min(q.reference*.99,s.basis*.94/SELL),'restored_guard',.75);
  if(!s.gap_done&&!s.gap_day_today&&s.pending<=1e-12&&!s.block&&!s.stage){
   if(s.net_mark<=-.04&&s.rs5_decay<=-.06&&s.entry_age_next<=7&&gap<=-.015)promote(Math.min(q.reference*.96,s.basis*.92/SELL),'early_gap',.5);
   if(groupActive&&gap<=-.015&&s.net_mark<0)promote(q.open*.99,'group',.25);
  }
  const level=up(raw);
 return {kind,level,fraction};
}
export function openingProtection({positions,market,tradeDate}){
 const blocked=reason=>({scope:'initial_existing_core_protection',status:'blocked',reason,execution_ready:false,orders_published:false});
 if(!Array.isArray(positions)||!positions.length||new Set(positions.map(h=>h.code)).size!==positions.length||!Array.isArray(market)||new Set(market.map(q=>q.code)).size!==market.length)return blocked('inventory_or_quotes');
 const items=[];
 for(const h of positions){
  const q=market.find(x=>x.code===h.code),s=h.risk_seed;
  if(h.sleeve!=='core'||h.source_method!=='HOLD'||!s||![s.net_mark,s.rs5,s.rs5_decay,s.prior_return,s.entry_age_next,s.weight,s.basis,s.quantity,s.pending].every(finite)||!positive(s.basis)||!positive(s.quantity)||!positive(s.weight)||s.pending!==0||!Number.isInteger(s.entry_age_next)||s.entry_age_next<1||!['stage','block','gap_done','tail_done','amplified'].every(k=>typeof s[k]==='boolean')||!Number.isInteger(s.restored)||s.restored<0||!Number.isSafeInteger(h.shares)||h.shares<=0)return blocked('core_state_incomplete');
  if(!q||q.date!==tradeDate||q.reference_source!=='FinMind TaiwanStockPriceLimit'||q.open_source!=='dated_open_observation'||![q.reference,q.lower,q.upper,q.open].every(positive)||!(q.lower<=q.reference&&q.reference<=q.upper&&q.lower<q.upper&&q.lower<=q.open&&q.open<=q.upper))return blocked('official_reference_or_open_missing');
  const gap=q.open/q.reference-1;
  items.push({h,q,s,gap});
 }
 const total=items.reduce((a,x)=>a+x.s.weight,0);
 const breadth=items.reduce((a,x)=>a+(x.gap<=-.015?x.s.weight:0),0)/total;
 const groupActive=items.length>=3&&breadth>=.5;
 const initial=[];
 for(const {h,q,s,gap} of items){
  let choice;try{choice=selectProtection(s,q,groupActive)}catch(e){return blocked(e.message)}
  const {kind,level,fraction}=choice;
  initial.push({code:h.code,kind,level,fraction,reference:q.reference,lower:q.lower,upper:q.upper,opening:q.open,opening_gap:gap,opening_touch:q.open<=level+1e-6,opening_locked:q.open<=q.lower+1e-5,level_at_or_below_limit:level<=q.lower+1e-5,illustrative_shares:Math.floor(h.shares*fraction),requires_reschedule_after_event:true});
 }
 return {scope:'initial_existing_core_protection',status:'conditional_levels_ready',trade_date:tradeDate,group_active:groupActive,group_opening_breadth:breadth,initial,execution_ready:false,orders_published:false};
}

// Advance only a supplied, confirmed model event. No inference from a touched bar.
// The quantity is in frozen inner-engine units; physical integer shares remain separate.
// Restoration, original source orders and multi-stock allocation are NOT scheduled here.
export function afterProtection({position,quote,groupActive,event}){
 const blocked=reason=>({status:'blocked',reason,execution_ready:false,orders_published:false});
 const s=position?.risk_seed;
 if(!s||!quote||typeof groupActive!=='boolean'||!event||event.model_event_verified!==true||!positive(s.quantity)||!positive(s.basis)||!finite(s.pending)||s.pending<0||![quote.open,quote.reference,quote.lower,quote.upper,event.price,event.quantity].every(positive))return blocked('event_or_state_missing');
 let selected;
 try{selected=selectProtection(s,quote,groupActive)}catch(e){return blocked(e.message)}
 if(event.kind!==selected.kind||Math.abs(event.quantity-s.quantity*selected.fraction)>1e-8||event.price>selected.level+1e-6||event.price<quote.lower-1e-5||event.price>quote.upper+1e-5||!['filled','blocked'].includes(event.status))return blocked('event_does_not_match_guard');
 const locked=event.price<=quote.lower+1e-5,temporary=['group','early_gap','restored_guard'].includes(selected.kind);
 if(locked!==(event.status==='blocked'))return blocked('limit_execution_mismatch');
 const next={...s,cycle_risk:Array.isArray(s.cycle_risk)?[...s.cycle_risk]:null};
 let unlock=null;
 // Frozen temporary protections do not change state at a locked limit.
 if(!(temporary&&locked)){
  next.quantity=Math.max(0,s.quantity-event.quantity);
  if(temporary){next.gap_done=true;next.gap_day_today=selected.kind!=='group'||!!s.gap_day_today}
  else{
   next.stage=true;next.block=true;
   if(selected.kind==='tail'){next.tail_done=true;next.gap_day_today=true}
   if(locked)next.pending=s.pending+event.quantity;
  }
  if(!locked&&next.cycle_risk){
   const a=next.cycle_risk;
   if(a.length!==5||!a.every(finite)||!positive(a[0])||event.quantity>a[0]+1e-8)return blocked('cycle_risk_inconsistent');
   a[1]*=Math.max(0,1-event.quantity/a[0]);a[0]-=event.quantity;a[4]+=event.quantity*event.price*SELL;
  }
 }
 if(next.pending>1e-12){
  unlock=quote.lower;
  for(let i=0;i<3;i++)unlock=Math.round((unlock+tick(unlock+1e-6))*1e6)/1e6;
 }
 let nextProtection=null;
 if(next.quantity>1e-12){try{nextProtection=selectProtection(next,quote,groupActive)}catch(e){return blocked(e.message)}}
 return {status:'conditional_transition_ready',state:next,next_protection:nextProtection,pending_unlock_level:unlock,temporary_locked:temporary&&locked,requires_full_scheduler:true,execution_ready:false,orders_published:false};
}
