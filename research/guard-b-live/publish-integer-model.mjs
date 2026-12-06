import fs from 'node:fs';
import {replayLedger} from './integer-replay.mjs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const prefix='public/r1494a/guard-b/';
const a=read('research/guard-b-live/integer-checkpoint.json'),l=read(prefix+'price-limit-audit.json'),f=read(prefix+'futures-observation-audit.json'),c=read(prefix+'continuation-status.json');
if(c.market_as_of!==a.sessions.at(-1)){console.log('Guard B: newer market data, historic model retained; independent event stream unavailable');process.exit(0)}
if(l.expected!==80||l.matched!==80||l.all_estimates_matched!==true||f.complete_observation_days!==10||!c.priority_reconciliation?.pass||c.minute_audit?.sessions!==34||c.minute_audit?.ohlc_match!==34)throw Error('conditional evidence not verified');
const models=['frozen_spec','max500_sensitivity'].map(mode=>{
 const days=structuredClone(a.days);
 if(mode==='max500_sensitivity')for(const d of days){delete d.marks['3189'];for(const o of d.events)if(o.code==='3189'){o.action='NOT_FILLED';o.reason='sensitivity_price_cap';o.quantity=0}}
 return replayLedger({...a,days,mode});
});
for(const [i,expected] of [3290811.1854979144,3246991.954560414].entries())if(Math.abs(models[i].daily.at(-1).nav-expected)>.001)throw Error('Python parity failed');
const result={schema:1,scope:'conditional_integer_paper_model',source:a.source,as_of:a.sessions.at(-1),market_as_of:c.market_as_of,stale:c.market_as_of!==a.sessions.at(-1),execution_ready:false,independent_signal_generator:false,models};
fs.writeFileSync(prefix+'integer-model-ledger.json.tmp',JSON.stringify(result,null,2)+'\n');fs.renameSync(prefix+'integer-model-ledger.json.tmp',prefix+'integer-model-ledger.json');
console.log('Guard B integer model ledger: both scenarios match Python; no orders sent');
