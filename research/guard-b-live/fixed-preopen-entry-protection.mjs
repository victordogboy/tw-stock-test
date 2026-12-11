// Research subset of locked core/recovery entry-day protection; not the complete Guard B lifecycle.
export function newEntryProtection({entry,market,route,sleeve,priorReturn,buyFee=.0014275,sellFee=.0044275}){
 const positive=x=>Number.isFinite(x)&&x>0;
 if(!["core","recovery"].includes(sleeve)||!["OHLC","OLHC"].includes(route)||!Number.isSafeInteger(entry.shares)||entry.shares<=0||!positive(entry.price)||!Number.isFinite(entry.fill_time)||entry.fill_time<0||entry.fill_time>3||!Number.isFinite(priorReturn)||!Number.isFinite(buyFee)||buyFee<0||!Number.isFinite(sellFee)||sellFee<0||sellFee>=1)throw Error("new-entry protection evidence");
 const m=market;
 if(![m.open,m.high,m.low,m.close,m.lower,m.upper].every(positive)||m.lower>=m.upper||m.low<m.lower-1e-7||m.high>m.upper+1e-7||m.low>Math.min(m.open,m.close)||m.high<Math.max(m.open,m.close))throw Error("market evidence");
 const path=route==="OHLC"?[m.open,m.high,m.low,m.close]:[m.open,m.low,m.high,m.close];
 const at=t=>t===3?path[3]:path[Math.floor(t)]+(t-Math.floor(t))*(path[Math.floor(t)+1]-path[Math.floor(t)]);
 if(Math.abs(at(entry.fill_time)-entry.price)>1e-6)throw Error("entry path evidence");
 if(sleeve==="recovery"&&entry.fill_time!==0)throw Error("original recovery entry must be at open");
 const tick=p=>p<10?.01:p<50?.05:p<100?.1:p<500?.5:p<1000?1:5;
 const up=p=>Math.round(Math.ceil(p/tick(p)-1e-9)*tick(p)*1e6)/1e6;
 const cross=(level,above,t)=>{
  let p=at(t);
  if(above?p>=level-1e-7:p<=level+1e-7)return {time:t,price:p};
  for(let k=Math.floor(t)+1;k<=3;k++){const end=path[k];if(above?end>=level-1e-7:end<=level+1e-7)return {time:Math.abs(end-p)<1e-12?k:t+(k-t)*(level-p)/(end-p),price:Math.abs(end-p)<1e-12?end:level};p=end;t=k;}
  return null;
 };
 const basis=entry.price*(1+buyFee),hard=up(basis*(sleeve==="core"?.85:.90)/(1-sellFee));
 const tailRaw=sleeve==="core"&&priorReturn<=-.05?Math.min(basis*.90/(1-sellFee),m.lower*1.01):0;
 // Tail takes precedence only if its unrounded level exceeds the base.
 const tail=tailRaw>basis*.85/(1-sellFee);
 const events=[];let active=entry.shares,pending=0;
 function exit(shares,hit,reason){events.push({action:"SELL",code:entry.code,shares,price:hit.price,fill_time:hit.time,reason,gross:shares*hit.price,fee:shares*hit.price*sellFee});}
 function process(level,shares,t,reason){
  if(!shares)return null;
  const h=cross(level,false,t);if(!h)return null;
  active-=shares;
  if(h.price>m.lower+1e-5)exit(shares,h,reason);
  else {pending+=shares;events.push({action:"SELL_BLOCKED",code:entry.code,shares:0,requested_shares:shares,price:null,trigger_time:h.time,reason,gross:0,fee:0});}
  return h;
 }
 if(tail){const h=process(up(tailRaw),Math.floor(entry.shares*.6),entry.fill_time,"entry_day_tail");if(h&&active)process(hard,active,h.time,"entry_day_hard_stop");else if(!h)process(hard,active,entry.fill_time,"entry_day_hard_stop");}
 else process(hard,active,entry.fill_time,"entry_day_hard_stop");
 // Original core unlock waits for three legal tick increments above lower limit.
 // Multiple pending events need their own chronological scheduler; block rather than guess.
 if(pending&&sleeve==="core"){
  const locks=events.filter(e=>e.action==="SELL_BLOCKED");
  if(locks.length!==1)throw Error("multiple pending stops need original event scheduler");
  let unlock=m.lower;for(let i=0;i<3;i++)unlock=Math.round((unlock+tick(unlock+1e-6))*1e6)/1e6;
  const h=cross(unlock,true,locks[0].trigger_time);
  if(h&&h.price>m.lower+1e-5){exit(pending,h,"entry_day_deferred_unlock");pending=0;}
 }
 return {scope:"research_new_entry_protection",active_shares:active,pending_shares:pending,remaining_shares:active+pending,hard_stop:hard,events,execution_ready:false,orders_published:false};
}
