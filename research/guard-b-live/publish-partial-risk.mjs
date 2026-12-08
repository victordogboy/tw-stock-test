// Daily read-only recovery publication. Never promotes a partial account to the full ledger.
import fs from 'node:fs';
import {buildCandidateAudit} from './candidate-allocation-audit.mjs';
import {buildPartialRisk} from '../../public/r1494a/guard-b/partial-risk.mjs';
import {createPaperPlan} from '../../public/r1494a/guard-b/paper-execution.mjs';
const dir='public/r1494a/guard-b/',read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const c=read('public/r1494a/c26/data/forward-status.json'),p=read(dir+'action-plan.json');
const meta={schema:1,model:'Guard10-B',scope:'partial_holding_risk_observation',signal_date:c.full_market_last_verified,trade_date:c.next_exchange_trade_date,source_sha256:c.sha256_gzip,execution_ready:false,orders_published:false,production_policy_changed:false,allocation_orders_published:false};
const write=(path,value)=>{const data=JSON.stringify(value,null,2)+'\n';fs.writeFileSync(path+'.tmp',data);fs.renameSync(path+'.tmp',path);};
let output,paper;
const paperMeta={...meta,scope:'conditional_integer_paper_plan',policy:'guardb_paper_next_open_v1',physical_account_verified:false};
try{
 if(p.status!=='blocked')output={...meta,status:'not_required',reason:'formal plan is not blocked'};
 else{
  const original=read(dir+'original-forward.json'),prior=read(dir+'last-verified-integer-continuation.json'),next=read(dir+'next-session.json'),shared=read('public/r1494a/c31/forward.json'),recovery=read(dir+'recovery-forward.json');
  const candidate=buildCandidateAudit(original,prior,c,next,shared);
  output=buildPartialRisk(c,p,prior,candidate,next,original,shared,recovery);
  fs.mkdirSync(dir+'candidate-ratio175',{recursive:true});
  const dated=dir+'candidate-ratio175/'+candidate.trade_date+'.json';
  if(fs.existsSync(dated)){
   const old=read(dated);
   if(old.source_sha256!==candidate.source_sha256){
    // Source can be regenerated on the same market date. Preserve the old
    // version immutably, but allow a newly independently verified snapshot.
    if(!/^[a-f0-9]{64}$/.test(old.source_sha256))throw Error('invalid archived digest');
    const archive=dir+'candidate-ratio175/'+candidate.trade_date+'-'+old.source_sha256+'.json';
    if(!fs.existsSync(archive))fs.writeFileSync(archive,fs.readFileSync(dated),{flag:'wx'});
   }
  }
  write(dated,candidate);
  try{paper=createPaperPlan(c,p,prior,candidate,next,output);}catch(e){paper={...paperMeta,status:'blocked',reason:String(e.message)};}
 }
}catch(e){output={...meta,status:'blocked',reason:String(e.message)};}
write(dir+'partial-risk.json',output);
// The independent daily journal owns the paper plan once a dated plan exists.
if(!fs.existsSync(dir+'paper-plans/'+meta.signal_date+'.json')&&!fs.existsSync(dir+'paper-plans/'+meta.trade_date+'.json'))
 write(dir+'paper-plan.json',paper??{...paperMeta,status:'blocked',reason:output.reason??'partial plan not applicable'});
console.log(JSON.stringify({date:output.signal_date,trade:output.trade_date,status:output.status,reason:output.reason??null,execution_ready:false,orders_published:false}));
