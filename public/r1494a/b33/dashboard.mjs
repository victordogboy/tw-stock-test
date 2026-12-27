// A stale failure report must not invalidate a separately verified, newer account.
// A failure for a not-yet-settled newer date is still shown as pending.
export function paidReportForDisplay(account,report,verified){
 const valid=account?.full_replay===true&&verified?.ready===true&&verified.signal===account.signal_date&&verified.trade===account.trade_date
 if(!valid)return report
 const same=report?.signal===account.signal_date&&report?.trade===account.trade_date
 if(same&&report?.status==='READY')return report
 if(report?.status==='UNVERIFIED'&&report.target_close>account.signal_date)return report
 return {status:'READY',signal:account.signal_date,trade:account.trade_date,
  target_close:account.signal_date,next_close:account.trade_date,coverage:same?report.coverage||{}:{},
  coverage_basis:'verified_replay_only',status_pending:true}
}
export function estimate(o,d,bars=[]){
 if(!o||!d||!bars.length||!(o.shares>0))return ''
 const buy=o.side==='BUY',limit=+o.limit
 const hit=x=>buy?x<limit-1e-7:x>limit+1e-7
 if(!hit(buy?d.low:d.high))return ''
 if(d.low===d.high)return '單一成交價，待查漲跌停'
 let qty=0,missing=false,prev=-1,at=''
 for(const b of bars){
  if(b.minute!==prev+1)missing=true
  prev=b.minute
  if(!(b.low>0&&b.high>=b.low&&b.open>=b.low&&b.open<=b.high)){missing=true;continue}
  if(!hit(buy?b.low:b.high))continue
  if(!(b.volume_shares>0)){missing=true;continue}
  if(b.low<d.low-1e-5||b.high>d.high+1e-5)return '分 K 與日行情不同，待核對'
  const n=Math.min(o.shares-qty,Math.floor(b.volume_shares/100))
  if(n>0&&!qty)at=new Date(Date.parse(b.start)+28800000).toISOString().slice(11,16)
  qty+=n
  if(qty===o.shares)break
 }
 if(!qty)return '分 K 可用量不足，待核對'
 const amount=money(qty)+' / '+money(o.shares)+' 股'
 return (missing?'已知分 K 試算 ':at+' 起模擬成交 ')+amount+(missing?'（量或時段不全）':'')
}
export function sessionState(o,d,bars=[]){
 if(!o||!d)return ''
 const buy=o.side==='BUY',limit=+o.limit
 const hit=x=>buy?x<limit-1e-7:x>limit+1e-7
 const extreme=buy?d.low:d.high
 if(hit(d.open))return '開盤已達價'
 if(!hit(extreme))return Math.abs(extreme-limit)<1e-7?'只到同價，模擬暫不計':'未見達價'
 const bar=bars.find(b=>b.volume_shares>0&&b.low>0&&b.high>=b.low&&hit(buy?b.low:b.high))
 if(!bar)return '盤中曾達價'
 const time=new Date(Date.parse(bar.start)+28800000).toISOString().slice(11,16)
 return '盤中曾達價 · '+time+' 分 K'
}
const fmt=n=>Number(n).toLocaleString('zh-TW',{maximumFractionDigits:3});
export function parse(csv){
 const [head,...lines]=csv.trim().split(/\r?\n/);
 const keys=head.split(',');
 if(keys.length!==13||keys[9]!=='fill_shares')throw Error('欄位錯誤');
 return lines.map(l=>{
   const v=l.split(',');
   if(v.length!==13||!/^\d{4}-\d\d-\d\d$/.test(v[0])||!['BUY','SELL'].includes(v[3]))throw Error('紀錄格式錯誤');
   return Object.fromEntries(keys.map((k,i)=>[k,v[i]]))
 }).reverse()
}
const reasons={prior_momentum:'動能進場',prior_rebound:'反彈進場',concentration_trim:'集中度減碼',prior_close_exit:'收盤條件出場',risk_reduce:'風險減碼'};
const status={filled:'全數成交',partial:'部分成交',locked_down:'跌停未成交',locked_up:'漲停未成交',not_traded_through:'未達模擬成交條件',invalid_or_missing_bar:'行情缺漏',volume_cap:'量能不足'};
function el(parent,tag,text='',cls=''){
 const node=document.createElement(tag);node.textContent=text;node.className=cls;parent.append(node);return node
}
async function get(path){
 const r=await fetch('./b33/'+path,{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);return r
}
const pct=x=>(100*x).toFixed(2)+'%',money=x=>Math.round(x).toLocaleString('zh-TW')
function select(parent,labels){
 const s=el(parent,'select');for(const l of labels)el(s,'option',l);return s
}
function table(parent,headers,rows){
 const box=el(parent,'div','','scroll33'),t=el(box,'table'),h=el(el(t,'thead'),'tr'),b=el(t,'tbody')
 for(const x of headers)el(h,'th',x)
 for(const row of rows){
  const tr=el(b,'tr')
  for(const x of row)el(tr,'td',x)
 }
 if(!rows.length)el(box,'p','此區間無紀錄','muted')
 return b
}
function metric(box,items){
 const grid=el(box,'div','','metrics33')
 for(const [label,value] of items){const card=el(grid,'div','','panel');el(card,'small',label,'muted');el(card,'strong',value)}
}
function stats(rows,base){
 let peak=base,dd=0
 for(const r of rows){peak=Math.max(peak,r[1]);dd=Math.min(dd,r[1]/peak-1)}
 return [rows.at(-1)[1]/base-1,dd]
}
function chart(box,rows){
 const c=el(box,'canvas');c.width=1400;c.height=380;c.style='width:100%;height:clamp(155px,24vw,300px)'
 const g=c.getContext('2d'),a=rows.map(r=>Math.log(r[1]/3000000)),b=rows.map(r=>Math.log(r[6]))
 const lo=Math.min(0,...a,...b),hi=Math.max(.01,...a,...b)
 for(const [line,color] of [[b,'#959f9a'],[a,'#126951']]){
  g.beginPath();g.strokeStyle=color;g.lineWidth=3
  line.forEach((v,i)=>g.lineTo(8+i*1384/Math.max(1,line.length-1),360-340*(v-lo)/(hi-lo)));g.stroke()
 }
 el(box,'small',rows[0][0]+' — '+rows.at(-1)[0]+'　綠線 B33 · 灰線 加權指數 · 對數刻度','muted')
}
function costBasis(orders,events){
 const book={},byDate=[...events]
 for(const o of [...orders].reverse()){
  while(byDate.length&&byDate[0].date<=o.date){
   const e=byDate.shift()
   if(e.type!=='stock_delivered'&&book[e.symbol])book[e.symbol].q+=e.shares_delta
  }
  const b=book[o.symbol]??={q:0,c:0},q=+o.fill_shares,v=q*o.fill_price
  if(!q)continue
  if(o.side==='BUY'){b.q+=q;b.c+=v+Number(o.fee)}
  else{
   const cost=b.c*q/b.q,profit=v-o.fee-cost
   o.pnl=pct(profit/cost)+'\n'+money(profit)+' 元'
   b.c-=cost;b.q-=q;if(!b.q)b.c=0
  }
 }
}
export async function dashboard(main,sel){
 const hero=sel.closest('.row')
 main.replaceChildren(hero);main.classList.add('b33')
 const yearLink=el(main,'a','B33＋微台 ｜ 固定本金近一年歷史交易 →');yearLink.href='?strategy=Dual&history=year';yearLink.style='display:block;background:#125742;color:white;padding:12px;margin:10px 0;text-decoration:none;border-radius:10px;text-align:center;font-weight:600'
 document.title='B33｜策略監控台';document.querySelector('.brand b').textContent='B33'
 hero.querySelector('h1').textContent='B33 動能與反彈策略'
 hero.querySelector('#heroDescription').textContent='233 檔 · 最多 4 檔 · 無 BTC · 往返成本 0.5855%'
 sel.value='B33';sel.onchange=()=>{const u=new URL(location.href);u.searchParams.set('strategy',sel.value);localStorage.setItem('r1494a-strategy',sel.value);location.assign(u)}
 el(main,'style',`
 .b33 .quotes33{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,285px),1fr));gap:10px}
 .b33 .stock33{border:1px solid #dde6df;border-radius:12px;padding:12px;font-size:14px}
 .b33 .stock33>div{display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px}
 .b33 .stock33 .ohl33{background:#f3f7f5;border-radius:8px;display:grid;grid-template-columns:repeat(4,1fr);text-align:center;gap:2px;padding:6px 0;margin-bottom:9px}
 .b33 .ohl33 span{display:block;color:#586962;font-size:12px}
 .b33 .ohl33 strong{font-size:14px;font-variant-numeric:tabular-nums}
 .b33 .stock33 .past33{font-weight:700;font-size:14px;margin:6px 0 2px}
 .b33 .stock33 .prices33{display:grid;grid-template-columns:1fr 1fr;gap:0;margin:10px 0}
 .b33 .prices33>div+div{border-left:1px solid #dde6df;padding-left:14px}
 .b33 .prices33 span{display:block;font-size:13px;color:#486157}
 .b33 .prices33 b{display:block;font-size:23px;font-weight:750;line-height:1.3;font-variant-numeric:tabular-nums}
 .b33 .stock33 .order33{flex-wrap:wrap;font-size:13px}
 .b33 .stock33 p{margin:4px 0;font-size:12px}
 .b33 .tabs33{display:flex;gap:clamp(8px,2vw,25px);border-bottom:1px solid #dfe5dc;margin:10px 0 16px}
 .b33 .tabs33 button{background:none;color:#65736d;box-shadow:none;padding:11px 0;border:0;border-radius:0;font-weight:500;white-space:nowrap;font-size:clamp(11px,3vw,15px)}
 .b33 .tabs33 button.active{border-bottom:3px solid #176a51;color:#176a51;font-weight:bold}
 .b33 .metrics33{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
 .b33 .metrics33 strong{display:block;font-size:clamp(16px,2vw,26px);margin-top:9px;overflow-wrap:anywhere}
 .b33 .panel{margin:12px 0;padding:clamp(10px,2vw,24px);min-width:0}
 .b33 .panel h2{font-size:17px;margin:0 0 14px}
 .b33 .scroll33{overflow:auto;max-height:72vh}
 .b33 table{width:100%;min-width:0;font-size:13px;border-collapse:collapse}
 .b33 table :is(td,th){text-align:right;white-space:pre;line-height:1.65;padding:12px 9px;border-bottom:1px solid #edf0eb}
 .b33 table :is(td,th):first-child{text-align:left;position:sticky;left:0;background:white}
 .b33 table th{font-size:12px;position:sticky;top:0;background:#f8faf6;z-index:1}
 .b33 table th:first-child{z-index:2}
 .b33 .bar33{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:13px;margin:10px 0}
 .b33 .bar33 :is(input,select,button){width:auto;max-width:145px;font-size:13px;padding:8px}
 .b33 .bar33 input{max-width:120px}
 @media(max-width:620px){body:has(.b33) header{padding:10px 12px;gap:10px}body:has(.b33) header .brand{white-space:nowrap;font-size:13px}body:has(.b33) header>div:last-child{min-width:0;overflow-x:auto;flex-wrap:nowrap!important;white-space:nowrap;font-size:11px}.b33.wrap{padding-top:14px}.b33 .controls{flex-wrap:nowrap;gap:5px}.b33 .controls select{width:135px;min-width:0}.b33 .controls button{padding:9px;font-size:12px}.b33 .metrics33{grid-template-columns:1fr 1fr;gap:6px}.b33 .metrics33 .panel{margin:0}.b33 table :is(td,th){font-size:11px;padding:8px 5px}.b33 .tabs33{justify-content:space-between;gap:2px}}
 `)
 const sourceURL=new URL(location.href)
 let savedSource=''
 try{savedSource=localStorage.getItem('b33-source')}catch{}
 const free=(sourceURL.searchParams.get('source')||savedSource)==='free'
 const sourceName=free?'免費版':'FinMind'
 const box=el(main,'div','','panel')
 const switcher=el(box,'div','','bar33')
 el(switcher,'strong','盤前帳本')
 for(const [value,label] of [['finmind','FinMind'],['free','免費版']]){
  const item=el(switcher,'button',label)
  const selected=free===(value==='free')
  item.setAttribute('aria-pressed',String(selected))
  item.style.cssText='min-width:80px;border-radius:9px;font-weight:700;'+(selected?'background:#135844;color:white':'background:white;color:#135844;border:1px solid #adcbc0')
  item.onclick=()=>{
   try{localStorage.setItem('b33-source',value)}catch{}
   const next=new URL(location.href)
   next.searchParams.set('strategy','B33')
   next.searchParams.set('source',value)
   location.assign(next)
  }
 }
 const databaseButton=el(switcher,'button','資料庫更新')
 databaseButton.onclick=()=>open(4)
 const parity=el(box,'div','核對兩份帳本中…')
 parity.setAttribute('aria-live','polite')
 const details=el(box,'details')
 el(details,'summary','查看試跑紀錄與資料範圍')
 const trialBody=el(details,'div')
 const labels={ESTIMATED:'日K估算成交（非完整分K驗證）',BASELINE:'共用起點',MATCH:'完全一致',DIFF:'有差異',WAITING:'等待同日帳本',UNVERIFIED:'未通過驗證'}
 const sections={selection:'選股',fills:'成交',positions:'持股',pnl:'損益'}
 const loadJSON=async path=>{
  const r=await fetch('./'+path+'.json?rev='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(15000)})
  if(!r.ok)throw Error('HTTP '+r.status)
  return r.json()
 }
 function compare(a,b,report,log){
  const compatible=report&&a&&b&&report.original_signal===a.signal_date&&a.signal_date===b.signal_date&&a.trade_date===b.trade_date&&report.signal===b.signal_date&&report.trade===b.trade_date
  let state=!report||report.status==='UNVERIFIED'?'UNVERIFIED':report.status==='ESTIMATED'?'ESTIMATED':!compatible?'WAITING':report.status
  const liveChecks={}
  const diff={}
  if(compatible&&['MATCH','DIFF','BASELINE'].includes(state)){
   for(const [k,fields] of Object.entries({selection:['market_on','orders'],fills:['fills','history'],positions:['positions'],pnl:['initial','cash','equity']})){
    liveChecks[k]=true
    for(const field of fields){
     if(!(field in a)||!(field in b)||JSON.stringify(a[field])!==JSON.stringify(b[field])){
      liveChecks[k]=false;diff[field]=[a[field],b[field]];state='DIFF'
     }
    }
   }
  }
  const entries=Object.entries(log||{}).sort(([x],[y])=>y.localeCompare(x))
  const matches=entries.filter(([day,v])=>v.status==='MATCH'&&(day!==b?.signal_date||state==='MATCH'))
  parity.replaceChildren()
  const line=el(parity,'strong',(labels[state]||'尚未核對')+' · '+(b?.signal_date||'—')+' ｜ 獨立一致 '+matches.length+' 日')
  line.style.color=['DIFF','UNVERIFIED'].includes(state)?'#a13716':'#135844'
  const grid=el(parity,'div')
  grid.style.cssText='display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin:10px 0'
  for(const [key,name] of Object.entries(sections)){
   const ok=compatible&&['MATCH','DIFF','BASELINE'].includes(state)?(liveChecks[key]&&report.checks?.[key]):null
   const tile=el(grid,'div',name+(ok==null?' —':ok?' ✓':' ✕'))
   tile.style.cssText='text-align:center;padding:7px 1px;border-radius:7px;font-size:13px;'+(ok==null?'background:#edf0f2':ok?'background:#e4f5ed;color:#105a43':'background:#ffebe3;color:#922c10')
  }
  el(parity,'small','FinMind '+(a?.trade_date||'未取得')+' ／ 免費 '+(b?.trade_date||'未取得')+' · 計畫日','muted')
  if(state==='DIFF')el(parity,'p','兩版結果不同，請先核對下方差異。')
  if(report?.error)el(parity,'p','免費更新失敗 · '+report.error)
  if(state==='ESTIMATED')el(parity,'p','缺少分K，使用日K估算成交；本日不計入完全一致驗證。','muted')
  if(state==='BASELINE')el(parity,'p','12/18 以前含當日共用起始紀錄，尚無獨立驗證日。','muted')
  trialBody.replaceChildren()
  if(report?.as_of)el(trialBody,'p','最近核對 '+report.as_of.slice(0,16).replace('T',' ')+'（台北）')
  el(trialBody,'p','免費版使用交易所行情及開休市日曆、Yahoo 台股分 K 與 FinMind 免費公司行動。參考價及漲跌停依前收估算，除權息日須特別核對。即時行情及歷史回測共用。')
  el(trialBody,'p','獨立一致日中有 '+matches.filter(([,v])=>v.fills>0).length+' 日有成交。無成交日不代表已驗證撮合。')
  if(state==='DIFF'){
   for(const [field,values] of Object.entries({...report.differences,...diff})){
    const pre=el(trialBody,'pre',field+'\nFinMind '+JSON.stringify(values[0])+'\n免費 '+JSON.stringify(values[1]))
    pre.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere'
   }
  }
  el(trialBody,'h3','近期試跑')
  for(const [day,v] of entries.slice(0,30)){
   const card=el(trialBody,'div')
   card.style.cssText='padding:9px 0;border-top:1px solid #dce4df'
   el(card,'strong',day+' · '+labels[v.status])
   el(card,'div','次日委託 '+v.orders+' 筆 · 當日成交 '+v.fills+' 筆 · 淨值 '+money(v.equity))
   el(card,'small',Object.entries(sections).map(([k,n])=>n+(v.checks?.[k]==null?' —':v.checks[k]?' ✓':' ✕')).join('　'))
  }
  const sources={TWSE:'上市日 K',TPEx:'上櫃日 K',TWSE_flow:'上市法人',TPEx_flow:'上櫃法人',TWSE_margin:'上市資券',TPEx_margin:'上櫃資券',TAIFEX:'股期'}
  if(report?.coverage){
   el(trialBody,'h3','免費資料庫')
   for(const [key,v] of Object.entries(report.coverage)){
    const item=el(trialBody,'div')
    item.style.cssText='display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px;padding:6px 0'
    el(item,'strong',(sources[key]||key)+' · '+v.days+' 日')
    el(item,'span',v.first+' 至 '+v.last)
   }
  }
 }
 const notice=el(main,'div','載入帳本…','notice'),info=el(main,'p','','muted'),tabs=el(main,'div','','tabs33'),body=el(main,'section')
 const panel=(title,parent=body)=>{const p=el(parent,'div','','panel');el(p,'h2',title);return p}
 const read=async f=>(await get(f)).json()
 let p,h,orders,tab=0,busy=false,stale=false,dbState={}
 const button=hero.querySelector('#refresh')
 button.textContent='重讀帳本'
 function status(){
  const now=new Date(Date.now()+28800000).toISOString()
  stale=p.trade_date<now.slice(0,10)||(p.trade_date===now.slice(0,10)&&now.slice(11,16)>='13:30')
  notice.textContent=(stale?'已收盤，下一交易日計畫待更新 ｜ ':'')+'訊號日 '+p.signal_date+' ｜ 計畫交易日 '+p.trade_date
  notice.style.color=stale?'#952f14':''
 }
 const name=s=>(h.names[s]||'')+' ('+s+')'
 const holding=s=>(s||'').split(';').filter(Boolean).map(x=>x.split(':'))
 let stopQuotes=()=>{}
 function monitor(parent,codes,pos){
  const bar=el(parent,'div','','bar33'),reload=el(bar,'button','更新現價'),note=el(bar,'span','查詢中…','muted')
  const grid=el(parent,'div','','quotes33')
  const items=[...codes].flatMap(s=>{
   const list=p.orders.filter(o=>o.symbol===s)
   return (list.length?list:[null]).map(o=>{
    const card=el(grid,'div','','stock33'),top=el(card,'div'),buy=o?.side==='BUY'
    el(top,'strong',name(s))
    el(top,'span',o?reasons[o.reason]||'委託':'續抱')
    const line=el(card,'div','','prices33'),quote=el(line,'div')
    const label=el(quote,'span','現價'),px=el(quote,'b','—')
    const ohl=el(card,'div','','ohl33')
    const cells=['開','高','低','最新'].map(k=>{const cell=el(ohl,'div');return [el(cell,'span',k),el(cell,'strong','—')]})
    const action=el(card,'div','','order33')
    el(action,'span',o?(buy?'買入 ':'賣出 ')+money(o.shares)+' 股':'持有 '+money(pos.get(s)||0)+' 股')
    const flag=el(action,'strong','查詢中')
    if(o){
     const limit=fmt(o.limit)
     const target=el(line,'div')
     el(target,'span',buy?'買入限價':'賣出限價')
     el(target,'b',limit)
     el(card,'p',buy?'開盤低於 '+limit+' 元就符合，不用等反彈。開盤較高或同價，等價格低於 '+limit+' 元。':'開盤高於 '+limit+' 元就符合。開盤較低或同價，等價格高於 '+limit+' 元。')
    }
    const past=el(card,'div','','past33')
    const simulated=el(card,'p')
    const evidence=el(card,'p','','muted')
    if(o)el(card,'p','持有 '+money(pos.get(s)||0)+' 股'+(o?.reserved?' · 預留 '+money(o.reserved)+' 元':''),'muted')
    const stamp=el(card,'p','','muted')
    return {s,o,px,label,flag,stamp,buy,cells,past,simulated,evidence}
   })
  })
  el(parent,'p','曾達價只表示當日行情符合價格條件。分 K 顯示可查到的達價分鐘，可能延遲。模擬成交量盤後核對，實際成交請看券商回報。','muted')
  const taipei=ms=>new Date(ms+28800000).toISOString()
  function active(){
   const local=taipei(Date.now()),hm=local.slice(11,16)
   return local.slice(0,10)===p?.trade_date&&hm>='09:00'&&hm<'13:30'
  }
  let controller,closed=false,failed=false,lastPoll=0
  const latest=new Map()
  const ranges=new Map(),minutes=new Map(),sessionDate=p.trade_date
  let checking=false,lastRange=0
  function record(q){
   if(q.trade_date!==sessionDate||!codes.has(q.code))return
   const time=Date.parse(q.source_time)
   if(!Number.isFinite(time)||time>Date.now()+5000||taipei(time).slice(0,10)!==sessionDate||!(q.price>0))return
   const old=ranges.get(q.code)
   if(q.open>0&&q.low>0&&q.low<=Math.min(q.open,q.price)&&q.high>=Math.max(q.open,q.price)){
    if(!old||time>=Date.parse(old.source_time))ranges.set(q.code,{...q,low:Math.min(q.low,old?.low??q.low),high:Math.max(q.high,old?.high??q.high)})
   }
   const d=ranges.get(q.code)
   if(d&&time>=Date.parse(d.source_time)){
    d.low=Math.min(d.low,q.price);d.high=Math.max(d.high,q.price)
   }
   if(q.minutes?.date===sessionDate&&Array.isArray(q.minutes.bars)){
    minutes.set(q.code,q.minutes.bars.filter(b=>b.start&&Date.parse(b.start)<=Date.now()&&taipei(Date.parse(b.start)).slice(0,10)===sessionDate))
   }
  }
  async function checkSession(){
   if(checking||closed||document.hidden)return
   checking=true;lastRange=Date.now()
   await Promise.all(['view=b33ohl','minutes=1'].map(async param=>{
    try{
     const r=await fetch('/api/c26/a56/quotes?'+param+'&codes='+[...codes].join(','),{cache:'no-store',signal:AbortSignal.timeout(18000)})
     if(!r.ok)return
     const data=await r.json()
     if(closed)return
     for(const q of data.quotes||[]){
      record(q)
      const prior=latest.get(q.code)
      if(q.price>0&&q.trade_date===sessionDate&&Date.parse(q.source_time)<=Date.now()&&(!prior||q.source_time>prior.source_time))latest.set(q.code,q)
      if(prior)record(prior)
     }
     render()
    }catch{}
   }))
   checking=false
  }
  async function update(){
   if(closed||reload.disabled||document.hidden)return
   reload.disabled=true
   lastPoll=Date.now()
   controller=new AbortController()
   const timeout=setTimeout(()=>controller.abort(),12000)
   let quotes=[]
   try{
    const r=await fetch('/api/c26/a56/quotes?view=b33&codes='+[...codes].join(','),{cache:'no-store',signal:controller.signal})
    if(r.ok)quotes=(await r.json()).quotes||[]
   }catch{}finally{clearTimeout(timeout);reload.disabled=false}
   if(closed)return
   failed=!quotes.length
   for(const q of quotes){
    record(q)
    const at=Date.parse(q.source_time)
    if(q.price>0&&Number.isFinite(at)&&at<=lastPoll+5000&&(!latest.has(q.code)||at>=Date.parse(latest.get(q.code).source_time)))latest.set(q.code,q)
   }
   render()
  }
  function render(){
   const now=Date.now(),live=active()
   let count=0
   for(const {s,o,px,label,flag,stamp,buy,cells,past,simulated,evidence} of items){
    const q=latest.get(s),ms=Date.parse(q?.source_time)
    const d=ranges.get(s),same=q?.trade_date===sessionDate
    const done=d&&taipei(Date.parse(d.source_time)).slice(11,16)>='13:30'
    const state=sessionState(o,d,minutes.get(s))
    cells[3][0].textContent=done?'收':'最新'
    ;[d?.open,d?.high,d?.low,done?d.price:same?q.price:d?.price].forEach((v,i)=>cells[i][1].textContent=v>0?fmt(v):'—')
    past.textContent=!o?'':!d?(sessionDate>taipei(now).slice(0,10)?'等待開盤':'當日行情待確認'):state+(state.includes('達價')&&!state.startsWith('未')?' · 待帳本確認':'')
    simulated.textContent=estimate(o,d,minutes.get(s))
    past.style.color=state.startsWith('開盤')||state.startsWith('盤中')?'#087543':'#755125'
    evidence.textContent=d?'日行情 '+d.source+' · '+taipei(Date.parse(d.source_time)).slice(11,19)+(done?' 收盤':' 截至此時'):''
    flag.style.color=''
    if(!(q?.price>0)||!Number.isFinite(ms)||ms>now+5000){
     label.textContent='現價';px.textContent='—';flag.textContent='無有效報價';stamp.textContent='請稍後重試';continue
    }
    count++
    const time=taipei(ms),old=time.slice(0,10)!==taipei(now).slice(0,10)
    const age=Math.max(0,Math.floor((now-ms)/1000))
    const ago=age<60?age+' 秒前':Math.floor(age/60)+' 分 '+age%60+' 秒前'
    const fresh=live&&!old&&!failed&&ms<=now&&now-ms<=15000&&(q.source==='MIS'||(q.source==='Yahoo 成交彙整'&&q.precision==='second'))
    const pass=fresh&&o&&(buy?q.price<o.limit:q.price>o.limit)
    label.textContent=old?'前次報價':fresh?'現價':live&&age>60?'舊報價':'報價'
    if(done&&same)label.textContent='收盤價'
    px.textContent=fmt(done&&same?d.price:q.price)
    stamp.textContent=q.source+' · '+time.slice(old?0:11,q.precision==='minute'?16:19).replace('T',' ')+(live&&!old?' · '+(q.precision==='minute'?'約 ':'')+ago:'')
    stamp.style.color=live&&age>60?'#a14210':''
    flag.textContent=old?'非今日':!live?(done?'已收盤':'非計畫盤中'):!fresh?(failed?'連線異常':age>60?'報價已過期':'僅供參考'):!o?'續抱':pass?(buy?'● 低於買入限價':'● 高於賣出限價'):q.price===o.limit?'同價，模擬暫不計':'目前價格未符合'
    if(pass)flag.style.color='#087543'
   }
   note.textContent=failed?'更新失敗，顯示上次資料':(count?count<items.length?'部分缺報價 · ':'查詢 ':'查詢失敗 · ')+taipei(lastPoll).slice(11,19)+(live?' · 每 3 秒查詢':' · 盤中每 3 秒查詢')
  }
  reload.onclick=()=>{update();checkSession()}
  let wasActive=active()
  const timer=setInterval(()=>{if(document.hidden)return;const current=active();if(Date.now()-lastRange>=(current?30000:60000)&&sessionDate===taipei(Date.now()).slice(0,10))checkSession();if(lastPoll)render();if(current!==wasActive||current&&Date.now()-lastPoll>=2500)update();wasActive=current},1000)
  stopQuotes=()=>{closed=true;clearInterval(timer);controller?.abort()}
  update();checkSession()
 }
 function plan(){
  if(!p)return
  status()
  if(free&&stale)el(panel('待更新'),'p','免費版暫無下一交易日計畫。以下僅為上次已核對帳本，不是新委託。')
  const b=panel(stale?'歷史計畫 · 請勿作為新委託依據':'隔日盤前計畫')
  el(b,'p',p.trade_date+' ｜ '+p.state+' · '+(p.market_on?'允許進場':'進場關閉'))
  el(b,'p',p.note,'muted')
  metric(b,[['帳戶淨值',money(p.equity??p.cash)],['累計損益',money(p.equity-p.initial)],['可用現金',money(p.cash)],['持股',holding(p.positions).length+' 檔'],['盤前委託',p.orders.length+' 筆']])
  el(b,'h3',p.trade_date+' 持股與買賣計畫')
  const pos=new Map(holding(p.positions)),codes=new Set([...pos.keys(),...p.orders.map(o=>o.symbol)])
  if(!codes.size)el(b,'p','該交易日盤前空手，無買賣委託。')
  else monitor(b,codes,pos)
  const last=p.history?.at(-1)?.date
  if(last){
   const result=panel(last+' 模擬委託核對')
   for(const o of p.history.filter(x=>x.date===last)){
    const n=+o.fill_shares
    el(result,'p',name(o.symbol)+' · '+(o.side==='BUY'?'買入':'賣出')+' · '+(n>0?(n===+o.shares?'全部成交':'部分成交')+' '+money(n)+' 股，均價 '+fmt(o.fill_price):'未成交'))
   }
  }
  const l=panel('模擬帳本成交紀錄')
  table(l,['成交日','標的','動作','成交均價','股數','費稅'],[...p.fills].reverse().map(o=>[o.date,name(o.symbol),o.side==='BUY'?'買入':'賣出',fmt(o.fill_price),o.fill_shares,fmt(o.fee)]))
  table(panel('交易開關逐日核對 · 歷史回測'),['交易日','進場開關','持股','股票曝險','淨值'],h.days.slice(-10).reverse().map(r=>[r[0],r[5]?'開':'關',holding(r[4]).length,pct(r[3]/r[1]),money(r[1])]))
 }
 function performance(){
  const bar=el(body,'div','','bar33')
  el(bar,'span','檢視日期');const date=select(bar,h.days.map(r=>r[0]).reverse())
  el(bar,'span','試算初始本金（元）');const cap=el(bar,'input');cap.type='number';cap.value=3000000
  const area=el(body,'div')
  function draw(){
   area.replaceChildren()
   const rows=h.days.slice(0,h.days.length-date.selectedIndex),r=rows.at(-1),[ret,dd]=stats(rows,3000000)
   if(!(cap.value>0)){el(area,'p','請輸入正數');return}
   metric(area,[['股票曝險',pct(r[3]/r[1])],['持股',holding(r[4]).length+' 檔'],['當日委託',orders.filter(o=>o.date===r[0]).length+' 筆'],['當日進場開關',r[5]?'開':'關']])
   const b=panel('歷史帳本持股與資金',area)
   el(b,'p','現金 '+money(r[2])+' 元 · 應收 '+money(r[7])+' 元 · 股票市值 '+money(r[3])+' 元')
   el(b,'p',holding(r[4]).map(([s,q])=>name(s)+' '+money(q)+' 股').join('　')||'空手')
   const c=panel('累積淨值',area)
   el(c,'p','累積報酬 '+pct(ret)+' · 最大回撤 '+pct(dd)+' · 加權指數 '+pct(r[6]-1))
   el(c,'p','試算淨值 '+money(cap.value*(1+ret))+' 元 · 僅等比例換算，不改動原始持股','muted');chart(c,rows)
   const tail=rows.filter(d=>d[0]>='2026-11-23')
   if(tail.length){
    const start=rows[rows.length-tail.length-1], [gain,drop]=stats(tail,start[1])
    const x=panel('11/23 起 · 歷史帳本接續',area)
    el(x,'p','截至 '+r[0]+' · 報酬 '+pct(gain)+' · 區間最大回撤 '+pct(drop)+' · 加權指數 '+pct(r[6]/start[6]-1))
    el(x,'p','沿用 11/20 收盤持股及交割款。12/16 另以 300 萬空手起算。','muted')
    table(x,['日期','當日報酬','淨值','委託','成交'],tail.map((v,i)=>{
     const os=orders.filter(o=>o.date===v[0])
     return [v[0],pct(v[1]/(tail[i-1]||start)[1]-1),money(v[1]),os.length,os.filter(o=>+o.fill_shares).length]
    }).reverse())
   }
   const block=panel('年度與逐月績效',area),years=[...new Set(rows.map(d=>d[0].slice(0,4)))].reverse(),year=select(block,years),out=el(block,'div')
   function group(period){
    const a=rows.filter(d=>d[0].startsWith(period)),prev=rows[rows.indexOf(a[0])-1],v=stats(a,prev?.[1]??3000000)
    return [period,pct(v[0]),pct(v[1]),pct(a.at(-1)[6]/(prev?.[6]??1)-1),money(a.at(-1)[1])]
   }
   const show=()=>{out.replaceChildren();table(out,['期間','B33 報酬','期間最大回撤','加權指數','期末淨值'],[...years.map(group),...[...new Set(rows.filter(d=>d[0].startsWith(year.value)).map(d=>d[0].slice(0,7)))].map(group)])}
   year.onchange=show;show()
  }
  cap.onchange=date.onchange=draw;draw()
 }
 function trades(){
  const b=panel('交易與未成交')
  el(b,'p','2016/11/21 – 2026/12/15 · 日 K 回測。賣出損益依平均成本扣除費稅，不含現金股利。','muted')
  const bar=el(b,'div','','bar33'),q=el(bar,'input');q.placeholder='股票代號或名稱'
  const month=select(bar,['全部月份','11/23 – 12/15',...new Set(orders.map(o=>o.date.slice(0,7)))]),side=select(bar,['全部委託','買入','賣出']),state=select(bar,['全部狀態','有成交','部分成交','未成交']),download=el(bar,'button','匯出目前篩選 CSV')
  const count=el(b,'p','','muted'),box=el(b,'div'),more=el(b,'button','再載入 30 筆')
  let n=30
  function show(){
   const rows=orders.filter(o=>name(o.symbol).includes(q.value.trim())&&(!month.selectedIndex||(month.selectedIndex===1?o.date>="2026-11-23":o.date.startsWith(month.value)))&&(!side.selectedIndex||o.side===['','BUY','SELL'][side.selectedIndex])&&[true,+o.fill_shares>0,o.status==='partial',+o.fill_shares===0][state.selectedIndex])
   count.textContent=rows.length+' 筆委託 · '+rows.filter(o=>+o.fill_shares).length+' 筆有成交'
   box.replaceChildren();more.hidden=n>=rows.length
   table(box,['成交或委託日／訊號日','標的／狀態','動作／原因','委託價','成交均價','成交金額／股數','費稅','賣出損益'],rows.slice(0,n).map(o=>[o.date+'\n訊號 '+o.signal_date,name(o.symbol)+'\n'+status[o.status],(o.side==='BUY'?'買入':'賣出')+'\n'+reasons[o.reason],fmt(o.limit),+o.fill_shares?fmt(o.fill_price):'—',money(o.fill_shares*o.fill_price)+' 元\n'+money(o.fill_shares)+' / '+money(o.shares)+' 股',fmt(o.fee),o.pnl||'—']))
   download.onclick=()=>{
    const fields=Object.keys(orders[0]).filter(k=>k!=='pnl')
    const csv=[fields.join(','),...rows.map(o=>fields.map(k=>o[k]).join(','))].join('\r\n')
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='B33.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),500)
   }
  }
  bar.oninput=()=>{n=30;show()};more.onclick=()=>{n+=30;show()};show()
 }
 function rules(){
  const b=panel('策略規則與資料')
  for(const t of ['動能與反彈是兩種進場訊號。市場廣度恢復用於判斷能否進場，沒有獨立的恢復買單。','弱勢反彈有兩種條件。訊號日前五日累跌至少 2%，訊號日上漲至少 0.8%。另一種是融資維持率代理值低於 165%、三日回升、融資餘額十日減少超過 2%，且訊號日上漲。','新帳本自 2026/12/16 空手起算，初始資金 300 萬元。','最多 4 檔，單檔新買預算上限 24.8%。盤前固定委託，未成交不遞補。','動態基準依 20 日平均成交金額排序，保留前 400 名內既有成分，補足 200 檔。','回測以日 K 撮合。新帳本按已完成交易日的一般時段分 K 核對，每分鐘參與量上限 1%。','分 K 抽查 31 筆，30 筆通過行情檢查，其中 7 筆成交股數及均價皆與日 K 相同。'])el(b,'p',t)
  for(const [label,path] of [['完整交易 CSV','backtest.csv'],['分 K 抽查 CSV','minute-check.csv'],['資料覆蓋報告','coverage.json']])el(el(b,'p'),'a',label).href='./b33/'+path
 }
 function database(){
  const b=panel('資料庫更新')
  const bar=el(b,'div','','bar33')
  const reread=el(bar,'button','重新查詢進度')
  reread.onclick=refresh
  el(b,'p','兩版獨立結算，台北時間 18:00 後自動重算；只在所需資料及既有委託核對通過後發布次日計畫。','muted')
  const dsNames={TaiwanStockPrice:'全市場日 K', 'TaiwanStockPrice:TAIEX':'加權指數',TaiwanStockTradingDate:'交易日曆',TaiwanStockPriceLimit:'漲跌停及參考價',TaiwanStockMarginPurchaseShortSale:'融資融券',TaiwanStockInstitutionalInvestorsBuySell:'法人籌碼',TaiwanFuturesDaily:'股期日 K',TaiwanStockKBar:'個股分 K',TaiwanStockDividend:'股利',TaiwanStockSplitPrice:'分割',TaiwanStockCapitalReductionReferencePrice:'減資',TWSE:'上市日 K',TPEx:'上櫃日 K',TWSE_flow:'上市法人',TPEx_flow:'上櫃法人',TWSE_margin:'上市資券',TPEx_margin:'上櫃資券',TAIFEX:'股期'}
  for(const [name,account,report,workflow] of [['FinMind',dbState.original,dbState.paid,'b33.yml'],['免費版',dbState.shadow,dbState.free,'b33-free.yml']]){
   const card=panel(name+' 資料更新',body)
   const expired=!account||account.trade_date+'T13:30'<=new Date(Date.now()+28800000).toISOString().slice(0,16)
   const state=report?.status==='UNVERIFIED'?'更新未完成':expired?'次日計畫待更新':account?'已有下一交易日計畫':'尚未取得'
   el(card,'strong',state).style.color=expired||report?.status==='UNVERIFIED'?'#952f14':'#135844'
   el(card,'p','帳本結算日 '+(account?.signal_date||'未取得')+' ｜ 計畫日 '+(account?.trade_date||'未取得'))
   el(card,'p',(name==='FinMind'?'最近更新 ':'最近核對 ')+(report?.as_of?.slice(0,16).replace('T',' ')||'尚未回報')+' ｜ 下次結算日 '+(account?.trade_date||'—'),'muted')
   if(report?.last_checked_at)el(card,'small','最近檢查 '+report.last_checked_at.slice(0,16).replace('T',' '),'muted')
   if(report?.status_pending)el(card,'p','帳本已通過重播；資料報告待同步。','muted')
   if(report?.coverage_basis==='verified_replay_reconstructed')el(card,'p','資料日期範圍依成功重播紀錄重建；原始逐筆數量未保留。','muted')
   if(report?.error)el(card,'p','失敗原因：'+report.error).style.color='#952f14'
   if(report?.capture_missing?.length)el(card,'p','分 K 待補：'+report.capture_missing.join('、'))
   const rows=Object.entries(report?.coverage||{}).map(([k,v])=>[dsNames[k]||k,v.first||'—',v.last||(v.empty?'無事件':'—'),v.days??'—'])
   if(rows.length)table(card,['資料種類','起始日','最新取得日','日數'],rows)
   else el(card,'p','尚無本次資料取得紀錄；帳本日期不代表所有來源已更新。','muted')
   const link=el(card,'a','手動執行更新（GitHub Actions）')
   link.href='https://github.com/victordogboy/tw-stock-test/actions/workflows/'+workflow
   link.target='_blank';link.rel='noopener'
   if(name==='FinMind'){
    el(card,'p','後端使用 FINMIND_TOKEN 私密設定，無須每次輸入。此頁不顯示 Token；日資料按需由 FinMind 取得。','muted')
    const secret=el(card,'a','更換後端 Token（管理員）')
    secret.href='https://github.com/victordogboy/tw-stock-test/settings/secrets/actions';secret.target='_blank';secret.rel='noopener'
   }
  }
 }
 const views=[plan,performance,trades,rules,database]
 function open(i){stopQuotes();tab=i;body.replaceChildren();[...tabs.children].forEach((b,j)=>b.classList.toggle('active',i===j));databaseButton.setAttribute('aria-pressed',String(i===4));views[i]()}
 async function refresh(){
  if(busy)return
  busy=true;button.disabled=true
  try{
   const [original,shadow,report,trial,paid,verified]=await Promise.all(['b33/account','b33-free/account','b33-free/status','b33-free/trial','b33/status','b33/coverage'].map(f=>loadJSON(f).catch(()=>null)))
   dbState={original,shadow,free:report,paid:paidReportForDisplay(original,paid,verified)}
   compare(original,shadow,report,trial)
   const a=free?shadow:original
   if(!a)throw Error(sourceName+'帳本無法讀取')
   if(free&&(!report||!['MATCH','BASELINE','DIFF','WAITING','ESTIMATED'].includes(report.status)||report.signal!==a.signal_date||report.trade!==a.trade_date)&&!(a.trade_date+'T13:30'<=new Date(Date.now()+28800000).toISOString().slice(0,16)))throw Error('免費資料未驗證或日期不符')
   
   if((!free&&!a.full_replay)||!/^\d{4}-\d{2}-\d{2}$/.test(a.trade_date)||!(a.signal_date<a.trade_date)||!Array.isArray(a.orders)||!Array.isArray(a.fills)||a.trade_date<p?.trade_date)throw Error('帳本日期或驗證狀態異常')
   if(!h){
    const [history,csv]=await Promise.all([read('history.json'),get('backtest.csv').then(r=>r.text())])
    orders=parse(csv);costBasis(orders,history.actions);h=history
    ;['持股與隔日計畫','歷史模擬績效','歷史交易與未成交','規則與資料'].forEach((s,i)=>el(tabs,'button',s).onclick=()=>open(i))
   }
   const changed=JSON.stringify(a)!==JSON.stringify(p)||stale!==(a.trade_date+'T13:30'<=new Date(Date.now()+28800000).toISOString().slice(0,16))
   p=a
   status()
   info.textContent=sourceName+' · '+(free?'獨立更新，參考價依前收估算':p.full_replay?'完整重播 · 動態基準已接續 '+p.benchmark_days+' 日':'完整重播待驗證')+' ｜ 歷史回測至 '+h.days.at(-1)[0]
   if(tab===0&&changed)open(0)
   if(tab===4)open(4)
  }catch(e){
   info.textContent=''
   notice.textContent='帳本更新失敗，暫停顯示計畫 · '+e.message
   if(tab===0){stopQuotes();body.replaceChildren()}
   if(tab===4)open(4)
   p=null
  }finally{busy=false;button.disabled=false}
 }
 button.onclick=refresh
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){refresh()}})
 await refresh();if(sourceURL.searchParams.get('view')==='database')open(4);setInterval(()=>{if(!document.hidden)refresh()},60000)
}

