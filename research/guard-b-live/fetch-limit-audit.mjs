// Compare the source's price-limit data against hashed replay estimates.
// The vendor token and raw vendor rows are never logged, committed or exported by CI.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const dates=['2026-11-23','2026-11-24','2026-11-25','2026-11-26','2026-11-27','2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04'];
const expected={"1476":"19b944339b228e41cff8041b68076b8bca38cacf0f81ab89d8522b2169a41a29","2355":"93746649d884aa4221df6bced647fefb4d6d0843dc1ca35e4ee0076b2822afbb","2492":"1200b7620a0750bcb6f868ea88714a0728eca452786f24070098776f597aeaa1","2618":"d1aa34ccb6b84733d548615ef2012d66bca55fbb2b13bb13894db53c94943b79","3189":"437f87752cb0dc7188c54feb7936be9899e4c4130127d981970d1a958078e17a","3532":"327c77bd61f66919743b8f5dc576233172c5bb0d6843a3a02b1542b4a2d353f7","5457":"69c9458e518a48fca13cf024017c76250e74934a6b8cc2b1ef9f44e22a29a8be","6173":"d80ffd392ad888fdc0faf72f1a8a11d6ee5fde1d741da54b6aad3257b6daa4a4"};
function check(raw,code){
 if(!Array.isArray(raw))throw Error('schema');
 const seen=new Map();
 for(const r of raw){
  if(String(r.stock_id)!==code||!dates.includes(String(r.date)))continue;
  const p=['reference_price','limit_up','limit_down'].map(k=>r[k]===null||r[k]===''?NaN:Number(r[k]));
  if(p.some(x=>!Number.isFinite(x)||x<=0)||p[2]>p[0]||p[1]<p[0]||p[1]<=p[2])throw Error('invalid_limit');
  const v=String(r.date)+'|'+p.map(x=>x.toFixed(4)).join('|');
  if(seen.has(r.date)&&seen.get(r.date)!==v)throw Error('conflicting_rows');
  seen.set(r.date,v);
 }
 const missing=dates.filter(d=>!seen.has(d));
 const hash=createHash('sha256').update(dates.filter(d=>seen.has(d)).map(d=>seen.get(d)).join('\n')).digest('hex');
 return {code,received:seen.size,missing_dates:missing,match:missing.length===0&&hash===expected[code],status:missing.length?'partial':hash===expected[code]?'matched':'estimate_differs'};
}
const token=process.env.FINMIND_TOKEN||'';
const results=[];
let blocked=!token;
for(const code of Object.keys(expected)){
 if(blocked){results.push({code,received:0,match:false,status:token?'request_blocked':'token_not_configured'});continue}
 try{
  const p=new URLSearchParams({dataset:'TaiwanStockPriceLimit',data_id:code,start_date:dates[0],end_date:dates.at(-1)});
  const r=await fetch('https://api.finmindtrade.com/api/v4/data?'+p,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(20000)});
  const raw=await r.json();
  if(!r.ok||Number(raw.status)!==200){const n=Number(raw.status)||r.status;results.push({code,received:0,match:false,status:'source_rejected',http:r.status,source_status:n});blocked=[401,402,403,429].includes(n)||[401,402,403,429].includes(r.status);continue}
  results.push(check(raw.data,code));
 }catch{results.push({code,received:0,match:false,status:'source_or_validation_error'})}
 await new Promise(r=>setTimeout(r,1100));
}
const report={schema:1,checked_date:new Date().toISOString().slice(0,10),source:'FinMind TaiwanStockPriceLimit',expected:80,received:results.reduce((s,r)=>s+r.received,0),matched:results.filter(r=>r.match).length*10,results,all_estimates_matched:results.every(r=>r.match),raw_published:false};
fs.writeFileSync('public/r1494a/guard-b/price-limit-audit.json',JSON.stringify(report,null,2)+'\n');
console.log('Guard B price-limit audit:',JSON.stringify({received:report.received,matched:report.matched,expected:80}));
