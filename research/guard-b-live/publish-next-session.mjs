import fs from 'node:fs';
import {buildNextSession} from '../../public/r1494a/guard-b/next-session.mjs';
const dir='public/r1494a/guard-b/';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const c=read('public/r1494a/c26/data/forward-status.json');
if(!fs.existsSync(dir+'original-forward.json')||!fs.existsSync(dir+'recovery-forward.json')){console.log('Guard B: no original replay to publish');process.exit(0)}
const p=read(dir+'original-forward.json'),r=read(dir+'recovery-forward.json');
if(p.signal_date!==c.full_market_last_verified||p.trade_date!==c.next_exchange_trade_date||p.source_sha256!==c.sha256_gzip){console.log('Guard B: stale replay, no next-session publication');process.exit(0)}
const plan=buildNextSession(p,c,r);
const content=JSON.stringify(plan,null,2)+'\n';
fs.mkdirSync(dir+'plans',{recursive:true});
const archive=dir+'plans/'+plan.trade_date+'.json';
if(!fs.existsSync(archive))fs.writeFileSync(archive,content,{flag:'wx'});
else if(fs.readFileSync(archive,'utf8')!==content){
 const {createHash}=await import('node:crypto');
 const revision=dir+'plans/'+plan.trade_date+'-'+createHash('sha256').update(content).digest('hex').slice(0,16)+'.json';
 if(!fs.existsSync(revision))fs.writeFileSync(revision,content,{flag:'wx'});
}
fs.writeFileSync(dir+'next-session.json.tmp',content);fs.renameSync(dir+'next-session.json.tmp',dir+'next-session.json');
console.log('Guard B verified conditional plan',plan.trade_date,'no new entry signal',plan.no_new_entry_signal,'broker orders: false');
