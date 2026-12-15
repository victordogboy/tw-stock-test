"""Sufficient B33 veto for new entries only. Does not evaluate exits."""
import pandas as pd
import numpy as np
def veto(closes, config):
    assert config.rebound_daily>0
    x=pd.Series(closes,dtype=float)
    mean=x.rolling(60).mean()
    return (x>0)&(x.shift()>0)&(x<=mean)&(x<=x.shift())

def flat_plan(rows,config,signal,trade):
    frame=pd.DataFrame(rows)
    if len(frame)<60 or not frame.date.is_monotonic_increasing or frame.date.duplicated().any() or frame.date.iloc[-1]!=signal or trade<=signal or not frame.stock_id.eq('TAIEX').all():
        raise ValueError('bad TAIEX window')
    x=frame.close.astype(float)
    if not (np.isfinite(x)&(x>0)).all() or not veto(x,config).iloc[-1]:return None
    return dict(scope='flat_veto',signal_date=signal,trade_date=trade,initial=config.initial,close=float(x.iloc[-1]),previous=float(x.iloc[-2]),ma60=round(float(x.tail(60).mean()),6),change_pct=round(float((x.iloc[-1]/x.iloc[-2]-1)*100),6),orders=[],market_on=False)
