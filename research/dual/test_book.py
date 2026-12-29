import book
from types import SimpleNamespace
h=book.initial()
d='2026-12-28'
h['plans'][d]={'stock':{},'tx':{'target':2,'stop':29800}}
bar=lambda date:[dict(date=date,contract_date='202701',trading_session='position',volume=1000,open=30000,max=30100,min=29900,close=30050)]
def add(d,q,side,n,shares,px):
    book.close_day(h,dict(date=d,positions='2330:'+str(q) if q else '',equity=2100000,cash=2000000,receivable=0,stale_held_quotes=0),[dict(symbol='2330',side=side,fill_shares=n,shares=shares,fee=10,fill_price=px)],{'2330':105},38000,bar)
add(d,100,'BUY',100,200,100)
r=h['days'][-1]
assert r['miss'][0]['remaining']==100 and r['future']==900900 and r['holds'][0]['cost']==100.1
d='2026-12-29'
h['plans'][d]={'stock':{},'tx':{'target':0,'stop':None}}
add(d,0,'SELL',100,100,110)
assert h['days'][-1]['fills'][0]['pnl']==980 and h['days'][-1]['future']==899800
assert book.futures(d,h['base'],{'target':-1,'stop':30060},bar)[1]==899299.94
assert book.futures(d,h['base'],{'target':0},bar)[2]==[]
print('OK')

assert r['risk']==dict(high=30100,low=29900,open=30000,qty=2,openingEquity=899900)
risk={}
pos,eq,_=book.futures(d,h['base'],{'target':-1,'stop':30060},bar,risk)
assert pos['q']==0 and risk['qty']==-1 and risk['high']==30100 and risk['openingEquity']==899950

risk={}
book.futures(d,h['base'],{'target':0},bar,risk)
assert risk['qty']==0 and risk['low']==29900
risk={}
book.futures(d,h['base'],{'target':0},lambda day:[],risk)
assert risk['missing']
trial=book.initial()
assert book.no_stock_exposure(trial)
trial['days']=[{'holds':[{'symbol':'2330'}]},{'holds':[]}]
assert not book.no_stock_exposure(trial)
trial=book.initial()
trial['plans'][d]={'stock':{'orders':[{'side':'BUY'}]}}
assert not book.no_stock_exposure(trial)
for flag in ['pendingClose','provisional','lateReplay']:
    s=dict(target=1,stop=None,price=30000,updated=d+'T08:00',**{flag:True})
    book.freeze(trial,dict(date=d,tx=s))
    assert 'tx' not in trial['plans'][d]
    trial['plans'][d]['tx']=s
    try:book.close_day(trial,{'date':d},[],{},0,bar)
    except ValueError:pass
    else:raise AssertionError(flag)
    del trial['plans'][d]['tx']
assert not trial['days']
