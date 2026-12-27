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
