// Read-only source adapter. Never treats original historical fills as preopen signals.
export function readSourceSignals({coverage,next,shared,original,recovery,ledger,route}){
 const date=coverage.full_market_last_verified,trade=coverage.next_exchange_trade_date,sha=coverage.sha256_gzip;
 const fresh=x=>x?.signal_date===date&&x.trade_date===trade&&x.source_sha256===sha&&x.execution_ready===false&&x.orders_published===false;
 if(!coverage.private_storage_verified||coverage.private_storage_as_of!==date||!["OHLC","OLHC"].includes(route)||![next,original,recovery,ledger].every(fresh)||next.status!=="conditional_plan_ready"||ledger.status!=="paper_day_reconciled"||ledger.as_of!==date||shared.signal_date!==date||shared.trade_date!==trade||shared.shadow_replay?.source_verified!==true||shared.checkpoint_plan?.gate_open!==next.core_gate)throw Error("source provenance mismatch");
 const b=ledger.books.find(x=>x.route===route),s=original.paths.find(x=>x.route===route),n=next.paths.find(x=>x.route===route),cp=shared.checkpoint_plan;
 if(!b||b.status!=="paper_day_reconciled"||b.as_of!==date||b.market_source_sha256!==sha||!s||!n||Math.abs(b.cash+b.stock_value-b.nav)>.01||s.rows.at(-1).date!==date)throw Error("ledger evidence");
 const market=cp.snapshots.at(-1);if(market.date!==date)throw Error("prior market evidence");
 const blockers=[];
 if(next.original_reversal_screen?.status!=="screen_available"||next.original_reversal_screen.opening_screen!==false||next.original_reversal_screen.intraday_screen!==false)blockers.push("original_reversal_requires_verified_candidate_and_entry_rule");
 if(cp.guard_topup_source?.next_open_rebalance!==false&&cp.guard_topup_source?.topup_rule_verified!==true)blockers.push("original_topup_authorization_unverified");
 const observations=b.holdings.map(h=>{
  const ref=n.holdings.find(x=>x.code===h.code&&x.sleeve===h.sleeve);
  if(!ref||Math.abs(ref.mark-h.mark)>1e-5||!Number.isSafeInteger(h.shares)||h.shares<=0||!Number.isFinite(h.avg)||h.avg<=0)throw Error("holding mismatch "+h.code);
  const row={code:h.code,sleeve:h.sleeve,shares:h.shares,average_cost:h.avg,close:h.mark,source_stop_reference:ref.base_stop,source_quantity_is_not_order:true};
  if(h.sleeve==="core"){
   const c=next.core_source_candidates.find(x=>x.code===h.code&&x.sleeve==="core"),f=s.core_preopen_state?.holdings?.find(x=>x.code===h.code);
   if(!c||!f)throw Error("core signal missing "+h.code);
   return {...row,source_method:c.method,source_trigger:c.trigger,prior_features:{rs5:f.rs5,rs5_decay:f.rs5_decay,prior_return:f.prior_return},independent_state_required:true};
  }
  if(h.sleeve!=="recovery")throw Error("unsupported sleeve");
  const r=s.recovery_exit_state.find(x=>x.code===h.code),sig=cp.snapshots.find(x=>x.date===r?.signal_date);
  if(!r||!sig||!recovery.historical_signals.some(x=>x.date===r.signal_date&&x.accepted&&x.ranked.includes(h.code)))throw Error("recovery signal missing");
  const fail=market.market<sig.market*.965,slot=next.core_gate&&s.outer_state.core_count+s.outer_state.recovery_names>8;
  return {...row,source_method:fail||slot||r.pending?"SELL_OPEN_IF_TRADABLE":ref.holding_sessions+1>=15?"SELL_STOP_OR_CLOSE_IF_TRADABLE":"HOLD_WITH_STOP",held_sessions:ref.holding_sessions,next_session:ref.holding_sessions+1,market_failure:fail,slot_guard:slot};
 });
 const outer=s.outer_state,modelRisk=outer?.risk/outer?.nav,inner=cp.inner_target,cap=cp.stockcap;
 if(![modelRisk,inner,cap].every(v=>Number.isFinite(v)&&v>=0&&v<=1)||!Number.isFinite(n.model_nav)||n.model_nav<=0)throw Error("source allocation evidence");
 const coreFraction=modelRisk*Math.min(inner,1/8,cap);
 const coreCandidates=next.core_source_candidates.filter(x=>String(x.method).startsWith("BUY_")).map(x=>({code:x.code,method:x.method,reference:x.reference??x.prior,trigger:x.trigger,priority:x.execution_priority??null,budget_fraction:coreFraction}));
 const recoveryCandidates=n.recovery_candidates.map(x=>({code:x.code,reference:x.reference_price,budget_fraction:x.conditional_allocation_max_twd/n.model_nav}));
 if(recoveryCandidates.some(x=>!Number.isFinite(x.budget_fraction)||x.budget_fraction<=0||x.budget_fraction>1))throw Error("recovery allocation evidence");
 const flag=cp.guard_topup_source?.pending_flag_evidence;
 const topupDiagnostic={scope:"prior_close_research_budget_diagnostic",source_flag_verified:flag?.status==="flags_captured",enabled:flag?.enabled??null,rebalance:flag?.rebalance??null,outer_risk_fraction:modelRisk,inner_target_fraction:inner,inner_stock_cap:cap,whole_account_target_fraction:modelRisk*inner,whole_account_stock_cap_fraction:modelRisk*cap,prior_core_market_value:b.holdings.filter(h=>h.sleeve==="core").reduce((v,h)=>v+h.shares*h.mark,0),execution_ready:false,orders_published:false};
 topupDiagnostic.indicative_room=Math.max(0,b.nav*topupDiagnostic.whole_account_target_fraction-topupDiagnostic.prior_core_market_value);
 return {scope:"fixed_research_source_signal_manifest",status:blockers.length?"blocked_partial_observations":"source_observations_available",signal_date:date,trade_date:trade,source_sha256:sha,route,nav:b.nav,cash:b.cash,core_gate:next.core_gate,core_candidates:coreCandidates,recovery_candidates:recoveryCandidates,prior_market:market.market,topup_diagnostic:topupDiagnostic,reversal_screen:next.original_reversal_screen,topup_screen:cp.guard_topup_source?.status??null,observations,blockers,execution_ready:false,orders_published:false};
}

