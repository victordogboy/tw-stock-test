def tick(p):return .01 if p<10 else .05 if p<50 else .1 if p<100 else .5 if p<500 else 1 if p<1000 else 5

def price_at(pts,t):
 k=min(2,int(t));return pts[k]+(t-k)*(pts[k+1]-pts[k])
def cross(pts,lev,buy,t=0.):
 if not np.isfinite(lev):return None
 p=price_at(pts,t)
 if (p>=lev-1e-6 if buy else p<=lev+1e-6):return t,p
 for k in range(int(t)+1,4):
  end=pts[k]
  if (end>=lev-1e-6 if buy else end<=lev+1e-6):
   if abs(end-p)<1e-12:return float(k),end
   return t+(k-t)*(lev-p)/(end-p),lev
  p=end;t=float(k)
 return None

def run_recent(route,hard,weak,net5,capcash,policy,early=0.,fraction=0.,gate="all",mode="original",n=3,arm=.05,lock=.0,entrymode="none",discount=0.,scope="all", mark_threshold=.05,signal='rs5',signal_threshold=.03, reentry=0,repair="none",rescale=False,shock=None,targetfix=False,shock_filter=None,add_repair="none",unlock=0,cycle_budget=0.,budget_scope="restored", tail=None, rearm=False, tail_filter="all", tail_recover=False, forecast=None, gap_fraction=.5, temporary=None, local_guard=None, early_guard=None, early_restore="ref", early_fraction=.5, restore_room=0., restore_scope="tail", early_room=0., group_guard=None, group_restore=None, allocation=None, rotation=None):
 reference_nav=reference_nav_seed if rescale else None
 restored=defaultdict(int); reduced=defaultdict(float); reduced_day={}
 prevmark={}; lifecycle={}; warning=set(); cursor=0; retry=defaultdict(int); stopped_qty=defaultdict(float); stop_day={}; groupid=defaultdict(int); tx_group=[]; birth={}; entry_type={}; entry_gap={}; entry_audit=[]; watermark={}; protection={}; tx=[]; stage=defaultdict(bool);pending_cost=defaultdict(float);sales=[];qt=defaultdict(float);q0=defaultdict(float);q=defaultdict(float);basis=defaultdict(float);pending=defaultdict(float);block=defaultdict(bool);cash=inner_seed;rec=[(anchor,inner_seed,inner_seed,0.,0.,inner_seed,0)];ev=[];orders_a=[];counts=defaultdict(int)
 amplified=set(); rotated=set(); group_origin=defaultdict(bool);riskstate={};riskcursor=0;gap_done=defaultdict(bool);gap_day={};gap_reduced=defaultdict(float);gap_sell_day={};gap_sell_price={};tail_done=defaultdict(bool);second_done=defaultdict(bool);tail_only=defaultdict(bool);tail_date={};tail_price={};gap_early=defaultdict(bool);guard_hit=defaultdict(str)
 def update_risk():
  nonlocal riskcursor
  for d,c,action,qty,pr,amount in tx[riskcursor:]:
   st=riskstate.setdefault(c,[0.,0.,0.,0.,0.]) # quantity, inventory cost, peak, cumulative buys, cumulative sells
   if action=='BUY':
    st[0]+=qty;st[1]+=amount;st[2]=max(st[2],st[1]);st[3]+=amount
   else:
    if st[0]>1e-12:st[1]*=max(0.,1-qty/st[0])
    st[0]-=qty;st[4]+=amount
   if st[0]<=1e-12:riskstate.pop(c,None)
  riskcursor=len(tx)
 for day in shadow.index:
  i=ix[day];enforce=day>=start; size_ratio=(rec[-1][1]/reference_nav.iloc[len(rec)-1] if rescale and rec and enforce else 1.);pts_cache={};heap=[];gen=defaultdict(int);serial=0;newbuy=set();daycashmin=cash
  warning=set()
  if enforce and i>0:
   for c,mk in prevmark.items():
    j=cols[c];sig=(rs5[i-1,j]<=-signal_threshold if signal=='rs5' else rr3[i-1,j]<=-signal_threshold if signal=='ret3' else P[i-1,j]<EMA[i-1,j] if signal=='ema' else True)
    if mk<=-mark_threshold and sig:warning.add(c)
  group_active=False;group_codes=set()
  if enforce and group_guard is not None and i>0:
   br,op,drop,gfrac,lossonly=group_guard
   candidates=[(c,(qty+pending[c])*P[i-1,cols[c]],O[i,cols[c]]/refmatrix[i,cols[c]]-1) for c,qty in q.items() if qty+pending[c]>1e-12 and np.isfinite(P[i-1,cols[c]]) and np.isfinite(O[i,cols[c]]) and refmatrix[i,cols[c]]>0]
   total=sum(z[1] for z in candidates)
   if len(candidates)>=3 and total>0:
    group_active=sum(z[1] for z in candidates if z[2]<=-op)/total>=br
    if group_active:
     counts['group_signal_days']+=1;group_codes={c for c,_,g in candidates if g<=-op and (not lossonly or prevmark.get(c,0)<0)}
  def pts(c):
   if c not in pts_cache:
    j=cols[c];pts_cache[c]=MinutePath(day,c,route) if (day,c) in minute_bars else [O[i,j],H[i,j],L[i,j],C[i,j]] if route=='OHLC' else [O[i,j],L[i,j],H[i,j],C[i,j]]
   return pts_cache[c]
  def good(c,p,buy):
   u,d=limitsd.get((day,c),(np.nan,np.nan));bound=u if buy else d
   return np.isfinite(p) and p>0 and np.isfinite(bound) and (bound==0 or (p<bound-1e-5 if buy else p>bound+1e-5))
  def add(t,prio,kind,c,p,ob=None,ver=0,level=None):
   nonlocal serial
   serial+=1;heappush(heap,(t,prio,serial,kind,c,p,ob,ver,level))
  def schedule_unlock(c,t):
   if not unlock or not enforce or pending[c]<=1e-12 or t>=3:return
   j=cols[c];pp=pts(c);u,d=limitsd.get((day,c),(np.nan,np.nan))
   if not (E[i,j] and np.isfinite(pp).all() and min(pp)>0 and np.isfinite(d) and d>0):return
   lev=d
   for k in range(unlock):lev=round(lev+tick(lev+1e-6),6)
   hit=cross(pp,lev,True,t)
   if hit and good(c,hit[1],False):add(hit[0],0,'unlock',c,hit[1],level=lev)
  def schedule(c,t):
   gen[c]+=1
   if not enforce or not hard or q[c]<=1e-12 or basis[c]<=0:return
   j=cols[c];pp=pts(c)
   if not (E[i,j] and np.isfinite(pp).all() and min(pp)>0):return
   # Tightening signal only prior close. New-only entry has hard stop on first day.
   v=weak if weak and c not in newbuy and i>0 and P[i-1,j]<EMA[i-1,j] else hard
   if mode=='selective':
    typ=entry_type.get(c,''); gap=entry_gap.get(c,0.)
    if ((gate=='gap' and typ=='STOP_GAP_OPEN') or (gate=='touch' and typ=='STOP_TOUCHED') or (gate=='gap1' and typ=='STOP_GAP_OPEN' and gap>=.01) or (gate=='gap2' and typ=='STOP_GAP_OPEN' and gap>=.02) or (gate=='gap4' and typ=='STOP_GAP_OPEN' and gap>=.04)):
     v=min(v,early)
   if mode=='age' and i-birth.get(c,i)<n: v=min(v,early)
   if mode=='failure' and i-birth.get(c,i)<n and (i==birth.get(c,i) or (watermark.get(c,0)<basis[c]*(1+arm) and P[i-1,j]<EMA[i-1,j])):v=min(v,early)
   if mode=='weak_latch' and i>birth.get(c,i) and P[i-1,j]<EMA[i-1,j]:v=min(v,early)
   if mode=='warn_stop' and c in warning and not stage[c]:v=min(v,early)
   if mode=='warn_partial' and c in warning and (not stage[c] or (rearm and restored[c]>0 and not second_done[c])):v=min(v,early)
   if mode=='partial' and early and not stage[c] and (gate=='all' or (i>0 and P[i-1,j]<EMA[i-1,j])):
    v=early
   raw=basis[c]*(1-v)/(SELL if net5 else 1.)
   is_shock=False;ispartial=mode in ('partial','warn_partial') and early and (not stage[c] or (rearm and restored[c]>0 and not second_done[c])) and v==early
   if shock is not None and not stage[c] and i>0:
    loss,drop,frac=shock
    prev=C[i-1,j]
    loc=(C[i-1,j]-L[i-1,j])/(H[i-1,j]-L[i-1,j]) if H[i-1,j]>L[i-1,j] else np.nan
    # prior close location, or first buy day (known at execution)
    pass_filter=shock_filter is None or c in newbuy or (np.isfinite(loc) and loc<=shock_filter)
    if np.isfinite(prev) and prev>0 and pass_filter:
     shock_raw=min(basis[c]*(1-loss)/SELL,prev*(1-drop))
     if shock_raw>raw:
      raw=shock_raw;ispartial=True;is_shock=True

   if mode in ('ratchet','weak_latch','age_ratchet'):
    if mode=='age_ratchet' and i-birth.get(c,i)<n:raw=max(raw,basis[c]*(1-early)/SELL)
    if watermark.get(c,0)>=basis[c]*(1+arm):raw=max(raw,basis[c]*(1+lock)/SELL)
    raw=max(raw,protection.get(c,0));protection[c]=raw
   if cycle_budget and (budget_scope=='all' or restored[c]>0 or (budget_scope=='amplified' and c in amplified)) and pending[c]<=1e-12:
    update_risk(); st=riskstate.get(c)
    if st and st[0]>1e-12:
     blevel=(st[3]-st[4]-cycle_budget*st[2])/(st[0]*SELL)
     if blevel>raw:
      raw=blevel;ispartial=False;is_shock=False
   is_tail=False
   prevret=C[i-1,j]/C[i-2,j]-1 if i>=2 and C[i-2,j]>0 else np.nan
   eligible=(tail_filter=='all' or (tail_filter=='prior3' and prevret<=-.03) or (tail_filter=='prior5' and prevret<=-.05) or (tail_filter=='prior4' and prevret<=-.04) or (tail_filter=='prior6' and prevret<=-.06) or (tail_filter=='prior3_or_entry8' and (prevret<=-.03 or (c in newbuy and prevret>=.08))) or (tail_filter=='prior3_or_loss5' and (prevret<=-.03 or prevmark.get(c,0)<=-.05)))
   if tail is not None and not tail_done[c] and eligible and gap_day.get(c,-1)!=i:
    loss,buf,part=tail;u,d=limitsd.get((day,c),(np.nan,np.nan))
    if np.isfinite(d) and d>0:
     tail_raw=min(basis[c]*(1-loss)/SELL,d*(1+buf))
     if tail_raw>raw:
      raw=tail_raw;is_tail=True;ispartial=False;is_shock=False
   is_gap=False
   if forecast is not None and not gap_done[c] and c not in newbuy and c in prevmark and forecast[i,j] and (temporary is None or (not block[c] and not stage[c] and pending[c]<=1e-12)) and i>0 and gap_day.get(c,-1)!=i:
    # Features at open; order only on 5% decline from official reference AND 7% net position loss.
    ref0=refmatrix[i,j]
    if np.isfinite(ref0) and ref0>0:
     gap_raw=min(ref0*.95,basis[c]*.93/SELL)
     if gap_raw>raw:
      raw=gap_raw;is_gap=True;is_tail=False;ispartial=False;is_shock=False
   # Targeted guards, all known at crossing. No use of current day H/L/C in eligibility.
   if local_guard is not None and not gap_done[c] and not block[c] and not stage[c] and pending[c]<=1e-12 and i>1 and gap_day.get(c,-1)!=i:
    # For restored positions, an existing core block is expected; handled below separately.
    pass
   if local_guard is not None and not gap_done[c] and pending[c]<=1e-12 and i>1 and gap_day.get(c,-1)!=i:
    kind0,loss0,drop0=local_guard
    entry_ok=(c in newbuy and C[i-2,j]>0 and C[i-1,j]/C[i-2,j]-1>=.07 and not block[c] and not stage[c])
    pre_ok=(c not in newbuy and c in prevmark and prevmark[c]<=-.04 and rr3[i-1,j]<=-.02 and not block[c] and not stage[c])
    # Restoration risk uses prior RS and known weekend / scheduled multi-day break proxy.
    restored_ok=(restored[c]>0 and c not in newbuy and rs5[i-1,j]<=-.03 and c in prevmark and prevmark[c]<=-.04)
    holiday_ok=restored_ok and i+1<len(index) and (pd.Timestamp(index[i+1])-pd.Timestamp(day)).days>=3
    cond=(entry_ok if kind0=='entry' else pre_ok if kind0=='pre' else restored_ok if kind0=='restored' else holiday_ok if kind0=='holiday' else entry_ok or pre_ok or holiday_ok)
    rp=refmatrix[i,j]
    if cond and np.isfinite(rp) and rp>0:
     gp=min(rp*(1-drop0),basis[c]*(1-loss0)/SELL)
     if gp>raw:
      raw=gp;is_gap=True;is_tail=False;ispartial=False;is_shock=False
   # Entry and early-loss guard: only previous data and observed crossing.
   guard_hit[c]='other'
   if early_guard is not None and not gap_done[c] and not block[c] and not stage[c] and pending[c]<=1e-12 and i>1 and gap_day.get(c,-1)!=i:
    kind1,loss1,drop1,age1,clv1=early_guard[:5]
    priorloc=(C[i-1,j]-L[i-1,j])/(H[i-1,j]-L[i-1,j]) if H[i-1,j]>L[i-1,j] else 1.
    priorret=C[i-1,j]/C[i-2,j]-1 if C[i-2,j]>0 else np.nan
    eok=c in newbuy and priorret>=.07
    pok=c not in newbuy and c in prevmark and prevmark[c]<=-.04 and rr3[i-1,j]<=-.02 and i-birth.get(c,i)<=age1 and priorloc<=clv1
    if len(early_guard)>5:
     opening,decay=early_guard[5:7]
     preopening=early_guard[7] if len(early_guard)>7 else opening
     opengap=O[i,j]/refmatrix[i,j]-1 if refmatrix[i,j]>0 else np.nan
     eok=eok and opengap<=-opening
     pok=(c not in newbuy and c in prevmark and prevmark[c]<=-.04 and i-birth.get(c,i)<=age1 and opengap<=-preopening and rs5[i-1,j]-rs5[i-2,j]<=-decay)
    cond1=(eok if kind1=='entry' else pok if kind1=='pre' else eok or pok)
    rp=refmatrix[i,j]
    if cond1 and np.isfinite(rp) and rp>0:
     gp=min(rp*(1-drop1),basis[c]*(1-loss1)/SELL)
     if gp>raw:
      raw=gp;is_gap=True;is_tail=False;ispartial=False;is_shock=False;guard_hit[c]='early'
   if group_active and c in group_codes and c not in newbuy and not gap_done[c] and not block[c] and not stage[c] and pending[c]<=1e-12 and gap_day.get(c,-1)!=i:
    gp=O[i,j]*(1-group_guard[2])
    if gp>raw:
     raw=gp;is_gap=True;is_tail=False;ispartial=False;is_shock=False;guard_hit[c]='group'
   lev=(math.ceil(raw/tick(raw)-1e-9) if net5 else math.floor(raw/tick(raw)+1e-9))*tick(raw)
   if lev<=0:return
   hit=cross(pp,lev,False,t)
   if hit:add(hit[0],1,'gap' if is_gap else 'tail' if is_tail else (('shock' if is_shock else 'partial') if ispartial else 'extra'),c,hit[1],ver=gen[c],level=lev)
  # Deferred sell requests use next tradable opening, same as official archive correction.
  for c in list(pending):
   a=pending[c];p=pts(c)[0]
   if a>1e-12 and good(c,p,False):
    cash+=a*p*SELL;tx.append((day,c,'SELL',a,p,a*p*SELL));sales.append((day,c,'deferred',a,p,pending_cost[c]/a));pending_cost[c]=0.;pending[c]=0.;counts['deferred_fills']+=int(enforce);ev.append((day,c,'deferred_fill',0,p,a,np.nan,np.nan,False))
   elif a>1e-12:schedule_unlock(c,0.)
  for x in od.get(day,[]):
   c=x.code;buy=x.action=='BUY';pp=pts(c)
   hit=(0.,float(pp[0])) if x.type=='MARKET_OPEN' else cross(pp,x.level,buy)
   if not enforce:hit=(0.,x.price)
   if enforce and buy and hit is not None:
    t0,p0=hit
    counts['buy_intents']+=1
    if entrymode!='none' and (scope=='all' or q0[c]<=1e-12):
     counts['modified_buy_intents']+=1
     if entrymode=='pullback':
      raw=p0*(1-discount); lev=math.floor(raw/tick(raw)+1e-9)*tick(raw)
      hit=cross(pp,lev,False,t0)
     elif entrymode=='cap':
      raw=C[i-1,cols[c]]*(1+discount); lev=math.floor(raw/tick(raw)+1e-9)*tick(raw) if np.isfinite(raw) and raw>0 else np.nan
      hit=cross(pp,lev,False,t0) if np.isfinite(lev) else None
     elif entrymode=='skip_chase':
      raw=C[i-1,cols[c]]*(1+discount); lev=math.floor(raw/tick(raw)+1e-9)*tick(raw) if np.isfinite(raw) and raw>0 else np.nan
      hit=(t0,p0) if np.isfinite(lev) and p0<=lev+1e-6 else None
     else: raise ValueError(entrymode)
     counts['entry_missed']+=int(hit is None)
     entry_audit.append((day,c,x.type,t0,p0,lev,hit[0] if hit else np.nan,hit[1] if hit else np.nan,x.shares))
   if hit is None:add(4.,0 if not buy else 2,'orig',c,np.nan,x)
   else:
    t,p=hit
    if abs(p-x.price)<1e-5:p=x.price
    add(t,0 if not buy else 2,'orig',c,p,x)
  for c in list(q):
   schedule(c,0.)
   if mode=='warn_open' and c in warning and not stage[c] and q[c]>1e-12:
    add(0.,1,'partial' if fraction<1 else 'extra',c,pts(c)[0],ver=gen[c],level=np.nan)
   if repair.startswith('restore') and stage[c] and q[c]>1e-12 and pending[c]<=1e-12 and reduced[c]>1e-12 and restored[c]==0 and i>reduced_day.get(c,i) and c not in warning and i>0:
    j=cols[c]; lev=H[i-1,j]; pp=pts(c)
    # Restore only on recovery: prior close has positive 5-day relative strength (or above EMA20), today's upward break of prior high.
    confirm=(rs5[i-1,j]>0 if repair=='restore_rs' else P[i-1,j]>EMA[i-1,j] if repair=='restore_ema' else rs5[i-1,j]>0 and P[i-1,j]>EMA[i-1,j])
    if confirm and np.isfinite(lev) and lev>0 and E[i,j] and np.isfinite(pp).all() and min(pp)>0:
     hit=cross(pp,lev,True)
     if hit:add(hit[0],3,'restore',c,hit[1],level=lev)
   if temporary is not None and gap_reduced[c]>1e-12 and q[c]>1e-12 and (not block[c] or (local_guard is not None and restored[c]>0 and c not in warning)) and pending[c]<=1e-12 and i>gap_sell_day.get(c,i):
    pp=pts(c);j=cols[c];ref0=refmatrix[i,j]
    # temporary overlay returns capital only when original core is still valid; original sales execute first.
    if np.isfinite(pp).all() and min(pp)>0 and np.isfinite(ref0) and ref0>0:
     if temporary=='open':hit=(0.,pp[0]) if pp[0]/ref0-1>-.03 else cross(pp,ref0,True)
     elif temporary=='sale_price':hit=cross(pp,gap_sell_price[c],True)
     else:hit=cross(pp,ref0,True)
     if gap_early[c] and early_restore!='ref':
      confirm=(P[i-1,j]>=gap_sell_price[c] and rs5[i-1,j]>0) if early_restore=='confirm' else P[i-1,j]>=gap_sell_price[c] if early_restore=='close' else False
      if confirm:hit=cross(pp,max(ref0,gap_sell_price[c]),True)
      else:hit=None
     if group_restore is not None and group_origin[c]:
      if group_active or c in warning or not E[i,j]:hit=None
      elif group_restore=='open':hit=(0.,pp[0]) if pp[0]>=ref0*.99 else cross(pp,ref0,True)
      elif group_restore=='ref':hit=cross(pp,ref0,True)
      elif group_restore=='sale':hit=cross(pp,gap_sell_price[c],True)
     if hit:add(hit[0],3,'gap_restore',c,hit[1])
   if reentry and q[c]<=1e-12 and pending[c]<=1e-12 and q0[c]>1e-12 and block[c] and retry[c]<reentry and c in stop_day and i>stop_day[c] and i>0:
    # Previous day's high known pre-open. Only re-enter on upward crossing; no same-day retry.
    lev=H[i-1,cols[c]];pp=pts(c)
    if np.isfinite(lev) and lev>0 and E[i,cols[c]] and np.isfinite(pp).all() and min(pp)>0:
     hit=cross(pp,lev,True)
     if hit:add(hit[0],3,'reentry',c,hit[1],level=lev)
  # Weak holding reduction, prior-close signals only; keep original lifecycle and no synthetic refill.
  if rotation is not None and enforce and i>=2:
   rs_limit, speed_limit, mark_limit, portion=rotation
   for c in list(q):
    j=cols[c]
    if q[c]>1e-12 and c not in rotated and pending[c]<=1e-12 and not block[c] and not stage[c] and prevmark.get(c,0)<=mark_limit and rs5[i-1,j]<=rs_limit and rs5[i-1,j]-rs5[i-2,j]<=speed_limit and good(c,pts(c)[0],False):
     add(0.,1,'rotation',c,pts(c)[0])
  while heap:
   t,prio,_,kind,c,p,x,ver,level=heappop(heap)
   if kind=='rotation':
    if q[c]<=1e-12 or c in rotated or not good(c,p,False):continue
    a=q[c]*rotation[3];b=basis[c];cash+=a*p*SELL;q[c]-=a;qt[c]=max(q[c],qt[c]-a);rotated.add(c)
    tx.append((day,c,'SELL',a,p,a*p*SELL));sales.append((day,c,'rotation',a,p,b));ev.append((day,c,'rotation',t,p,a,b,np.nan,False));counts['rotation_fills']+=1
    if q[c]<=1e-12:q[c]=basis[c]=0.;block[c]=True
    schedule(c,t);continue
   if kind=='unlock':
    a=pending[c]
    if a>1e-12 and good(c,p,False):
     b=pending_cost[c]/a;cash+=a*p*SELL;tx.append((day,c,'SELL',a,p,a*p*SELL));sales.append((day,c,'deferred_unlock',a,p,b));pending_cost[c]=0.;pending[c]=0.;counts['deferred_fills']+=1;counts['unlock_fills']+=1;ev.append((day,c,'deferred_unlock',t,p,a,b,level,False));daycashmin=min(daycashmin,cash)
    continue
   if kind=='gap_restore':
    if q[c]<=1e-12 or (block[c] and not (local_guard is not None and restored[c]>0 and c not in warning)) or pending[c]>1e-12 or not good(c,p,True):continue
    a=min(gap_reduced[c],max(0.,qt[c]-q[c]),max(0.,cash)/(p*BUY))
    if early_room and gap_early[c]:
     update_risk();st=riskstate.get(c)
     if st and st[0]>1e-12:
      realized=st[3]-st[4]-st[1]
      a=min(a,max(0.,((cycle_budget*st[2]-realized)/early_room-st[1])/(p*BUY)))
    if a<=1e-12:continue
    basis[c]=(q[c]*basis[c]+a*p*BUY)/(q[c]+a);q[c]+=a;cash-=a*p*BUY;tx.append((day,c,'BUY',a,p,a*p*BUY));gap_reduced[c]=max(0.,gap_reduced[c]-a);counts['gap_restore_fills']+=1;ev.append((day,c,'gap_restore',t,p,a,basis[c],np.nan,False));schedule(c,t);daycashmin=min(daycashmin,cash);continue
   if kind=='gap' and temporary is not None:
    if ver!=gen[c] or q[c]<=1e-12 or ((block[c] or stage[c]) and not (local_guard is not None and restored[c]>0)):continue
    if not good(c,p,False):continue # do not pretend a temporary risk trade executed at locked limit
    gap_early[c]=guard_hit[c] in ("early","group");isgroup=guard_hit[c]=="group";group_origin[c]=isgroup;counts["group_fills"]+=int(isgroup);a=q[c]*(group_guard[3] if isgroup else early_fraction if gap_early[c] else gap_fraction);b=basis[c];cash+=a*p*SELL;tx.append((day,c,'SELL',a,p,a*p*SELL));q[c]-=a;gap_done[c]=True;gap_day[c]=i if not isgroup else gap_day.get(c,-1);gap_reduced[c]+=a;gap_sell_day[c]=i;gap_sell_price[c]=p;counts['gap_triggers']+=1;sales.append((day,c,kind,a,p,b));ev.append((day,c,'gap_stop',t,p,a,b,level,False));schedule(c,t);daycashmin=min(daycashmin,cash);continue
   if kind=='restore':
    if q[c]<=1e-12 or (qt[c] if targetfix else q0[c])<=q[c]+1e-12 or pending[c]>1e-12 or restored[c] or not good(c,p,True):continue
    a=min(reduced[c],(qt[c] if targetfix else q0[c])-q[c],max(0.,cash)/(p*BUY))
    if restore_room and (restore_scope=='all' or tail_only[c]):
     update_risk();st=riskstate.get(c)
     if st and st[0]>1e-12:
      realized=st[3]-st[4]-st[1]
      # Budget based on already observed peak cost, not hypothetical new peak.
      cap=max(0.,((cycle_budget*st[2]-realized)/restore_room-st[1])/(p*BUY))
      if cap<a-1e-12:counts['restore_budget_clips']+=1
      a=min(a,cap)
    if a<=1e-12:continue
    old=q[c];basis[c]=(old*basis[c]+a*p*BUY)/(old+a);q[c]+=a;cash-=a*p*BUY;tx.append((day,c,'BUY',a,p,a*p*BUY));restored[c]=1;counts['restore_fills']+=1;reduced[c]=0.;ev.append((day,c,'restore',t,p,a,basis[c],level,False));schedule(c,t);daycashmin=min(daycashmin,cash);continue
   if kind=='reentry':
    if q[c]>1e-12 or q0[c]<=1e-12 or pending[c]>1e-12 or not block[c] or retry[c]>=reentry or not good(c,p,True):continue
    a=min(stopped_qty[c],q0[c],max(0.,cash)/(p*BUY))
    if a<=1e-12:continue
    q[c]=a;basis[c]=p*BUY;cash-=a*p*BUY;tx.append((day,c,'BUY',a,p,a*p*BUY));counts['retry_fills']+=1;retry[c]+=1;birth[c]=i;newbuy.add(c);stage[c]=False;watermark[c]=p;protection[c]=0.;schedule(c,t);daycashmin=min(daycashmin,cash);continue
   if kind in ('extra','partial','shock','tail','gap'):
    if ver!=gen[c] or q[c]<=1e-12:continue
    a=q[c]*(gap_fraction if kind=='gap' else tail[2] if kind=='tail' else shock[2] if kind=='shock' else fraction if kind=='partial' else 1.);
    if kind=='gap':gap_done[c]=True;gap_day[c]=i;counts['gap_triggers']+=1
    if kind=='tail':
     gap_day[c]=i
     tail_done[c]=True;counts['tail_triggers']+=1
     if not block[c] and a<q[c]-1e-12:tail_only[c]=True;tail_date[c]=i;tail_price[c]=p
    else:tail_only[c]=False
    if kind=='partial' and restored[c]>0:second_done[c]=True;counts['second_partial']+=1
    gap_reduced[c]=0.;group_origin[c]=False;b=basis[c];same=c in newbuy;counts['extra_trigger']+=1;counts['entry_day_trigger']+=int(same);block[c]=True
    if good(c,p,False):
     cash+=a*p*SELL;tx.append((day,c,'SELL',a,p,a*p*SELL));counts['extra_fill']+=1
     if kind in ('partial','shock','tail','gap') and a<q[c]-1e-12:reduced[c]+=a;reduced_day[c]=i
     sales.append((day,c,kind,a,p,b));ev.append((day,c,'gap_stop' if kind=='gap' else 'tail_stop' if kind=='tail' else 'shock_stop' if kind=='shock' else 'partial_stop' if kind=='partial' else 'extra_stop',t,p,a,b,level,same))
    else:
     pending[c]+=a;pending_cost[c]+=a*b;counts['extra_blocked']+=1;ev.append((day,c,'extra_stop_blocked',t,p,a,b,level,same));schedule_unlock(c,t)
    q[c]=max(0.,q[c]-a);stage[c]=True
    if q[c]<=1e-12:stopped_qty[c]=a;stop_day[c]=i
    if q[c]<=1e-12:q[c]=basis[c]=0.
    schedule(c,t)
    continue
   a=x.shares;buy=x.action=='BUY';allowed=(not enforce) or good(c,p,buy);actual=0.;reason='filled'
   if buy:
    if q0[c]<=1e-12:stage[c]=False
    q0[c]+=a;qt[c]+=a*max(0.,size_ratio)
    if not allowed:reason='limit_or_no_touch';counts['original_blocked_buy']+=int(enforce)
    elif enforce and policy=='flat' and block[c] and not ((repair=='allow_add' and q[c]>1e-12) or (tail_recover and tail_only[c] and q[c]>1e-12 and pending[c]<=1e-12 and c not in warning and i>tail_date.get(c,i) and P[i-1,cols[c]]>=tail_price.get(c,np.inf) and p>=tail_price.get(c,np.inf)) or (add_repair=='after_restore' and restored[c]>0 and q[c]>1e-12 and pending[c]<=1e-12 and c not in warning) or (add_repair=='confirmed' and q[c]>1e-12 and pending[c]<=1e-12 and c not in warning and i>0 and rs5[i-1,cols[c]]>0 and p>=H[i-1,cols[c]]-1e-6)):reason='post_stop_no_refill';counts['refill_blocked']+=1
    else:
     actual=a*max(0.,size_ratio)
     if enforce and allocation is not None and i>=2:
      typ,threshold,lo,hi=allocation
      j=cols[c];rv=rs5[i-1,j];speed=rv-rs5[i-2,j];mark=prevmark.get(c,0.)
      cond=rv if typ=='rs' else speed if typ=='speed' else mark if typ=='mark' else rv if q[c]>1e-12 else np.nan
      if np.isfinite(cond):
       mult=hi if cond>=threshold else lo
       
       if mult>1 and actual>1e-12:amplified.add(c)
       actual*=mult;qt[c]+=a*max(0.,size_ratio)*(mult-1);counts['allocation_changed']+=int(mult!=1)
     if enforce and capcash:
      wanted=actual;actual=min(wanted,max(0.,cash)/(p*BUY));counts['cash_clipped_buys']+=int(actual<wanted-1e-10)
      if actual<wanted-1e-10:reason='cash_clipped'
     if actual>1e-12:
      old=q[c];basis[c]=(old*basis[c]+actual*p*BUY)/(old+actual);q[c]+=actual;cash-=actual*p*BUY
      tx.append((day,c,'BUY',actual,p,actual*p*BUY));counts['buy_fills']+=int(enforce)
      if old<=1e-12:
       newbuy.add(c);birth[c]=i;watermark[c]=p;protection[c]=0.;entry_type[c]=x.type;entry_gap[c]=p/x.level-1 if np.isfinite(x.level) and x.level>0 else 0.
   else:
    gap_reduced[c]*=max(0.,1-a/max(q0[c],1e-15));actual=min(q[c],q[c]*min(1.,a/max(q0[c],1e-15)));qt[c]*=max(0.,1-a/max(q0[c],1e-15));q0[c]=max(0.,q0[c]-a);q[c]=max(0.,q[c]-actual)
    if actual>1e-12:
     if allowed:cash+=actual*p*SELL;tx.append((day,c,'SELL',actual,p,actual*p*SELL));sales.append((day,c,'original',actual,p,basis[c]))
     else:pending[c]+=actual;pending_cost[c]+=actual*basis[c];counts['original_blocked_sell']+=int(enforce);reason='sell_deferred';ev.append((day,c,reason,t,p,actual,basis[c],x.level,False));schedule_unlock(c,min(t,3.))
    else:reason='already_closed'
    if q[c]<=1e-12:q[c]=basis[c]=0.
    if q0[c]<=1e-12:amplified.discard(c);rotated.discard(c);group_origin[c]=False;gap_reduced[c]=0.;gap_done[c]=False;gap_early[c]=False;gap_day.pop(c,None);tail_only[c]=False;tail_done[c]=False;second_done[c]=False;q0[c]=0.;qt[c]=0.;block[c]=False;stage[c]=False;retry[c]=0;stopped_qty[c]=0.;stop_day.pop(c,None);restored[c]=0;reduced[c]=0.;reduced_day.pop(c,None)
   daycashmin=min(daycashmin,cash)
   if enforce:orders_a.append((day,c,x.action,x.type,t,p,a,actual,reason))
   schedule(c,min(t,3.))
  # Reconstruct current actual position-cycle mark from transactions; available next day.
  for d,c,action,qty,pr,amount in tx[cursor:]:
   st=lifecycle.setdefault(c,[0.,0.,0.])
   if action=='BUY':st[0]+=qty;st[1]+=amount
   else:st[0]-=qty;st[2]+=amount
   if st[0]<=1e-12:del lifecycle[c]
  cursor=len(tx);prevmark={c:(st[2]+st[0]*P[i,cols[c]]*SELL)/st[1]-1 for c,st in lifecycle.items() if st[1]>0}
  for c in q:
   if q[c]>1e-12:watermark[c]=max(watermark.get(c,0),P[i,cols[c]])
  # Non-core/reversal cash flows posted at close, not available for earlier core buys.
  cash+=float(residual.loc[day]);daycashmin=min(daycashmin,cash)
  v=sum(a*P[i,cols[c]] for c,a in q.items() if a>1e-12)+sum(a*P[i,cols[c]] for c,a in pending.items() if a>1e-12)
  assert np.isfinite(v)
  rec.append((day,cash+v+shadow.side_value.loc[day],cash,v,shadow.side_value.loc[day],daycashmin,sum(a>1e-12 for a in q.values())+sum(a>1e-12 and q[c]<=1e-12 for c,a in pending.items())))

 update_risk()
 # Diagnostic state only. The order path and accounting above are unchanged.
 active={c for c in q if q[c]>1e-12 or pending[c]>1e-12}
 state={c:dict(quantity=float(q[c]),basis=float(basis[c]),pending=float(pending[c]),stage=bool(stage[c]),restored=int(restored[c]),block=bool(block[c]),gap_done=bool(gap_done[c]),tail_done=bool(tail_done[c]),tail_only=bool(tail_only[c]),birth_index=int(birth.get(c,-1)),amplified=c in amplified,group_origin=bool(group_origin[c]),gap_reduced=float(gap_reduced[c]),reduced=float(reduced[c]),cycle_risk=[float(x) for x in riskstate.get(c,[])]) for c in active}
 return rec,tx,ev,orders_a,q,basis,pending,stage,restored,prevmark,gap_done,amplified,state

