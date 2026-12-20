import sys,json,time,datetime as dt,urllib.request,urllib.parse,gzip,csv,re,math
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'b33'))
import source,daily,engine
from source import SYMBOLS
CACHE=Path('.b33-local')
CACHE.mkdir(exist_ok=True)
TZ=dt.timezone(dt.timedelta(hours=8))
urls=['www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date={day}&type=ALL&response=json','www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date={slash}&id=&response=json','www.twse.com.tw/rwd/zh/fund/T86?date={day}&selectType=ALL&response=json','www.tpex.org.tw/www/zh-tw/insti/dailyTrade?date={slash}&type=Daily&sect=EW&response=json','www.twse.com.tw/rwd/zh/marginTrading/MI_MARGN?date={day}&selectType=ALL&response=json','www.tpex.org.tw/www/zh-tw/margin/balance?date={slash}&response=json']

def get(url):
    for delay in (1,4,10):
        try:
            with urllib.request.urlopen(urllib.request.Request('https://'+url,headers={'User-Agent':'Mozilla/5.0'}),timeout=45) as r:
                return r.read()
        except OSError:
            time.sleep(delay)
    raise ValueError('unavailable '+url.split('?')[0])

def num(x):
    try:return float(str(x).replace(',',''))
    except ValueError:return None

def table(i,date):
    day=date.replace('-','')
    slash=date.replace('-','/')
    key=CACHE/f'{date}-{i}.gz'
    if key.exists():return json.loads(gzip.decompress(key.read_bytes()))
    if i==6:
        raw=get(f'www.taifex.com.tw/cht/3/futDataDown?down_type=1&commodity_id=all&queryStartDate={slash}&queryEndDate={slash}')
        rows=[dict(futures_id=r[1].strip()) for r in csv.reader(raw.decode('cp950').splitlines()) if r and r[0]==slash]
    else:
        data=json.loads(get(urls[i].format(day=day,slash=slash)))
        if data.get('date')!=day:raise ValueError(f'date mismatch {date} {i}')
        ts=data.get('tables',[data])
        rows=[]
        for r in max(ts,key=lambda t:len(t.get('data',[])))['data']:
            s=r[0].strip()
            if not re.fullmatch('[1-9][0-9]{3}',s):continue
            a=dict(stock_id=s,date=date)
            if i<2:
                v,m,o,h,l,c=[num(r[j]) for j in ([2,4,5,6,7,8] if i==0 else [8,9,4,5,6,2])]
                if not c:continue
                a.update(Trading_Volume=v,Trading_money=m,open=o,max=h,min=l,close=c)
            elif i<4:
                for name,j in [('Foreign_Investor',4),('Investment_Trust',8 if i==2 else 13)]:
                    rows.append(dict(**a,name=name,buy=num(r[j]),sell=0))
                continue
            else:a.update(MarginPurchaseTodayBalance=num(r[6]))
            rows.append(a)
        if i==0:
            idx=next(num(r[1]) for r in ts[0]['data'] if r[0]=='發行量加權股價指數')
            rows.append(dict(date=date,stock_id='TAIEX',close=idx))
    if len(rows)<180:raise ValueError(f'short table {i} {date}')
    key.write_bytes(gzip.compress(json.dumps(rows).encode(),1))
    return rows

def anon(name,date,start,symbol=None):
    query=urllib.parse.urlencode(dict(dataset=name,start_date=start,end_date=date))
    if symbol:query+='&data_id='+symbol
    obj=json.loads(get('api.finmindtrade.com/api/v4/data?'+query))
    if obj['status']!=200:raise ValueError(name)
    return obj['data']

exposure=set()
prices={}
def fetch(dataset,date,code=None,start=None,allow_empty=False):
    if dataset=='TaiwanStockPrice' and code=='TAIEX':
        prices.clear()
        days=[r['date'] for r in anon('TaiwanStockTradingDate',date,start) if start<=r['date']<=date]
        return [table(0,d)[-1] for d in days]
    if dataset=='TaiwanStockPrice':
        rows=table(0,date)[:-1]+table(1,date)
        prices.update({r['stock_id']:r['close'] for r in rows})
        return rows
    if dataset=='TaiwanStockPriceLimit':
        rows=[]
        if not prices:
            prices.update({r['stock_id']:r['close'] for r in table(0,'2026-07-28')[:-1]+table(1,'2026-07-28')})
        for s in SYMBOLS:
            if s not in prices:continue
            p=prices[s]
            low=p*.9
            rows.append(dict(stock_id=s,date=date,reference_price=p,limit_up=engine.floor_tick(p*1.1),limit_down=round(math.ceil((low-1e-8)/engine.tick(low))*engine.tick(low),2)))
        return rows
    if dataset=='TaiwanFuturesDaily':return table(6,date)
    if dataset=='TaiwanStockMarginPurchaseShortSale':return table(4,date)+table(5,date)
    if dataset=='TaiwanStockInstitutionalInvestorsBuySell':return table(2,date)+table(3,date)
    if dataset in ('TaiwanStockDividend','TaiwanStockCapitalReductionReferencePrice','TaiwanStockSplitPrice'):
        events=[]
        for symbol in sorted(exposure):
            cache=CACHE/f'{dataset}-{symbol}-{date}.json'
            if not cache.exists():
                rows=anon(dataset,date,start or date,symbol)
                if any(str(r['stock_id'])!=symbol for r in rows):raise ValueError('mixed corporate ids')
                cache.write_text(json.dumps(rows))
            events.extend(json.loads(cache.read_text()))
        return events
    return anon(dataset,date,start or date)

def bars(s,date):
    for suffix in ['TW','TWO']:
        sym=s+'.'+suffix
        try:
            html=get('tw.stock.yahoo.com/quote/'+sym).decode()
            obj=json.JSONDecoder().raw_decode(html.split('"MarketChartStore":')[1])[0]['libra'][sym]
            q=obj['indicators']['quote'][0]
            rows=[]
            for i,t in enumerate(obj['timestamp']):
                stamp=dt.datetime.fromtimestamp(t,TZ)
                if stamp.date().isoformat()!=date:raise ValueError('wrong quote date')
                if q['volume'][i] is None:continue
                rows.append(dict(stock_id=s,date=date,minute=stamp.strftime('%H:%M'),**{k:q[k][i] for k in ['open','high','low','close','volume']}))
            if sum(r['volume'] for r in rows)*1000!=int(obj['quote']['volume']):continue
            if rows[0]['minute']=='09:01' and q['volume'][0] is None:
                # Empty opening bucket, no executable volume.
                p=rows[0]['open']
                rows.insert(0,dict(stock_id=s,date=date,minute='09:00',open=p,high=p,low=p,close=p,volume=0))
            if rows[-1]['minute']=='13:30':return rows
        except (KeyError,IndexError,TypeError,ValueError):continue
    raise ValueError('minute unavailable '+date+' '+s)
