import fs from 'node:fs';
import {physicalInput} from './physical-bridge.mjs';
import {extendIntegerInput} from './integer-continuation.mjs';
import {replayPhysical} from './physical-ledger.mjs';
const dir='public/r1494a/guard-b/',read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const c=read('public/r1494a/c26/data/forward-status.json');
const out={schema:1,model:'Guard10-B',scope:'opening_only_reconciled_physical_model',signal_date:c.full_market_last_verified,trade_date:c.next_exchange_trade_date,source_sha256:c.sha256_gzip,execution_ready:false,orders_published:false,independent_core_verified:false,full_intraday_verified:false,original_reversal_execution_verified:false};
try{
 const p=read(dir+'original-forward.json'),s=read('public/r1494a/c31/forward.json'),a=read('research/guard-b-live/integer-checkpoint.json'),e=read('research/guard-b-live/opening-checkpoint.json');
 const models=['OHLC','OLHC'].map(route=>({...replayPhysical(physicalInput(extendIntegerInput(a,p,c,route),p,s,c,e,route)),route}));
 const existing=read(dir+'integer-continuation.json');
 if(existing.status!=='conditional_integer_ledger_ready'||existing.source_sha256!==c.sha256_gzip||existing.as_of!==p.signal_date||models.some(m=>m.daily.some((d,k)=>{const old=existing.models.find(x=>x.route===m.route)?.daily[k];return !old||Math.abs(d.nav-old.nav)>.001||Math.abs(d.cash-old.cash)>.001})))throw Error('integer and physical ledgers diverged');
 out.status=models.some(m=>p.paths.find(x=>x.route===m.route)?.intraday_execution_evidence?.length)?'chronological_model_reconciled':'opening_execution_reconciled';out.model_event_sequence_verified=true;out.as_of=p.signal_date;out.models=models;
}catch(e){out.status='blocked';out.reason=String(e.message);out.as_of=null;}
fs.writeFileSync(dir+'physical-forward.json.tmp',JSON.stringify(out,null,2)+'\n');
fs.renameSync(dir+'physical-forward.json.tmp',dir+'physical-forward.json');
console.log('Guard B physical bridge:',out.status,out.reason??out.as_of);
