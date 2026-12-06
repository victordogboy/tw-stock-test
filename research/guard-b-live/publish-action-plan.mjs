import fs from 'node:fs';
import {buildActionPlan} from '../../public/r1494a/guard-b/action-plan.mjs';
import {createHash} from 'node:crypto';
const dir='public/r1494a/guard-b/';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const c=read('public/r1494a/c26/data/forward-status.json');
let plan;
try{plan=buildActionPlan(read(dir+'original-forward.json'),read(dir+'integer-continuation.json'),read(dir+'next-session.json'),read('public/r1494a/c31/forward.json'),c,read(dir+'recovery-forward.json'),read(dir+'audit-20261207.json'))}
catch(e){plan={schema:1,model:'Guard10-B',scope:'conditional_action_plan',status:'blocked',signal_date:c.full_market_last_verified,trade_date:c.next_exchange_trade_date,source_sha256:c.sha256_gzip,execution_ready:false,orders_published:false,reason:String(e.message)}}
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
