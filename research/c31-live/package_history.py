"""Build the C31 dashboard from the verified limit-lock archive."""
from pathlib import Path
import argparse
import gzip
import io
import json
from zipfile import ZipFile
import numpy as np
import pandas as pd

def main():
    args = argparse.ArgumentParser()
    args.add_argument('lock', type=Path)
    args.add_argument('destination', type=Path)
    opts = args.parse_args()
    root = opts.lock
    daily = pd.read_csv(root/'limit_replay/both_daily.csv')
    flags = pd.read_csv(root/'signal_generation/regenerated.csv')
    daily = daily.merge(flags, on=['date','target'], validate='one_to_one')
    with ZipFile(next((root/'inputs').glob('*ATTRIBUTION*'))) as z:
        def ledger(name):
            path = next(p for p in z.namelist() if p.endswith('ratio175/'+name+'.csv.gz'))
            return pd.read_csv(io.BytesIO(z.read(path)), compression='gzip', dtype={'code':str})
        shadow, orders = ledger('daily'), ledger('core_orders')
    daily = daily.merge(shadow[['date','core_names','side_names']], on='date', validate='one_to_one')
    with ZipFile(next((root/'inputs').glob('*STAGE10*'))) as z:
        with np.load(io.BytesIO(z.read('c30_early_validation/features.npz'))) as f:
            market = pd.Series(f['market'], index=pd.DatetimeIndex(f['D']).strftime('%Y-%m-%d'))
    daily['market'] = market.loc[daily.date].values / market.loc[daily.date.iloc[0]]
    assert len(daily)==2437 and daily.date.is_unique and daily.date.is_monotonic_increasing
    assert abs(daily.nav.iloc[-1]-61.82832602697845)<1e-10
    orders = orders[orders.date.isin(daily.date)]
    events = pd.read_csv(root/'limit_replay/both_events.csv',dtype={'code':str})
    rules=pd.read_csv(root/'signal_generation/rules.csv').iloc[[0,122,7,121]]
    def records(table):
        return json.loads(table.to_json(orient='records',double_precision=15))
    data = dict(model='C31',daily=records(daily),orders=records(orders),events=records(events),rules=records(rules))
    raw=json.dumps(data,separators=(',',':'),allow_nan=False).encode()
    (opts.destination/'history.bin').write_bytes(gzip.compress(raw,mtime=0))
if __name__=='__main__':
    main()
