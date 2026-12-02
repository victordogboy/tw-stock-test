"""C31 original 2015-seeded quarterly buffered index, causal continuation.
Seed rebuilt from BacktestDB_v1_20261122.zip. All 2877 daily levels
through 2026-10-27 matched archived features.npz exactly.
Only derived index composition and weights are stored.
"""
import base64
import struct
import zlib
import numpy as np
import pandas as pd

SEED_DATE = '2026-10-27'
SEED = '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'

def decode_seed():
    rows = list(struct.iter_unpack('<Hd', zlib.decompress(base64.b64decode(SEED))))
    codes = [str(code) for code, _ in rows]
    weights = np.asarray([weight for _, weight in rows], dtype=float)
    if len(codes) != 200 or len(set(codes)) != 200 or np.any(weights <= 0) or not np.isclose(weights.sum(), 1., atol=1e-12, rtol=0):
        raise ValueError('C31 proxy seed is invalid')
    return codes, weights

def continue_proxy(close, turnover, reference):
    codes, weights = decode_seed()
    if not close.index.equals(turnover.index) or not close.columns.equals(turnover.columns):
        raise ValueError('Proxy matrices disagree')
    if SEED_DATE not in reference.index or SEED_DATE not in close.index or not set(codes).issubset(close.columns):
        raise ValueError('C31 proxy checkpoint is not covered')
    ids = close.columns.get_indexer(codes)
    start = close.index.get_loc(SEED_DATE)
    marks = close.ffill().iloc[start:].to_numpy(dtype=float)
    valid = close.notna().iloc[start:].to_numpy()
    avg = turnover.rolling(20, min_periods=20).mean().iloc[start:].to_numpy()
    dates = close.index[start:]
    quarters = pd.DatetimeIndex(dates).to_period('Q')
    level = float(reference.loc[SEED_DATE])
    values = [level]
    for t in range(1, len(dates)):
        if quarters[t] != quarters[t-1]:
            eligible = np.flatnonzero(valid[t-1] & np.isfinite(avg[t-1]) & (avg[t-1] > 0))
            ordered = eligible[np.argsort(-avg[t-1,eligible], kind='stable')]
            if len(ordered) < 250:
                raise ValueError('C31 proxy quarterly universe is incomplete')
            keep = np.isin(ids, ordered[:250])
            count = int((~keep).sum())
            if count:
                retained = ids[keep]
                fresh = ordered[~np.isin(ordered, retained)][:count]
                weights = np.r_[weights[keep], np.full(count, weights[~keep].sum()/count)]
                ids = np.r_[retained, fresh]
            weights = .75*weights + .25/200
        growth = marks[t,ids]/marks[t-1,ids]
        if not np.all(np.isfinite(growth) & (growth > 0)):
            raise ValueError('C31 proxy missing mark '+str(dates[t]))
        gross = float(weights @ growth)
        level *= gross
        weights = weights*growth/gross
        values.append(level)
    result = pd.Series(values, index=dates)
    overlap = reference.loc[SEED_DATE:]
    if not overlap.index.equals(result.loc[:overlap.index[-1]].index):
        raise ValueError('C31 proxy archived session mismatch')
    np.testing.assert_allclose(result.loc[overlap.index].values, overlap.values, atol=2e-12, rtol=0)
    return pd.concat([reference.loc[:SEED_DATE].iloc[:-1], result])

def gate_passes(above, eligible, heat, momentum):
    return bool(eligible > 0 and 5*above >= eligible and
                np.isfinite(heat) and heat <= .025 and
                np.isfinite(momentum) and momentum <= .075)
