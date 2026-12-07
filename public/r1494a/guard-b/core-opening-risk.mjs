// Frozen run_recent initial protection selection for EXISTING core holdings.
// This is not the complete intraday scheduler. No synthetic opening/limit prices,
// restoration fills, source orders, corporate-action adjustments or broker fills.
const SELL=.9955725;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const positive=x=>finite(x)&&x>0;
const tick=p=>p<10?.01:p<50?.05:p<100?.1:p<500?.5:p<1000?1:5;
const up=p=>Math.ceil(p/tick(p)-1e-9)*tick(p);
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
  const warning=s.net_mark<=-.07&&s.rs5<=-.03&&!s.stage;
  let raw=s.basis*(warning?.92:.85)/SELL,kind=warning?'warning_partial':'hard_stop',fraction=warning?.5:1;
  const promote=(p,k,f)=>{if(p>raw){raw=p;kind=k;fraction=f}};
  if(s.restored>0||s.amplified){
   const a=s.cycle_risk;
   if(!Array.isArray(a)||a.length!==5||!a.every(finite)||!positive(a[0])||!positive(a[2]))return blocked('cycle_risk_missing');
   promote((a[3]-a[4]-.14*a[2])/(a[0]*SELL),'cycle_stop',1);
  }
  if(s.prior_return<=-.05&&!s.tail_done)promote(Math.min(s.basis*.90/SELL,q.lower*1.01),'tail',.6);
  if(!s.gap_done&&s.restored>0&&s.rs5<=-.03&&s.net_mark<=-.04)promote(Math.min(q.reference*.99,s.basis*.94/SELL),'restored_guard',.75);
  if(!s.gap_done&&!s.block&&!s.stage){
   if(s.net_mark<=-.04&&s.rs5_decay<=-.06&&s.entry_age_next<=7&&gap<=-.015)promote(Math.min(q.reference*.96,s.basis*.92/SELL),'early_gap',.5);
   if(groupActive&&gap<=-.015&&s.net_mark<0)promote(q.open*.99,'group',.25);
  }
  const level=up(raw);
  initial.push({code:h.code,kind,level,fraction,reference:q.reference,lower:q.lower,upper:q.upper,opening:q.open,opening_gap:gap,opening_touch:q.open<=level+1e-6,opening_locked:q.open<=q.lower+1e-5,level_at_or_below_limit:level<=q.lower+1e-5,illustrative_shares:Math.floor(h.shares*fraction),requires_reschedule_after_event:true});
 }
 return {scope:'initial_existing_core_protection',status:'conditional_levels_ready',trade_date:tradeDate,group_active:groupActive,group_opening_breadth:breadth,initial,execution_ready:false,orders_published:false};
}
