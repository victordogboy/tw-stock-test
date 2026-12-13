// The paper journal is independent of the original fractional account.
import fs from 'node:fs';
import {checkpointDifference,makeCheckpointRevalidation} from './checkpoint-difference.mjs';
import {settlePaperDay,rollPaperPlan} from '../../public/r1494a/guard-b/paper-daily.mjs';
import {buildNextSession} from '../../public/r1494a/guard-b/next-session.mjs';
const dir='public/r1494a/guard-b/',read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const c=read('public/r1494a/c26/data/forward-status.json'),date=c.full_market_last_verified,trade=c.next_exchange_trade_date;
const archived=dir+'paper-plans/',journal=dir+'paper-journal/';
fs.mkdirSync(archived,{recursive:true});fs.mkdirSync(journal,{recursive:true});
const write=(p,o)=>{fs.writeFileSync(p+'.tmp',JSON.stringify(o,null,2)+'\n');fs.renameSync(p+'.tmp',p);};
const immutable=(p,o)=>{const bytes=JSON.stringify(o,null,2)+'\n';if(fs.existsSync(p)){if(fs.readFileSync(p,'utf8')!==bytes){const previous=read(p);const evidence=checkpointDifference(previous,o);console.error('GUARD_B_IMMUTABLE_CONFLICT',JSON.stringify({path:p,...evidence}));throw Error('immutable checkpoint changed '+p+'; '+evidence.classification+'; differences: '+evidence.paths.join(', '));}return;}fs.writeFileSync(p,bytes,{flag:'wx'});};
const status={schema:1,scope:'independent_integer_paper_continuation',signal_date:date,trade_date:trade,source_sha256:c.sha256_gzip,execution_ready:false,orders_published:false};
let result;
try{
 const current=read(dir+'paper-plan.json'),priorPath=archived+date+'.json';
 if(fs.existsSync(priorPath)){
  const prior=read(priorPath),source=read(dir+'original-forward.json'),shared=read('public/r1494a/c31/forward.json'),recovery=read(dir+'recovery-forward.json');
  // Rebuild the signal directly from the verified shared source; do not wait
  // for a legacy physical ledger or its separate publication job.
  const next=buildNextSession(source,c,recovery);
  const books=['OHLC','OLHC'].map(route=>settlePaperDay(prior,route,source.paths.find(x=>x.route===route)?.paper_sessions?.find(x=>x.date===date),source,c));
  const checkpoint={...status,status:'paper_day_reconciled',as_of:date,plan_source_sha256:prior.source_sha256,books};
  const journalPath=journal+date+'.json';
  let ledger=checkpoint;
  if(fs.existsSync(journalPath)){
   const priorCheckpoint=read(journalPath);
   const difference=checkpointDifference(priorCheckpoint,checkpoint);
   if(difference.classification==='source_hash_only'){
    const evidence=makeCheckpointRevalidation(priorCheckpoint,checkpoint);
    const filename=date+'.'+checkpoint.source_sha256+'.revalidation.json';
    immutable(journal+filename,evidence);
    ledger={...checkpoint,source_revalidation:{previous_source_sha256:evidence.previous_source_sha256,evidence_file:'paper-journal/'+filename}};
    console.log('GUARD_B_JOURNAL_SOURCE_REVALIDATED',JSON.stringify({date,filename,...difference}));
   }else immutable(journalPath,checkpoint);
  }else immutable(journalPath,checkpoint);
  write(dir+'paper-ledger.json',ledger);
  const plan=rollPaperPlan(prior,books,source,c,next,shared,recovery);
  immutable(archived+trade+'.json',plan);write(dir+'paper-plan.json',plan);
  result={...status,status:'paper_next_plan_ready',as_of:date};
 }else if(current.status==='paper_plan_ready'&&current.signal_date===date&&current.trade_date===trade&&current.source_sha256===c.sha256_gzip){
  // Preserve the pre-session plan before any future prices are observed.
  // Same-session revisions are not silently substituted for the frozen plan.
  immutable(archived+trade+'.json',current);
  result={...status,status:'awaiting_trade_session',as_of:date};
 }else throw Error('no dated prior paper plan or current verified bootstrap');
}catch(e){result={...status,status:'blocked',reason:String(e.message)};}
write(dir+'paper-continuation.json',result);
console.log(JSON.stringify(result));
