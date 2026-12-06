import fs from 'node:fs';
import {extendIntegerInput} from './integer-continuation.mjs';
import {replayLedger} from './integer-replay.mjs';
const dir='public/r1494a/guard-b/';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const c=read('public/r1494a/c26/data/forward-status.json'),p=read(dir+'original-forward.json'),a=read('research/guard-b-live/integer-checkpoint.json');
const out={schema:1,model:'Guard10-B',scope:'conditional_integer_continuation',market_as_of:c.full_market_last_verified,trade_date:c.next_exchange_trade_date,source_sha256:c.sha256_gzip,execution_ready:false,orders_published:false,physical_account_verified:false,independent_signal_generator:false,intraday_single_name_limit_verified:false};
try{
 const models=['OHLC','OLHC'].map(route=>({...replayLedger(extendIntegerInput(a,p,c,route)),route}));
 if(models.some(m=>Math.abs(m.daily[a.sessions.length-1].nav-3290811.1854979144)>.001))throw Error('initial integer checkpoint parity');
 out.status='conditional_integer_ledger_ready';out.as_of=p.signal_date;out.models=models;
}catch(e){out.status='blocked';out.reason=String(e.message);out.as_of=null;}
fs.writeFileSync(dir+'integer-continuation.json.tmp',JSON.stringify(out,null,2)+'\n');
fs.renameSync(dir+'integer-continuation.json.tmp',dir+'integer-continuation.json');
console.log('Guard B integer continuation:',out.status,out.reason??out.as_of);
