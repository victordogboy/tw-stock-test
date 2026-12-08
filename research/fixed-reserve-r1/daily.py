'''GuardB-FixedReserve-R1 integration candidate. No signal invention or simulated fills.
CLI: python daily.py plan|lock|settle INPUT.json OUTPUT.json
This interface is not an approved upstream signal generator or broker connector.
'''
import json, sys, math, hashlib, re, copy
from datetime import datetime, date
from pathlib import Path
from allocation import reserve_batch
BUY=.0014275; SELL=.0044275; VERSION='GuardB-FixedReserve-R1'

def require(c,msg):
    if not c: raise ValueError(msg)
def number(v): return isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v)
def positive(v): return number(v) and v>0
def integer(v): return isinstance(v,int) and not isinstance(v,bool) and v>=0
def timestamp(s):
    t=datetime.fromisoformat(s); require(t.utcoffset() is not None and t.utcoffset().total_seconds()==28800,'Taiwan timezone +08:00 required'); return t
def digest(v): return hashlib.sha256(json.dumps(v,sort_keys=True,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()).hexdigest()
def dates(s): return date.fromisoformat(s)
def code_ok(c): return isinstance(c,str) and re.fullmatch(r'\d{4,6}',c) is not None

def check_plan_input(x):
    require(x['strategy']==VERSION,'wrong strategy namespace')
    d=dates(x['trade_date']); prior=dates(x['signal_date']); require(prior<d,'signal must precede trade date')
    s=x['source']; require(s['kind']=='causal_pre_session' and s['candidate_universe_complete'] is True and s['lifecycle_authorizations_complete'] is True,'source missing causal authorizations')
    require(s.get('source_data_complete') is True,'incomplete source data'); require(s['as_of']==x['signal_date'] and s['next_exchange_trade_date']==x['trade_date'],'stale calendar/source')
    require(re.fullmatch('[0-9a-f]{64}',s['sha256']) is not None,'missing source digest')
    t=timestamp(s['generated_at']); require(t.date()<=d and t<timestamp(x['session_open']) and t.date()>=prior,'source not known before open')
    op=timestamp(x['session_open']); cutoff=timestamp(x['allocation_cutoff']); require(op.date()==d and cutoff.date()==d and op<=cutoff<timestamp(x['session_close']),'invalid cutoff')
    a=x['account']; require(a['strategy']==VERSION and a['as_of']==x['signal_date'] and a['account_verified'] is True,'unverified/stale strategy account')
    require(number(a['cash']) and a['cash']>=0,'invalid cash')
    p=a['positions']; require(len(p)<=8 and len({h['code'] for h in p})==len(p),'invalid holdings')
    for h in p:
        require(code_ok(h['code']) and integer(h['shares']) and h['shares']>0 and positive(h['avg_cost']) and positive(h['mark']) and h['sleeve'] in ('core','reversal','recovery'),'invalid holding')
    require(abs(a['nav']-(a['cash']+sum(h['shares']*h['mark'] for h in p)))<.01,'account NAV mismatch')
    q=x['quotes']; names={h['code'] for h in p}|{c['code'] for c in x['candidates']}|{c['code'] for c in x['exits']}
    for c in names:
        require(c in q and code_ok(c),'missing quote '+c); r=q[c]; require(r['date']==x['trade_date'] and r['verified'] is True and positive(r['down']) and positive(r['up']) and r['down']<r['up'] and positive(r['reference']) and r['down']<=r['reference']<=r['up'],'missing official limits '+c)
    cs=x['candidates']; require(len({c['code'] for c in cs})==len(cs),'duplicate candidate across sleeves: upstream must resolve')
    require([c['rank'] for c in cs]==list(range(1,len(cs)+1)),'ranking not explicit/contiguous')
    for c in cs:
        require(c['sleeve'] in ('core','reversal','recovery') and c['method'] in ('BUY_OPEN','BUY_LIMIT','BUY_STOP_BREAKOUT','BUY_RESTORE','BUY_CONDITIONAL') and number(c['demand_twd']) and c['demand_twd']>=0 and integer(c['source_max_shares']) and positive(c['trigger_price']) and positive(c['max_order_price']) and q[c['code']]['down']<=c['max_order_price']<q[c['code']]['up'] and c.get('reason') and c.get('authorization_id'),'invalid buy authorization')
        require(c['signal_date']==x['signal_date'] and c['expires']==x['trade_date'],'bad buy date')
        require(c['stop_loss'] is None or positive(c['stop_loss']),'bad stop loss'); require(c['take_profit'] is None or positive(c['take_profit']),'bad take profit')
        require(c.get('risk_rule') and (c['stop_loss'] is not None or c['risk_rule']!=''),'missing risk rule')
        h=next((h for h in p if h['code']==c['code']),None); require(h is None or h['sleeve']==c['sleeve'],'sleeve overlap')
    ex=x['exits']; require(len({c['order_id'] for c in ex})==len(ex),'duplicate exit id')
    for e in ex:
        h=next((h for h in p if h['code']==e['code']),None); require(h and e['method'] in ('SELL_OPEN','SELL_LIMIT','SELL_STOP','SELL_MOC') and integer(e['shares']) and e['shares']>0 and e['shares']<=h['shares'] and e.get('reason') and e.get('authorization_id'),'invalid exit authorization')
        require(e['signal_date']==x['signal_date'] and e['expires']==x['trade_date'],'bad exit date')
    require(len({c['authorization_id'] for c in cs+ex})==len(cs+ex),'duplicate authorizations')
    require(all(sum(e['shares'] for e in ex if e['code']==h['code'])<=h['shares'] for h in p),'exit instructions exceed inventory; mutually exclusive exits need upstream resolution')
    for pending in a.get('pending_exits',[]):
        require(any(e['code']==pending['code'] and e['shares']>=pending['unfilled_shares'] for e in ex),'unresolved exit omitted from next session')

def plan(x):
    check_plan_input(x)
    # No new name added when opening exit fails. Fixed candidate universe and rank as provided.
    return {'strategy':VERSION,'status':'PREOPEN_CONDITIONAL','execution_ready':False,'orders_published':False,'signal_date':x['signal_date'],'trade_date':x['trade_date'],'input_sha256':digest(x),'source_sha256':x['source']['sha256'],'account':x['account'],'candidate_orders':x['candidates'],'sell_orders':x['exits'],'allocation_cutoff':x['allocation_cutoff'],'pending_reason':'等待開盤賣出結果；買入額度未鎖定','source_input':x}

def apply_sell(a,e,f,q):
    n=f['shares']; price=f['price']; require(integer(n) and n>0 and positive(price) and q['down']<price<=q['up'],'invalid/limit-down sell fill')
    require(f['confirmed'] is True and f.get('fill_id'),'unconfirmed fill')
    h=next((h for h in a['positions'] if h['code']==e['code']),None); require(h and n<=h['shares'],'sell exceeds holding')
    h['shares']-=n; a['cash']+=n*price*(1-SELL)
    if h['shares']==0: a['positions'].remove(h)
    return {'code':e['code'],'action':'SELL','shares':n,'price':price,'fee':n*price*SELL,'order_id':e['order_id'],'fill_id':f['fill_id'],'time':f['time'],'reason':e['reason']}

def lock(y):
    x=y['preopen']['source_input']; p=plan(x); require(y['preopen']['input_sha256']==p['input_sha256'],'plan altered')
    cutoff=timestamp(x['allocation_cutoff']); require(timestamp(y['confirmed_at'])==cutoff,'opening batch cutoff mismatch')
    opening=[e for e in x['exits'] if e['method']=='SELL_OPEN']; outcomes=y['opening_outcomes']; require(len(outcomes)==len(opening) and {o['order_id'] for o in outcomes}=={e['order_id'] for e in opening},'each opening order requires explicit outcome')
    a=copy.deepcopy(x['account']); journal=[]; seen=set(); cancelled=set()
    for e in opening:
        o=next(o for o in outcomes if o['order_id']==e['order_id']); require(o['status'] in ('FILLED','PARTIAL','NOT_FILLED','UNCONFIRMED_CANCELLED'),'invalid opening outcome')
        fs=o['fills']; n=sum(f['shares'] for f in fs); require((o['status']=='FILLED' and n==e['shares']) or (o['status']=='PARTIAL' and 0<n<e['shares']) or (o['status'] in ('NOT_FILLED','UNCONFIRMED_CANCELLED') and n==0),'inconsistent opening status')
        require(o['remaining_cancelled'] is True or n==e['shares'],'opening outstanding quantity not resolved')
        for f in fs:
            require(timestamp(x['session_open'])<=timestamp(f['time'])<=cutoff and f['fill_id'] not in seen,'opening fill outside cutoff/duplicate');seen.add(f['fill_id']);journal.append(apply_sell(a,e,f,x['quotes'][e['code']]))
        # No same-day new buy of name scheduled to exit. Pending exit remains holding.
        cancelled.add(e['code'])
    cs=[c for c in x['candidates'] if c['code'] not in cancelled and c['demand_twd']>0 and c['source_max_shares']>0]
    holds={h['code']:h['shares'] for h in a['positions']};marks={h['code']:h['mark'] for h in a['positions']};q=x['quotes'];demand={c['code']:c['demand_twd'] for c in cs}
    available=y['confirmed_buying_power'];require(number(available) and 0<=available<=a['cash']+1e-6,'invalid broker-confirmed buying power');available=min(available,a['cash'])
    bud,cap,k=reserve_batch(demand,list(demand),holds,available,{c:r['down'] for c,r in q.items()},{c:r['up'] for c,r in q.items()},marks)
    rows=[]
    for c in x['candidates']:
        code=c['code']; b=bud.get(code,0); # fixed broker-safe qty at limit price; not a claim of same historical performance
        shares=min(cap.get(code,0),c['source_max_shares'],math.floor(b/(c['max_order_price']*(1+BUY))+1e-9));
        rows.append({**c,'budget':b,'max_shares':shares,'status':'AUTHORIZED_AFTER_CUTOFF' if shares else 'EXCLUDED','buy_not_before':x['allocation_cutoff']})
    require(sum(r['budget'] for r in rows)<=a['cash']+1e-6,'reservation exceeds cash')
    return {'strategy':VERSION,'status':'LOCKED_INTEGRATION_CANDIDATE','execution_ready':False,'orders_published':False,'trade_date':x['trade_date'],'input_sha256':p['input_sha256'],'plan':p,'account_after_open_sells':a,'opening_journal':journal,'opening_outcomes':outcomes,'allocation_factor':k,'confirmed_buying_power':available,'buy_orders':rows,'pending_exits':[{'order_id':o['order_id'],'code':next(e['code'] for e in opening if e['order_id']==o['order_id']),'unfilled_shares':next(e['shares'] for e in opening if e['order_id']==o['order_id'])-sum(f['shares'] for f in o['fills'])} for o in outcomes if o['status']!='FILLED']}

def settle(y):
    l=y['locked']; regenerated=lock({'preopen':l['plan'],'confirmed_at':l['plan']['allocation_cutoff'],'opening_outcomes':l['opening_outcomes'],'confirmed_buying_power':l['confirmed_buying_power']});require(digest(l)==digest(regenerated),'locked plan altered');x=l['plan']['source_input'];a=copy.deepcopy(l['account_after_open_sells']); journal=copy.deepcopy(l['opening_journal']);seen={f['fill_id'] for f in journal}; buy={r['authorization_id']:r for r in l['buy_orders']}; sell={r['authorization_id']:r for r in x['exits'] if r['method']!='SELL_OPEN'}; remaining={k:r['max_shares'] for k,r in buy.items()}; budget={k:r['budget'] for k,r in buy.items()}; sellremaining={k:r['shares'] for k,r in sell.items()}
    require(y['session_complete'] is True and y['trade_date']==x['trade_date'],'session not confirmed complete');cutoff=timestamp(x['allocation_cutoff']);close=timestamp(x['session_close']); last=cutoff;q=x['quotes']
    for f in y['fills']:
        t=timestamp(f['time']); require(last<=t<=close and f['confirmed'] is True and f.get('fill_id') and f['fill_id'] not in seen,'invalid chronology/duplicate/unconfirmed fill');last=t;seen.add(f['fill_id']); n=f['shares'];price=f['price'];i=f['authorization_id'];require(integer(n) and n>0 and positive(price),'invalid fill')
        if f['action']=='SELL':
            require(i in sell and n<=sellremaining[i],'no sell authorization');e=sell[i];require(f['code']==e['code'],'sell code mismatch');sellremaining[i]-=n;journal.append(apply_sell(a,e,f,q[e['code']]))
        elif f['action']=='BUY':
            require(i in buy and t>=cutoff,'no buy authorization or too early');e=buy[i];c=e['code'];require(f['code']==c and n<=remaining[i] and q[c]['down']<=price<=e['max_order_price'] and price<q[c]['up'],'buy exceeds locked price/quantity');require(f.get('trigger_verified') is True,'trigger evidence required'); tt=timestamp(f['trigger_time']);require(cutoff<=tt<=t,'trigger predates locked order');cost=n*price*(1+BUY);require(cost<=budget[i]+1e-6 and cost<=a['cash']+1e-6,'buy exceeds locked budget/cash');h=next((h for h in a['positions'] if h['code']==c),None)
            if h: require(h['sleeve']==e['sleeve'],'sleeve overlap');h['avg_cost']=(h['avg_cost']*h['shares']+cost)/(h['shares']+n);h['shares']+=n
            else: require(len(a['positions'])<8,'no seat');a['positions'].append({'code':c,'name':e.get('name',c),'shares':n,'avg_cost':cost/n,'mark':price,'sleeve':e['sleeve']})
            a['cash']-=cost;remaining[i]-=n;budget[i]-=cost;journal.append({'code':c,'action':'BUY','shares':n,'price':price,'fee':n*price*BUY,'order_id':i,'fill_id':f['fill_id'],'time':f['time'],'reason':e['reason']})
        else: raise ValueError('unknown fill action')
    require(y['close_marks_verified'] is True,'missing verified marks');marks=y['close_marks'];
    for h in a['positions']:
        c=h['code'];require(c in marks and positive(marks[c]) and q[c]['down']<=marks[c]<=q[c]['up'],'missing/out-of-bounds close mark');h['mark']=marks[c]
    a['positions'].sort(key=lambda h:h['code']);a['as_of']=x['trade_date'];a['nav']=a['cash']+sum(h['shares']*h['mark'] for h in a['positions']);a['account_verified']=True
    pending=l['pending_exits']+[{'order_id':sell[k]['order_id'],'code':sell[k]['code'],'unfilled_shares':v} for k,v in sellremaining.items() if v and sell[k].get('retry_if_unfilled') is True]
    # Only mandatory unfilled exits are retried; conditional stops not triggered are not automatically market orders.
    a['pending_exits']=pending
    return {'strategy':VERSION,'status':'SETTLED_INPUT_CONFIRMED','execution_ready':False,'orders_published':False,'trade_date':x['trade_date'],'source_sha256':x['source']['sha256'],'locked_sha256':digest(l),'account':a,'journal':journal,'unused_buy_budget':budget,'unfilled_buy_shares_expired':remaining,'pending_exits':pending}

if __name__=='__main__':
    if len(sys.argv)!=4: raise SystemExit('usage: daily.py plan|lock|settle INPUT.json OUTPUT.json')
    try: result={'plan':plan,'lock':lock,'settle':settle}[sys.argv[1]](json.loads(Path(sys.argv[2]).read_text()))
    except (ValueError,KeyError,TypeError,OverflowError) as e: result={'strategy':VERSION,'status':'BLOCKED','execution_ready':False,'orders_published':False,'reason':str(e)}
    path=Path(sys.argv[3]); tmp=path.with_suffix(path.suffix+'.tmp');tmp.write_text(json.dumps(result,ensure_ascii=False,indent=2,allow_nan=False));tmp.replace(path);sys.exit(2 if result['status']=='BLOCKED' else 0)
