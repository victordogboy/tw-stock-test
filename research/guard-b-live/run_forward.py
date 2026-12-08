"""Daily original-Guard-B conditional frozen-order replay. No new trading rules."""
import argparse, hashlib, json, os, time, urllib.parse, urllib.request
from pathlib import Path
import numpy as np
import pandas as pd
from recovery_signals import load_inputs, ANCHOR
from forward_model import run_model, MissingMinutes

HERE=Path(__file__).resolve().parent
RULES=HERE/'frozen_rules_extracted.py'
RULE_SHA='8ff3dffd5872e6dfa68349890a3ebf2bc60190ced2fec2781f26a48202dca1b8'
REFERENCE={
 'OHLC':[106.4688352079207,106.4688352079207,106.4688352079207,106.4688352079207,105.50013752,111.65140006,117.10414758,116.83059559,121.85094033,116.79338543545859],
 'OLHC':[106.35168033385013,106.35168033385013,106.35168033385013,106.35168033385013,105.38404856565232,111.52854246028274,116.97528994749754,116.70203951467542,121.71685929826265,116.6648702133835],
}
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None

def fetch(dataset,token,**params):
    url='https://api.finmindtrade.com/api/v4/data?'+urllib.parse.urlencode(dict(dataset=dataset,**params))
    req=urllib.request.Request(url,headers={'Authorization':'Bearer '+token,'Accept':'application/json'})
    try:
        with urllib.request.build_opener(NoRedirect()).open(req,timeout=25) as response:
            payload=json.load(response)
        if int(payload.get('status',0))!=200 or not isinstance(payload.get('data'),list):
            raise ValueError('vendor response')
        return payload['data']
    except Exception:
        raise ValueError('FinMind input unavailable: '+dataset) from None
    finally:
        time.sleep(.7)

def prices(token,codes,days):
    out={}
    for code in sorted(codes):
        for r in fetch('TaiwanStockPriceLimit',token,data_id=code,start_date=days[0],end_date=days[-1]):
            d=str(r.get('date'))
            if str(r.get('stock_id'))!=code or d not in days:continue
            row=tuple(float(r[k]) for k in ('reference_price','limit_up','limit_down'))
            if not all(np.isfinite(x) and x>0 for x in row) or not row[2]<=row[0]<=row[1]:raise ValueError('invalid official limit')
            if (d,code) in out and out[d,code]!=row:raise ValueError('conflicting official limit')
            out[d,code]=row
    return out

def minute_rows(token,day,code,z,ix,cols):
    raw=fetch('TaiwanStockKBar',token,data_id=code,start_date=day)
    rows=[]
    for r in raw:
        if str(r.get('date'))!=day or str(r.get('stock_id'))!=code:continue
        t=str(r.get('minute',''))
        if len(t)==5:t+=':00'
        if '09:00:00'<=t<='13:30:00':
            rows.append(dict(minute=t,**{k:float(r[k]) for k in ('open','high','low','close','volume')}))
    x=pd.DataFrame(rows).sort_values('minute') if rows else pd.DataFrame()
    if x.empty or x.minute.duplicated().any() or x.minute.iloc[0]!='09:00:00' or x.minute.iloc[-1]!='13:30:00':
        raise ValueError('incomplete minute session '+day+' '+code)
    o,h,l,c=(x[k].to_numpy() for k in ['open','high','low','close'])
    if not np.all(np.isfinite(np.r_[o,h,l,c])) or np.any(l<=0) or np.any(h<np.maximum(o,c)) or np.any(l>np.minimum(o,c)):
        raise ValueError('minute OHLC invalid '+day+' '+code)
    i,j=ix[day],cols[code]
    actual=[o[0],h.max(),l.min(),c[-1]]
    expected=[float(z[k][i,j]) for k in ('O','H','L','C')]
    if not np.allclose(actual,expected,atol=1e-4,rtol=0):
        raise ValueError('minute/daily OHLC mismatch '+day+' '+code)
    if max(o[-1],h[-1],l[-1],c[-1])-min(o[-1],h[-1],l[-1],c[-1])>1e-5:
        raise ValueError('closing minute not single print')
    return x