from bisect import bisect_right
class MinutePath(list):
 def __init__(self,day,c,route):
  a=minute_bars[(day,c)]; self.times=[]; self.opens=[]; values=[]
  for k,row in enumerate(a.itertuples()):
   h,m,*_=map(int,row.minute.split(':')); t=(h*60+m-540)/270*3
   if h*60+m==810:
    assert abs(row.open-row.close)<1e-5 and abs(row.high-row.low)<1e-5
    self.times.append(3.);self.opens.append(True);values.append(float(row.close));continue
   for j,x in enumerate([row.open,row.high,row.low,row.close] if route=='OHLC' else [row.open,row.low,row.high,row.close]):
    self.times.append(t+j*(3/270)/4);self.opens.append(j==0);values.append(float(x))
  super().__init__(values)
  assert self.times[0]==0 and self.times[-1]==3 and all(b>a for a,b in zip(self.times,self.times[1:]))
old_cross=cross;old_price_at=price_at
def price_at(pts,t):
 if not isinstance(pts,MinutePath):return old_price_at(pts,t)
 j=max(0,bisect_right(pts.times,t)-1)
 if j==len(pts)-1 or pts.opens[j+1]:return pts[j]
 a,b=pts.times[j:j+2];return pts[j]+(pts[j+1]-pts[j])*(t-a)/(b-a)
