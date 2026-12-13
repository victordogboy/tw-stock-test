"""Compute R1 signals in the shared private EOD job. Never return raw vendor records."""
import gzip, hashlib, json, subprocess, sys, tarfile, tempfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]

def prior_features(cov, shared, feed):
    import numpy as np
    sys.path.insert(0,str(ROOT/'research/guard-b-live'))
    from recovery_signals import load_inputs
    with tempfile.TemporaryDirectory() as tmp:
        archive=Path(tmp)/'runtime.tgz'
        history=Path(tmp)/'history.csv.gz'
        subprocess.run(['node','research/c30-live/restore-runtime.mjs',str(archive)],check=True,timeout=240,cwd=ROOT)
        with tarfile.open(archive,'r:gz') as tar:
            m=next(m for m in tar if m.name.removeprefix('./')=='market/history.csv.gz' and m.isfile())
            with tar.extractfile(m) as src,history.open('wb') as dst:
                import shutil
                shutil.copyfileobj(src,dst)
        p,b,exe,h,market,_,days,_,_,_,f=load_inputs(history,feed,cov,shared,ROOT)
    s=cov['full_market_last_verified']
    if len(p)<120 or p.index[-1]!=s or p.shape[1]!=233 or not p.index.is_unique or not p.index.is_monotonic_increasing:
        raise ValueError('prefix')
    loss=1-p.iloc[-1]/p.iloc[-6]
    strong=p.iloc[-6]/p.iloc[-66]-1
    mask=b.iloc[-1] & np.isfinite(strong) & (loss>=.03)
    ranked=list(strong[mask].sort_values(ascending=False,kind='stable').index[:4])
    data=json.loads(gzip.decompress(feed.read_bytes()))
    bars={}
    for d in p.index[-3:]:
        rows=data['market_days'][d]
        sub={str(r['stock_id']):r for r in rows if str(r['stock_id']) in p.columns}
        if len(sub)!=233:raise ValueError('incomplete prior prices')
        bars[d]={c:(float(r['close']),float(r['min']),int(r['Trading_Volume'])) for c,r in sub.items()}
        for c,(v,low,vol) in bars[d].items():
            if not 0<low<=v or vol<=0 or not exe.at[d,c] or np.float32(v)!=p.at[d,c]:raise ValueError('invalid prior bar')
    return ranked,bars