def main():
    parser=argparse.ArgumentParser()
    for name in ('history','feed','coverage','shared','recovery','output'):parser.add_argument(name,type=Path)
    parser.add_argument('--research-original-reversal',action='store_true',help='Explicit research-only original reversal sizing; never publish as Guard B')
    a=parser.parse_args()
    if a.research_original_reversal and (a.output.name!='guard-b-original-reversal-research.json' or 'public' in a.output.resolve().parts):
        raise ValueError('research output must be separate from production')
    if hashlib.sha256(RULES.read_bytes()).hexdigest()!=RULE_SHA:
        raise ValueError('frozen core/recovery source hash mismatch')
    cov,shared,recovery=[json.loads(p.read_text()) for p in (a.coverage,a.shared,a.recovery)]
    token=os.environ.get('FINMIND_TOKEN','')
    if not token:raise ValueError('FinMind token not configured')
    if recovery['signal_date']!=cov['full_market_last_verified'] or recovery['source_sha256']!=cov['sha256_gzip'] or not recovery['original_checkpoint_parity']:raise ValueError('recovery source mismatch')
    p,b,e,h,m,g,ds,nextgate,nxt,plan,z=load_inputs(a.history,a.feed,cov,shared,Path.cwd())
    if not plan:raise ValueError('shared core order stream unavailable')
    source=dict(snapshots=plan['snapshots'],orders=plan['shadow_orders'],trade_date=nxt,reversal_cash_contract=plan.get('guard_b_source_state',{}).get('reversal_cash_contract'))
    events=recovery['historical_signals']
    codes={str(x['code']) for x in source['orders']} | {c for r in events if r['accepted'] for c in r['ranked']}
    # The research version only reweighted exactly reconstructed original-side episodes.
    # New side episodes must not be silently assigned an invented lifecycle.
    if not a.research_original_reversal and (any(x['shadow_side'] for x in source['snapshots']) or any(x['sleeve']!='core' and x['filled'] for x in source['orders'])):
        raise ValueError('new original-side state contract not independently reconciled')
    limits=prices(token,codes,ds)
    ix={str(d):i for i,d in enumerate(z['D'])};cols={str(c):i for i,c in enumerate(z['K'])}
    minutes={}
    for attempt in range(8):
        try:
            result=run_model(z,source,events,limits,minutes,RULES,research_original_reversal=a.research_original_reversal)
            break
        except MissingMinutes as error:
            if not error.tasks or len(minutes)+len(error.tasks)>800:
                raise ValueError('minute replay request bound exceeded')
            for d,c in error.tasks:
                minutes[d,c]=minute_rows(token,d,c,z,ix,cols)
    else:raise ValueError('minute evidence convergence failed')
    for path in result['paths']:
        expected=REFERENCE[path['route']]
        got=[r['nav'] for r in path['rows'][:len(expected)]]
        if len(got)!=len(expected) or not np.allclose(got,expected,atol=1e-8,rtol=0):
            raise ValueError('original 10-session checkpoint parity failed')
        # No future OHLC or future fill: next-session conditions only.
        state=path['outer_state'];last=path['rows'][-1]
        if any(d['date']>result['signal_date'] for d in path['rows']):raise ValueError('future market data')
        for x in path['next_recovery_candidates']:
            # Signal-date mark only; no future opening price is used.
            x['reference_price']=float(z['P'][ix[result['signal_date']],cols[str(x['code'])]])
            if not np.isfinite(x['reference_price']) or x['reference_price']<=0:raise ValueError('recovery candidate reference missing')
            x['conditional_allocation_max_twd']=max(0.,min(x['allocation_fraction']*4*state['nav'],state['cash']-.20*state['nav'],state['cash']))/4*last['nav_twd']/state['nav']
        path['next_recovery_allowed_by_inventory']=not state['recovery_names'] and (not nextgate or state['core_count']<=4)
    result.update(source_sha256=cov['sha256_gzip'],original_checkpoint_parity=True,minute_stock_days=len(minutes),price_limit_pairs=len(limits),next_core_source=dict(gate=nextgate,outer_target=plan['outer_next_target'],candidates=plan['candidates'],reversal_watch=plan['reversal_watch'],reversal_source_screen=plan.get('guard_reversal_source',dict(schema=1,status='unverified',reason='capture_missing',execution_ready=False,orders_published=False))),limits_verified_against_vendor=True,original_side_replay_supported=False,physical_account_verified=False)
    # Publish only the bounds associated with model fills, never full vendor history.
    fill_pairs={(x['date'],str(x['code'])) for path in result['paths'] for x in [*path['core_transactions'],*path['recovery_transactions'],*path.get('research_reversal_transactions',[])]}
    result['fill_limit_evidence']=[dict(date=d,code=c,lower=limits[d,c][2],upper=limits[d,c][1]) for d,c in sorted(fill_pairs)]
    if a.research_original_reversal:
        result.update(research_only=True,production_policy_changed=False,whole_account_intraday_verified=False)
    a.output.write_text(json.dumps(result,allow_nan=False,separators=(',',':'))+'\n')
    print('Guard B original-rule conditional replay:',result['signal_date'],'next:',nxt,'minute stock-days:',len(minutes),'dual-path historical parity passed')

if __name__=='__main__':main()
