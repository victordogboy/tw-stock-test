// Approved candidate, one-session read-only allocation gap audit.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
export function buildCandidateAudit(p,b,c,n,s){
 const fail=x=>{throw Error('candidate allocation audit: '+x)},signal=c.full_market_last_verified,trade=c.next_exchange_trade_date,sha=c.sha256_gzip,eq=(x,y,t=1e-5)=>Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=t;
 const fresh=x=>x.signal_date===signal&&x.trade_date===trade&&x.source_sha256===sha&&x.execution_ready===false&&x.orders_published===false;
 if(!fresh(p)||!fresh(n)||p.scope!=='frozen_order_conditional_replay'||p.original_checkpoint_parity!==true||p.limits_verified_against_vendor!==true||c.private_storage_verified!==true||c.private_storage_as_of!==signal||s.signal_date!==signal||s.trade_date!==trade||s.shadow_replay?.source_verified!==true||s.checkpoint_plan?.guard_b_source_state?.reversal_cash_contract?.status!=='daily_source_cash_reconciled')fail('source not verified');
 if(b.status!=='conditional_integer_ledger_ready'||b.execution_ready!==false||b.orders_published!==false||b.trade_date!==signal||b.as_of>=signal||!n.no_new_entry_signal||n.original_reversal_watch||s.checkpoint_plan.shadow_orders.some(o=>o.filled&&o.sleeve==='reversal'))fail('only verified single-session allocation gap without new reversal fills supported');
 const days=c.days.filter(d=>d.date>p.anchor&&d.date<=signal&&['cached','available'].includes(d.state)).map(d=>d.date);
 if(days.at(-2)!==b.as_of||days.at(-1)!==signal)fail('not a single session continuation');
 const models=['OHLC','OLHC'].map(route=>{
 const r=p.paths.find(x=>x.route===route),book=b.models.find(x=>x.route===route),next=n.paths.find(x=>x.route===route);
 if(!r||!book||!next||r.rows.length!==book.daily.length+1||JSON.stringify(r.rows.map(x=>x.date))!==JSON.stringify(days)||book.daily.at(-1).date!==b.as_of)fail('calendar '+route);
 const row=r.rows.at(-1),prior=r.rows.at(-2),last=book.daily.at(-1),tx=[...r.core_transactions.map(o=>({...o,sleeve:'core',qty:o.equivalent_shares})),...r.recovery_transactions.map(o=>({...o,sleeve:'recovery',qty:o.quantity}))];
 const key=o=>[o.date,o.code,o.sleeve,o.action,Number(o.price).toFixed(5),Math.floor(o.qty??o.shares)].join('|');
 if(JSON.stringify(book.orders.filter(o=>o.action!=='NOT_FILLED').map(key).sort())!==JSON.stringify(tx.filter(o=>o.date<signal).map(key).sort()))fail('historical fills changed');
 if(last.holdings.length!==prior.holdings.length||last.holdings.some(h=>!prior.holdings.some(x=>x.code===h.code&&x.sleeve===h.sleeve&&eq(x.mark,h.mark)&&Math.abs(x.quantity-h.shares)<=book.orders.filter(o=>o.code===h.code&&o.action!=='NOT_FILLED').length+1e-6))||!eq(last.cash+last.stock_value,last.nav,.001)||last.cash<0)fail('prior inventory or cash');
 const events=tx.filter(o=>o.date===signal),proof=r.intraday_execution_evidence.find(x=>x.date===signal)?.events??[];
 if(!events.length||events.some(o=>o.sleeve!=='recovery'||o.action!=='SELL')||events.length!==proof.length)fail('unsupported or missing execution events');
 let cash=last.cash,fc=prior.estimated_cash;const holdings=new Map(last.holdings.map(h=>[h.code,{...h}])),frac=new Map(prior.holdings.map(h=>[h.code,{...h}])),orders=[];
 for(let i=0;i<proof.length;i++){const e=proof[i],matches=events.filter(x=>x.code===e.code&&x.action===e.action&&x.sleeve===e.sleeve&&eq(x.price,e.price)&&eq(x.qty,e.quantity)),o=matches[0],h=holdings.get(e.code),f=frac.get(e.code),l=p.fill_limit_evidence.find(x=>x.date===signal&&x.code===e.code);
 if(matches.length!==1||!h||!f||!Number.isFinite(e.time)||e.time<0||e.time>3||(i&&e.time<=proof[i-1].time)||!l||e.price<=l.lower+1e-8||e.price>l.upper+1e-8||e.marks?.[e.code]!==e.price||[...holdings.keys()].some(code=>!Number.isFinite(e.marks?.[code])||e.marks[code]<=0)||Math.floor(o.qty)!==h.shares||!eq(o.qty,f.quantity))fail('unverified exit '+e.code);
 const gross=h.shares*e.price,fee=gross*.0044275;cash+=gross-fee;fc+=o.qty*e.price*.9955725;orders.push({date:signal,code:e.code,sleeve:e.sleeve,action:'SELL',shares:h.shares,price:e.price,fee,cash_after:cash,minute_offset:e.time*90,model_time_not_tick_verified:true,reason:o.reason,lower:l.lower,upper:l.upper});holdings.delete(e.code);frac.delete(e.code);}
 if(row.holdings.length!==holdings.size||row.holdings.some(h=>!holdings.has(h.code)||!frac.has(h.code)||h.sleeve!==holdings.get(h.code).sleeve||!Number.isFinite(h.mark)||h.mark<=0))fail('unexplained name change');
 const targets=[],positions=[],scales=[];let stock=0,fg=0;
 for(const h of row.holdings){const a=holdings.get(h.code),f=frac.get(h.code),stop=next.holdings.find(x=>x.code===h.code);if(!stop||!eq(stop.mark,h.mark)||!eq(stop.model_quantity,h.quantity)||!Number.isFinite(stop.base_stop)||stop.base_stop<=0)fail('target mismatch');if(h.sleeve==='recovery'&&!eq(h.quantity,f.quantity))fail('recovery quantity changed');if(h.sleeve==='core'){scales.push(h.quantity/f.quantity);fg+=(h.quantity-f.quantity)*h.mark;}const mv=a.shares*h.mark;stock+=mv;positions.push({code:h.code,sleeve:h.sleeve,shares:a.shares,mark:h.mark,market_value:mv,base_stop_reference:stop.base_stop,entry_price_reference:stop.entry_price,entry_date_reference:stop.entry_date});if(h.sleeve==='core'){const target=Math.floor(h.quantity),gap=target-a.shares;if(gap)targets.push({code:h.code,actual_model_shares:a.shares,target_shares:target,unexecuted_delta_shares:gap,prior_close_reference:h.mark,reference_gross_delta:gap*h.mark,action_status:'target_only_not_order'});}}
 if(!scales.length||scales.some(x=>!Number.isFinite(x)||x<=1||Math.abs(x-scales[0])>1e-8))fail('not a common core exposure increase');
 const fee=fc-row.estimated_cash-fg,nav=cash+stock,peak=Math.max(...book.daily.map(d=>d.nav),book.seed,nav);
 if(!Number.isFinite(fee)||fee<0||!eq(row.nav_twd,row.estimated_cash+row.holdings.reduce((v,h)=>v+h.quantity*h.mark,0),.03)||cash<0||positions.length>8||positions.some(h=>h.market_value/nav>.3+1e-9))fail('cash or account limits');
 return {route,ledger:{as_of:signal,cash,stock_value:stock,nav,daily_return:nav/last.nav-1,drawdown:nav/peak-1,holdings:positions,verified_model_events:orders,execution_ready:false},allocation:{status:'unexecuted_target_gap',common_core_scale:scales[0],fractional_target_stock_increase:fg,implied_model_fee_not_execution:fee,reference_buy_cost:targets.reduce((v,x)=>v+Math.max(0,x.reference_gross_delta)*1.0014275,0),target_model_nav:row.nav_twd,targets}};
 });
 return {schema:1,model:'GuardB-Ratio175-v1',scope:'approved_candidate_one_session_allocation_gap_audit',status:'confirmed_model_events_reconciled_allocation_pending',signal_date:signal,trade_date:trade,source_sha256:sha,prior_verified_ledger_date:b.as_of,policy:'original_ratio175_reversal_quantities',execution_ready:false,orders_published:false,production_policy_changed:false,independent_reversal_signal_verified:false,whole_account_intraday_verified:false,physical_broker_account_verified:false,models,limitations:['Approved configuration is prospective; historical Guard B is not overwritten.','No new original reversal fill during source period.','Allocation delta is a close-derived target, not a fill or approved next-open order.','Single-session audit only, not a general rebalancing execution engine.']};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),d='public/r1494a/guard-b/';
 const result=buildCandidateAudit(read(d+'original-forward.json'),read(d+'last-verified-integer-continuation.json'),read('public/r1494a/c26/data/forward-status.json'),read(d+'next-session.json'),read('public/r1494a/c31/forward.json'));
 console.log(JSON.stringify(result,null,2));
}
