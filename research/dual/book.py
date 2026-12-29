"""Append-only closing snapshots. Signal and fill are separate events."""
from datetime import date
import math

def initial():
    return dict(plans={},days=[],base=dict(date='2026-12-28',stock=2100000,cash=2100000,due=0,future=900000,total=3000000,dd=0,benchmark=38040.02,margin=0,holds=[],tmf=dict(q=0,cost=0,mark=0,month='')))

def no_stock_exposure(h):
    # Replay starts flat. Even a closed position may have outstanding entitlements.
    return (not any(x.get('holds') or x.get('due') or x.get('stockOrders') or
                    any(not f['symbol'].startswith('TMF') for f in x.get('fills',[]))
                    for x in [h['base'],*h['days']])
            and not any(p.get('stock',{}).get('orders') for p in h['plans'].values()))

def eligible(s):
    return not any(s.get(k) for k in ('pendingClose','provisional','lateReplay'))

def freeze(book,signal):
    if not eligible(signal):return
    day=signal['date']
    plan=book['plans'].setdefault(day,{})
    for leg in ['stock','tx']:
        s=signal.get(leg)
        if s and eligible(s) and not signal.get(leg+'Error') and s['updated'][:16]<day+'T08:48':
            plan[leg]={k:s[k] for k in (['orders','market','estimate','updated'] if leg=='stock' else ['target','stop','updated','price'])}

def futures(day,prev,signal,getbars,risk=None):
    pos=prev['tmf'].copy()
    cash=prev['future']
    trades=[]
    target=signal['target'] if signal else pos['q']
    def market():
        quotes={str(r['contract_date']):r for r in getbars(day) if r['date']==day and r['trading_session']=='position' and len(str(r['contract_date']))==6 and str(r['contract_date']).isdigit()}
        def bar(month):
            r=quotes[month]
            if not (0<r['min']<=min(r['open'],r['close'])<=max(r['open'],r['close'])<=r['max'] and r['volume']>0):raise ValueError('invalid TMF')
            return r
        d=date.fromisoformat(day)
        # Switch at the first day session on or after the third Wednesday.
        front=min(k for k in quotes if k>d.strftime('%Y%m') or (k==d.strftime('%Y%m') and d.day<15+(2-d.replace(day=15).weekday())%7))
        return bar,front
    if not pos['q'] and not target:
        if risk is not None:
            try:
                bar,front=market()
                r=bar(front)
                risk.update(high=r['max'],low=r['min'],open=r['open'],qty=0,openingEquity=cash)
            except Exception:
                # Optional reference quotes cannot block settlement of a flat book.
                risk['missing']=True
        return pos,cash,trades
    bar,front=market()
    def change(q,px,reason):
        nonlocal cash
        n=pos['q'];delta=q-n
        if not delta:return
        fee=abs(delta)*10*(2+px*.0001)
        close=min(abs(n),abs(delta)) if n*delta<0 else 0
        realized=close*(px-pos['cost'])*(1 if n>0 else -1)*10-fee
        cash-=fee
        if n*q<=0:pos['cost']=px if q else 0
        elif abs(q)>abs(n):pos['cost']=(abs(n)*pos['cost']+abs(delta)*px)/abs(q)
        trades.append(dict(symbol='TMF '+pos['month'],side='BUY' if delta>0 else 'SELL',fill_price=px,fill_shares=abs(delta),fee=fee,pnl=realized,reason=reason))
        pos['q']=q
    if pos['q']:
        px=bar(pos['month'])['open']
        cash+=pos['q']*10*(px-pos['mark'])
        if pos['month']!=front:change(0,px,'換月平倉')
    pos['month']=front
    r=bar(front);op=r['open']
    change(target,op,'日盤調整')
    if risk is not None:
        risk.update(high=r['max'],low=r['min'],open=op,qty=target,openingEquity=cash)
    exit_px=r['close']
    stop=signal.get('stop') if signal else None
    if stop and ((target>0 and r['min']<=stop) or (target<0 and r['max']>=stop)):
        exit_px=min(op,math.floor(stop)) if target>0 else max(op,math.ceil(stop))
        change(0,exit_px,'停損')
    cash+=target*10*(exit_px-op)
    pos['mark']=r['close']
    return pos,cash,trades

def close_day(book,row,orders,marks,index,getbars):
    day=row['date']
    prev=book['days'][-1] if book['days'] else book['base']
    plan=book['plans'].get(day,{})
    if not eligible(plan) or not all(k in plan and eligible(plan[k]) for k in ['stock','tx']):raise ValueError('missing archived plan '+day)
    if book['days'] and day<=prev['date']:raise ValueError('duplicate close')
    risk={}
    tmf,cash,trades=futures(day,prev,plan['tx'],getbars,risk)
    costs={r['symbol']:[r['q'],r['q']*r['cost']] for r in prev['holds']}
    fills=[];miss=[]
    for o in orders:
        q=o['fill_shares'];symbol=o['symbol']
        if q<o['shares']:miss.append(dict(o,remaining=o['shares']-q))
        if not q:continue
        n,value=costs.get(symbol,[0,0]);total=q*o['fill_price'];pnl=None
        if o['side']=='BUY':costs[symbol]=[n+q,value+total+o['fee']]
        else:
            if n>=q and n:
                pnl=total-o['fee']-value*q/n
                costs[symbol]=[n-q,value*(n-q)/n]
            else:costs[symbol]=[0,0]
        fills.append(dict(o,pnl=pnl))
    holds=[]
    for item in row['positions'].split(';'):
        if not item:continue
        s,n=item.split(':');n=int(n)
        q,val=costs.get(s,[0,0])
        holds.append(dict(symbol=s,q=n,cost=val/n if q==n and val else 0,mark=marks[s]))
    total=row['equity']+cash
    peak=max([3000000,total]+[x['total'] for x in book['days']])
    book['days'].append(dict(date=day,stock=row['equity'],cash=row['cash'],due=row['receivable'],future=cash,total=total,dd=total/peak-1,benchmark=index,margin=abs(tmf['q'])*tmf['mark']*.75,holds=holds,tmf=tmf,fills=fills+trades,miss=miss,stale=row['stale_held_quotes'],risk=risk,stockOrders=orders))
