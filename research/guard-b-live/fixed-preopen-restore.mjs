// Independent fixed preopen restoration authorization. No historical fills used.
const pos=x=>Number.isFinite(x)&&x>0;
export function authorizeCoreRestore({holding,features,limitPrice,buyFee=.0014275}){
 const h=holding,s=h.core_state,f=features;
 if(h.sleeve!=='core'||!s||!Number.isSafeInteger(h.shares)||h.shares<=0||!Number.isSafeInteger(s.target_shares)||s.target_shares<h.shares||!Number.isSafeInteger(s.held_sessions)||!pos(limitPrice)||!pos(f?.prior_high)||!pos(f?.reference)||!pos(h.mark)||!Number.isFinite(f?.rs5)||!Number.isFinite(buyFee)||buyFee<0)throw Error('restore prior-day evidence incomplete');
 if(h.pending_shares)return null;
 const room=s.target_shares-h.shares;
 if(room<=0)return null;
 const warn=f.rs5<=-.03&&f.prior_net_mark<=-.07;
 let mode=null,trigger=0,shares=0;
 if(s.stage&&!s.restored&&s.reduced>0&&Number.isSafeInteger(s.reduced_session)&&s.held_sessions>=s.reduced_session&&f.rs5>0&&!warn){
  mode='restore';trigger=f.prior_high;shares=Math.min(room,s.reduced);
  if(s.tail_only){
   const a=s.cycle;if(!Array.isArray(a)||a.length!==5||!a.every(Number.isFinite)||a[0]!==h.shares||a[2]<=0)throw Error('restore cycle evidence');
   const realized=a[3]-a[4]-a[1];
   shares=Math.min(shares,Math.floor(Math.max(0,(.14*a[2]-realized)/.09-a[1])/(limitPrice*(1+buyFee))));
  }
 }
 if(s.gap_reduced>0&&Number.isSafeInteger(s.gap_reduced_session)&&s.held_sessions>=s.gap_reduced_session&&(!s.block||(s.restored>0&&!warn))){
  if(mode)throw Error('multiple restore branches require explicit allocation');
  if(!pos(s.gap_sale_price))throw Error('gap sale evidence');
  if(s.gap_early&&h.mark<s.gap_sale_price)return null;
  mode='gap_restore';trigger=s.gap_early?Math.max(f.reference,s.gap_sale_price):f.reference;shares=Math.min(room,s.gap_reduced);
 }
 if(!mode||limitPrice<trigger||!Number.isSafeInteger(shares)||shares<=0)return null;
 return {code:h.code,kind:'RESTORATION',method:'BUY_STOP_LIMIT',trigger_price:trigger,limit_price:limitPrice,max_budget:shares*limitPrice*(1+buyFee),max_shares:shares,restore_mode:mode};
}
