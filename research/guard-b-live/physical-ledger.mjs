/** Unified integer paper-execution component. No broker integration or signals. */
export function replayPhysical({anchor,seed,days,feeBuy=.0014275,feeSell=.0044275}){
 const fail=(d,msg)=>{throw Error('physical ledger '+d+': '+msg)};
 const isDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
 const pos=new Map(),pendingSells=new Map(),orders=[],daily=[];let cash=seed,peak=seed,prior=seed,last=anchor;
 if(!isDate(anchor)||!Number.isFinite(seed)||seed<=0||!Array.isArray(days)||![feeBuy,feeSell].every(x=>Number.isFinite(x)&&x>=0&&x<1))fail(anchor,'bad seed');
 const value=marks=>[...pos.values()].reduce((v,x)=>v+x.shares*marks[x.code],0);
 for(const day of days){
  const d=day.date;if(!isDate(d)||d<=last||!Array.isArray(day.events)||!day.marks)fail(d,'session sequence');last=d;
  let seq=-1;const ids=new Set();
  for(const event of day.events){
   const {id,sequence,code,sleeve,action,price,lower,upper,marks}=event;
   if(!id||ids.has(id)||!Number.isSafeInteger(sequence)||sequence<=seq||!['core','recovery','side'].includes(sleeve)||!/^\d{4}$/.test(code)||!['BUY','SELL','NOT_FILLED'].includes(action))fail(d,'order schema or chronology');
   seq=sequence;ids.add(id);
   if(action==='NOT_FILLED'){orders.push({date:d,id,sequence,code,sleeve,action,status:'not_filled',shares:0,fee:0,cash_after:cash,reason:event.reason??'not_touched'});continue}
   if(![price,lower,upper].every(x=>Number.isFinite(x)&&x>0)||upper<=lower||price<lower-1e-8||price>upper+1e-8||!marks||typeof marks!=='object'||Object.values(marks).some(x=>!Number.isFinite(x)||x<=0))fail(d,'invalid execution evidence');
   if(marks[code]!==price||[...pos.values()].some(x=>!Number.isFinite(marks[x.code])||marks[x.code]<=0))fail(d,'causal mark missing');
   const key=sleeve+':'+code,old=pos.get(key),qty=event.shares;
   if(!Number.isSafeInteger(qty)||qty<=0)fail(d,'invalid integer quantity');
   const report=(status,shares,fee,reason)=>orders.push({date:d,id,sequence,code,sleeve,action,price,requested_shares:qty,shares,fee,cash_after:cash,status,reason});
   if(action==='SELL'){
    if(!old||old.shares<qty)fail(d,'oversell');
    // Preserve blocked exit obligations across sessions. Only a verified retry may release reserved inventory.
    const retry=event.retry_of??null;
    const existing=retry===null?null:pendingSells.get(retry);
    if(retry!==null&&(!existing||existing.code!==code||existing.sleeve!==sleeve||qty>existing.shares))fail(d,'invalid pending sell retry');
    const reserved=[...pendingSells.values()].filter(x=>x.code===code&&x.sleeve===sleeve).reduce((s,x)=>s+x.shares,0);
    if(retry===null&&qty>old.shares-reserved)fail(d,'shares already reserved by pending sell');
    const intent=retry??(d+':'+id);
    if(price<=lower+1e-8){
     if(!existing)pendingSells.set(intent,{intent_id:intent,id,code,sleeve,shares:qty,first_blocked_date:d,last_attempt_date:d,reason:'locked_limit_down'});
     else existing.last_attempt_date=d;
     report('blocked',0,0,'locked_limit_down');orders.at(-1).pending_intent_id=intent;continue
    }
    const fee=qty*price*feeSell;cash+=qty*price-fee;old.shares-=qty;
    if(existing){existing.shares-=qty;if(!existing.shares)pendingSells.delete(intent);}
    if(!old.shares)pos.delete(key);
    report('filled',qty,fee,'executed');if(retry!==null)orders.at(-1).pending_intent_id=intent;
   }else{
    if(event.retry_of!=null)fail(d,'retry is not a sell');
    if(price>=upper-1e-8){report('blocked',0,0,'limit_up');continue}
    const unique=new Set([...pos.values()].map(x=>x.code));
    if(!unique.has(code)&&unique.size>=8){report('blocked',0,0,'position_count');continue}
    const existing=[...pos.values()].filter(x=>x.code===code).reduce((sum,x)=>sum+x.shares,0);
    const nav=cash+value(marks);
    // Post-buy NAV includes fee. Passive drift does not force a sell; further buys must fit cap.
    const maxByWeight=Math.floor(Math.max(0,(.30*nav-existing*price)/(price*(1+.30*feeBuy)))+1e-9);
    const maxByCash=Math.floor(cash/(price*(1+feeBuy))+1e-9);
    const shares=Math.min(qty,maxByWeight,maxByCash);
    if(shares<=0){report('blocked',0,0,maxByCash<=0?'cash':'single_name_cap');continue}
    const fee=shares*price*feeBuy;cash-=shares*price+fee;
    if(cash< -1e-7)fail(d,'negative cash');
    if(old)old.shares+=shares;else pos.set(key,{code,sleeve,shares});
    report(shares===qty?'filled':'partial',shares,fee,shares===qty?'executed':maxByCash<maxByWeight?'cash':'single_name_cap');
   }
  }
  if([...pos.values()].some(x=>!Number.isFinite(day.marks[x.code])||day.marks[x.code]<=0))fail(d,'closing mark missing');
  const holdings=[...pos.values()].map(x=>({...x,mark:day.marks[x.code],market_value:x.shares*day.marks[x.code]}));
  const stock=value(day.marks),nav=cash+stock;peak=Math.max(peak,nav);
  const aggregate={};for(const h of holdings)aggregate[h.code]=(aggregate[h.code]||0)+h.market_value/nav;
  daily.push({date:d,cash,stock_value:stock,nav,daily_return:nav/prior-1,drawdown:nav/peak-1,holdings,aggregate_weights:aggregate,pending_sells:[...pendingSells.values()].map(x=>({...x})),passive_overweight:Object.keys(aggregate).filter(c=>aggregate[c]>.30+1e-9)});prior=nav;
 }
 return {scope:'physical_model_execution_component',execution_ready:false,orders_published:false,anchor,as_of:last,seed,daily,orders,pending_sells:[...pendingSells.values()].map(x=>({...x}))};
}
