import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluate} from './check-continuation.mjs';
const anchor='2026-11-20',signal='2026-12-04',trade='2026-12-07';
const candidate_audit=[
 {code:'A',trigger:72.2,open:74.2,high:75.7,minute_evidence:true,source_status:'BUY_OPEN'},
 {code:'B',trigger:48.15,open:47.9,high:48,minute_evidence:true,source_status:'NOT_FILLED'},
 ...['C','D','E','F','G','H'].map(code=>({code,trigger:10,open:10,high:11,minute_evidence:false,source_status:'NO_SOURCE_INTENT'}))
];
const checkpoint={schema:1,model:'Guard10-B',anchor,signal_date:signal,trade_date:trade,
 sessions:[signal],candidate_date:signal,candidate_audit,
 minute_audit:{sessions:34,ohlc_match:34,bars:7666,base_stop_hits:0,minute_paths_same_daily_replay:true},
 missing_official_limit_pairs:80,missing_eligibility_dates:9,engine_independent_verified:false,physical_shares_verified:false};
const coverage={full_market_last_verified:signal,next_exchange_trade_date:trade,private_storage_verified:true,private_storage_as_of:signal,
 universe_count:233,days:[{date:signal,state:'cached',price_valid:233,missing_count:0}]};
const shared={signal_date:signal,trade_date:trade,status:'checkpoint_plan_ready',shadow_replay:{source_verified:true,source_last:signal,replay_last:signal,pending_session:trade,missing_minute_count:0,position_mismatch_days:0,target_mismatch_days:0,entrant_mismatch_days:0},
 checkpoint_plan:{shadow_orders:[{date:signal,side:'BUY',sleeve:'core',code:'A',price:74.2,filled:true},{date:signal,side:'BUY',sleeve:'core',code:'B',filled:false}]}};
const prior={trade_date:signal,signal_date:'2026-12-03',shadow_replay:{source_verified:true},checkpoint_plan:{candidates:candidate_audit.map(c=>({code:c.code,method:'BUY_STOP_BREAKOUT',trigger:c.trigger}))}};
test('current evidence agrees but not deployable',()=>{const r=evaluate(coverage,shared,checkpoint,prior);assert.equal(r.status,'conditional_checkpoint_blocked');assert.equal(r.execution_ready,false);assert.ok(r.candidate_checks.every(x=>x.trigger_ok&&x.source_ok));assert.ok(r.issues.includes('candidate_priority_not_reconciled'));assert.ok(r.issues.includes('independent_guard_engine_missing'))});
test('next session cannot relabel checkpoint',()=>{const c={...coverage,full_market_last_verified:trade,next_exchange_trade_date:'2026-12-08',private_storage_as_of:trade,days:[...coverage.days,{date:trade,state:'available',price_valid:233,missing_count:0}]};const r=evaluate(c,shared,checkpoint,prior);assert.equal(r.status,'stale_checkpoint_blocked');assert.deepEqual(r.missing_replay_sessions,[trade]);assert.equal(r.execution_ready,false)});
test('unverified storage fails closed',()=>{assert.ok(evaluate({...coverage,private_storage_verified:false},shared,checkpoint,prior).issues.includes('private_market_cache_not_verified'))});
test('trigger archive mismatch fails closed',()=>{assert.ok(evaluate(coverage,shared,checkpoint,{...prior,checkpoint_plan:{candidates:[]}}).issues.includes('candidate_source_changed_or_mismatch'))});
test('even fabricated positive flags cannot make diagnostic executable',()=>{const r=evaluate(coverage,shared,{...checkpoint,missing_official_limit_pairs:0,missing_eligibility_dates:0,engine_independent_verified:true,physical_shares_verified:true},prior);assert.equal(r.orders_published,false);assert.equal(r.execution_ready,false)});
