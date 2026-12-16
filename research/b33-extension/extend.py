from engine import Market,Config,run
from dataclasses import replace
import source, json,tempfile
from pathlib import Path
import pandas as pd,numpy as np
root=Path(__file__).parent
opening=json.loads((root/'checkpoint.json').read_text())
source.START='2026-11-23'
cfg=replace(Config(**json.loads((source.ROOT/'config.json').read_text())),start=source.START,end='2026-12-15')
with tempfile.TemporaryDirectory() as tmp:
    base=Path(tmp)
    assert source.build(base,cfg.end,'2026-12-16')==17
    m=Market(base,credit_seed=source.SEED)
    k=m.dates.index(opening['date'])
    rs=np.array(opening['rs'])
    m.score_features['rs'][k-9:k+1]=np.where(rs<0,np.nan,rs)
    ratio=m.credit_report.proxy_ratio.copy()
    ratio.iloc[k-11:k+1]=opening['credit']
    m.credit_ratio=ratio.shift(1).to_numpy()
    m.credit_turn=ratio.diff(3).shift(1).to_numpy()
    assert np.isfinite(m.credit_balance[k:-1]).all()
    target=base/'result'
    report=run(m,cfg,target,opening=opening)
    assert report['corporate_action_flags']==0 and report['days']==17
    data=pd.read_csv(target/'ledger.csv').fillna('')
    assert data.stale_held_quotes.sum()==0
    ix=pd.read_csv(base/'taiex.csv').set_index('date').close
    result=dict(ledger=data.to_dict('records'),orders=(target/'orders.csv').read_text(),actions=pd.read_csv(target/'corporate_actions.csv',dtype={'symbol':str}).to_dict('records'),index_ratio=[ix[d]/ix[opening['date']] for d in data.date])
    Path('research/b33-extension/result.json').write_text(json.dumps(result,allow_nan=False))
    print('B33 extended',report['days'],report['fills'],report['ending_equity'])
