import fs from 'node:fs';
import {auditVirtualAllocation} from './virtual-allocation-audit.mjs';
const dir='public/r1494a/guard-b/',read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const c=read('public/r1494a/c26/data/forward-status.json');
let out;
try{out=auditVirtualAllocation(read(dir+'original-forward.json'),c,read('research/guard-b-live/integer-checkpoint.json'));}
catch(e){out={schema:1,model:'Guard10-B',scope:'virtual_source_allocation_audit',status:'blocked',signal_date:c.full_market_last_verified,trade_date:c.next_exchange_trade_date,source_sha256:c.sha256_gzip,execution_ready:false,orders_published:false,physical_account_verified:false,reason:String(e.message)};}
fs.writeFileSync(dir+'virtual-allocation.json.tmp',JSON.stringify(out,null,2)+'\n');fs.renameSync(dir+'virtual-allocation.json.tmp',dir+'virtual-allocation.json');
console.log('Guard B virtual allocation audit:',out.status,out.signal_date,out.reason??'not stock fills');
