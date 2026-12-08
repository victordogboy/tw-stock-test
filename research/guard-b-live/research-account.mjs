/** Nonproduction bridge from frozen source-conditioned research to a shared paper ledger.
 * No market signals, broker integration or production output. Fail closed if a model
 * transfer or fractional quantity cannot be reconciled to dated observed events.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {extendIntegerInput} from './integer-continuation.mjs';
import {physicalInput} from './physical-bridge.mjs';
import {replayPhysical} from './physical-ledger.mjs';
import {replayLedger} from './integer-replay.mjs';

export function reconcileResearchAccount(checkpoint,research,coverage,shared,opening){
 const options={researchOriginalReversal:true};
 const models=['OHLC','OLHC'].map(route=>{
  const input=extendIntegerInput(checkpoint,research,coverage,route,options);
  const integer=replayLedger(input),physical=replayPhysical(physicalInput(input,research,shared,coverage,opening,route,options));
  if(integer.daily.length!==physical.daily.length||integer.orders.length!==physical.orders.length||integer.daily.some((d,k)=>{
   const p=physical.daily[k];
   return d.date!==p.date||Math.abs(d.cash-p.cash)>.001||Math.abs(d.nav-p.nav)>.001||d.holdings.length!==p.holdings.length||d.holdings.some(h=>!p.holdings.some(x=>x.code===h.code&&x.sleeve===h.sleeve&&x.shares===h.shares&&Math.abs(x.mark-h.mark)<1e-5));
  })||integer.orders.some((o,k)=>{
   const p=physical.orders[k];return o.date!==p.date||o.id!==p.id||o.code!==p.code||o.sleeve!==p.sleeve||o.action!==p.action||o.shares!==p.shares||Math.abs(o.fee-p.fee)>.001||Math.abs(o.cash_after-p.cash_after)>.001||(o.action==='NOT_FILLED'?p.status!=='not_filled':p.status!=='filled');
  }))throw Error(route+' research paper account differs from integer projection');
  return {...physical,route};
 });
 return {schema:1,scope:'research_original_reversal_paper_ledger',policy:research.policy,signal_date:research.signal_date,trade_date:research.trade_date,source_sha256:research.source_sha256,status:'conditional_research_event_reconciled',execution_ready:false,orders_published:false,production_policy_changed:false,independent_signal_verified:false,whole_account_intraday_verified:false,models};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [, ,src,out]=process.argv;
 if(!src||!out||path.basename(src)!=='guard-b-original-reversal-research.json'||path.basename(out)!=='guard-b-original-reversal-research-account.json'||path.resolve(src).split(path.sep).includes('public')||path.resolve(out).split(path.sep).includes('public'))throw Error('Separate nonpublic research input and output required');
 const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
 const c=read('public/r1494a/c26/data/forward-status.json'),p=read(src);
 let result;
 try{result=reconcileResearchAccount(read('research/guard-b-live/integer-checkpoint.json'),p,c,read('public/r1494a/c31/forward.json'),read('research/guard-b-live/opening-checkpoint.json'))}
 catch(e){result={schema:1,scope:'research_original_reversal_paper_ledger',status:'blocked',signal_date:p.signal_date,trade_date:p.trade_date,reason:String(e.message),execution_ready:false,orders_published:false,production_policy_changed:false,whole_account_intraday_verified:false};process.exitCode=1}
 fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n');
 console.log(result.status,result.reason??result.signal_date);
}
