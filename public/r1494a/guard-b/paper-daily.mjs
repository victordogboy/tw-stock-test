// Source-following daily paper close. No source event is silently assumed to be a broker fill.
import {settlePaperOpening} from './paper-execution.mjs';
import {openingProtection} from './core-opening-risk.mjs';
function closePaperDay(plan,route,session,source,coverage,settlePaperOpening,openingProtection){
 const fail=m=>{throw Error('paper close: '+m)},finite=x=>typeof x==='number'&&Number.isFinite(x),near=(a,b,t=.011)=>finite(a)&&finite(b)&&Math.abs(a-b)<=t;
 const date=coverage.full_market_last_verified;
 if(plan.status!=='paper_plan_ready'||plan.policy!=='guardb_paper_next_open_v1'||plan.trade_date!==date||plan.signal_date>=date||plan.execution_ready!==false||plan.orders_published!==false||source.signal_date!==date||source.trade_date!==coverage.next_exchange_trade_date||source.source_sha256!==coverage.sha256_gzip||source.original_checkpoint_parity!==true||source.limits_verified_against_vendor!==true||source.execution_ready!==false||source.orders_published!==false||coverage.private_storage_verified!==true||coverage.private_storage_as_of!==date)fail('date/source');
 const calendar=coverage.days.filter(d=>['cached','available'].includes(d.state)&&d.date<=date).map(d=>d.date);
 if(calendar.at(-1)!==date||calendar.at(-2)!==plan.signal_date)fail('session gap');
 const p=plan.paths.find(x=>x.route===route),src=source.paths.find(x=>x.route===route),before=src?.rows.find(x=>x.date===plan.signal_date),after=src?.rows.at(-1);
 if(!p||!before||after?.date!==date||session?.date!==date||session.event_sequence_verified!==true||!Array.isArray(session.source_events)||session.event_count!==session.source_events.length)fail('missing dated evidence');
 const tx=[...src.core_transactions.map(e=>({...e,sleeve:'core',qty:e.equivalent_shares})),...src.recovery_transactions.map(e=>({...e,sleeve:'recovery',qty:e.quantity})),...(src.research_reversal_transactions??[]).map(e=>({...e,sleeve:'side',qty:e.equivalent_shares}))].filter(e=>e.date===date);
 if(tx.length!==session.event_count||tx.some(e=>e.action!=='SELL'))fail('new entry/restoration fill branch requires separate execution contract');
 const expected=tx.slice(),marks=new Map(session.quotes.map(q=>[q.code,q])),equiv=new Map(before.holdings.map(h=>[h.code,{qty:h.quantity,sleeve:h.sleeve}]));
 if(marks.size!==session.quotes.length||p.positions.length!==equiv.size||p.positions.some(h=>equiv.get(h.code)?.sleeve!==h.sleeve))fail('paper/source name mismatch');
 if(session.prior_equivalent_holdings.length!==equiv.size||session.prior_equivalent_holdings.some(h=>!near(equiv.get(h.code)?.qty,h.quantity,1e-5)||equiv.get(h.code)?.sleeve!==h.sleeve))fail('prior source inventory');
 const quote=h=>{const q=marks.get(h.code);if(!q||q.date!==date||q.reference_source!=='FinMind TaiwanStockPriceLimit'||q.open_source!=='dated_open_observation'||![q.open,q.close,q.reference,q.lower,q.upper].every(x=>finite(x)&&x>0)||q.lower>=q.upper||q.open<q.lower-1e-7||q.open>q.upper+1e-7||q.close<q.lower-1e-7||q.close>q.upper+1e-7||q.reference<q.lower||q.reference>q.upper)fail('missing quote '+h.code);return q;};
 for(const h of p.positions)quote(h);
 let previousTime=-1;
 for(const e of session.source_events){
  const i=expected.findIndex(x=>x.code===e.code&&x.sleeve===e.sleeve&&x.action===e.action&&near(x.qty,e.quantity,1e-5)&&near(x.price,e.price,1e-5));
  const q=quote(e);
  if(i<0||!finite(e.time)||e.time<previousTime||e.time<0||e.time>3||!near(e.marks?.[e.code],e.price,1e-5)||e.price<=q.lower+1e-8||e.price>q.upper+1e-8||e.time===0&&!near(e.price,q.open,1e-5))fail('event proof '+e.code);
  expected.splice(i,1);previousTime=e.time;
 }
 const core=p.positions.filter(h=>h.sleeve==='core').map(h=>({...h,...h.risk,code:h.code,shares:h.shares,sleeve:h.sleeve}));
 const initial=core.length?openingProtection({positions:core,market:core.map(quote),tradeDate:date}):{status:'conditional_levels_ready',initial:[]};
 if(initial.status!=='conditional_levels_ready')fail('core initial protection '+initial.reason);
 const opens=session.source_events.filter(e=>e.time===0),protections=[];
 const fraction=e=>{const h=equiv.get(e.code);if(!h||h.sleeve!==e.sleeve||!finite(e.quantity)||e.quantity<=0||e.quantity>h.qty+1e-5)fail('source sell quantity');const f=Math.min(1,e.quantity/h.qty);h.qty-=e.quantity;return f;};
 const scaled=(shares,f)=>f>=1-1e-8?shares:Math.floor(shares*f+1e-8);
 for(const h of p.positions){
  const q=quote(h),oe=opens.filter(e=>e.code===h.code);
  if(oe.length>1)fail('multiple opening exits need ordered execution');
  const level=initial.initial.find(x=>x.code===h.code);
  const recovery=h.sleeve==='recovery'&&(h.risk.action==='SELL_OPEN_IF_TRADABLE'||q.open<=h.risk.base_stop+1e-8);
  const hit=h.sleeve==='core'?level?.opening_touch===true:recovery;
  if(oe.length){const e=oe[0],f=fraction(e),shares=scaled(h.shares,f);if(shares<1)fail('sub-share opening exit');protections.push({code:h.code,date,action:'SELL',shares,model_condition_verified:true});}
  else if(hit){
   if(q.open>q.lower+1e-8)fail('opening protection triggered without source event '+h.code);
   const shares=h.sleeve==='core'?level.illustrative_shares:h.shares;
   if(shares<1)fail('sub-share locked exit');
   protections.push({code:h.code,date,action:'LOCKED',shares,model_condition_verified:true});
  }else protections.push({code:h.code,date,action:'CLEAR',shares:0,model_condition_verified:true});
 }
 const market={kind:'regular_session_open_proxy',trade_date:date,source_sha256:plan.source_sha256,broker_fill_verified:false,quotes:session.quotes,protections};
 const opening=settlePaperOpening(plan,route,market);
 let cash=opening.cash;const holdings=new Map(opening.holdings.map(h=>[h.code,{...h}])),events=opening.events.map(e=>({...e,phase:'OPEN'}));
 for(const [i,e] of session.source_events.entries()){
  if(e.time===0)continue;
  const f=fraction(e),h=holdings.get(e.code),shares=h?scaled(h.shares,f):0;
  const gross=shares*e.price,fee=gross*.0044275;
  if(shares){h.shares-=shares;cash+=gross-fee;if(h.shares===0)holdings.delete(h.code);}
  events.push({id:date+':source:'+i,code:e.code,sleeve:e.sleeve,action:'SELL',requested_shares:shares,shares,price:shares?e.price:null,gross,fee,cash_after:cash,status:shares?'MODEL_FILLED':'NOT_FILLED',reason:shares?'source_proportional_exit':'no_remaining_paper_shares',phase:'INTRADAY_SOURCE',source_time:e.time,source_fraction:f,broker_fill_verified:false});
 }
 const closed=[...holdings.values()].map(h=>{const q=quote(h);return {...h,mark:q.close,market_value:h.shares*q.close};});
 const stock=closed.reduce((s,h)=>s+h.market_value,0),nav=cash+stock;
 const expectedCash=p.opening_cash+events.reduce((s,e)=>s+(e.action==='BUY'?-e.gross-e.fee:e.gross-e.fee),0);
 if(!near(cash,expectedCash,.001)||cash<0||nav<=0||closed.length>8||new Set(events.map(e=>e.id)).size!==events.length)fail('final accounting');
 return {schema:1,scope:'integer_paper_daily_checkpoint',status:'paper_day_reconciled',route,as_of:date,plan_source_sha256:plan.source_sha256,market_source_sha256:source.source_sha256,cash,stock_value:stock,nav,daily_return:nav/p.opening_nav-1,holdings:closed.map(h=>({...h,weight:h.market_value/nav})),events,weight_breaches:closed.filter(h=>h.market_value/nav>.3+1e-8).map(h=>h.code),execution_ready:false,orders_published:false,broker_fill_verified:false,policy:'guardb_paper_next_open_v1',limitations:['Source-following sell timing and proportional exits; not independently recalculated paper-cost stop logic.','Regular-session open proxy, not actual odd-lot match.','New source buy/restoration fills are not supported by this branch.']};
}
export function settlePaperDay(plan,route,session,source,coverage){return closePaperDay(plan,route,session,source,coverage,settlePaperOpening,openingProtection);}

