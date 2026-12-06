// Guard B readiness is independent of C31 source readiness. Never publish orders here.
// Only derived audit metadata is public; no raw FinMind bars or token.
import fs from 'node:fs';
import {reconcilePriority} from './core-priority.mjs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const iso=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
export function evaluate(coverage,shared,checkpoint,priorPlan,priceAudit=null,futuresAudit=null){
 const issues=[], require=(test,code)=>{if(!test)issues.push(code)};
 const anchor=checkpoint.anchor, signal=checkpoint.signal_date, trade=checkpoint.trade_date;
 const latest=coverage.full_market_last_verified, next=coverage.next_exchange_trade_date;
 require(checkpoint.schema===1&&checkpoint.model==='Guard10-B'&&iso(anchor)&&iso(signal)&&iso(trade)&&anchor<signal&&signal<trade,'invalid_checkpoint');
 require(iso(latest)&&iso(next)&&latest<next,'invalid_market_calendar');
 require(coverage.private_storage_verified===true&&coverage.private_storage_as_of===latest,'private_market_cache_not_verified');
 const all=Array.isArray(coverage.days)?coverage.days:[];
 const valid=all.filter(d=>d.date>anchor&&d.date<=latest&&['cached','available'].includes(d.state)&&d.price_valid===coverage.universe_count&&d.missing_count===0).map(d=>d.date);
 require(new Set(valid).size===valid.length&&valid.every((d,i)=>i===0||d>valid[i-1]),'invalid_market_sessions');
 const covered=valid.filter(d=>d<=signal);
 require(JSON.stringify(covered)===JSON.stringify(checkpoint.sessions),'checkpoint_sessions_mismatch');
 const pending=valid.filter(d=>d>signal);
 require(latest===signal&&next===trade,'guard_checkpoint_not_current');
 require(shared.signal_date===latest&&shared.trade_date===next&&shared.status==='checkpoint_plan_ready','shared_source_not_current');
 const a=shared.shadow_replay;
 require(a?.source_verified===true&&a.source_last===latest&&a.replay_last===latest&&a.pending_session===next&&[a.missing_minute_count,a.position_mismatch_days,a.target_mismatch_days,a.entrant_mismatch_days].every(n=>n===0),'shared_source_replay_not_verified');
 const m=checkpoint.minute_audit;
 require(m.sessions===34&&m.ohlc_match===34&&m.bars===7666&&m.base_stop_hits===0&&m.minute_paths_same_daily_replay===true,'minute_audit_not_matched');
 const before=priorPlan?.checkpoint_plan?.candidates||[];
 require(priorPlan?.trade_date===checkpoint.candidate_date&&priorPlan?.signal_date<priorPlan?.trade_date&&priorPlan?.shadow_replay?.source_verified===true,'archived_trigger_source_missing');
 const intents=new Map((shared.checkpoint_plan?.shadow_orders||[]).filter(o=>o.date===checkpoint.candidate_date&&o.side==='BUY'&&o.sleeve==='core').map(o=>[String(o.code),o]));
 const checks=checkpoint.candidate_audit.map(c=>{
  const p=before.find(x=>String(x.code)===c.code&&x.method==='BUY_STOP_BREAKOUT');
  const o=intents.get(c.code);
  const trigger_ok=!!p&&Math.abs(p.trigger-c.trigger)<1e-8;
  const source_ok=c.source_status==='BUY_OPEN'?o?.filled===true&&Math.abs(o.price-c.open)<1e-5&&c.open>=c.trigger-1e-5:
      c.source_status==='NOT_FILLED'?o?.filled===false&&c.high<c.trigger:
      !o;
  return {code:c.code,trigger:c.trigger,trigger_ok,source_ok,price_touched:c.high>=c.trigger-1e-5,minute_evidence:c.minute_evidence,source_status:c.source_status};
 });
 require(checks.length===8&&checks.every(c=>c.trigger_ok&&c.source_ok),'candidate_source_changed_or_mismatch');
 const unallocated=checks.filter(c=>c.price_touched&&c.source_status==='NO_SOURCE_INTENT').map(c=>c.code);
 const priority=reconcilePriority(priorPlan,shared,checkpoint);
 require(!unallocated.length||priority.pass,'candidate_priority_not_reconciled');
 const validPriceAudit=priceAudit?.schema===1&&priceAudit.expected===80&&priceAudit.raw_published===false&&Number.isInteger(priceAudit.matched)&&priceAudit.matched>=0&&priceAudit.matched<=80&&Number.isInteger(priceAudit.received)&&priceAudit.received>=priceAudit.matched&&priceAudit.received<=80;
 const limitMatched=validPriceAudit?priceAudit.matched:0;
 require(validPriceAudit&&priceAudit.all_estimates_matched===true&&limitMatched===80,'official_limit_prices_missing');
 const observations=futuresAudit?.schema===1&&futuresAudit.expected_locked_pool===233&&futuresAudit.expected_sessions===10&&futuresAudit.raw_published===false?futuresAudit:null;
 // Observations can validate presence of the locked names, not all listing lifecycle events.
 require(observations?.complete_observation_days===10,'locked_pool_futures_observation_missing');
 require(observations?.full_point_in_time_catalog_verified===true,'dynamic_universe_not_revalidated');
 require(checkpoint.engine_independent_verified===true,'independent_guard_engine_missing');
 require(checkpoint.physical_shares_verified===true,'physical_account_not_reconciled');
 // This version is a diagnostic, not a complete independently replayed account.
 return {schema:1,model:'Guard10-B',status:latest>signal?'stale_checkpoint_blocked':'conditional_checkpoint_blocked',
  anchor,market_as_of:latest??null,market_next_session:next??null,guard_checkpoint_as_of:signal,guard_checkpoint_trade_date:trade,
  missing_replay_sessions:pending,missing_calendar_dates:latest>signal&&!pending.includes(latest)?[latest]:[],
  minute_audit:m,candidate_checks:checks,priority_reconciliation:priority,unallocated_touched_candidates:unallocated,missing_official_limit_pairs:80-limitMatched,price_limit_audit:validPriceAudit?{received:priceAudit.received,matched:limitMatched,expected:80,checked_date:priceAudit.checked_date,all_estimates_matched:priceAudit.all_estimates_matched===true}:null,
  missing_eligibility_dates:observations?10-observations.complete_observation_days:10,full_dynamic_catalog_verified:observations?.full_point_in_time_catalog_verified===true,futures_observation_audit:observations,issues,conditional_only:true,orders_published:false,execution_ready:false,
  independent_replay_available:false};
}
export function readStatus(root=process.cwd()){
 const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
 const limit='public/r1494a/guard-b/price-limit-audit.json';
 const futures='public/r1494a/guard-b/futures-observation-audit.json';
 return evaluate(read('public/r1494a/c26/data/forward-status.json'),read('public/r1494a/c31/forward.json'),read('public/r1494a/guard-b/audit-20261207.json'),read('public/r1494a/c31/plans/2026-12-02.json'),fs.existsSync(path.join(root,limit))?read(limit):null,fs.existsSync(path.join(root,futures))?read(futures):null);
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const report=readStatus();const destination='public/r1494a/guard-b/continuation-status.json';
 fs.writeFileSync(destination+'.tmp',JSON.stringify(report,null,2)+'\n');fs.renameSync(destination+'.tmp',destination);
 console.log('Guard B automatic readiness',JSON.stringify(report));
}