// The same adapter now compiles supported prior-day BUY intents into the
// existing fixed-reservation input. No synthetic reversal or topup signals.
// Limit caps and prior-day stock features must be explicitly provided.
export function compileKnownEntryInputs({manifest,account,priceCaps,features}){
 const positive=x=>Number.isFinite(x)&&x>0;
 if(manifest.scope!=="fixed_research_source_signal_manifest"||manifest.execution_ready!==false||manifest.orders_published!==false||manifest.signal_date!==account.as_of||!positive(account.nav)||!Array.isArray(account.holdings)||!Array.isArray(manifest.blockers))throw Error("entry input provenance");
 if(manifest.blockers.length)throw Error("uncovered source branch: "+manifest.blockers.join(","));
 const entries=[],seen=new Set(account.holdings.map(h=>h.code));
 const add=(c,sleeve)=>{
  const f=features[c.code],limit=priceCaps[c.code];
  if(seen.has(c.code)||!positive(c.budget_fraction)||c.budget_fraction>1||!positive(limit)||f?.as_of!==manifest.signal_date||!Number.isFinite(f.prior_return))throw Error("entry evidence "+c.code);
  const method=sleeve==="recovery"?"BUY_OPEN_CAPPED":({BUY_OPEN:"BUY_OPEN_CAPPED",BUY_STOP_BREAKOUT:"BUY_STOP_LIMIT",BUY_LIMIT_PULLBACK:"BUY_LIMIT"})[c.method];
  if(!method)throw Error("unsupported original entry method "+c.method);
  if(method==="BUY_STOP_LIMIT"&&(!positive(c.trigger)||limit<c.trigger))throw Error("breakout cap below trigger");
  if(method==="BUY_LIMIT"&&(!positive(c.trigger)||limit!==c.trigger))throw Error("pullback limit must match source trigger");
  if(sleeve==="recovery"&&!positive(manifest.prior_market))throw Error("recovery market evidence");
  seen.add(c.code);
  entries.push({code:c.code,kind:"NEW_ENTRY",method,limit_price:limit,trigger_price:method==="BUY_STOP_LIMIT"?c.trigger:null,max_budget:account.nav*c.budget_fraction,entry_protection:{sleeve,prior_return:f.prior_return,...(sleeve==="recovery"?{signal_market:manifest.prior_market}:{})}});
 };
 if(manifest.core_gate)for(const c of manifest.core_candidates)add(c,"core");
 for(const c of manifest.recovery_candidates)add(c,"recovery");
 return {scope:"research_known_source_entry_inputs",signal_date:manifest.signal_date,trade_date:manifest.trade_date,candidates:entries,execution_ready:false,orders_published:false,limitations:["Explicit limit caps are new fixed-order policy; original open or breakout price is not a guaranteed fill.","Only known core and recovery entries; unresolved reversal/topup blocks compilation."]};
}