import {corePreopen,restorationDiagnostic,recoveryDecision} from './action-plan.mjs';
function nextPaperPlan(prior,books,source,coverage,next,shared,recovery,corePreopen,restorationDiagnostic,recoveryDecision){
 const fail=m=>{throw Error('paper next: '+m)},date=coverage.full_market_last_verified,trade=coverage.next_exchange_trade_date,sha=coverage.sha256_gzip;
 const fresh=x=>x?.signal_date===date&&x.trade_date===trade&&x.source_sha256===sha&&x.execution_ready===false&&x.orders_published===false;
 if(!fresh(source)||!fresh(next)||!fresh(recovery)||next.status!=='conditional_plan_ready'||next.no_new_entry_signal!==true||next.original_reversal_screen?.status!=='screen_available'||next.original_reversal_screen.opening_screen!==false||next.original_reversal_screen.intraday_screen!==false||next.recovery_signal?.accepted!==false||shared.signal_date!==date||shared.trade_date!==trade||shared.shadow_replay?.source_verified!==true||shared.checkpoint_plan?.gate_open!==next.core_gate)fail('new-entry or source branch not covered');
 const snaps=shared.checkpoint_plan.snapshots,market=snaps.at(-1)?.market;
 if(snaps.at(-1)?.date!==date||!Number.isFinite(market)||market<=0)fail('market');
 const paths=['OHLC','OLHC'].map(route=>{
  const b=books.find(x=>x.route===route),old=prior.paths.find(x=>x.route===route),src=source.paths.find(x=>x.route===route),np=next.paths.find(x=>x.route===route);
  if(!b||b.status!=='paper_day_reconciled'||b.as_of!==date||b.market_source_sha256!==sha||b.plan_source_sha256!==prior.source_sha256||b.execution_ready!==false||b.orders_published!==false||!old||!src||!np||b.holdings.length!==np.holdings.length||Math.abs(b.cash+b.stock_value-b.nav)>.01)fail('daily inventory or provenance');
  const risks=corePreopen(src,np,date,sha),rec=np.holdings.filter(h=>h.sleeve==='recovery');
  const positions=b.holdings.map(h=>{
   const ref=np.holdings.find(x=>x.code===h.code&&x.sleeve===h.sleeve),prev=old.positions.find(x=>x.code===h.code&&x.sleeve===h.sleeve);
   if(!ref||!prev||Math.abs(ref.mark-h.mark)>1e-5||!Number.isSafeInteger(h.shares)||h.shares<=0||!Number.isFinite(h.avg)||h.avg<=0)fail('position mismatch '+h.code);
   const common={code:h.code,sleeve:h.sleeve,shares:h.shares,base_stop:ref.base_stop,execution_ready:false,orders_published:false};
   let risk,target=h.shares,delta=0;
   if(h.sleeve==='core'){
    const c=next.core_source_candidates.find(x=>x.code===h.code&&x.sleeve==='core'),x=src.core_preopen_state?.holdings?.find(x=>x.code===h.code),st=x?.state;
    if(c?.method!=='HOLD'||!risks?.[h.code]?.guards||!st||st.pending!==0)fail('core lifecycle '+h.code);
    const risk_seed={net_mark:x.net_mark,rs5:x.rs5,rs5_decay:x.rs5_decay,prior_return:x.prior_return,entry_age_next:x.entry_age_next,weight:ref.weight,basis:st.basis,quantity:st.quantity,pending:st.pending,stage:st.stage,block:st.block,gap_done:st.gap_done,tail_done:st.tail_done,restored:st.restored,amplified:st.amplified,cycle_risk:st.cycle_risk??null};
    risk={...common,action:'CORE_INITIAL_RISK_OBSERVATION',source_method:'HOLD',risk_seed,core_preopen:risks[h.code],restoration:restorationDiagnostic(src,ref,x,date),conditional_sell_shares:null,reason:'source_following_risk_not_paper_cost_stop'};
    const sourceTarget=Math.floor(ref.model_quantity);
    // An expired unfilled allocation is not automatically carried. Only a
    // changed source target generates a new order.
    target=sourceTarget===prev.source_target_shares||sourceTarget===(prev.source_target_shares??prev.target)?h.shares:sourceTarget;
    delta=target-h.shares;
    return {...h,first:h.first,base_stop_reference:ref.base_stop,entry_price_reference:ref.entry_price,entry_date_reference:ref.entry_date,target,source_target_shares:sourceTarget,delta,net_pnl:(h.mark*.9955725-h.avg)*h.shares,net_rate:h.mark*.9955725/h.avg-1,holding_sessions:ref.holding_sessions,risk};
   }
   const state=src.recovery_exit_state?.find(x=>x.code===h.code),event=recovery.historical_signals.find(x=>x.date===state?.signal_date&&x.accepted&&x.ranked.includes(h.code)),sig=snaps.find(x=>x.date===state?.signal_date)?.market;
   if(!state||!event||state.signal_date>=ref.entry_date)fail('recovery state');
   risk={...common,...recoveryDecision({pending:state.pending,market,signalMarket:sig,nextGate:next.core_gate,coreCount:src.outer_state.core_count,recoveryCount:rec.length,heldSessions:ref.holding_sessions}),conditional_sell_shares:h.shares};
   return {...h,base_stop_reference:ref.base_stop,entry_price_reference:ref.entry_price,entry_date_reference:ref.entry_date,target,delta,net_pnl:(h.mark*.9955725-h.avg)*h.shares,net_rate:h.mark*.9955725/h.avg-1,holding_sessions:ref.holding_sessions,risk};
  });
  const allocation=positions.filter(h=>h.sleeve==='core'&&h.delta!==0).map(h=>({id:trade+':allocation:'+h.code,code:h.code,sleeve:h.sleeve,action:h.delta>0?'BUY':'SELL',requested_shares:Math.abs(h.delta),prior_shares:h.shares,target_shares:h.target,reference_price:h.mark,method:'NEXT_SESSION_OPEN_PROXY',status:'PENDING_MODEL_FILL',condition:'opening price within official limits; exits before allocation; cancel same-name addition on protection event; cap cash and 30% weight',expires:trade}));
  return {route,opening_cash:b.cash,opening_nav:b.nav,positions,allocation,previous_events:b.events};
 });
 return {...prior,signal_date:date,trade_date:trade,source_sha256:sha,paths,continuation_from:'paper_day_reconciled',prior_plan_source_sha256:prior.source_sha256,limitations:[...prior.limitations,'Source-following risk uses original model lifecycle and stop prices, not paper-cost-derived independent stops.','Expired allocation not carried unless the source target changes.','Current continuation supports existing-name exits only; new entry/restoration requires separate execution contract.']};
}
export function rollPaperPlan(prior,books,source,coverage,next,shared,recovery){return nextPaperPlan(prior,books,source,coverage,next,shared,recovery,corePreopen,restorationDiagnostic,recoveryDecision);}
