"""Original Guard B conditional frozen-order replay, from its flat anchor.
No additional filters. Future original-side events are explicitly blocked until
an exact original-side order/state contract is verified. No broker execution.
"""
from pathlib import Path
from collections import defaultdict
from heapq import heappush,heappop
from types import SimpleNamespace
import math,json
import numpy as np,pandas as pd
ANCHOR='2026-11-20'
SEEDS={
 'OHLC':dict(inner=59.44650446841703,nav=106.4688352079207,cash=21.302322783614866,risk=85.16651242430584,target=.2,peak=107.40675526739764,mdd=-.1296591618263132),
 'OLHC':dict(inner=59.01686660535409,nav=106.35168033385013,cash=21.27895674496176,risk=85.07272358888837,target=.2,peak=107.23875864003134,mdd=-.1296591618263127),
}
BUY=1.0014275;SELL=.9955725;RAW_ANCHOR=54.848696377097454;REFERENCE_ANCHOR=54.84834246567935
SCALE=2.609923839172142
SIDE_PRIOR=['2026-11-09','2026-11-10','2026-11-11','2026-11-12','2026-11-17']
KNOWN_LEVELS={'2355':72.2,'1476':388.,'5457':29.75}

class MissingMinutes(ValueError):
    def __init__(self,tasks):
        self.tasks=sorted(tasks)
        super().__init__(f"missing {len(self.tasks)} stock-day minute inputs")

from recovery_timing import recovery_event_time
from frozen_state import run_with_restore_state

