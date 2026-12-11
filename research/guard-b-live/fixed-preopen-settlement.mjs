// Research only: daily OHLC/OLHC proxy, never actual broker fills or production orders.
export function settleFixedResearchDay({plan,orders,market,route,buyFee=.0014275}){
 if(plan?.scope!=="research_fixed_preopen_reservations"||plan.execution_ready!==false||plan.orders_published!==false||!["OHLC","OLHC"].includes(route)||!Array.isArray(plan.orders)||!Array.isArray(orders)||!Number.isFinite(buyFee)||buyFee<0)throw Error("invalid frozen plan");
 if(new Set(orders.map(x=>x.code)).size!==orders.length||orders.length!==plan.orders.length)throw Error("order mismatch");
 const lookup=new Map(orders.map(x=>[x.code,x]));
 const events=[];
 for(const f of plan.orders){
  const x=lookup.get(f.code),m=market[f.code];
  if(!x||x.fixed_shares!==f.fixed_shares||x.limit_price!==f.limit_price||x.reserved_budget!==f.reserved_budget||!Number.isSafeInteger(f.fixed_shares)||f.fixed_shares<=0||!Number.isFinite(f.limit_price)||f.limit_price<=0||!Number.isFinite(f.reserved_budget)||f.fixed_shares*f.limit_price*(1+buyFee)>f.reserved_budget+1e-7)throw Error("frozen authorization mismatch");
  if(!["BUY_STOP_LIMIT","BUY_OPEN_CAPPED","BUY_LIMIT"].includes(x.method)||x.method==="BUY_STOP_LIMIT"&&(!Number.isFinite(x.trigger_price)||x.trigger_price<=0||x.trigger_price>f.limit_price))throw Error("unsupported order semantics");
  if(!m||![m.open,m.high,m.low,m.close,m.lower,m.upper].every(v=>Number.isFinite(v)&&v>0)||m.lower>m.upper||m.low< m.lower-1e-7||m.high>m.upper+1e-7||m.low>Math.min(m.open,m.close)||m.high<Math.max(m.open,m.close))throw Error("missing or invalid official daily evidence "+f.code);
  const valid=p=>p>=m.lower-1e-7&&p<m.upper-1e-7&&p<=f.limit_price+1e-7;
  const path=route==="OHLC"?[m.open,m.high,m.low,m.close]:[m.open,m.low,m.high,m.close];
  let price=null,triggered=x.method!=="BUY_STOP_LIMIT",phase=null,fill_time=null;
  const timeAt=(i,a,v,p)=>i===0?0:Math.abs(v-a)<1e-12?i-1:i-1+(p-a)/(v-a);
  if(x.method==="BUY_OPEN_CAPPED"){
   if(valid(m.open)){price=m.open;phase="OPEN";fill_time=0;}
  }else{
   for(let i=0;i<path.length&&price===null;i++){
    const a=path[i-1],v=path[i];
    if(i===0){
     if(!triggered&&v>=x.trigger_price)triggered=true;
     if(triggered&&valid(v)){price=v;phase="OPEN";fill_time=0;}
     continue;
    }
    let start=a;
    if(!triggered){
     if(v<x.trigger_price)continue;
     triggered=true;
     start=Math.max(a,x.trigger_price);
    }
    // Continuous path assumption: after activation, the first tradable
    // point at/below limit is a model fill. Never buy at official limit-up.
    if(valid(start)){price=start;phase="INTRADAY";fill_time=timeAt(i,a,v,start);}
    else if(v<start&&start>f.limit_price&&v<=f.limit_price&&valid(f.limit_price)){price=f.limit_price;phase="INTRADAY";fill_time=timeAt(i,a,v,f.limit_price);}
    else if(v<start&&start>=m.upper-1e-7&&valid(v)){
     // No verified tick immediately below the upper limit. Use observed
     // endpoint rather than inventing a tick or execution at limit-up.
     price=v;phase="INTRADAY_ENDPOINT";fill_time=i;
    }
   }
  }
  const shares=price===null?0:f.fixed_shares,gross=shares*(price??0),fee=gross*buyFee;
  if(gross+fee>f.reserved_budget+1e-7)throw Error("reservation exceeded");
  events.push({code:f.code,method:x.method,requested_shares:f.fixed_shares,shares,price,gross,fee,phase,fill_time,status:shares?"MODEL_FILLED":"NOT_FILLED",reason:shares?"daily_path_proxy":x.method==="BUY_OPEN_CAPPED"?"opening_price_outside_limit":triggered?"no_tradable_limit_touch":"trigger_not_reached",reserved_budget:f.reserved_budget});
 }
 return {scope:"research_fixed_buy_settlement",route,events,total_cost:events.reduce((s,e)=>s+e.gross+e.fee,0),execution_ready:false,orders_published:false,broker_fill_verified:false};
}
