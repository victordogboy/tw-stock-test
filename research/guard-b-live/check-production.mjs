// Read-only deployment smoke check; validates the served files, not repo copies.
import {currentIntegrity} from '../../public/r1494a/guard-b/current-integrity.mjs';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const expected=path=>fs.readFileSync(new URL('../../public/r1494a/'+path,import.meta.url));
const sha=x=>createHash('sha256').update(x).digest('hex');
const base='https://tw-stock-api.victordogboy.workers.dev/r1494a/';
const get=async path=>{
 const r=await fetch(base+path,{cache:'no-store',signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('HTTP '+r.status+' '+path);
 return r;
};
const [html,coverage,original,integer,next,action,physical]=await Promise.all([
 get('?strategy=GuardB').then(r=>r.text()),
 ...['c26/data/forward-status.json','guard-b/original-forward.json','guard-b/integer-continuation.json','guard-b/next-session.json','guard-b/action-plan.json','guard-b/physical-forward.json'].map(p=>get(p).then(r=>r.json()))
]);
if(!html.includes("value=\"GuardB\"")&&!html.includes("value='GuardB'"))throw Error('Guard B selector absent');
const asset=html.match(/\.\/guard-b\/dashboard\.mjs\?v=([A-Za-z0-9-]+)/);
if(!asset)throw Error('Guard B dashboard import absent');
const expectedAsset=expected('index.html').toString().match(/\.\/guard-b\/dashboard\.mjs\?v=([A-Za-z0-9-]+)/);
if(!expectedAsset||asset[1]!==expectedAsset[1])throw Error('Live dashboard revision '+asset[1]+' differs from repository '+expectedAsset?.[1]);
const dashboard=await get('guard-b/dashboard.mjs?v='+asset[1]).then(r=>r.text());
if(!['guardActionTable','guardTradesMain','guardIntegerDaily'].every(k=>dashboard.includes(k)))throw Error('Guard B pages absent');
if(sha(dashboard)!==sha(expected('guard-b/dashboard.mjs')))throw Error('Live dashboard bytes differ from repository');
for(const name of ['current-integrity.mjs','core-opening-risk.mjs','action-plan.mjs','next-session.mjs']){
 const bytes=Buffer.from(await (await get('guard-b/'+name)).arrayBuffer());
 if(sha(bytes)!==sha(expected('guard-b/'+name)))throw Error('Live module differs from repository: '+name);
}
const expectedCoverage=JSON.parse(expected('c26/data/forward-status.json'));
if(coverage.full_market_last_verified!==expectedCoverage.full_market_last_verified||coverage.next_exchange_trade_date!==expectedCoverage.next_exchange_trade_date||coverage.sha256_gzip!==expectedCoverage.sha256_gzip)throw Error('Live market coverage differs from checked-out revision');
const expectedAction=JSON.parse(expected('guard-b/action-plan.json'));
if(action.status!==expectedAction.status||action.signal_date!==expectedAction.signal_date||action.trade_date!==expectedAction.trade_date||sha(JSON.stringify(action))!==sha(JSON.stringify(expectedAction)))throw Error('Live action plan differs from checked-out revision');

const result=currentIntegrity(coverage,original,integer,next,action,physical);
console.log(JSON.stringify({asset:asset[1],tradeDate:result.tradeDate,signalDate:result.signalDate,modelReconciled:result.modelReconciled,physicalReconciled:result.physicalReconciled,errors:result.errors,physicalErrors:result.physicalErrors,execution_ready:action.execution_ready,orders_published:action.orders_published}));
if(!result.modelReconciled||!result.physicalReconciled)throw Error('Live conditional account files do not reconcile');
if(action.execution_ready!==false||action.orders_published!==false)throw Error('Unexpected execution-ready claim');