def cross(pts,lev,buy,t=0.):
 if not isinstance(pts,MinutePath):return old_cross(pts,lev,buy,t)
 if not np.isfinite(lev):return None
 passed=lambda p:p>=lev-1e-6 if buy else p<=lev+1e-6
 p=price_at(pts,t)
 if passed(p):return t,p
 for k in range(bisect_right(pts.times,t),len(pts)):
  end=pts[k];tt=pts.times[k]
  if passed(end):
   if pts.opens[k] or abs(end-p)<1e-12:return tt,end
   return t+(tt-t)*(lev-p)/(end-p),lev
  t=tt;p=end
 return None
def down(x):return math.floor(x/tick(x)+1e-9)*tick(x)
def up(x):return math.ceil(x/tick(x)-1e-9)*tick(x)

def run_recent_outer(route,signal,ranking,entry,cap,hold,park,stop=.10,reserve=.05,limits=None,floors=None):
 cash=outer_seed.cash;risk=outer_seed.risk;pos={};prev=outer_seed.nav;peak=outer_peak;mdd=outer_mdd;reached=None;pt=outer_seed.target;trades=[];daily=[];orders=[];conflict=shortfall=blocked=missing=0;mincash=1.;event=None;entrycount=0
 def sell(i,j,pr,reason):
  nonlocal cash
  v=pos.pop(j);income=v['q']*pr*SELL;cash+=income;trades.append(dict(signal=v['signal'],entry=D[v['i']],exit=D[i],code=K[j],buy=v['buy'],sell=pr,cost=v['cost'],proceeds=income,net=income/v['cost']-1,reason=reason));orders.append((D[i],K[j],'SELL',pr,v['q'],cash,reason))
 for k,i in enumerate(I):
  on=g[k];before=prev;start_cash=cash;target=float(t0[k] if on else min(t0[k],park));rr=rrs[route][k]
  for j,v in pos.items():
   if np.isfinite(ref[i,j]) and ref[i,j]>0 and C[i-1,j]>0 and abs(ref[i,j]/C[i-1,j]-1)>.002:v['q']*=C[i-1,j]/ref[i,j]
  fail=event is not None and m[i-1]<m[event]*(1-.035)
  for j,v in list(pos.items()):
   if fail or (on and k>0 and core_counts[route][k-1]+len(pos)>8):v['pending']='market_failure' if fail else 'slot_guard'
   if not valid[i,j]:missing+=1;continue
   st=up(v['cost']/v['q']*(1-stop)/SELL)
   if v['pending'] or O[i,j]<=st:
    why=v['pending'] or 'gap_stop'
    if O[i,j]>F[i,j]+1e-7:sell(i,j,O[i,j],why)
    else:v['pending']=why;blocked+=1
  if on and pos:conflict+=1
  new=set()
  if (not on or k==0 or core_counts[route][k-1]<=4) and i-1 in flags[signal] and not pos and (cap.get(i-1,0) if isinstance(cap,dict) else cap)>0:
   event=i-1;level=cap.get(event,0) if isinstance(cap,dict) else cap;budget=max(0,min(level*before,start_cash-.20*before,cash));allocation=budget/4
   for j in rank[event,ranking]:
    if allocation<=1e-12 or not valid[i,j]:continue
    pr=O[i,j] if entry=='open' else max(O[i,j],H[i-1,j]);
    if pr>=U[i,j]-1e-7 or H[i,j]<pr-1e-7:continue
    q=allocation/(pr*BUY);cash-=allocation;pos[j]=dict(q=q,cost=allocation,i=i,buy=pr,signal=D[event],pending='');new.add(j);entrycount+=1;orders.append((D[i],K[j],'BUY',pr,q,cash,entry))
  for j,v in list(pos.items()):
   if not valid[i,j]:continue
   st=up(v['cost']/v['q']*(1-stop)/SELL)
   if not v['pending'] and Lo[i,j]<=st and (j not in new or route=='OHLC' or entry=='open' or O[i,j]>=H[i-1,j]):
    pr=st if j in new else min(O[i,j],st)
    if pr>F[i,j]+1e-7:sell(i,j,pr,'stop');continue
    v['pending']='stop';blocked+=1
   if i-v['i']>=hold-1 and not v['pending']:
    if C[i,j]>F[i,j]+1e-7:sell(i,j,C[i,j],'time');continue
    v['pending']='time';blocked+=1
  value=sum(v['q']*P[i,j] for j,v in pos.items());risk*=1+rr;total=cash+risk+value;target=max(target,float(floors[k])) if floors is not None and on else target;target=min(target,max(0.,1-value/total-reserve)) if pos else target;target=min(target,float(limits[k])) if limits is not None and on else target;delta=target*total-risk;fee=fill=0.
  if target!=pt:reached=None
  if reached!=target and abs(delta)>.075*total:
   rate=on*expo[k]*(.0014275 if delta>=0 else .0044275);wanted=delta/(1+np.sign(delta)*target*rate);lim=max(-.2*total,min(.2*total,wanted));fill=min(lim,cash/(1+rate)) if lim>0 else max(lim,-risk);fee=abs(fill)*rate;cash-=fill+fee;risk+=fill
   shortfall+=lim-fill>1e-9
   if abs(fill-wanted)<1e-11:reached=target
  pt=target;nav=cash+risk+value;peak=max(peak,nav);mdd=min(mdd,nav/peak-1);mincash=min(mincash,cash);prev=nav
  assert cash>=-1e-8 and risk>=-1e-8 and np.isfinite(nav)
  daily.append((D[i],nav,cash,risk,value,len(pos),target,int(on),fill,fee)); recovery_snapshots.append((D[i],{j:v.copy() for j,v in pos.items()}))

 return daily,trades,orders,pos,blocked,missing,shortfall,conflict,recovery_snapshots

KW=dict(early=.08,fraction=.5,mode='warn_partial',mark_threshold=.07,signal='rs5',signal_threshold=.03,repair='restore_rs',rescale=True,targetfix=True,add_repair='after_restore',unlock=3,cycle_budget=.14,budget_scope='restored',tail=(.10,.01,.6),rearm=False,tail_filter='prior5',tail_recover=False,forecast=None,gap_fraction=.75,temporary='ref',local_guard=('restored',.06,.01),early_guard=('both',.08,.04,7,1.,.005,.06,.015),early_restore='close',early_fraction=.5,restore_room=.09,restore_scope='tail',early_room=0.,group_guard=(.5,.015,.01,.25,True),group_restore=None)
KW.update(cycle_budget=.14,budget_scope='amplified')
