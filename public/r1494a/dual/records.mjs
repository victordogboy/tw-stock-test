export function targetLots(t,v,p){
 const cap=Math.floor(2.5*v/(10*t.price))
 let q=Math.sign(t.weight)*Math.min(cap,Math.floor(Math.abs(t.weight)*.02*v/(10*Math.max(t.atr5,t.atr20,1))))
 if(Math.abs(p)<=cap && Math.sign(q)===Math.sign(p) && Math.abs(q-p)<Math.max(2,Math.abs(q)*.3)-1e-8)q=p
 while(q&&Math.abs(q)*t.price*10>2.5*Math.max(1,v-(2+t.price*.0001)*Math.abs(q-p)*10))q-=Math.sign(q)
 return q
}
const f=(n,d=2)=>n==null?'—':Number(n).toLocaleString('zh-TW',{maximumFractionDigits:d})
const money=n=>f(n,0)
const pct=n=>(n>0?'+':'')+f(n*100)+'%'
const reasons={locked_up:'整日漲停',locked_down:'整日跌停',partial:'成交量上限',volume_cap:'成交量上限',not_traded_through:'未穿過限價',gap_limit_cancel:'跳空超過 9%',outside_limits:'超出漲跌停範圍',invalid_or_missing_bar:'行情缺漏或異常',partial_board:'整張限制',below_1_lot:'不足一張'}
export function records(main,el,home,top){
 const nav=el(main,'nav','','du-tabs'),body=el(main,'div','','du-record')
 main.insertBefore(nav,home[0])
 el(main,'style',`
 .du-tabs{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:5px;margin:12px 0}
 .du-tabs button{padding:9px 0;border-radius:9px;background:#e4ede7;color:#305246;border:0;font-size:14px;min-width:0}
 .du-tabs button[aria-pressed=true]{background:#125742;color:white}
 .du-record .du-note{margin:9px 0;line-height:1.6}
 .du-record h3{margin:0 0 6px;font-size:16px}
 .du-record .pair{display:flex;justify-content:space-between;gap:8px;border-top:1px solid #edf1ef;padding:5px 0;flex-wrap:wrap}
 .du-record .pair span{color:#50665e}
 .du-record .plus{color:#b54334}.du-record .minus{color:#16714d}
 .du-record svg{width:100%;display:block;margin:8px 0}
 .du-record .empty{padding:22px;text-align:center}
 .du-record summary{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}
 .du-record .legend{display:flex;gap:12px;flex-wrap:wrap}
 .du-record .legend label{display:flex;align-items:center;gap:3px}
 .du-record input[type=checkbox]{width:auto}
 .du-record [hidden],main.wrap>[hidden]{display:none!important}
 @media(max-width:670px){.du-tabs{grid-template-columns:repeat(3,minmax(0,1fr))}.du-record .du-note{padding:12px}}
 `)
 const desc=main.querySelector('#heroDescription'),liveTitle=desc?.textContent
 let signal
 const picker=el(main,'div','','du-record')
 main.insertBefore(picker,home[0])
 const direct=new URLSearchParams(location.search).get('history')==='year'
 let tab=direct?2:0,data,quotes={},limit=20,mode=direct?'year':'live',tape,simulation,loading=false,error='',filter='全部'
 let capital=Number(localStorage.getItem('dual-year-capital')||3000000)
 async function simulate(){
  loading=true;simulation=null;error='';render()
  try{
   const {replay}=await import('./year.mjs?v=risk3')
   if(!tape){
    const r=await fetch(new URL('./year.bin',import.meta.url),{signal:AbortSignal.timeout(30000)})
    if(!r.ok)throw Error('無法下載歷史資料')
    tape=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json()
    if(tape[1].length!==240||tape[1].at(-1)[0]!=='2026-12-24'){tape=null;throw Error('歷史區間不完整')}
   }
   simulation=replay(tape,capital)
   if(capital===3000000&&Math.abs(simulation.days.at(-1).total-5200298.64817)>.01){simulation=null;throw Error('帳本核對失敗')}
   localStorage.setItem('dual-year-capital',capital)
  }catch(e){error=e.message}
  loading=false;render()
 }
 function switchMode(m){
  mode=m;limit=20;filter='全部'
  const url=new URL(location.href)
  if(m==='year')url.searchParams.set('history','year');else url.searchParams.delete('history')
  history.replaceState(null,'',url)
  if(mode==='year'&&!simulation&&!loading)simulate();else render()
 }
 el(main,'style',`
 .du-record .mode{display:flex;gap:5px;margin:10px 0;flex-wrap:wrap}
 .du-record .mode button{float:none;flex:1 1 auto;background:#edf3f0;color:#24483d;border:0;border-radius:8px;padding:10px 7px;font-size:14px}
 .du-record .mode button[aria-pressed=true],.du-record .mode .go{color:white;background:#125742}
 .du-record .mode input{width:130px;min-width:0;flex:2;padding:8px;border:1px solid #adc2bc;border-radius:8px;font-size:16px}
 .du-record .mode label{align-self:center}
 `)
 function choose(b,items,current,change){
  const line=el(b,'div','','mode')
  for(const [k,name] of items){const btn=el(line,'button',name);btn.setAttribute('aria-pressed',String(k===current));btn.onclick=()=>change(k)}
 }
 const shortcut=el(main,'button','近一年固定本金試算 →')
 shortcut.style='background:#125742;color:white;border:none;border-radius:9px;padding:12px;width:100%'
 main.insertBefore(shortcut,home[0]);home.push(shortcut)
 shortcut.onclick=()=>{tab=2;switchMode('year')}

 let range=direct?'1':'live',archive,fetching=false,failed=false
 async function getArchive(){
  fetching=true
  try{
   const response=await fetch(new URL('./curves.json',import.meta.url),{signal:AbortSignal.timeout(20000)})
   if(!response.ok)throw Error()
   const rows=await response.json()
   if(rows.length!==2418||rows[0][0]!=='2016-11-21'||rows.at(-1)[0]!=='2026-10-22'||rows.some(([d,n,x],i)=>!(n>0&&x>0)||i&&d<=rows[i-1][0]))throw Error()
   archive=rows.map(([date,total,benchmark])=>({date,total,benchmark}))
  }catch{failed=true}
  fetching=false;render()
 }
 function performance(){
  choose(body,[['live','實盤至今'],['1','近 1Y'],['5','近 5Y'],['10','近 10Y']],range,k=>{range=k;failed=false;render()})
  let source,title
  if(range==='live'){
   if(!data)return empty('上線帳本尚未取得')
   source=[data.base,...data.days];title='上線追蹤 · 模擬成交，未接券商'
  }else if(range==='1'){
   if(!simulation){
    if(!loading&&!error)return void simulate()
    return empty(error||'正在重播近一年…')
   }
   source=[simulation.base,...simulation.days];title='固定本金 '+money(simulation.base.total)+' 元 · 日盤模擬'
  }else{
   if(!archive){
    if(!fetching&&!failed)getArchive()
    return empty(failed?'淨值驗證未通過，請重新選取期間重試':'載入 v3 每日淨值…')
   }
   source=range==='5'?archive.filter(x=>x.date>='2021-10-22'):archive
   title='v3 複利 · 現股 70%／期貨 30% · TX 100% · 日夜盤／季度再平衡'
  }
  const start=source[0]
  if(source.some(x=>!(x.total>0&&x.benchmark>0)))return empty('淨值或指數資料缺漏')
  const rows=source.map(x=>({date:x.date,total:x.total/start.total*3e6,benchmark:x.benchmark/start.benchmark*3e6}))
  const base=rows[0],last=rows.at(-1),days=rows.slice(1)
  const head=card(title)
  el(head,'small',base.date+' — '+last.date+' ｜ 同日起算 300 萬元（0%）')
  if(range==='5'||range==='10')el(head,'small','截至 v3 共同末日。近 5Y 截取同一條複利曲線，不重設部位。')
  for(const [key,label] of [['total','雙引擎'],['benchmark','TAIEX']]){
   let peak=3e6,dd=0
   for(const x of rows){peak=Math.max(peak,x[key]);dd=Math.min(dd,x[key]/peak-1)}
   const ret=last[key]/3e6-1
   pair(head,label+' 淨值／報酬',money(last[key])+' 元 ／ '+pct(ret),ret)
   pair(head,label+' 最大回撤',pct(dd))
  }
  if(!days.length)return empty('尚無盤後結算，僅顯示期初金額')
  const series=[['雙引擎','total','#0d634d'],['TAIEX','benchmark','#786aa4']]
 const b=card('累積報酬率'),legend=el(b,'div','','legend'),plot=el(b,'div')
 const enabled=series.map(([name,key,color])=>{const l=el(legend,'label');l.style.color=color;const c=el(l,'input');c.type='checkbox';c.checked=true;c.onchange=draw;el(l,'b',name);return c})
 let moveCursor
 const x=j=>60+312*j/days.length
 function draw(){
 plot.replaceChildren()
 if(!days.length){el(plot,'p','第一個收盤日結算後開始繪圖。');return}
 const lines=series.map(([,k])=>rows.map(d=>100*(d[k]/base[k]-1)))
 let lo=0,hi=0
 lines.forEach((v,i)=>{if(enabled[i].checked){lo=Math.min(lo,...v);hi=Math.max(hi,...v)}})
 if(hi===lo)hi=lo+1
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
 svg.setAttribute('viewBox','0 0 380 205');plot.append(svg)
 const add=(tag,attrs,txt='')=>{const n=document.createElementNS(svg.namespaceURI,tag);for(const k in attrs)n.setAttribute(k,attrs[k]);n.textContent=txt;svg.append(n);return n}
 const y=v=>14+155*(hi-v)/(hi-lo)
 for(let i=0;i<5;i++){const v=lo+(hi-lo)*i/4;add('line',{x1:60,x2:372,y1:y(v),y2:y(v),stroke:'#dce8e1'});add('text',{x:55,y:y(v)+4,'text-anchor':'end','font-size':11},f(v,2)+'%')}
 lines.forEach((v,i)=>{if(enabled[i].checked)add('polyline',{points:v.map((p,j)=>x(j)+','+y(p)).join(' '),stroke:series[i][2],'stroke-width':2,fill:'none'})})
 add('text',{x:60,y:193,'font-size':11},base.date);add('text',{x:372,y:193,'text-anchor':'end','font-size':11},last.date)
 const guide=add('line',{y1:14,y2:169,stroke:'#465c57','stroke-width':1.2,'stroke-dasharray':'4 3'})
 const dots=series.map(([,key,color],i)=>enabled[i].checked?add('circle',{r:3.3,fill:color,stroke:'white','stroke-width':1.2}):null)
 moveCursor=j=>{
  guide.setAttribute('x1',x(j));guide.setAttribute('x2',x(j))
  dots.forEach((dot,i)=>{if(dot){dot.setAttribute('cx',x(j));dot.setAttribute('cy',y(lines[i][j]))}})
 }
 moveCursor(slider.valueAsNumber)
 }
 const daily=el(b,'div'),slider=el(b,'input')
 slider.type='range';slider.min=0;slider.max=rows.length-1;slider.value=slider.max
 slider.setAttribute('aria-label','選擇每日淨值日期');slider.style='width:100%;accent-color:#125742'
 slider.oninput=()=>{
  const row=rows[slider.valueAsNumber]
  moveCursor(slider.valueAsNumber)
  slider.setAttribute('aria-valuetext',row.date)
  daily.replaceChildren()
  pair(daily,row.date+' 雙引擎',money(row.total)+' 元')
  pair(daily,'TAIEX',money(row.benchmark)+' 元')
 }
 draw()
 slider.oninput()
 }
 function riskPanel(b,d){
  const r=d.risk
  const close=Math.abs(d.tmf.q)*10*d.tmf.mark
  const signed=x=>f(x*100)+'%'
  pair(b,'收盤原始保證金 7.5%／10%',money(close*.075)+' ／ '+money(close*.10)+' 元')
  if(!r?.open){el(b,'small',r?.missing?'空手，當日行情缺漏':d.tmf.q?'缺少高低點，無法估算盤中維持率':'空手，維持率不適用');return}
  pair(b,'日盤最高／最低',f(r.high)+' ／ '+f(r.low))
  if(!r.qty){el(b,'small','日盤調整後空手，維持率不適用');return}
  const px=r.qty>0?r.low:r.high
  const worst=Math.min(d.future,r.openingEquity+r.qty*10*(px-r.open))
  const exposure=Math.abs(r.qty)*10*Math.max(r.open,px)
  pair(b,'壓力部位／最低估算權益',(r.qty>0?'多 ':'空 ')+Math.abs(r.qty)+' 口 ／ '+money(worst)+' 元')
  for(const [init,maint] of [[.075,.055],[.10,.077]]){
   const ratio=worst/(exposure*maint)
   pair(b,'盤中維持率 · 原始 '+signed(init)+'／維持 '+signed(maint),signed(ratio),ratio<1?1:0)
   pair(b,'原始保證金覆蓋率 '+signed(init),signed(worst/(exposure*init)))
   if(ratio<1)el(b,'small','壓力情境低於維持需求','warn')
  }
  el(b,'small','多單用低點、空單用高點，停損前口數做全日壓力測試。維持率＝估算最低期貨權益 ÷ 維持保證金。兩組比例均為模型假設。')
 }
 const buttons=['盤前策略','目前持倉','歷史交易','未成交紀錄','績效曲線','每日帳本'].map((x,i)=>{
 const btn=el(nav,'button',x);btn.onclick=()=>{tab=i;limit=20;if(tab===4)range=mode==='year'?'1':'live';render()};return btn})
 function pair(b,k,v,delta){
 const row=el(b,'div','','pair');el(row,'span',k);el(row,'b',v,delta>0?'plus':delta<0?'minus':'')
 }
 function card(title){const b=el(body,'div','','du-note');el(b,'h3',title);return b}
 function empty(msg){el(body,'div',msg,'du-note empty')}
 function list(rows,fn){rows.slice(0,limit).forEach(fn);if(rows.length>limit)el(body,'button','再顯示 20 筆').onclick=()=>{limit+=20;render()}}
 function render(){
 buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===tab)))
 const hist=mode==='year'
 home.forEach(n=>n.hidden=hist||tab!==0)
 if(top)top.hidden=hist
 buttons[1].textContent=hist?'期末持倉':'目前持倉'
 picker.replaceChildren()
 if(tab===4){
  if(desc)desc.textContent='績效比較 · 300 萬元同基準'
  if(top)top.hidden=true
  body.replaceChildren();performance();return
 }
 choose(picker,[['live','上線追蹤'],['year','固定本金 · 近一年']],mode,switchMode)
 body.replaceChildren()
 if(desc)desc.textContent=hist?'固定本金歷史模擬 · 與上線帳本分開':liveTitle
 if(!tab&&!hist)return
 if(hist){
  const setup=card('2025/12/29 — 2026/12/24　｜　240 日')
  const form=el(setup,'form','','mode'),label=el(form,'label','本金（元）'),input=el(form,'input')
  input.id=label.htmlFor='year-capital';input.type='number';input.min=1;input.step=1;input.required=true;input.value=capital
  el(form,'button','重算','go').disabled=loading
  form.onsubmit=e=>{e.preventDefault();capital=Number(input.value);limit=20;simulate()}
  el(setup,'small','空手起算 · 現股 70%／期貨 30% · 微台按總本金計算。獲利不放大配置，持倉與虧損延續，不補錢。')
  if(loading){empty('正在重播…');return}
  if(!simulation){empty(error||'等待載入');return}
 }
 if(!hist&&!data){empty('帳本尚未載入，請按更新重試');return}
 const {days,base,plans}=hist?simulation:data,last=days.at(-1)||base,rows=[base,...days]
 if(hist&&(tab===0||tab===1)){
  const archived={"date":"2026-12-28","cut":"2026-12-24","tx":{"price":38306.0,"weight":0.0,"atr5":1294.8,"atr20":1416.2,"asof":["2026-12-24","2026-12-24","2026-12-24"]},"stock":{"market":false,"orders":[],"audit":{"positions":"","orders":0,"market":false,"exits":["3374"],"anchor":"2313:164485;3374:105969;5457:34805;8046:38363"}}}
  const next=signal?.date===archived.date?signal:archived
  const t=next.tx,day=next.date,from=last.tmf.q
  const leg=n=>n?(n>0?'多 ':'空 ')+Math.abs(n)+' 口':'空手 0 口'
  const b=card(last.date+' 收盤 · 固定本金模擬')
  pair(b,'微台期末部位'+(from?' TMF '+last.tmf.month:''),leg(from))
  if(next.cut===last.date&&day>last.date&&t&&!next.txError&&t.asof?.length===3&&t.asof.every(x=>x===last.date)&&Number.isFinite(t.weight)&&t.price>0&&t.atr20>0&&t.atr5>0){
   const target=targetLots(t,capital,from),delta=target-from
   pair(b,day+' 盤前目標',leg(target))
   pair(b,'模擬差額',delta?(target===0?(from>0?'賣出平多 ':'買回平空 '):(delta>0?'買入 ':'賣出 '))+Math.abs(delta)+' 口':(from?'維持部位':'維持空手'))
   el(b,'small','沿用期末持倉試算，差額未計入歷史成交。上線追蹤另從 0 口起算，不會繼承模擬部位。')
   if(!last.holds.length&&next.stock?.audit?.orders===0&&!next.stockError&&!next.stock.market&&next.stock.orders.length===0)pair(b,'現股 · 空手','盤前 0 筆委託')
  }else el(b,'small','此歷史快照沒有相鄰且已核對的盤前訊號，請切換至上線追蹤查看最新盤前策略。')
  if(tab===0){
   el(b,'small','本頁僅對照期末與下一交易日，未連接券商。')
   const link=el(b,'button','查看上線追蹤');link.style.float='none';link.onclick=()=>switchMode('live')
   return
  }
 }
 const panel=card((hist?'期末淨值　':'雙引擎模擬帳戶　')+money(last.total)+' 元')
 if(hist){
  pair(panel,'損益／報酬率',money(last.total-capital)+' 元 ／ '+pct(last.total/capital-1),last.total-capital)
  pair(panel,'現股／微台損益',money(last.stock-base.stock)+' ／ '+money(last.future-base.future))
  pair(panel,'最大回撤',pct(Math.min(...days.map(x=>x.dd))))
  const info=el(panel,'details');el(info,'summary','原帳本對照與模擬假設 ▾')
  const orig=days.flatMap(d=>d.original),matches=days.reduce((n,d)=>n+d.original.filter(([s,k])=>d.fills.some(o=>o.symbol===s&&o.side===k)).length,0)
  pair(info,'原版現股成交／同日同股同方向',orig.length+' ／ '+matches+' 筆')
  el(info,'small','原版從 2016 年複利延續，期初已有 4 個名額占用。固定版空手開始，減碼上限、成交量限制與交割款會改變後續交易。')
  el(info,'small','截至 12/21 使用封存帳本，12/22 至 24 續算。最後三天沿用 12/21 契約資格，最後兩天以前收估漲跌停，這三日無新買單。')
  el(info,'small','V8-S5 日盤獨立重播，使用 FinMind 期貨與融資、Yahoo 跨市場資料。TMF 日盤開盤價模擬成交，未含夜盤或實際保證金追繳。此區間為歷史快照。')
  if(tab===2){
   const monthly=el(panel,'details');el(monthly,'summary','每月損益 ▾')
   const byMonth=new Map(days.map(x=>[x.date.slice(0,7),x.total]))
   let start=capital
   for(const [k,v] of byMonth){pair(monthly,k,money(v-start)+' 元',v-start);start=v}
  }
 }else el(panel,'small','2026/12/28 空手起算 · '+(days.length?'已結算至 '+last.date:'期初資產，尚未收盤結算'))
 const pending=Object.keys(plans).filter(d=>!days.length||d>last.date).sort().at(-1)
 if(pending&&(plans[pending].stock||plans[pending].tx)){const x=plans[pending];el(panel,'small',pending+' 盤前 ｜ 現股 '+(x.stock?x.stock.orders.length+' 筆':'待補')+' · 微台目標 '+(x.tx?x.tx.target+' 口':'待補')+' · 未列入成交')}
 if(tab===1){
 pair(panel,'現股淨值／期貨權益',money(last.stock)+' ／ '+money(last.future))
 if(!last.holds.length&&!last.tmf.q)empty('現股與微台皆空手')
 for(const h of last.holds){
 const b=card(h.symbol+'　'+f(h.q)+' 股'),live=!hist&&quotes[h.symbol],price=live?.price||h.mark
 pair(b,'平均成本（含買費）',h.cost?f(h.cost,4):'待核對')
 pair(b,live?'最新成交價':'帳本收盤價',f(price))
 if(live)el(b,'small',live.source_time)
 const gain=(price-h.cost)*h.q
 pair(b,'未實現損益',h.cost?f(gain)+' 元':'公司行動待核對',h.cost?gain:0)
 }
 riskPanel(card('微台風險 · '+last.date),last)
 const t=last.tmf
 if(t.q){const b=card('TMF '+t.month+' · '+(t.q>0?'多':'空')+Math.abs(t.q)+' 口');pair(b,'成本／收盤',f(t.cost)+' ／ '+f(t.mark));pair(b,'未實現損益（未扣費）',f((t.mark-t.cost)*t.q*10)+' 元')}
 if(last.stale)el(panel,'small','部分持股缺乏當日收盤價，沿用前次報價','warn')
 }else if(tab===2||tab===3){
 const filled=tab===2
 if(hist&&filled)choose(panel,['全部','現股','微台','原版現股'].map(x=>[x,x]),filter,x=>{filter=x;limit=20;render()})
 const events=hist&&filled&&filter==='原版現股'?days.flatMap(d=>d.original.map(([symbol,side,fill_shares,fill_price])=>({date:d.date,symbol,side,fill_shares,fill_price,orig:true}))).reverse():days.flatMap(d=>d[filled?'fills':'miss'].map(o=>({...o,date:d.date}))).reverse().filter(x=>!hist||!filled||filter==='全部'||(filter==='微台')===x.symbol.startsWith('TMF'))
 pair(panel,filled?'已成交紀錄':'含部分成交餘量',events.length+' 筆')
 if(!events.length)empty(filled?'尚無模擬成交':'尚無未成交委託')
 list(events,o=>{
 const tx=o.symbol.startsWith('TMF'),unit=tx?' 口':' 股',b=card(o.date+'　'+o.symbol+'　'+(o.side==='BUY'?'買入':'賣出'))
 if(filled){
 pair(b,tx?o.reason:'成交價 × 股數',f(o.fill_price)+' × '+f(o.fill_shares)+unit)
 if(o.orig){el(b,'small','原版複利現股帳本');return}
 if(hist&&!tx){
  const match=days.find(d=>d.date===o.date).original.find(([s,k])=>s===o.symbol&&k===o.side)
  pair(b,o.reason+' · 原版同向',match?f(match[3])+' × '+money(match[2])+' 股':'無')
 }
 pair(b,tx?'估計交易成本':'手續費與交易稅',f(o.fee)+' 元')
 pair(b,tx?'平倉損益扣本筆費用':'已實現損益',o.pnl==null?'—':f(o.pnl)+' 元',o.pnl)
 }else{
 pair(b,'限價／委託股數',f(o.limit)+' ／ '+f(o.shares))
 pair(b,'成交／剩餘',f(o.fill_shares)+' ／ '+f(o.remaining)+' 股')
 pair(b,'原因',reasons[o.status]||o.status)
 }
 })
 }else{
 const ledger=(d,initial=false)=>{
 const b=el(body,'details','','du-note'),h=el(b,'summary')
 el(h,'b',d.date+(initial?' 期初':' 收盤')+' ▾');el(h,'b',money(d.total)+' 元')
 if(d.noSignal)el(b,'small','未取得盤前訊號 · 空手延續，無模擬交易','warn')
 b.open=d===last
 for(const [k,key] of [['股票現金','cash'],['待收交割及股利','due'],['現股淨值','stock'],['期貨權益','future']])pair(b,k,money(d[key]))
 if(!initial)riskPanel(b,d)
 pair(b,'當日損益',money(initial?0:d.total-rows[rows.indexOf(d)-1].total))
 pair(b,'累積報酬／回撤',pct(d.total/base.total-1)+' ／ '+pct(d.dd))
 pair(b,'加權指數',f(d.benchmark))
 if(hist){pair(b,'持股',d.holds.map(x=>x.symbol+' × '+money(x.q)+(x.locked?'（待撥 '+x.locked+'）':'')).join('、')||'空手');pair(b,'微台',d.tmf.q+' 口')}
 }
 list([...days].reverse(),d=>ledger(d));ledger(base,true)
 }
 el(body,'small','盤後日線模擬，非券商成交。微台按日盤開盤價代理，含日內停損與換月，未模擬夜盤。每口成本估 2 點加成交金額 0.01%，原始保證金按名目 7.5% 與 10% 估算。固定分戶，不自動調撥。')
 }
 if(direct)simulate();else render()
 return async (book,latest)=>{
 signal=latest
 data=book;quotes={};render()
 const holds=book?.days.at(-1)?.holds||[]
 if(holds.length)try{
 const r=await fetch('/api/c26/a56/quotes?view=b33&codes='+holds.map(x=>x.symbol).join(','),{cache:'no-store',signal:AbortSignal.timeout(12000)})
 for(const q of (await r.json()).quotes||[])if(q.price>0&&Date.parse(q.source_time)>=Date.parse(book.days.at(-1).date+'T13:30:00+08:00'))quotes[q.code]=q
 render()
 }catch{}
 }
}
