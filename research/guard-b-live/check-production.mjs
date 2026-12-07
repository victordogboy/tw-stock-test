// Read-only deployment smoke check; validates the served files, not repo copies.
import {currentIntegrity} from '../../public/r1494a/guard-b/current-integrity.mjs';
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
const dashboard=await get('guard-b/dashboard.mjs?v='+asset[1]).then(r=>r.text());
if(!['guardActionTable','guardTradesMain','guardIntegerDaily'].every(k=>dashboard.includes(k)))throw Error('Guard B pages absent');
const result=currentIntegrity(coverage,original,integer,next,action,physical);
console.log(JSON.stringify({asset:asset[1],tradeDate:result.tradeDate,signalDate:result.signalDate,modelReconciled:result.modelReconciled,physicalReconciled:result.physicalReconciled,errors:result.errors,physicalErrors:result.physicalErrors,execution_ready:action.execution_ready,orders_published:action.orders_published}));
if(!result.modelReconciled||!result.physicalReconciled)throw Error('Live conditional account files do not reconcile');
if(action.execution_ready!==false||action.orders_published!==false)throw Error('Unexpected execution-ready claim');