def run_model(z,source,events,limits,minutes,rules_path,*,research_original_reversal=False):
    """All price arrays end on the signal date. Source fills are original shadow orders.
    Both paths rerun from 11/20 and compare every original source NAV/count.
    """
    D=pd.DatetimeIndex(z['D']).strftime('%Y-%m-%d');K=np.asarray(z['K']).astype(str);cols={c:j for j,c in enumerate(K)};ix={d:i for i,d in enumerate(D)}
    anchor=ANCHOR;start=str(source['snapshots'][0]['date']);ds=[str(x['date']) for x in source['snapshots']];nxt=source['trade_date'];I=np.array([ix[d] for d in ds]); assert list(D[ix[anchor]+1:])==ds and nxt>ds[-1]
    assert len(K)==233 and list(K)==sorted(K) and len(set(K))==233
    O,H,L,C,P,EMA=[np.asarray(z[k],dtype=float).copy() for k in ['O','H','L','C','P','EMA20']];E=np.asarray(z['E'],dtype=bool);market=pd.Series(z['market'],index=D);m=market.to_numpy();p=pd.DataFrame(P,index=D,columns=K);rr3=p.pct_change(3,fill_method=None).to_numpy();relative={k:p.pct_change(k,fill_method=None).sub(market.pct_change(k,fill_method=None),axis=0) for k in [3,5,20]};rs5=relative[5].to_numpy();g=np.asarray([x['prior'] for x in source['snapshots']],dtype=bool);t0=np.asarray([x['target'] for x in source['snapshots']],dtype=float)
    has_side=any(x['shadow_side'] for x in source['snapshots']) or any(x['sleeve']!='core' and x['filled'] for x in source['orders'])
    if has_side and not research_original_reversal:raise ValueError('original_side_episode_requires_exact_state_contract')
    if research_original_reversal:
        from reversal_research import build_research_side, handoff_floors, reversal_event_time
        side_codes={str(x['code']) for x in source['orders'] if x['sleeve']=='reversal' and x['filled']}
        side=build_research_side(source,ds,{(d,c):float(P[ix[d],cols[c]]) for d in ds for c in side_codes},limits,SCALE)
    else:
        side=dict(positions={d:{} for d in ds},flows={d:0. for d in ds},values={d:0. for d in ds},counts={d:0 for d in ds},orders=[])
    if any(not (anchor<x['date']<=ds[-1]) for x in source['orders']):raise ValueError('source order calendar')
    od=defaultdict(list);raw_cash=RAW_ANCHOR;qsrc={};source_nav=[RAW_ANCHOR];expo=[];source_missing=[];active_codes=set();code_day=set();minute_bars=minutes
    U=np.full_like(P,np.nan);F=np.full_like(P,np.nan);refmatrix=np.full_like(P,np.nan);limitsd={}
    for (d,c),(r,u,l) in limits.items():
        if d not in ds or c not in cols or not(0<l<=r<=u and l<u):raise ValueError('price limit schema')
        i,j=ix[d],cols[c];refmatrix[i,j]=r;U[i,j]=u;F[i,j]=l;limitsd[d,c]=(u,l)
    ranks={};flags={'repeat85':set()};cap={}
    for row in events:
        d=row['date']
        if not row['accepted']:continue
        if d not in ds or not (0<len(row['ranked'])<=4):raise ValueError('recovery signal schema')
        i=ix[d];flags['repeat85'].add(i);ranks[i,'weak20']=[cols[c] for c in row['ranked']];cap[i]=float(row['allocation_fraction']);active_codes.update(row['ranked'])
    for d,ss in zip(ds,source['snapshots']):
        i=ix[d];day=[x for x in source['orders'] if x['date']==d and x['filled']]
        for x in day:
            c=str(x['code']);j=cols[c];pr=float(x['price']);qty=float(x['quantity'])*SCALE;lev=x.get('level');kind=x['type'];action=x['side']
            if not (qty>0 and pr>0 and np.isfinite(pr)) or action not in ('BUY','SELL'):raise ValueError('source order quantity')
            if x['sleeve']=='reversal' and research_original_reversal:
                raw_cash+=(-qty*pr*BUY if action=='BUY' else qty*pr*SELL);active_codes.add(c);continue
            if x['sleeve']!='core':raise ValueError('unknown source sleeve')
            if kind=='MARKET_OPEN':lev=pr
            elif d=='2026-12-02' and c in KNOWN_LEVELS and action=='BUY':lev=KNOWN_LEVELS[c]
            if lev is None or not np.isfinite(float(lev)):raise ValueError('source trigger missing '+d+' '+c)
            if kind in ('STOP_GAP_OPEN','MARKET_OPEN') and abs(O[i,j]-pr)<1e-5:O[i,j]=pr
            od[d].append(SimpleNamespace(code=c,action=action,type=kind,price=pr,level=float(lev),shares=qty));old=qsrc.get(c,0.);qsrc[c]=old+(qty if action=='BUY' else -qty)
            if qsrc[c]<-1e-9:raise ValueError('original shadow oversell')
            raw_cash+=(-qty*pr*BUY if action=='BUY' else qty*pr*SELL);active_codes.add(c)
        v=sum(q*P[i,cols[c]] for c,q in qsrc.items() if q>1e-12)+side['values'][d];nv=raw_cash+v
        if abs(nv-float(ss['shadow_nav']))>1e-7 or sum(q>1e-12 for q in qsrc.values())!=ss['shadow_core']:raise ValueError('original shadow NAV or inventory mismatch '+d)
        source_nav.append(nv);expo.append(v/nv)
    # Require validated quote limits for all potentially relevant names/dates.
    for d in ds:
        for c in active_codes:
            if (d,c) not in limitsd:raise ValueError('missing price limit '+d+' '+c)
    ref=refmatrix;Lo=L;valid=E&np.isfinite(O)&np.isfinite(H)&np.isfinite(Lo)&np.isfinite(C)&np.isfinite(U)&np.isfinite(F)&np.isfinite(ref)&(O>0)&(F>0)&(U>F)
    shadow=pd.DataFrame({'side_value':pd.Series(side['values'])},index=ds);residual=pd.Series(side['flows'],index=ds);reference_nav_seed=pd.Series(np.asarray(source_nav)+REFERENCE_ANCHOR-RAW_ANCHOR,index=[anchor,*ds]);index=D;expo=np.asarray(expo);rank=ranks;rrs={};core_counts={}
    context=dict(globals());context.update(locals());exec(Path(rules_path).read_text(),context)
    out=[];required_all=set()
    for route,s in SEEDS.items():
        context['inner_seed']=s['inner'];context['outer_seed']=SimpleNamespace(**s);context['outer_peak']=s['peak'];context['outer_mdd']=s['mdd']
        result,restore_capture=run_with_restore_state(context['run_recent'],route,.15,0,True,True,'flat',**context['KW'],allocation=('held_rs',.055,1.,1.8))
        rec,tx,ev,au,q,basis,pending,stage,restored,prevmark,gap_done,amplified,core_state=result
        cd=pd.DataFrame(rec,columns=['date','nav','cash','core_value','side_value','min_cash','core_names']).set_index('date');ct=pd.DataFrame(tx,columns=['date','code','action','shares','price','amount']);
        if (cd.min_cash<-1e-9).any():raise ValueError('negative core cash')
        qq=defaultdict(float);hs={};sg=[]
        for d in ds:
            for r in ct[ct.date==d].itertuples():qq[r.code]+=r.shares*(1 if r.action=='BUY' else -1)
            i=ix[d];weights={c:v*P[i,cols[c]] for c,v in qq.items() if v>1e-12};total=sum(weights.values());hs[d]=dict(qq)
            if abs(total-cd.loc[d,'core_value'])>1e-8:raise ValueError('core inventory mismatch')
            if len(weights)>=3 and total/cd.loc[d,'nav']>=.4:
                w=lambda k,lag=0:sum(v*relative[k].iloc[i-lag][c] for c,v in weights.items())/total
                sg.append(bool(w(20,3)>=.2 and w(5)-w(5,3)<=-.1 and w(3)<0))
            else:sg.append(False)
        caps=np.array([.8 if any(sg[max(0,i-10):i]) else 1. for i in range(len(ds)+1)])
        prev_side_days={ix[d] for d in SIDE_PRIOR if d in ix};floors=[]
        for i in [*I,I[-1]+1]:
            active=i-1 in prev_side_days;recent=any(j in prev_side_days for j in range(i-10,i));floors.append(float(recent and (active or m[i-1]/m[i-4]-1>0)))
        if research_original_reversal:floors=handoff_floors(ix,side['positions'],SIDE_PRIOR,m,[*I,I[-1]+1])
        floors=np.asarray(floors);rrs[route]=cd.nav.pct_change().loc[ds].to_numpy()*g;core_counts[route]=cd.loc[ds,'core_names'].to_numpy()+np.asarray([side['counts'][d] for d in ds]);context['recovery_snapshots']=[]
        daily,trades,orders,pos,blocked,missing,shortfall,conflict,snaps=context['run_recent_outer'](route,'repeat85','weak20','open',cap,15,.2,.1,.05,caps[:-1],floors[:-1])
        df=pd.DataFrame(daily,columns=['date','nav','cash','risk','recovery_value','names','target','gate','transfer','fee']).set_index('date')
        if missing or shortfall or (df.cash<-1e-9).any():raise ValueError('outer missing/shortfall/cash')
        scale=3000000/s['nav'];rows=[];allholds=[];required={(x['date'],str(x['code'])) for x in source['orders']}
        for d,pp in snaps:
            i=ix[d];h=[];nav=float(df.loc[d,'nav']);factor=float(df.loc[d,'risk']/cd.loc[d,'nav']*df.loc[d,'gate']);
            for c,v in hs[d].items():
                if v<=1e-12:continue
                required.add((d,c));pr=P[i,cols[c]]
                if factor>0:
                    b=ct[(ct.code==c)&(ct.date<=d)&(ct.action=='BUY')];last_buy=b.iloc[-1] if len(b) else None
                    h.append(dict(code=c,sleeve='core',quantity=v*factor*scale,mark=pr,weight=v*factor*pr/nav,last_buy_date=str(last_buy.date) if last_buy is not None else None,last_buy_price=float(last_buy.price) if last_buy is not None else None))
            for c,v in side['positions'][d].items():
                required.add((d,c));pr=P[i,cols[c]]
                if factor>0:
                    buys=[x for x in side['orders'] if x['date']<=d and x['code']==c and x['action']=='BUY'];last_buy=buys[-1]
                    h.append(dict(code=c,sleeve='reversal',quantity=v*factor*scale,mark=pr,weight=v*factor*pr/nav,last_buy_date=last_buy['date'],last_buy_price=last_buy['price']))
            for j,v in pp.items():
                c=K[j];required.add((d,c));pr=P[i,j];h.append(dict(code=c,sleeve='recovery',quantity=v['q']*scale,mark=pr,weight=v['q']*pr/nav,entry_date=str(D[v['i']]),entry_price=float(v['buy']),stop=float(context['up'](v['cost']/v['q']*.9/SELL))))
            for x in day_orders(ct,d):required.add((d,str(x['code'])))
            if len({a['code'] for a in h})!=len(h) or len(h)>8 or any(x['weight']>.3+1e-9 for x in h):raise ValueError('position limits')
            # Outer allocation is an explicit virtual model event, never a stock fill.
            # The pre-transfer risk has already earned the current session return.
            transfer=float(df.loc[d,'transfer']);fee=float(df.loc[d,'fee']);risk_after=float(df.loc[d,'risk']);risk_before=risk_after-transfer
            inner_nav=float(cd.loc[d,'nav']);gate=int(df.loc[d,'gate'])
            if not np.isfinite([transfer,fee,risk_after,risk_before,inner_nav]).all() or fee<0 or risk_before<-1e-8 or inner_nav<=0:raise ValueError('outer allocation evidence')
            allocation=dict(kind='virtual_outer_risk_transfer',source='frozen_run_recent_outer_close',timing='after_close_valuation',transfer_twd=transfer*scale,fee_twd=fee*scale,risk_before_twd=risk_before*scale,risk_after_twd=risk_after*scale,inner_nav=inner_nav,gate=gate,pre_transfer_equivalent_factor=risk_before/inner_nav*gate*scale,post_transfer_equivalent_factor=risk_after/inner_nav*gate*scale,stock_fill=False,orders_published=False)
            rows.append(dict(date=d,nav=nav,nav_twd=nav*scale,outer_cash=float(df.loc[d,'cash'])*scale,outer_allocation=allocation,estimated_cash=nav*(1-sum(x['weight'] for x in h))*scale,holdings=h,drawdown=nav/max(s['peak'],df.loc[:d,'nav'].max())-1,gate=int(df.loc[d,'gate']),target=float(df.loc[d,'target']),guard06_cap=float(caps[ds.index(d)]),guard10_floor=float(floors[ds.index(d)])))
        for d,c,action,pr,qty,cash,reason in orders:required.add((d,c))
        # No silent daily fallback when a core order or holding lacks minute evidence.
        required_all.update(required)
        for h in rows[-1]['holdings']:
            c=h['code']
            if h['sleeve']=='core' and basis.get(c,0)>0:
                h.update(stop=float(context['up'](basis[c]*.85/SELL)),early_risk_active=True)
        ctx=[]
        for x in ct.to_dict('records'):
            k=ds.index(x['date']);prior=anchor if k==0 else ds[k-1];start_risk=s['risk'] if k==0 else float(df.loc[prior,'risk']);eq=x['shares']*start_risk/cd.loc[prior,'nav']*float(g[k])*scale
            ctx.append(dict(x,equivalent_shares=float(eq),source='frozen_core_overlay'))
        rc=[dict(date=d,code=c,action=a,price=pr,quantity=q*scale,reason=why,source='frozen_recovery') for d,c,a,pr,q,_,why in orders]
        side_tx=[]
        if research_original_reversal:
            for x in side['orders']:
                k=ds.index(x['date']);prior=anchor if k==0 else ds[k-1]
                start_risk=s['risk'] if k==0 else float(df.loc[prior,'risk'])
                eq=x['shares']*start_risk/cd.loc[prior,'nav']*float(g[k])*scale
                side_tx.append(dict(x,equivalent_shares=float(eq)))
        # Only certify opening fills with matching original audit time, no extra
        # core risk fill, and all contemporaneous opening marks. Intraday events
        # require a separate chronological contract; never use closing prices.
        open_execution_evidence=[]
        intraday_execution_evidence=[]
        for k,d in enumerate(ds):
            core_today=[x for x in ctx if x['date']==d]
            recovery_today=[x for x in rc if x['date']==d]
            if not core_today and not recovery_today:continue
            if core_today and recovery_today or any(x['date']==d for x in side_tx):continue
            aud=[x for x in au if x[0]==d and x[7]>1e-12 and x[8]=='filled']
            if len(core_today)!=len(aud) or any(x[1]!=y['code'] or x[2]!=y['action'] or abs(x[4])>1e-12 or abs(x[5]-y['price'])>1e-6 or abs(x[7]-y['shares'])>1e-9 for x,y in zip(aud,core_today)):continue
            if any(x['reason']!='open' for x in recovery_today):continue
            fills=core_today+recovery_today
            names={x['code'] for x in fills}
            if k:names.update(x['code'] for x in rows[k-1]['holdings'])
            if any((d,c) not in minutes for c in names):continue
            marks={c:float(minutes[d,c].iloc[0]['open']) for c in sorted(names)}
            if any(abs(marks[x['code']]-x['price'])>1e-5 for x in fills):continue
            open_execution_evidence.append(dict(date=d,marks=marks,orders=[[x['code'],x['action'],x['price']] for x in fills]))
        # Audit the chronological model events separately from the opening-only
        # proof. Match each core fill to an original order audit or risk event;
        # a price touch alone cannot supply its execution time.
        for k,d in enumerate(ds):
            core_today=[x for x in ctx if x['date']==d]
            recovery_today=[x for x in rc if x['date']==d]
            side_today=[x for x in side_tx if x['date']==d]
            if not core_today and not recovery_today and not side_today:continue
            timed=[];used=set()
            for x in core_today:
                candidates=[]
                for n,a in enumerate(au):
                    if (d,a[1],a[2])==(a[0],x['code'],x['action']) and a[7]>1e-12 and abs(a[5]-x['price'])<1e-6 and abs(a[7]-x['shares'])<1e-8:
                        candidates.append(('order',n,float(a[4])))
                for n,a in enumerate(ev):
                    if a[0]==d and a[1]==x['code'] and abs(a[4]-x['price'])<1e-6 and abs(a[5]-x['shares'])<1e-8 and a[2] not in ('extra_stop_blocked','sell_deferred'):
                        candidates.append(('risk',n,float(a[3])))
                candidates=[a for a in candidates if (a[0],a[1]) not in used]
                if len(candidates)!=1:break
                kind,n,t=candidates[0];used.add((kind,n));timed.append((x,t))
            else:
                if len(timed)!=len(core_today):continue
                # Validate the recovery execution reason against the minute path.
                prior_recovery=snaps[k-1][1] if k else {}
                for x in recovery_today:
                    c=x['code'];j=cols[c]
                    if (d,c) not in minutes:break
                    path=context['MinutePath'](d,c,route)
                    pending_at_open=bool(prior_recovery.get(j,{}).get('pending'))
                    t=recovery_event_time(dict(x,pending_at_open=pending_at_open),path,context['cross'],context['price_at'],limits[d,c][2],limits[d,c][1])
                    if t is None:break
                    timed.append((x,t))
                if len(timed)!=len(core_today)+len(recovery_today):continue
                # Research side fills require the source minute and its exact
                # tradable opening print; daily proxy events remain unresolved.
                for x in side_today:
                    t=reversal_event_time(x,minutes.get((d,x['code'])))
                    if t is None or x['equivalent_shares']<=0:break
                    timed.append((x,t))
                if len(timed)!=len(core_today)+len(recovery_today)+len(side_today):continue
                if any(not 0<=t<=3 or not np.isfinite(t) for _,t in timed):continue
                if any(timed[j][1]<timed[j-1][1]-1e-10 for j in range(1,len(core_today))):continue
                # Original sleeves have independent cash accounts. A mixed day
                # can only be projected into one integer model when the relative
                # order is unambiguous; never invent a tie-breaking policy.
                if any(abs(a[1]-b[1])<=1e-10 for a in timed[:len(core_today)] for b in timed[len(core_today):]):continue
                if side_today:
                    # Simultaneous side events have no independently verified
                    # shared-account priority. Do not infer it from list order.
                    if any(abs(a[1]-b[1])<=1e-10 for n,a in enumerate(timed) for b in timed[n+1:] if a[0] in side_today or b[0] in side_today):continue
                timed.sort(key=lambda x:x[1])
                names={x['code'] for x in (rows[k-1]['holdings'] if k else [])}
                events_proof=[]
                for x,t in timed:
                    names.add(x['code'])
                    if any((d,c) not in minutes for c in names):break
                    marks={c:float(context['price_at'](context['MinutePath'](d,c,route),t)) for c in sorted(names)}
                    if any(not np.isfinite(v) or v<=0 for v in marks.values()):break
                    if abs(marks[x['code']]-float(x['price']))>1e-5:break
                    marks[x['code']]=float(x['price'])
                    sleeve='core' if x['source']=='frozen_core_overlay' else 'recovery' if x['source']=='frozen_recovery' else 'side'
                    quantity=float(x['quantity'] if sleeve=='recovery' else x['equivalent_shares'])
                    events_proof.append(dict(code=x['code'],sleeve=sleeve,action=x['action'],quantity=quantity,price=float(x['price']),time=t,marks=marks))
                    # Retain already-seen names in marks. Removing a symbol using
                    # its end-of-day inventory would look ahead past later fills.
                if len(events_proof)==len(timed):intraday_execution_evidence.append(dict(date=d,events=events_proof))
        # Dated regular-session market evidence for the independent paper account.
        # Include existing names even on a day with no source fill. Do not use
        # the final holdings to infer that an opening order was executed.
        paper_sessions=[]
        for k,d in enumerate(ds):
            before=rows[k-1]['holdings'] if k else []
            today=rows[k]['holdings']
            events_today=[x for x in ctx+rc+side_tx if x['date']==d]
            names=sorted({x['code'] for x in before+today+events_today})
            required_all.update((d,c) for c in names)
            # Batch all missing minute requests across dates/routes. The
            # caller fetches the full set in one convergence pass.
            if any((d,c) not in minutes for c in names):continue
            quotes=[]
            for c in names:
                if (d,c) not in limits:
                    raise ValueError('paper session limit missing '+d+' '+c)
                r,u,l=limits[d,c];j=cols[c];i=ix[d];bars=minutes[d,c]
                opening=float(bars.iloc[0]['open']);close=float(bars.iloc[-1]['close'])
                # The daily matrix stores float32 marks (e.g. 32.70000076
                # at a 32.70 limit). Use the already OHLC-verified vendor
                # minute close, and tolerate only representation noise.
                if abs(close-float(P[i,j]))>1e-4 or not np.isfinite([opening,close,r,u,l]).all() or not l-1e-5<=opening<=u+1e-5 or not l-1e-5<=close<=u+1e-5:
                    raise ValueError('paper session quote outside official limits '+d+' '+c)
                quotes.append(dict(code=c,date=d,open=opening,close=close,reference=float(r),upper=float(u),lower=float(l),reference_source='FinMind TaiwanStockPriceLimit',open_source='dated_open_observation'))
            proof=next((x['events'] for x in intraday_execution_evidence if x['date']==d),None)
            if proof is None and events_today:
                opening_proof=next((x for x in open_execution_evidence if x['date']==d),None)
                if opening_proof and len(opening_proof['orders'])==len(events_today):
                    proof=[dict(code=x['code'],sleeve='core' if x['source']=='frozen_core_overlay' else 'recovery',action=x['action'],quantity=float(x.get('equivalent_shares',x.get('quantity',0))),price=float(x['price']),time=0.,marks=opening_proof['marks']) for x in events_today]
            paper_sessions.append(dict(date=d,quotes=quotes,prior_equivalent_holdings=[dict(code=x['code'],sleeve=x['sleeve'],quantity=x['quantity']) for x in before],source_events=proof if proof is not None else [],event_count=len(events_today),event_sequence_verified=not events_today or proof is not None))
        recovery_exit_state=[dict(code=str(K[j]),pending=str(v['pending']),signal_date=str(v['signal'])) for j,v in pos.items()]
        # Freeze the actual core lifecycle, including partial sells and add-ons.
        # The next day's open/limit reference is not known here; no future fills.
        preopen_holdings=[]
        simple=not ev and not any(v>1e-12 for v in pending.values());complete=True
        for h in rows[-1]['holdings']:
            if h['sleeve']!='core':continue
            c=h['code'];j=cols[c];i=I[-1];buys=ct[(ct.code==c)&(ct.action=='BUY')];state=core_state.get(c)
            if len(buys)!=1 or len(ct[(ct.code==c)&(ct.action=='SELL')]):simple=False
            required=[prevmark.get(c,np.nan),rs5[i,j],rs5[i-1,j],rr3[i,j],C[i,j],C[i-1,j],H[i,j],L[i,j],EMA[i,j],state['quantity'] if state else np.nan,state['basis'] if state else np.nan]
            if not state or not np.isfinite(required).all() or C[i-1,j]<=0 or abs(state['quantity']-hs[ds[-1]].get(c,0))>1e-9 or state['basis']<=0 or state['birth_index']<0 or state['birth_index']>i:
                complete=False;continue
            restore_inputs=restore_capture['positions'][c].copy()
            restore_inputs.update(prior_high=float(H[i,j]),prior_close=float(P[i,j]),last_session_index=int(i),inner_cash_at_close=restore_capture['inner_cash'],inner_nav_at_close=float(cd.nav.iloc[-1]),prior_outer_risk=float(df.risk.iloc[-1]),account_scale=float(scale),source='frozen_run_recent_readonly_capture_v1')
            if restore_capture['last_index']!=i or abs(restore_capture['inner_cash']-float(cd.cash.iloc[-1]))>1e-9:raise ValueError('restoration snapshot cash/date mismatch')
            preopen_holdings.append(dict(restore_state=restore_inputs,code=c,net_mark=float(prevmark[c]),rs5=float(rs5[i,j]),rs5_decay=float(rs5[i,j]-rs5[i-1,j]),rr3=float(rr3[i,j]),prior_return=float(C[i,j]/C[i-1,j]-1),prior_location=float((C[i,j]-L[i,j])/(H[i,j]-L[i,j]) if H[i,j]>L[i,j] else 1.),close_below_ema=bool(C[i,j]<EMA[i,j]),entry_age_next=int(i+1-state['birth_index']),entry_date=h['last_buy_date'],entry_price=h['last_buy_price'],state=state))
        complete=complete and len(preopen_holdings)==sum(h['sleeve']=='core' for h in rows[-1]['holdings'])
        core_preopen_state=dict(date=ds[-1],simple_lifecycle=bool(simple),full_lifecycle=bool(complete),restore_state_schema=1,holdings=preopen_holdings,source='current_frozen_replay')
        if research_original_reversal:
            side_dates=sorted({x['date'] for x in side_tx})
            proved={x['date'] for x in intraday_execution_evidence if any(e['sleeve']=='side' for e in x['events'])}
            research_timing=dict(source_event_days=side_dates,proved_model_event_days=sorted(proved),unresolved_event_days=sorted(set(side_dates)-proved),whole_account_intraday_verified=False)
        else:research_timing=None
        out.append(dict(research_reversal_transactions=side_tx,research_reversal_timing=research_timing,route=route,rows=rows,paper_sessions=paper_sessions,core_preopen_state=core_preopen_state,open_execution_evidence=open_execution_evidence,intraday_execution_evidence=intraday_execution_evidence,core_transactions=ctx,recovery_transactions=rc,recovery_exit_state=recovery_exit_state,guard06_cap_next=float(caps[-1]),guard10_floor_next=float(floors[-1]),core_pending={c:v for c,v in pending.items() if v>1e-12},outer_state=dict(nav=float(df.nav.iloc[-1]),cash=float(df.cash.iloc[-1]),risk=float(df.risk.iloc[-1]),recovery_names=len(pos),core_count=int(core_counts[route][-1])),next_recovery_candidates=[dict(code=c,allocation_fraction=float(e['allocation_fraction'])/4) for e in events if e['date']==ds[-1] and e['accepted'] for c in e['ranked']]))
    missing_minutes=required_all-set(minutes)
    if missing_minutes:raise MissingMinutes(missing_minutes)
    if research_original_reversal:
        return dict(schema=1,model='Guard10-B-OriginalReversal-Research',scope='research_conditional_end_of_day_only',policy=side['policy'],anchor=anchor,signal_date=ds[-1],trade_date=nxt,execution_ready=False,independent_core_verified=False,orders_published=False,original_side_replay_supported=False,source_reversal_orders=side['orders'],source_reversal_close_positions=side['positions'],source_reversal_cash_flows=side['flows'],paths=out)
    return dict(schema=1,model='Guard10-B',scope='frozen_order_conditional_replay',anchor=anchor,signal_date=ds[-1],trade_date=nxt,execution_ready=False,independent_core_verified=False,orders_published=False,paths=out)

def day_orders(ct,d):return ct[ct.date==d].to_dict('records')
