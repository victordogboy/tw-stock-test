// Independent paper plan; frozen source signals are not physical fills.
import {buildBlockedSnapshot} from './blocked-snapshot.mjs';
function buildPaperPlan(c,p,prior,candidate,next,risk,buildBlockedSnapshot){
 const fail=m=>{throw Error('paper plan: '+m)},date=c.full_market_last_verified,trade=c.next_exchange_trade_date,sha=c.sha256_gzip;
 const fresh=x=>x?.signal_date===date&&x.trade_date===trade&&x.source_sha256===sha&&x.execution_ready===false&&x.orders_published===false;
 if(!fresh(p)||p.status!=='blocked'||p.blocker!==null||!fresh(risk)||risk.status!=='partial_risk_ready'||!fresh(next)||next.no_new_entry_signal!==true||next.original_reversal_screen?.status!=='screen_available'||next.original_reversal_screen.opening_screen!==false||next.original_reversal_screen.intraday_screen!==false||next.recovery_signal?.accepted!==false)fail('source or new-entry branch needs verification');
 const paths=['OHLC','OLHC'].map(route=>{
  const s=buildBlockedSnapshot(c,p,prior,candidate,next,route),r=risk.paths.find(x=>x.route===route);
  if(!r||r.positions.length!==s.rows.length||Math.abs(r.model_cash-s.cash)>.01||Math.abs(r.model_nav-s.nav)>.01)fail('risk account');
  const positions=s.rows.map(h=>{
   const x=r.positions.find(x=>x.code===h.code&&x.sleeve===h.sleeve);
   if(!x||x.shares!==h.shares||x.base_stop!==h.base_stop_reference||x.execution_ready!==false||x.orders_published!==false)fail('position risk');
   if(h.sleeve==='core'&&(x.action!=='CORE_INITIAL_RISK_OBSERVATION'||x.source_method!=='HOLD'||!x.risk_seed))fail('core lifecycle');
   if(h.sleeve==='recovery'&&!['HOLD_WITH_STOP','SELL_OPEN_IF_TRADABLE','SELL_STOP_OR_CLOSE_IF_TRADABLE'].includes(x.action))fail('recovery action');
   return {...h,source_target_shares:h.target,target:h.shares,delta:0,allocation_basis:'virtual_reference_only',risk:x};
  });
  const allocation=positions.filter(h=>h.sleeve==='core'&&h.delta!==0).map(h=>({id:trade+':allocation:'+h.code,code:h.code,sleeve:h.sleeve,action:h.delta>0?'BUY':'SELL',requested_shares:Math.abs(h.delta),prior_shares:h.shares,target_shares:h.target,reference_price:h.mark,method:'NEXT_SESSION_OPEN_PROXY',status:'PENDING_MODEL_FILL',condition:'opening price within official limits; exits before allocation; cancel same-name addition on protection event; cap cash and 30% weight',expires:trade}));
  return {route,opening_cash:s.cash,opening_nav:s.nav,positions,allocation,previous_events:s.events};
 });
 return {schema:1,model:'Guard10-B',scope:'conditional_integer_paper_plan',status:'paper_plan_ready',signal_date:date,trade_date:trade,source_sha256:sha,policy:'guardb_paper_next_open_v1',policy_is_new_execution_assumption:true,execution_ready:false,orders_published:false,physical_account_verified:false,no_new_entry_signal:true,paths,limitations:['Virtual outer risk allocation is reference-only; explicit stock source events are required.','Requested share count is a maximum; protection, official limits, cash and concentration may reduce it.','Original strategy source unchanged; historical performance does not certify this execution assumption.','The original full account audit remains separate.']};
}
export function createPaperPlan(c,p,b,a,n,r){return buildPaperPlan(c,p,b,a,n,r,buildBlockedSnapshot);}
export function settlePaperOpening(plan,route,market){
 const fail=m=>{throw Error('paper opening: '+m)},finite=x=>typeof x==='number'&&Number.isFinite(x),pos=x=>finite(x)&&x>0;
 if(plan?.status!=='paper_plan_ready'||plan.execution_ready!==false||plan.orders_published!==false||plan.policy!=='guardb_paper_next_open_v1'||market?.trade_date!==plan.trade_date||market?.source_sha256!==plan.source_sha256||market?.kind!=='regular_session_open_proxy'||market?.broker_fill_verified!==false)fail('provenance');
 const p=plan.paths.find(x=>x.route===route);
 if(!p||!Array.isArray(p.positions)||!Array.isArray(p.allocation)||!finite(p.opening_cash)||p.opening_cash<0)fail('account');
 const holdings=new Map(p.positions.map(h=>[h.code,{code:h.code,sleeve:h.sleeve,shares:h.shares,avg:h.avg,first:h.first,mark:h.mark}]));
 if(holdings.size!==p.positions.length||holdings.size>8||[...holdings.values()].some(h=>!Number.isSafeInteger(h.shares)||h.shares<=0||!pos(h.avg)))fail('inventory');
 const quotes=new Map(market.quotes.map(q=>[q.code,q]));
 if(quotes.size!==market.quotes.length||[...holdings.keys()].some(code=>{const q=quotes.get(code);return !q||q.date!==plan.trade_date||q.reference_source!=='FinMind TaiwanStockPriceLimit'||q.open_source!=='dated_open_observation'||![q.open,q.reference,q.lower,q.upper].every(pos)||q.lower>=q.upper||q.open<q.lower||q.open>q.upper||q.reference<q.lower||q.reference>q.upper;}))fail('dated open or official limit missing');
 // The caller supplies protection decisions from the original core opening
 // engine / recovery rules. Missing or contradictory decisions fail closed.
 const protections=new Map((market.protections??[]).map(q=>[q.code,q]));
 if(protections.size!==p.positions.length||p.positions.some(h=>{const x=protections.get(h.code);return !x||x.date!==plan.trade_date||!['CLEAR','SELL','LOCKED'].includes(x.action)||x.model_condition_verified!==true||!Number.isSafeInteger(x.shares)||x.shares<0||x.shares>h.shares||(x.action==='CLEAR'&&x.shares!==0)||(x.action!=='CLEAR'&&x.shares===0);}))fail('opening protection incomplete');
 let cash=p.opening_cash;const events=[],blockedNames=new Set(),nav=()=>cash+[...holdings.values()].reduce((v,h)=>v+h.shares*quotes.get(h.code).open,0);
 const openNav=nav();
 const execute=(o,shares,reason)=>{
  const h=holdings.get(o.code),q=quotes.get(o.code),price=q.open,rate=o.action==='BUY'?.0014275:.0044275;
  let fill=Math.min(shares,o.requested_shares);
  if(o.action==='SELL'){
   if(!h||h.sleeve!==o.sleeve)fill=0;
   else fill=Math.min(fill,h.shares);
   if(price<=q.lower+1e-8){fill=0;reason='limit_down_blocked';}
  }else{
   if(!h||h.sleeve!==o.sleeve||blockedNames.has(o.code)){fill=0;reason='protection_priority_or_missing_position';}
   else if(price>=q.upper-1e-8){fill=0;reason='limit_up_blocked';}
   else{
    const byCash=Math.floor(cash/(price*(1+rate))+1e-10);
    const byWeight=Math.max(0,Math.floor((.30*nav()-h.shares*price)/(price*(1+.30*rate))+1e-10));
    const other=[...holdings.values()].filter(x=>x.code!==h.code).reduce((m,x)=>Math.max(m,x.shares*quotes.get(x.code).open),0);
    const byOther=Math.max(0,Math.floor((nav()-other/.30)/(price*rate)+1e-10));
    fill=Math.min(fill,byCash,byWeight,byOther);
   }
  }
  const gross=fill*price,fee=gross*rate;
  if(fill>0&&o.action==='BUY'){h.avg=(h.avg*h.shares+gross+fee)/(h.shares+fill);h.shares+=fill;cash-=gross+fee;}
  if(fill>0&&o.action==='SELL'){h.shares-=fill;cash+=gross-fee;if(!h.shares)holdings.delete(o.code);}
  if(cash< -1e-7)fail('negative cash');
  if(fill&&o.action==='BUY'&&[...holdings.values()].some(h=>h.shares*quotes.get(h.code).open>.30*nav()+1e-7))fail('weight cap');
  events.push({...o,date:plan.trade_date,shares:fill,price:fill?price:null,gross,fee,cash_after:cash,status:fill===o.requested_shares?'MODEL_FILLED':fill?'MODEL_PARTIAL':'NOT_FILLED',reason,broker_fill_verified:false});
 };
 for(const h of p.positions){
  const x=protections.get(h.code),q=quotes.get(h.code);
  if(x.action==='CLEAR')continue;
  blockedNames.add(h.code);
  if(x.action==='LOCKED'&&q.open>q.lower+1e-8||x.action==='SELL'&&q.open<=q.lower+1e-8)fail('protection limit conflict');
  execute({id:plan.trade_date+':protection:'+h.code,code:h.code,sleeve:h.sleeve,action:'SELL',requested_shares:x.shares},x.shares,'opening_protection');
 }
 if(p.allocation.length)fail('virtual allocation is not an executable stock order');
 const orders=p.allocation.slice().sort((a,b)=>Number(a.action==='BUY')-Number(b.action==='BUY'));
 if(new Set(orders.map(o=>o.id)).size!==orders.length)fail('duplicate allocation order');
 for(const o of orders){
  const old=p.positions.find(h=>h.code===o.code);
  if(!old||o.sleeve!=='core'||o.prior_shares!==old.shares||o.target_shares-old.shares!==(o.action==='BUY'?o.requested_shares:-o.requested_shares)||!Number.isSafeInteger(o.requested_shares)||o.requested_shares<=0||o.expires!==plan.trade_date||o.status!=='PENDING_MODEL_FILL')fail('allocation plan mismatch');
  if(blockedNames.has(o.code)){events.push({...o,date:plan.trade_date,shares:0,price:null,gross:0,fee:0,cash_after:cash,status:'NOT_FILLED',reason:'protection_priority_cancel',broker_fill_verified:false});continue;}
  execute(o,o.requested_shares,'opening_proxy');
 }
 const fees=events.reduce((s,e)=>s+e.fee,0);
 if(Math.abs(nav()-(openNav-fees))>.001)fail('cash accounting');
 return {schema:1,scope:'integer_paper_opening_checkpoint',status:'paper_opening_reconciled',route,trade_date:plan.trade_date,source_sha256:plan.source_sha256,cash,nav:nav(),stock_value:nav()-cash,holdings:[...holdings.values()].map(h=>({...h,mark:quotes.get(h.code).open})),events,execution_ready:false,orders_published:false,broker_fill_verified:false,not_end_of_day:true};
}
