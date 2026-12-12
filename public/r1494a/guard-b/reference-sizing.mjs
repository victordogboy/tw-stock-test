// Prior-close sizing calculator, not an original execution rule.
// The frozen Guard10-B archive used 12.5% prior inner NAV for 22 historical
// reconstructed buys, and retained 14 other original quantities. Applying
// 12.5% prospectively is a user-visible reference scenario only.
const pos=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const near=(a,b)=>Math.abs(a-b)<=.02;
export function referenceReversalSizing(view,route,capital){
 if(view?.scope!=='original_guard_b_source_view'||view.status!=='original_source_current'||view.orders_published!==false||view.execution_ready!==false||!['OHLC','OLHC'].includes(route)||!pos(capital))throw Error('sizing source');
 const m=view.paths.find(x=>x.route===route),w=view.watchlist;
 if(!m||!pos(m.nav)||!Number.isFinite(m.cash)||m.cash<0||!Array.isArray(m.holdings)||!near(m.nav,m.cash+m.holdings.reduce((s,h)=>s+h.model_quantity*h.mark,0)))throw Error('sizing account');
 const d=m.daily.at(-1),risk=d?.outer_allocation?.risk_after_twd;
 if(d?.date!==view.signal_date||!Number.isFinite(risk)||risk<0||risk>m.nav+1e-7)throw Error('prior risk pool');
 const scale=capital/m.nav,cash=m.cash*scale,innerRisk=risk*scale,fee=.0014275;
 const slots=Math.max(0,Math.min(8-m.holdings.length,w?.slots??0));
 const ticket=innerRisk*.125; // explicit historical-overlay reference
 const pool=Math.min(cash,ticket*slots);
 const budget=slots?Math.min(ticket,pool/slots,.30*capital):0;
 const rows=[];
 for(const h of w?.candidates??[]){
  if(h.already_held||m.holdings.some(x=>x.code===h.code))continue;
  const routes=(h.original_price_observations??[]).filter(x=>x.prior_filter_passed!==false);
  if(!routes.length)continue;
  // One stock's routes are alternatives. Freeze the same reference number
  // of shares for all its routes at the most expensive route's cap.
  const limit=Math.max(...routes.map(x=>x.price_cap));
  if(!pos(limit))throw Error('reference cap');
  const shares=Math.floor(budget/(limit*(1+fee))+1e-9);
  rows.push({code:h.code,reference_shares:shares,reservation_ceiling:budget,worst_case_cost:shares*limit*(1+fee),sizing_price:limit,routes:routes.map(x=>({...x,reference_shares:shares,worst_case_cost:shares*x.price_cap*(1+fee)}))});
 }
 return {scope:'prior_close_reference_sizing_only',signal_date:view.signal_date,trade_date:view.trade_date,route,capital,scaled_cash:cash,prior_inner_risk_twd:innerRisk,ticket_fraction:.125,ticket_budget:budget,maximum_concurrent_candidates:slots,shared_pool_ceiling:pool,rows,execution_ready:false,orders_published:false,reservations_created:false,original_quantity_verified:false,limitations:['12.5% historical overlay reference; prospective original sizing not established.','All candidate rows are alternatives, not simultaneous orders.','Opening eligibility, minute liquidity, actual original resizing, core topups and exits are not decided by this calculator.','No sale proceeds used; not an actual cash reservation.']};
}

// Unmodified original-quantity projection, using the archive's actual source
// unit scale and previous risk factor. NOT a prospective Guard B allocation.
export function originalOpeningReference(view,route,capital){
 if(view?.scope!=='original_guard_b_source_view'||view.status!=='original_source_current'||view.execution_ready!==false||view.orders_published!==false||!pos(capital)||!['OHLC','OLHC'].includes(route))throw Error('original sizing source');
 const s=view.source_sizing,ev=s?.opening_inputs,m=view.paths.find(x=>x.route===route),d=m?.daily.at(-1),factor=d?.outer_allocation?.post_transfer_equivalent_factor;
 if(!ev||!pos(s.raw_quantity_scale)||!pos(m?.nav)||!pos(factor)||d.date!==view.signal_date||ev.signal_date!==view.signal_date||ev.trade_date!==view.trade_date||!pos(ev.source_capital_basis_twd)||!Number.isFinite(m.cash)||m.cash<0||ev.a65_risk_exponent!==0)return [];
 if(!Number.isFinite(ev.opening_per_slot_fraction)||ev.opening_per_slot_fraction<0||ev.buy_fee!==.0014275)return [];
 const rows=[];
 for(const h of view.watchlist?.candidates??[]){
  if(h.already_held||m.holdings.some(x=>x.code===h.code)||m.holdings.length>=8)continue;
  for(const x of h.original_price_observations??[]){
   if(x.route!=='A_open'||!pos(x.price_cap)||!pos(x.previous_volume)||x.previous_volume_date!==view.signal_date||!Number.isSafeInteger(x.original_inner_pre_resize_share_cap)||x.original_inner_pre_resize_share_cap<0||x.original_previous_volume_share_cap!==Math.floor(.001*x.previous_volume)||Math.abs(x.source_capital_basis_twd-ev.source_capital_basis_twd)>.02)continue;
   const raw=Math.min(Math.floor(ev.opening_per_slot_fraction*ev.source_capital_basis_twd/x.price_cap),x.original_previous_volume_share_cap);
   if(raw!==x.original_inner_pre_resize_share_cap)continue;
   const equivalent=raw/3e6*s.raw_quantity_scale*factor*capital/m.nav;
   const unit=x.price_cap*(1+ev.buy_fee),cash=m.cash*capital/m.nav;
   const shares=Math.max(0,Math.min(Math.floor(equivalent),Math.floor(cash/unit),Math.floor(.30*capital/unit)));
   rows.push({code:h.code,route:x.route,price_cap:x.price_cap,raw_source_share_cap:raw,reference_equivalent_shares:equivalent,reference_shares:shares,worst_case_cost:shares*unit,scope:'unmodified_original_quantity_prior_factor_reference',execution_ready:false,orders_published:false,original_outer_quantity_verified:false});
  }
 }
 return rows;
}
