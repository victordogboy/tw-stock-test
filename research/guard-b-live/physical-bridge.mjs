/** Connect verified opening-only conditional fills to a unified integer paper account. */
export function physicalInput(input,p,shared,coverage,opening,routeName){
 const fail=(d,m)=>{throw Error('physical bridge '+d+': '+m)};
 const source=shared.checkpoint_plan?.guard_b_source_state,route=p.paths.find(x=>x.route===routeName);
 if(source?.status!=='shadow_state_reconciled'||source.signal_date!==p.signal_date||source.trade_date!==p.trade_date||source.execution_ready!==false||source.daily.length!==input.days.length||source.daily.some((d,k)=>d.date!==input.days[k].date))fail(p.signal_date,'source contract missing');
 // Side events cannot be fabricated from a cash residual.
 if(source.daily.some(d=>d.holdings.some(h=>h.sleeve==='reversal'))||shared.checkpoint_plan.shadow_orders.some(o=>o.filled&&o.sleeve==='reversal'))fail(p.signal_date,'original reversal execution stream not integrated');
 const prefix=opening.days,live=route.open_execution_evidence??[];
 if(opening.schema!==1||opening.signal_date!==input.days[9]?.date||opening.source_sha256!=='32817be636f2a4709ee5812b9c5caac55875c9ccc1ef0452c1aa089320b80e40')fail(p.signal_date,'opening evidence checkpoint');
 const dayMap=new Map(live.map(d=>[d.date,d]));
 const days=input.days.map((d,k)=>{
  const fills=d.events.filter(o=>o.action!=='NOT_FILLED');
  const proof=dayMap.get(d.date)??prefix.find(x=>x.date===d.date);
  if(fills.length){
   if(!proof||!Array.isArray(proof.orders)||proof.orders.length!==fills.length||fills.some((o,i)=>o.code!==proof.orders[i][0]||o.action!==proof.orders[i][1]||Math.abs(o.price-proof.orders[i][2])>1e-5))fail(d.date,'opening fill sequence unproven');
   const required=new Set([...Object.keys(input.days[k-1]?.marks??{}),...fills.map(x=>x.code)]);
   for(const code of required)if(!Number.isFinite(proof.marks?.[code])||proof.marks[code]<=0)fail(d.date,'opening mark missing');
  }
  return {date:d.date,marks:d.marks,events:d.events.map((o,i)=>({...o,sequence:i,shares:o.action==='NOT_FILLED'?0:Math.floor(o.quantity),marks:o.action==='NOT_FILLED'?{}:{...proof.marks,[o.code]:o.price}}))};
 });
 return {anchor:input.anchor,seed:input.seed,days};
}
