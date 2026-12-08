import fs from 'node:fs';
import {buildActionPlan,pendingReversalPolicy} from '../../public/r1494a/guard-b/action-plan.mjs';
import {createHash} from 'node:crypto';
const dir='public/r1494a/guard-b/';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const c=read('public/r1494a/c26/data/forward-status.json');
let plan;
const shared=read('public/r1494a/c31/forward.json');
const blocker=pendingReversalPolicy(shared,c);
const original=read(dir+'original-forward.json');
const integer=read(dir+'integer-continuation.json');
const lastVerified=original?.original_checkpoint_parity===true&&original.execution_ready===false&&original.orders_published===false?{signal_date:original.signal_date,trade_date:original.trade_date}:null;
let lastVerifiedInteger=null;
try{const x=read(dir+'last-verified-integer-continuation.json');if(x.status==='conditional_integer_ledger_ready'&&x.execution_ready===false&&x.orders_published===false)lastVerifiedInteger={as_of:x.as_of,trade_date:x.trade_date};}catch{}
try{plan=buildActionPlan(original,integer,read(dir+'next-session.json'),shared,c,read(dir+'recovery-forward.json'),read(dir+'audit-20261207.json'))}
catch(e){plan={schema:1,model:'Guard10-B',scope:'conditional_action_plan',status:'blocked',signal_date:c.full_market_last_verified,trade_date:c.next_exchange_trade_date,source_sha256:c.sha256_gzip,execution_ready:false,orders_published:false,reason:String(e.message),integer_blocker:integer.status==='blocked'?{reason:integer.reason,trade_date:integer.trade_date}:null,blocker,last_verified_replay:lastVerified,last_verified_integer:lastVerifiedInteger}}
const bytes=JSON.stringify(plan,null,2)+'\n';
if(plan.status==='conditional_actions_ready'){
 fs.mkdirSync(dir+'action-plans',{recursive:true});
 const archive=dir+'action-plans/'+plan.trade_date+'.json';
 if(!fs.existsSync(archive))fs.writeFileSync(archive,bytes,{flag:'wx'});
 else if(fs.readFileSync(archive,'utf8')!==bytes){
  const rev=dir+'action-plans/'+plan.trade_date+'-'+createHash('sha256').update(bytes).digest('hex').slice(0,16)+'.json';
  if(!fs.existsSync(rev))fs.writeFileSync(rev,bytes,{flag:'wx'});
 }
}
fs.writeFileSync(dir+'action-plan.json.tmp',bytes);fs.renameSync(dir+'action-plan.json.tmp',dir+'action-plan.json');
console.log('Guard B action plan:',plan.trade_date,plan.status,plan.reason??'no broker orders');
