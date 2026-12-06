import fs from 'node:fs';
import {replayLedger} from './integer-replay.mjs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const prefix='public/r1494a/guard-b/';
const a=read('research/guard-b-live/integer-checkpoint.json'),l=read(prefix+'price-limit-audit.json'),f=read(prefix+'futures-observation-audit.json'),c=read(prefix+'continuation-status.json');
if(c.market_as_of!==a.sessions.at(-1)){console.log('Guard B: newer market data, historic model retained; independent event stream unavailable');process.exit(0)}
if(l.expected!==80||l.matched!==80||l.all_estimates_matched!==true||f.complete_observation_days!==10||!c.priority_reconciliation?.pass||c.minute_audit?.sessions!==34||c.minute_audit?.ohlc_match!==34)throw Error('conditional evidence not verified');
const models=[replayLedger({...a,mode:'frozen_spec'})];
if(Math.abs(models[0].daily.at(-1).nav-3290811.1854979144)>.001)throw Error('Python parity failed');
const result={schema:1,scope:'conditional_integer_paper_model',source:a.source,as_of:a.sessions.at(-1),market_as_of:c.market_as_of,stale:c.market_as_of!==a.sessions.at(-1),execution_ready:false,independent_signal_generator:false,models};
fs.writeFileSync(prefix+'integer-model-ledger.json.tmp',JSON.stringify(result,null,2)+'\n');fs.renameSync(prefix+'integer-model-ledger.json.tmp',prefix+'integer-model-ledger.json');
console.log('Guard B integer model ledger: original rule matches Python; no orders sent');
