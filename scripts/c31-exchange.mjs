// No account credentials or FinMind requests. Save only the latest exchange report.
import fs from 'node:fs';
import {tpexDated,exchangeSnapshot,decodeSnapshot} from '../src/c30/free-daily.mjs';
const file='public/c30/tpex-latest.json';
const local=new Date(Date.now()+8*3600000).toISOString();
const day=local.slice(0,10);
const target=local.slice(11,16)>='14:30'?day:new Date(Date.parse(day)-86400000).toISOString().slice(0,10);
const old=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):null;
const latest=old?decodeSnapshot(old,old.date).date:'';
for(let offset=0;offset<7;offset++){
 const date=new Date(Date.parse(target)-offset*86400000).toISOString().slice(0,10);
 if(date<=latest)break;
 if([0,6].includes(new Date(date).getUTCDay()))continue;
 try{
  const snapshot=exchangeSnapshot(await tpexDated(date));
  const checked=decodeSnapshot(snapshot,date);
  fs.writeFileSync(file,JSON.stringify(snapshot)+'\n');
  console.log('TPEx official dailyQuotes',date,checked.rows.length);
  break;
 }catch(error){console.warn('TPEx unavailable',date,error.message)}
}
