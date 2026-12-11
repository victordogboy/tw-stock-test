// Research only: explicit frozen orders, independent integer accounting.
// Not the complete Guard B lifecycle scheduler. Same-name overlapping buy/sell
// instructions require a separately verified scheduler and fail closed here.
import {freezeReservations} from './fixed-preopen-reservations.mjs';
import {settleFixedResearchDay} from './fixed-preopen-settlement.mjs';
import {newEntryProtection} from './fixed-preopen-entry-protection.mjs';
import {coreRiskIntent,settleCoreRisk} from './fixed-preopen-core-risk.mjs';
import {authorizeCoreRestore} from './fixed-preopen-restore.mjs';
import {authorizeCoreTopups} from './fixed-preopen-topup.mjs';
const pos=x=>Number.isFinite(x)&&x>0;
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
const closeEnough=(a,b)=>Math.abs(a-b)<.02;
const validMarket=m=>m&&[m.open,m.high,m.low,m.close,m.lower,m.upper].every(pos)&&m.lower<m.upper&&m.low>=m.lower-1e-7&&m.high<=m.upper+1e-7&&m.low<=Math.min(m.open,m.close)&&m.high>=Math.max(m.open,m.close);
// Existing recovery positions: prior-day market and inventory determine
// market/slot exits; actual paper average cost determines the 10% net stop.
export function recoveryExitIntent(h,context,maxPositions=8){
 const r=h.recovery_state;
 if(h.sleeve!=='recovery'||!r||!Number.isSafeInteger(r.held_sessions)||r.held_sessions<1||!pos(r.signal_market)||!pos(context?.prior_market)||typeof context?.next_core_gate!=='boolean'||!Number.isSafeInteger(context?.prior_core_count)||context.prior_core_count<0||!Number.isSafeInteger(context?.prior_recovery_count)||context.prior_recovery_count<1)throw Error('recovery lifecycle context incomplete');
 const open_reason=context.prior_market<r.signal_market*.965?'market_failure':context.next_core_gate&&context.prior_core_count+context.prior_recovery_count>maxPositions?'slot_guard':h.pending_shares?'deferred':null;
 return {code:h.code,open_reason,close_due:r.held_sessions+1>=15,held_sessions:r.held_sessions+1};
}
export function recoveryExitFill(h,intent,m,sellFee=.0044275){
 if(!validMarket(m)||!pos(h.avg)||!Number.isSafeInteger(h.shares)||h.shares<=0||!Number.isFinite(sellFee)||sellFee<0||sellFee>=1)throw Error('recovery market evidence');
 const tick=p=>p<10?.01:p<50?.05:p<100?.1:p<500?.5:p<1000?1:5;
 const raw=h.avg*.9/(1-sellFee),stop=Math.round(Math.ceil(raw/tick(raw)-1e-9)*tick(raw)*1e6)/1e6;
 let reason=null,price=null;
 if(intent.open_reason||m.open<=stop+1e-7){reason=intent.open_reason||'gap_stop';price=m.open;}
 else if(m.low<=stop+1e-7){reason='stop';price=stop;}
 else if(intent.close_due){reason='time';price=m.close;}
 if(!reason)return {status:'HOLD',stop,shares:0,price:null,reason:null};
 if(price<=m.lower+1e-7)return {status:'NOT_FILLED',stop,shares:0,price:null,reason};
 if(price>m.upper+1e-7)throw Error('invalid recovery exit price');
 return {status:'MODEL_FILLED',stop,shares:h.shares,price,reason};
}
export function buildFixedDay({signalDate,tradeDate,account,candidates,sells=[],recoveryContext=null,coreContext=null,topupSignal=null,maxPositions=8,stockCap=.30,buyFee=.0014275,sellFee=.0044275}){
 if(!date(signalDate)||!date(tradeDate)||tradeDate<=signalDate||account.as_of!==signalDate||!Array.isArray(sells)||!Number.isFinite(sellFee)||sellFee<0||sellFee>=1)throw Error('invalid date or account');
 if(account.holdings.some(h=>!pos(h.avg)))throw Error('missing cost basis');
 const pending=account.holdings.filter(h=>(h.pending_shares??0)>0);
 for(const h of pending){
  if(!Number.isSafeInteger(h.pending_shares)||(h.pending_shares!==h.shares&&!(coreContext!==null&&h.sleeve==='core'))||!['core','recovery'].includes(h.sleeve))throw Error('partial pending lifecycle requires full risk scheduler');
  if(candidates.some(c=>c.code===h.code)||sells.some(s=>s.code===h.code))throw Error('pending inventory cannot receive overlapping orders');
 }
 if(account.holdings.some(h=>h.pending_shares!=null&&(!Number.isSafeInteger(h.pending_shares)||h.pending_shares<0)))throw Error('invalid pending inventory');
 const coreIntents=[];
 const topupCandidates=candidates.filter(c=>c.kind==='TOPUP');
 const topupAuth=topupSignal===null?[]:authorizeCoreTopups({account,signal:topupSignal,limits:topupSignal.limits,buyFee});
 if(topupSignal!==null&&coreContext===null)throw Error('topup requires core context');
 if(coreContext!==null&&topupCandidates.some(c=>!topupAuth.some(x=>x.code===c.code&&x.method===c.method&&x.limit_price===c.limit_price&&x.restore_mode===c.restore_mode&&c.max_budget<=x.max_budget+1e-7)))throw Error('topup authorization mismatch');
 if(coreContext!==null){
  for(const h of account.holdings.filter(h=>h.sleeve==='core')){
   const i=coreRiskIntent(h,coreContext[h.code]),c=candidates.find(c=>c.code===h.code);
   if(sells.some(s=>s.code===h.code))throw Error('core lifecycle overlaps explicit orders');
   if(c){
    if(c.kind!=='RESTORATION'&&c.kind!=='TOPUP')throw Error('core lifecycle overlaps explicit orders');
    if(c.kind==='RESTORATION'){
    const auth=authorizeCoreRestore({holding:h,features:{...i.features,prior_net_mark:i.prior_net_mark},limitPrice:c.limit_price,buyFee});
    if(!auth||c.method!==auth.method||c.trigger_price!==auth.trigger_price||c.restore_mode!==auth.restore_mode||c.max_budget>auth.max_budget+1e-7)throw Error('restore authorization mismatch');
    }
   }
   coreIntents.push(i);
  }
 }
 const recoveryIntents=[];
 if(recoveryContext!==null){
  const rec=account.holdings.filter(h=>h.sleeve==='recovery');
  const n=account.holdings.filter(h=>h.sleeve==='core').length;
  if(recoveryContext.prior_core_count!==n||recoveryContext.prior_recovery_count!==rec.length)throw Error('recovery context inventory mismatch');
  for(const h of rec){
   if(candidates.some(c=>c.code===h.code)||sells.some(s=>s.code===h.code))throw Error('recovery lifecycle overlaps explicit orders');
   recoveryIntents.push(recoveryExitIntent(h,recoveryContext,maxPositions));
  }
 }
 const source=new Map(candidates.map(c=>[c.code,c]));
 const reservation=freezeReservations({cash:account.cash,nav:account.nav,holdings:account.holdings,candidates,maxPositions,stockCap,buyFee});
 const buys=reservation.orders.map(o=>{
  const c=source.get(o.code);
  if(!['BUY_STOP_LIMIT','BUY_OPEN_CAPPED','BUY_LIMIT'].includes(c.method)||c.method==='BUY_STOP_LIMIT'&&(!pos(c.trigger_price)||c.trigger_price>o.limit_price))throw Error('buy method not authorized');
  const protection=c.entry_protection??null;
  if(protection&&(c.kind!=='NEW_ENTRY'||!['core','recovery'].includes(protection.sleeve)||!Number.isFinite(protection.prior_return)))throw Error('entry protection authorization');
  if(protection?.sleeve==='recovery'&&recoveryContext!==null&&!pos(protection.signal_market))throw Error('recovery entry missing signal market');
  return {...o,method:c.method,trigger_price:c.method==='BUY_STOP_LIMIT'?c.trigger_price:null,restore_mode:c.restore_mode??null,entry_protection:protection?{...protection}:null};
 });
 const held=new Map(account.holdings.map(h=>[h.code,h]));
 const seen=new Set();
 const exits=sells.map(s=>{
  const h=held.get(s.code);
  if(!h||seen.has(s.code)||!Number.isSafeInteger(s.fixed_shares)||s.fixed_shares<=0||s.fixed_shares>h.shares||!['SELL_OPEN','SELL_STOP','SELL_LIMIT','SELL_MOC'].includes(s.method)||(['SELL_STOP','SELL_LIMIT'].includes(s.method)&&!pos(s.trigger_price)))throw Error('sell authorization invalid');
  if(buys.some(b=>b.code===s.code))throw Error('same-name buy/sell needs lifecycle scheduler');
  seen.add(s.code);
  return {code:s.code,method:s.method,fixed_shares:s.fixed_shares,trigger_price:['SELL_STOP','SELL_LIMIT'].includes(s.method)?s.trigger_price:null};
 });
 return {scope:'research_fixed_daily_plan',signal_date:signalDate,trade_date:tradeDate,opening:{as_of:account.as_of,cash:account.cash,nav:account.nav,holdings:account.holdings.map(h=>({...h}))},reservation:{...reservation,orders:buys.map(o=>({...o,entry_protection:o.entry_protection?{...o.entry_protection}:null}))},buys,exits,recoveryIntents,coreIntents,maxPositions,stockCap,buyFee,sellFee,execution_ready:false,orders_published:false};
}
// Frozen core: try next opening, otherwise wait for three ticks above the
// lower bound. Frozen recovery: retry only at the next tradable opening.
export function pendingExit(h,m,route){
 if(!validMarket(m)||!['OHLC','OLHC'].includes(route)||!Number.isSafeInteger(h.pending_shares)||h.pending_shares!==h.shares||h.shares<=0||!['core','recovery'].includes(h.sleeve))throw Error('pending exit evidence');
 if(m.open>m.lower+1e-5)return {price:m.open,fill_time:0,reason:'deferred_next_open'};
 if(h.sleeve==='recovery')return null;
 const tick=p=>p<10?.01:p<50?.05:p<100?.1:p<500?.5:p<1000?1:5;
 let level=m.lower;
 for(let i=0;i<3;i++)level=Math.round((level+tick(level+1e-6))*1e6)/1e6;
 const path=route==='OHLC'?[m.open,m.high,m.low,m.close]:[m.open,m.low,m.high,m.close];
 for(let k=1;k<path.length;k++){
  if(path[k]>=level-1e-7){
   const prior=path[k-1];
   if(prior>=level-1e-7)return {price:prior,fill_time:k-1,reason:'deferred_unlock'};
   return {price:level,fill_time:k-1+(level-prior)/(path[k]-prior),reason:'deferred_unlock'};
  }
 }
 return null;
}
function sellPrice(s,m,route){
 const tradable=p=>p>m.lower+1e-7&&p<=m.upper+1e-7;
 const touch=p=>s.method==='SELL_STOP'?p<=s.trigger_price+1e-7:p>=s.trigger_price-1e-7;
 if(s.method==='SELL_OPEN'||s.method==='SELL_MOC'){
  const p=s.method==='SELL_OPEN'?m.open:m.close;
  return tradable(p)?p:null;
 }
 const path=route==='OHLC'?[m.open,m.high,m.low,m.close]:[m.open,m.low,m.high,m.close];
 for(let i=0;i<path.length;i++){
  const p=path[i];
  if(i===0&&touch(p)&&tradable(p))return p;
  if(i>0){
   const a=path[i-1],k=s.trigger_price;
   if(touch(a)&&tradable(a))return a;
   if(Math.min(a,p)<=k&&k<=Math.max(a,p)&&tradable(k))return k;
   // Stop already triggered at a locked lower limit: execute only on an
   // observed tradable point that is still at/below stop, never invent a tick.
   if(touch(p)&&tradable(p))return p;
  }
 }
 return null;
}
export function settleFixedAccount({plan,market,marketDate,route}){
 if(plan.scope!=='research_fixed_daily_plan'||plan.execution_ready!==false||plan.orders_published!==false||marketDate!==plan.trade_date||!['OHLC','OLHC'].includes(route))throw Error('invalid settlement date or plan');
 const a=plan.opening;
 const required=new Set([...a.holdings.map(h=>h.code),...plan.buys.map(o=>o.code)]);
 for(const code of required)if(!validMarket(market[code]))throw Error('invalid market '+code);
 const rebuilt=plan.reservation.orders;
 if(plan.buys.length!==rebuilt.length||plan.buys.some((b,i)=>b.code!==rebuilt[i].code||b.fixed_shares!==rebuilt[i].fixed_shares||b.limit_price!==rebuilt[i].limit_price||b.reserved_budget!==rebuilt[i].reserved_budget||b.method!==rebuilt[i].method||b.trigger_price!==rebuilt[i].trigger_price||b.restore_mode!==rebuilt[i].restore_mode||JSON.stringify(b.entry_protection)!==JSON.stringify(rebuilt[i].entry_protection)))throw Error('fixed reservation mismatch');
 const buyResult=settleFixedResearchDay({plan:plan.reservation,orders:plan.buys,market,route,buyFee:plan.buyFee});
 if(buyResult.total_cost>a.cash+1e-7||!closeEnough(plan.reservation.reserved_cash+plan.reservation.unreserved_cash,a.cash))throw Error('preopen cash exceeded');
 const holdings=new Map(a.holdings.map(h=>[h.code,{...h}]));
 let cash=a.cash;const events=[];
 // Ledger posting order is not an asserted intraday execution order. Buys
 // are charged against opening cash before any sale proceeds are credited.
 for(const e of buyResult.events){
  if(plan.buys.some(b=>b.code===e.code&&b.restore_mode&&(plan.coreIntents??[]).some(i=>i.code===e.code)))continue;
  const h=holdings.get(e.code);
  if(e.shares){
   cash-=e.gross+e.fee;
   const shares=(h?.shares??0)+e.shares;
   holdings.set(e.code,{...h,code:e.code,shares,avg:((h?.shares??0)*(h?.avg??0)+e.gross+e.fee)/shares,mark:e.price});
  }
  events.push({...e,action:'BUY',cash_after:cash});
 }
 for(const b of plan.buys){
  if(!b.entry_protection)continue;
  const e=buyResult.events.find(e=>e.code===b.code);
  if(!e?.shares)continue;
  const h=holdings.get(b.code);
  const risk=newEntryProtection({entry:e,market:market[b.code],route,sleeve:b.entry_protection.sleeve,priorReturn:b.entry_protection.prior_return,buyFee:plan.buyFee,sellFee:plan.sellFee});
  for(const x of risk.events){
   if(x.action==='SELL')cash+=x.gross-x.fee;
   events.push({...x,action:'SELL',status:x.shares?'MODEL_FILLED':'NOT_FILLED',cash_after:cash});
  }
  if(risk.remaining_shares===0)holdings.delete(b.code);
  else {
   Object.assign(h,{shares:risk.remaining_shares,pending_shares:risk.pending_shares,sleeve:b.entry_protection.sleeve});
   if(b.entry_protection.sleeve==='recovery'&&pos(b.entry_protection.signal_market))h.recovery_state={held_sessions:1,signal_market:b.entry_protection.signal_market};
   if(b.entry_protection.sleeve==='core'){
    const cost=e.gross+e.fee,sold=risk.events.filter(x=>x.action==='SELL');
    const net=sold.reduce((n,x)=>n+x.gross-x.fee,0),tail=sold.filter(x=>x.reason==='entry_day_tail').reduce((n,x)=>n+x.shares,0);
    const tailTriggered=risk.events.some(x=>x.reason==='entry_day_tail'),stopped=risk.events.length>0;
    h.core_state={stage:stopped,block:stopped,gap_done:false,tail_done:tailTriggered,tail_only:tailTriggered&&!risk.events.some(x=>x.reason==='entry_day_hard_stop'),amplified:false,restored:0,held_sessions:1,target_shares:e.shares,reduced:tail,reduced_session:tail?1:null,gap_reduced:0,cycle:[h.shares,h.shares*h.avg,cost,cost,net]};
   }
  }
 }
 for(const intent of plan.recoveryIntents??[]){
  const h=holdings.get(intent.code);
  if(!h||h.sleeve!=='recovery'||plan.buys.some(b=>b.code===h.code)||plan.exits.some(s=>s.code===h.code))throw Error('recovery inventory mismatch');
  const r=recoveryExitFill(h,intent,market[h.code],plan.sellFee),gross=r.shares*(r.price??0),fee=gross*plan.sellFee;
  if(r.status==='MODEL_FILLED'){cash+=gross-fee;holdings.delete(h.code);}
  else {
   h.recovery_state={...h.recovery_state,held_sessions:intent.held_sessions};
   if(r.status==='NOT_FILLED')h.pending_shares=h.shares;
  }
  if(r.status!=='HOLD')events.push({code:h.code,action:'SELL',method:'RECOVERY_LIFECYCLE',requested_shares:h.shares,...r,gross,fee,cash_after:cash});
 }
 const coreIntents=plan.coreIntents??[];
 const coreWeight=coreIntents.reduce((n,i)=>{const h=holdings.get(i.code);return n+h.shares*h.mark;},0);
 const gapWeight=coreIntents.reduce((n,i)=>{const h=holdings.get(i.code);return n+(market[i.code].open/i.features.reference-1<=-.015?h.shares*h.mark:0);},0);
 const groupActive=coreIntents.length>=3&&coreWeight>0&&gapWeight/coreWeight>=.5;
 for(const intent of coreIntents){
  const h=holdings.get(intent.code);
  const b=plan.buys.find(b=>b.code===h?.code);
  if(!h||b&&!b.restore_mode||plan.exits.some(s=>s.code===h.code))throw Error('core inventory overlap');
  const e=b?buyResult.events.find(e=>e.code===h.code):null;
  const restore=e?{...e,restore_mode:b.restore_mode}:null;
  const r=settleCoreRisk(h,intent,market[h.code],route,plan.sellFee,groupActive,restore);
  for(const e of r.events){cash+=e.action==='BUY'?-e.gross-e.fee:e.gross-e.fee;events.push({...e,cash_after:cash});}
  if(restore&&!restore.shares)events.push({...restore,action:'BUY',cash_after:cash});
  if(r.shares===0)holdings.delete(h.code);
  else Object.assign(h,{shares:r.shares,pending_shares:r.pending_shares,avg:r.avg,core_state:r.core_state});
 }
 for(const old of a.holdings.filter(h=>(h.pending_shares??0)>0&&!(plan.recoveryIntents??[]).some(i=>i.code===h.code)&&!coreIntents.some(i=>i.code===h.code))){
  const h=holdings.get(old.code);
  if(!h||h.shares!==old.shares||plan.buys.some(b=>b.code===h.code)||plan.exits.some(s=>s.code===h.code))throw Error('pending inventory overlap');
  const hit=pendingExit(h,market[h.code],route),shares=hit?h.pending_shares:0,gross=shares*(hit?.price??0),fee=gross*plan.sellFee;
  if(shares){cash+=gross-fee;holdings.delete(h.code);}
  events.push({code:h.code,action:'SELL',method:'DEFERRED_EXIT',requested_shares:h.pending_shares,shares,price:hit?.price??null,fill_time:hit?.fill_time??null,gross,fee,status:shares?'MODEL_FILLED':'NOT_FILLED',reason:hit?.reason??'deferred_exit_still_locked',cash_after:cash});
 }
 for(const s of plan.exits){
  const h=holdings.get(s.code);
  if(!h||s.fixed_shares>h.shares||plan.buys.some(b=>b.code===s.code))throw Error('exit inventory mismatch');
  const price=sellPrice(s,market[s.code],route),shares=price===null?0:s.fixed_shares,gross=shares*(price??0),fee=gross*plan.sellFee;
  if(shares){cash+=gross-fee;h.shares-=shares;if(!h.shares)holdings.delete(s.code);}
  events.push({code:s.code,action:'SELL',method:s.method,requested_shares:s.fixed_shares,shares,price,gross,fee,status:shares?'MODEL_FILLED':'NOT_FILLED',reason:shares?'explicit_frozen_exit_proxy':'no_tradable_touch',cash_after:cash});
 }
 const end=[...holdings.values()].map(h=>({...h,mark:market[h.code].close}));
 const value=end.reduce((n,h)=>n+h.shares*h.mark,0),nav=cash+value;
 const expected=a.cash+events.reduce((n,e)=>n+(e.action==='BUY'?-e.gross-e.fee:e.gross-e.fee),0);
 const actualBuyCost=events.filter(e=>e.action==='BUY').reduce((n,e)=>n+e.gross+e.fee,0);
 if(actualBuyCost>a.cash+1e-7||!closeEnough(cash,expected)||cash< -1e-7||end.length>plan.maxPositions||!pos(nav))throw Error('closing reconciliation');
 return {scope:'research_fixed_daily_account',as_of:marketDate,route,cash,nav,stock_value:value,holdings:end,events,daily_return:nav/a.nav-1,opening_buy_cash_used:actualBuyCost,weight_breaches:end.filter(h=>h.shares*h.mark/nav>plan.stockCap+1e-8).map(h=>h.code),execution_ready:false,orders_published:false,broker_fill_verified:false,limitations:['Explicit frozen exits and opt-in new-position protection subset only; existing-core protection subset is opt-in; original core explicit exits, complete lifecycle parity and source-signal adapter not integrated; restoration and topup use separately authorized fixed reservations. Full-pending positions retry per sleeve on subsequent sessions.','Daily price-path model, not actual odd-lot matching.']};
}
