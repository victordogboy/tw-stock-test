/** Strict conditional integer projection; never treats an outer capital transfer as a stock fill. */
// New model days may contain both sleeves. Use independently reconstructed
// minute-path timestamps only, and preserve checkpoint order verbatim.
export function orderChronology(events,proof,{checkpoint=false}={}){
 const mixed=new Set(events.map(x=>x.sleeve)).size>1;
 if(checkpoint){if(mixed)throw Error('cross-sleeve checkpoint chronology missing');return events}
 const enriched=Array.isArray(proof?.events)&&proof.events.length===events.length&&proof.events.every(x=>typeof x.sleeve==='string'&&Number.isFinite(x.quantity));
 if(!enriched){if(mixed)throw Error('cross-sleeve order chronology missing');return events}
 const pending=events.slice(),out=[];
 let previous=null;
 for(const x of proof.events){
  if(!Number.isFinite(x.time)||x.time<0||x.time>3||(previous&&x.time<previous.time-1e-10)||(previous&&x.sleeve!==previous.sleeve&&Math.abs(x.time-previous.time)<=1e-10))throw Error('invalid event chronology');
  const i=pending.findIndex(e=>e.code===x.code&&e.sleeve===x.sleeve&&e.action===x.action&&Math.abs(e.price-x.price)<1e-5&&Math.abs(e.qty-x.quantity)<1e-5);
  if(i<0)throw Error('chronology fill mismatch');
  out.push(pending.splice(i,1)[0]);previous=x;
 }
 if(pending.length)throw Error('chronology event missing');
 return out;
}
export function extendIntegerInput(checkpoint, p, coverage, routeName='OLHC',{researchOriginalReversal=false}={}){
 const fail=(d,m)=>{throw Error('integer continuation '+d+': '+m)};
 const scopeOK=researchOriginalReversal
  ?p.model==='Guard10-B-OriginalReversal-Research'&&p.scope==='research_conditional_end_of_day_only'&&p.policy==='research_original_reversal_quantity_v1'&&p.research_only===true&&p.production_policy_changed===false&&p.whole_account_intraday_verified===false
  :p.scope==='frozen_order_conditional_replay'&&p.model==='Guard10-B'&&p.research_only!==true;
 if(!scopeOK||p.original_checkpoint_parity!==true||p.execution_ready!==false||p.orders_published!==false||p.limits_verified_against_vendor!==true||p.signal_date!==coverage.full_market_last_verified||p.trade_date!==coverage.next_exchange_trade_date||p.source_sha256!==coverage.sha256_gzip||coverage.private_storage_verified!==true||coverage.private_storage_as_of!==p.signal_date)fail(p.signal_date,'unverified source');
 const route=p.paths.find(x=>x.route===routeName),rows=route?.rows;
 if(!rows||rows.length<checkpoint.days.length||rows.at(-1).date!==p.signal_date||p.anchor!==checkpoint.anchor)fail(p.signal_date,'calendar');
 const sessions=rows.map(x=>x.date), expected=coverage.days.filter(x=>x.date>checkpoint.anchor&&x.date<=p.signal_date&&['cached','available'].includes(x.state)).map(x=>x.date);
 if(JSON.stringify(sessions)!==JSON.stringify(expected)||JSON.stringify(sessions.slice(0,checkpoint.sessions.length))!==JSON.stringify(checkpoint.sessions))fail(p.signal_date,'session sequence');
 const side=researchOriginalReversal?route.research_reversal_transactions:null;
 if(researchOriginalReversal&&(!Array.isArray(side)||route.research_reversal_timing?.unresolved_event_days?.length!==0))fail(p.signal_date,'research reversal timing unresolved');
 const tx=[...route.core_transactions.map(x=>({...x,sleeve:'core',qty:x.equivalent_shares})),...route.recovery_transactions.map(x=>({...x,sleeve:'recovery',qty:x.quantity})),...(side??[]).map(x=>({...x,sleeve:'side',qty:x.equivalent_shares}))];
 if(tx.some(x=>!sessions.includes(x.date)||!['BUY','SELL'].includes(x.action)||!Number.isFinite(x.qty)||x.qty<=0||!Number.isFinite(x.price)||x.price<=0))fail(p.signal_date,'transaction schema');
 const limits=new Map((p.fill_limit_evidence||[]).map(x=>[x.date+':'+x.code,x]));
 const out={...checkpoint,sessions,days:[],mode:'frozen_spec'};
 const fractional=new Map();
 let fractionalCash=checkpoint.seed;
 const near=(a,b,tol=1e-5)=>Math.abs(a-b)<=tol;
 for(const [i,row] of rows.entries()){
  const d=row.date,old=checkpoint.days[i],sourceEvents=tx.filter(x=>x.date===d);
  let events;
  try{events=orderChronology(sourceEvents,route.intraday_execution_evidence?.find(x=>x.date===d),{checkpoint:!!old})}catch(e){fail(d,e.message)}
  const holdings=row.holdings.map(h=>researchOriginalReversal&&h.sleeve==='reversal'?{...h,sleeve:'side'}:h);
  if(new Set(holdings.map(h=>h.code)).size!==holdings.length)fail(d,'ambiguous cross-sleeve source position');
  const marks=Object.fromEntries(holdings.map(h=>[h.code,h.mark]));
  if(old){
   const filled=old.events.filter(x=>x.action!=='NOT_FILLED');
   if(filled.length!==events.length||filled.some((x,k)=>{const e=events[k];return x.code!==e.code||x.sleeve!==e.sleeve||x.action!==e.action||!near(x.price,e.price)||Math.floor(x.quantity)!==Math.floor(e.qty)}))fail(d,'historical fill mismatch');
   if(Object.keys(old.marks).length!==Object.keys(marks).length||Object.entries(old.marks).some(([k,v])=>!near(v,marks[k])))fail(d,'historical mark mismatch');
  }
  const dayEvents=[];
  for(const [k,e] of events.entries()){
   const prev=fractional.get(e.code),q=(prev?.qty||0)+(e.action==='BUY'?e.qty:-e.qty);
   if(prev&&prev.sleeve!==e.sleeve||q< -1e-6)fail(d,'fractional inventory mismatch');
   if(q<=1e-6)fractional.delete(e.code);else fractional.set(e.code,{qty:q,sleeve:e.sleeve});
   fractionalCash+=e.qty*e.price*(e.action==='BUY'?-1.0014275:.9955725);
   if(!old){
    const l=limits.get(d+':'+e.code);
    if(!l||!Number.isFinite(l.lower)||!Number.isFinite(l.upper)||l.lower<=0||l.upper<=l.lower||e.price<l.lower-1e-8||e.price>l.upper+1e-8||e.action==='BUY'&&e.price>=l.upper-1e-8||e.action==='SELL'&&e.price<=l.lower+1e-8)fail(d,'missing or invalid official fill limit');
    // A fractional order smaller than one share is not silently transformed to a fill.
    if(Math.floor(e.qty)<1)fail(d,'sub-share transaction needs explicit handling');
    dayEvents.push({id:'replay-'+k,code:e.code,action:e.action,sleeve:e.sleeve,quantity:e.qty,price:e.price,lower:l.lower,upper:l.upper,reason:e.reason??'frozen_model_fill'});
   }
  }
  if(fractional.size!==holdings.length||holdings.some(h=>{const q=fractional.get(h.code);return !q||q.sleeve!==h.sleeve||!near(q.qty,h.quantity,1e-5)}))fail(d,'unexplained portfolio transfer or share adjustment');
  if(!near(fractionalCash,row.estimated_cash,.03))fail(d,'unexplained cash transfer or fee');
  out.days.push(old??{date:d,events:dayEvents,marks});
 }
 return out;
}
