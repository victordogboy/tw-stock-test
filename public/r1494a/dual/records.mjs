const f=(n,d=2)=>n==null?'—':Number(n).toLocaleString('zh-TW',{maximumFractionDigits:d})
const money=n=>f(n,0)
const pct=n=>(n>0?'+':'')+f(n*100)+'%'
const reasons={locked_up:'整日漲停',locked_down:'整日跌停',partial:'成交量上限',volume_cap:'成交量上限',not_traded_through:'未穿過限價',gap_limit_cancel:'跳空超過 9%',outside_limits:'超出漲跌停範圍',invalid_or_missing_bar:'行情缺漏或異常',partial_board:'整張限制',below_1_lot:'不足一張'}
export function records(main,el,home){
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
 let tab=0,data,quotes={},limit=20
 const buttons=['盤前策略','目前持倉','歷史交易','未成交紀錄','績效曲線','每日帳本'].map((x,i)=>{
 const btn=el(nav,'button',x);btn.onclick=()=>{tab=i;limit=20;render()};return btn})
 function pair(b,k,v,delta){
 const row=el(b,'div','','pair');el(row,'span',k);el(row,'b',v,delta>0?'plus':delta<0?'minus':'')
 }
 function card(title){const b=el(body,'div','','du-note');el(b,'h3',title);return b}
 function empty(msg){el(body,'div',msg,'du-note empty')}
 function list(rows,fn){rows.slice(0,limit).forEach(fn);if(rows.length>limit)el(body,'button','再顯示 20 筆').onclick=()=>{limit+=20;render()}}
 function render(){
 buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===tab)))
 home.forEach(n=>n.hidden=tab!==0)
 body.replaceChildren()
 if(!tab)return
 if(!data){empty('帳本尚未載入，請按更新重試');return}
 const {days,base,plans}=data,last=days.at(-1)||base,rows=[base,...days]
 const panel=card('雙引擎模擬帳戶　'+money(last.total)+' 元')
 el(panel,'small','2026/12/28 空手起算 · '+(days.length?'已結算至 '+last.date:'期初資產，尚未收盤結算'))
 const pending=Object.keys(plans).filter(d=>!days.length||d>last.date).sort().at(-1)
 if(pending){const x=plans[pending];el(panel,'small',pending+' 盤前 ｜ 現股 '+(x.stock?x.stock.orders.length+' 筆':'待補')+' · 微台目標 '+(x.tx?x.tx.target+' 口':'待補')+' · 未列入成交')}
 if(tab===1){
 pair(panel,'現股淨值／期貨權益',money(last.stock)+' ／ '+money(last.future))
 if(!last.holds.length&&!last.tmf.q)empty('現股與微台皆空手')
 for(const h of last.holds){
 const b=card(h.symbol+'　'+f(h.q)+' 股'),live=quotes[h.symbol],price=live?.price||h.mark
 pair(b,'平均成本（含買費）',h.cost?f(h.cost,4):'待核對')
 pair(b,live?'最新成交價':'帳本收盤價',f(price))
 if(live)el(b,'small',live.source_time)
 const gain=(price-h.cost)*h.q
 pair(b,'未實現損益',h.cost?f(gain)+' 元':'公司行動待核對',h.cost?gain:0)
 }
 const t=last.tmf
 if(t.q){const b=card('TMF '+t.month+' · '+(t.q>0?'多':'空')+Math.abs(t.q)+' 口');pair(b,'成本／收盤',f(t.cost)+' ／ '+f(t.mark));pair(b,'未實現損益（未扣費）',f((t.mark-t.cost)*t.q*10)+' 元')}
 if(last.stale)el(panel,'small','部分持股缺乏當日收盤價，沿用前次報價','warn')
 }else if(tab===2||tab===3){
 const filled=tab===2
 const events=days.flatMap(d=>d[filled?'fills':'miss'].map(o=>({...o,date:d.date}))).reverse()
 pair(panel,filled?'已成交紀錄':'含部分成交餘量',events.length+' 筆')
 if(!events.length)empty(filled?'尚無模擬成交':'尚無未成交委託')
 list(events,o=>{
 const tx=o.symbol.startsWith('TMF'),unit=tx?' 口':' 股',b=card(o.date+'　'+o.symbol+'　'+(o.side==='BUY'?'買入':'賣出'))
 if(filled){
 pair(b,tx?o.reason:'成交價 × 股數',f(o.fill_price)+' × '+f(o.fill_shares)+unit)
 pair(b,tx?'估計交易成本':'手續費與交易稅',f(o.fee)+' 元')
 pair(b,tx?'平倉損益扣本筆費用':'已實現損益',o.pnl==null?'—':f(o.pnl)+' 元',o.pnl)
 }else{
 pair(b,'限價／委託股數',f(o.limit)+' ／ '+f(o.shares))
 pair(b,'成交／剩餘',f(o.fill_shares)+' ／ '+f(o.remaining)+' 股')
 pair(b,'原因',reasons[o.status]||o.status)
 }
 })
 }else if(tab===4){
 const series=[['合計','total','#0d634d'],['現股','stock','#2775b8'],['微台','future','#b95f1e'],['加權','benchmark','#786aa4']]
 const b=card('累積報酬率'),legend=el(b,'div','','legend'),plot=el(b,'div')
 const enabled=series.map(([name,key,color])=>{const l=el(legend,'label');l.style.color=color;const c=el(l,'input');c.type='checkbox';c.checked=true;c.onchange=draw;el(l,'b',name);return c})
 function draw(){
 plot.replaceChildren()
 if(!days.length){el(plot,'p','第一個收盤日結算後開始繪圖。');return}
 const lines=series.map(([,k])=>rows.map(d=>100*(d[k]/base[k]-1)))
 let lo=0,hi=0
 lines.forEach((v,i)=>{if(enabled[i].checked){lo=Math.min(lo,...v);hi=Math.max(hi,...v)}})
 if(hi===lo)hi=lo+1
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
 svg.setAttribute('viewBox','0 0 380 205');plot.append(svg)
 const add=(tag,attrs,txt='')=>{const n=document.createElementNS(svg.namespaceURI,tag);for(const k in attrs)n.setAttribute(k,attrs[k]);n.textContent=txt;svg.append(n)}
 const y=v=>14+155*(hi-v)/(hi-lo)
 for(let i=0;i<5;i++){const v=lo+(hi-lo)*i/4;add('line',{x1:60,x2:372,y1:y(v),y2:y(v),stroke:'#dce8e1'});add('text',{x:55,y:y(v)+4,'text-anchor':'end','font-size':11},f(v,2)+'%')}
 lines.forEach((v,i)=>{if(enabled[i].checked)add('polyline',{points:v.map((p,j)=>(60+312*j/days.length)+','+y(p)).join(' '),stroke:series[i][2],'stroke-width':2,fill:'none'})})
 add('text',{x:60,y:193,'font-size':11},'期初');add('text',{x:372,y:193,'text-anchor':'end','font-size':11},last.date)
 }
 draw()
 for(const [name,k] of series){const r=last[k]/base[k]-1;pair(b,name,pct(r),r)}
 pair(b,'最大回撤',pct(Math.min(...rows.map(x=>x.dd))))
 }else{
 const ledger=(d,initial=false)=>{
 const b=el(body,'details','','du-note'),h=el(b,'summary')
 el(h,'b',d.date+(initial?' 期初':' 收盤')+' ▾');el(h,'b',money(d.total)+' 元')
 b.open=d===last
 for(const [k,key] of [['股票現金','cash'],['待收交割及股利','due'],['現股淨值','stock'],['期貨權益','future'],['估計保證金','margin']])pair(b,k,money(d[key]))
 pair(b,'當日損益',money(initial?0:d.total-rows[rows.indexOf(d)-1].total))
 pair(b,'累積報酬／回撤',pct(d.total/base.total-1)+' ／ '+pct(d.dd))
 pair(b,'加權指數',f(d.benchmark))
 }
 list([...days].reverse(),d=>ledger(d));ledger(base,true)
 }
 el(body,'small','盤後日線模擬，非券商成交。微台按日盤開盤價代理，含日內停損與換月，未模擬夜盤。每口成本估 2 點加成交金額 0.01%，保證金按名目 7.5% 估算。固定分戶，不自動調撥。')
 }
 render()
 return async book=>{
 data=book;quotes={};render()
 const holds=book?.days.at(-1)?.holds||[]
 if(holds.length)try{
 const r=await fetch('/api/c26/a56/quotes?view=b33&codes='+holds.map(x=>x.symbol).join(','),{cache:'no-store',signal:AbortSignal.timeout(12000)})
 for(const q of (await r.json()).quotes||[])if(q.price>0&&Date.parse(q.source_time)>=Date.parse(book.days.at(-1).date+'T13:30:00+08:00'))quotes[q.code]=q
 render()
 }catch{}
 }
}
