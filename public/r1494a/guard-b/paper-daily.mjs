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
