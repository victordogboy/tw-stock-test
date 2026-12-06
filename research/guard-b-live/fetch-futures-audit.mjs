// Read-only observations on the locked 233-stock pool. No vendor raw rows or token published.
// A daily listed/settled contract is positive evidence, not a point-in-time complete listing catalogue.
import fs from 'node:fs';
const map=JSON.parse(fs.readFileSync('research/guard-b-live/futures-map.json','utf8'));
const codes=Object.keys(map);
if(codes.length!==233)throw Error('locked universe mismatch');
const dates=['2026-11-23','2026-11-24','2026-11-25','2026-11-26','2026-11-27','2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04'];
const token=process.env.FINMIND_TOKEN||'';
const candidates=['1476','1802','2323','2355','2412','2492','2618','3044','3189','3532','5457','6173'];
const result=[];
let blocked=!token;
for(const date of dates){
 if(blocked){result.push({date,status:token?'request_blocked':'token_not_configured',observed:0,missing_codes:codes,missing_candidates:candidates});continue}
 try{
  const p=new URLSearchParams({dataset:'TaiwanFuturesDaily',start_date:date,end_date:date});
  const r=await fetch('https://api.finmindtrade.com/api/v4/data?'+p,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(20000)});
  const raw=await r.json();
  if(!r.ok||Number(raw.status)!==200||!Array.isArray(raw.data)){
   const n=Number(raw.status)||r.status;result.push({date,status:'source_rejected',http:r.status,source_status:n,observed:0,missing_codes:codes,missing_candidates:candidates});blocked=[401,402,403,429].includes(n)||[401,402,403,429].includes(r.status);continue;
  }
  const valid=raw.data.filter(x=>String(x.date)===date&&x.trading_session==='position'&&/^[0-9]{6,8}$/.test(String(x.contract_date))&&[x.settlement_price,x.close,x.volume,x.open_interest].some(v=>Number.isFinite(Number(v))&&Number(v)>0));
  const seen=new Set(valid.map(x=>String(x.futures_id).trim()));
  // The API normally uses underlying futures symbols with the final F on stock contracts.
  // Only exact official contract codes are accepted; don't infer missing symbols.
  const missing_codes=codes.filter(c=>!map[c].some(id=>seen.has(id)));
  const missing_candidates=candidates.filter(c=>missing_codes.includes(c));
  result.push({date,status:missing_codes.length?'partial_observation':'all_locked_names_observed',observed:codes.length-missing_codes.length,missing_codes,missing_candidates});
 }catch{result.push({date,status:'source_or_validation_error',observed:0,missing_codes:codes,missing_candidates:candidates})}
 await new Promise(r=>setTimeout(r,1100));
}
const report={schema:1,checked_date:new Date().toISOString().slice(0,10),source:'FinMind TaiwanFuturesDaily',mapping_snapshot_dates:['2026-11-24','2026-12-05'],expected_locked_pool:233,expected_sessions:10,complete_observation_days:result.filter(r=>r.observed===233).length,candidate_complete_days:result.filter(r=>!r.missing_candidates.length).length,full_point_in_time_catalog_verified:false,raw_published:false,days:result};
fs.writeFileSync('public/r1494a/guard-b/futures-observation-audit.json',JSON.stringify(report,null,2)+'\n');
console.log('Guard B futures observation audit',JSON.stringify({complete_days:report.complete_observation_days,candidate_days:report.candidate_complete_days,expected:10}));
