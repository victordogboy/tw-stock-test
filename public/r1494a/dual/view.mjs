import {records,targetLots} from './records.mjs?v=risk3'
export async function dashboard(main,sel){
 const hero=sel.closest('.row')
 main.replaceChildren(hero)
 document.title='B33＋TX｜雙引擎盤前'
 document.querySelector('.brand b').textContent='B33＋TX'
 hero.querySelector('h1').textContent='雙引擎盤前'
 hero.querySelector('#heroDescription').textContent='模擬本金 300 萬 · 現股 210 萬／期貨 90 萬'
 sel.value='Dual'
 sel.onchange=()=>{localStorage.setItem('r1494a-strategy',sel.value);location.assign('?strategy='+encodeURIComponent(sel.value))}
 const el=(p,tag,txt='',cl='')=>{const n=document.createElement(tag);n.textContent=txt;n.className=cl;p.append(n);return n}
 el(main,'style',`.du{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:12px}.du section,.du-note{background:white;padding:16px;border:1px solid #dbe4df;border-radius:14px;margin:8px 0}.du strong{display:block;font-size:23px;color:#135c48;margin:7px 0}.du small,.du-note small{display:block;font-size:13px;color:#53655e}.du .warn,.du-note .warn{color:#934609}.du-item{border-top:1px solid #ddd;padding:8px 0;font-weight:bold}.du-note summary{cursor:pointer;font-weight:bold}.du-note a{color:#146049;margin-right:12px}.du-note button{float:right}`)
 hero.querySelector('#refresh')?.remove()
 const top=el(main,'div','','du-note'),btn=el(top,'button','更新'),date=el(top,'b'),status=el(top,'small')
 const grid=el(main,'div','','du')
 const prefs=el(main,'details','','du-note')
 el(prefs,'summary','期貨試算 · 設定總淨值與已有口數')
 function field(title,key,value){
 const l=el(prefs,'label',title+' '),n=el(l,'input')
 n.type='number';n.style='max-width:130px;margin:6px';n.value=localStorage.getItem('dual-'+key)??value
 n.onchange=()=>{localStorage.setItem('dual-'+key,n.value);refresh()}
 el(prefs,'br');return n
 }
 const nav=field('總淨值（元）','nav',3000000),pos=field('目前微台口數（空單填負數）','pos',0)
 el(prefs,'small','只存本機，請手動更新。此試算不含換月，現股仍為獨立模擬帳本。')
 el(prefs,'button','恢復模擬帳本').onclick=()=>{for(const key of ['dual-nav','dual-pos'])localStorage.removeItem(key);refresh()}
 const ref=el(main,'details','','du-note')
 el(ref,'summary','12/28 · Gemini 原始訊號（使用者提供）')
 el(ref,'p','2026/12/24 加權 38,040.02 · B33 v2.1 濾網關閉，3374 已出清，持股 0 檔，委託 0 筆。')
 el(ref,'p','08:48 目標 0 口 TMF · 無停損單。參考 38,306 · ATR5 1,294.8 · ATR20 1,416.2 · VIX 比 0.792 · 多分 0.007 · 空分 −0.212。')
 el(ref,'small','以上為固定歷史對照，與自動計算分開顯示。','warn')
 const info=el(main,'details','','du-note')
 el(info,'summary','資料來源與計算限制')
 el(info,'p','現股使用 P27_C32 系列，2026/12/28 空手起算。按日 K 模擬回放，未接券商。無正式參考價時使用前收估算，除權息可能有差異。')
 el(info,'p','期貨使用 V8-S5 日盤，預設 300 萬、100% 規模及起始 0 口。依試算欄位重算，未自動讀取券商部位或季調撥。非自動交易。')
 for(const [label,url] of [['TWSE 價量、法人、融資','https://www.twse.com.tw/'],['TPEx 上櫃','https://www.tpex.org.tw/'],['FinMind 期貨、指數','https://finmindtrade.com/'],['Yahoo 美股、VIX','https://finance.yahoo.com/'],['TAIFEX 契約','https://www.taifex.com.tw/']]) el(info,'a',label).href=url
 const show=records(main,el,[grid,prefs,ref,info],top)
 const fmt=n=>Number(n).toLocaleString('zh-TW',{maximumFractionDigits:2})
 async function refresh(){
 btn.disabled=true
 let d={}
 try{const r=await fetch('./dual/latest.json?t='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(12000)});if(r.ok)d=await r.json()}catch{}
 let book
 try{const r=await fetch('./dual/book.json?t='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(12000)});if(r.ok)book=await r.json()}catch{}
 const current=book?.days.at(-1)||book?.base
 if(current){
 if(localStorage.getItem('dual-nav')===null)nav.value=Math.round(current.total)
 if(localStorage.getItem('dual-pos')===null)pos.value=current.tmf.q
 }
 show(book,d)
 btn.disabled=false
 grid.replaceChildren()
 const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Taipei'})
 const stale=!d.date||d.date<today
 date.textContent=d.date?(stale?'歷史訊號 · ':'交易日 · ')+d.date:'等待首次更新'
 status.textContent=d.time?'台股截至 '+d.cut+' ｜ 檢查 '+d.time.slice(5,16).replace('T',' '):'自動資料尚未取得'
 ref.open=(!d.stock||!d.tx)&&today==='2026-12-28'
 const a=el(grid,'section'),b=el(grid,'section'),s=d.stock,t=d.tx
 el(a,'b','09:00　B33 v'+(s?.version||'2')+' · 現股模擬')
 if(s?.lateReplay)el(a,'strong','逾時補算 · 未列入盤前委託','warn')
 if(s){
 el(a,'strong',s.orders.length?'委託 '+s.orders.length+' 筆':s.positions?'持有 · 無新委託':'空手 · 0 筆委託')
 el(a,'div','持股 '+(s.positions||'無')+' ｜ 大盤濾網'+(s.market?'開啟':'關閉'))
 for(const o of s.orders)el(a,'div',o.symbol+'　'+(o.side==='BUY'?'買入':'賣出')+' '+fmt(o.shares)+' 股　限價 '+fmt(o.limit),'du-item')
 el(a,'small','加權 '+fmt(s.index)+' · '+s.source+' · 價量 '+s.count+'/251')
 el(a,'small','模擬淨值 '+fmt(s.equity)+' 元 · '+s.updated.slice(5,16).replace('T',' '))
 if(s.audit?.exits)el(a,'small','原版複利回放 '+d.cut+' 賣出 '+(s.audit.exits.join('、')||'無')+' · 次日委託 '+s.audit.orders+' 筆')
 if(s.estimate)el(a,'small','前收估算，待核對開盤參考價','warn')
 el(a,'small','買入上限 +2.5% · 開盤超過 +9% 禁買')
 }else el(a,'strong','待補資料','warn')
 el(b,'b','08:48　V8-S5 · 微台日盤 · 上線追蹤')
 if(t?.lateReplay)el(b,'strong','逾時補算 · 未列入盤前委託','warn')
 if(t?.pendingClose){el(b,'strong','前日未結算 · 僅供核對，不產生委託','warn');return}
 const v=nav.valueAsNumber,p=pos.valueAsNumber
 if(!current&&localStorage.getItem('dual-pos')===null){el(b,'strong','追蹤帳本未載入，無法核對部位','warn');return}
 if(t&&v>0&&v<=1e11&&Number.isSafeInteger(p)&&Math.abs(p)<1e6){
 const q=targetLots(t,v,p)
 t.target=q;t.stop=q?t.price-Math.sign(q)*2.5*t.atr20:null
 el(b,'strong',t.target?(t.target>0?'目標做多 ':'目標做空 ')+Math.abs(t.target)+' 口':'目標空手 · 0 口')
 el(b,'div',q===p?(p?'維持部位':'期初或前次結算空手 · 無須調整'):('目標差額 '+(q>p?'買進 ':'賣出 ')+Math.abs(q-p)+' 口'))
 el(b,'div','參考 '+fmt(t.price)+' ｜ '+(t.stop?'停損參考 '+fmt(t.stop):'無停損單'))
 el(b,'small','ATR5 '+fmt(t.atr5)+' · ATR20 '+fmt(t.atr20)+' · VIX 比 '+t.vix.toFixed(3))
 el(b,'small','多分 '+t.long.toFixed(3)+' · 空分 '+t.short.toFixed(3)+' · 權重 '+t.weight.toFixed(3))
 const gate=t.us_gate?.slice(11,16)
 el(b,'small','conservative_2100 · 台股籌碼 21:00／美股與匯率紐約 17:00')
 el(b,'small','跨市場資料列 '+(t.macro||'待確認')+(gate?' · 台灣切點 '+gate:''))
 if(t.provisional??(t.macro&&t.updated.slice(0,10)===d.date&&t.updated.slice(11,16)<'05:00'))el(b,'small','切點前暫算，待晨間更新後再核對','warn')
 el(b,'small','美股交易日 '+(t.macro?t.us:'待核對')+' · 更新 '+t.updated.slice(5,16).replace('T',' '))
 }else el(b,'strong',t?'請檢查試算欄位':'待補資料','warn')
 if(localStorage.getItem('dual-nav')!==null||localStorage.getItem('dual-pos')!==null)el(b,'small','本機試算 · 不改動歷史帳本，系統目標 '+book?.plans[d.date]?.tx?.target+' 口','warn')
 el(b,'small','總資產 100% 規模 · 已有 '+p+' 口 · '+fmt(v)+' 元')
 for(const [box,err] of [[a,d.stockError],[b,d.txError]])if(err||stale)el(box,'small',stale?'無最新交易日驗證，請勿依此下單':'本次更新失敗，等待重試','warn')
 }
 btn.onclick=refresh
 await refresh()
 setInterval(refresh,300000)
}
