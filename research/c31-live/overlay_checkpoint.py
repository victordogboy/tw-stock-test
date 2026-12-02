"""Restore C31's four frozen rule latches; never invent Ratio175 account marks."""
import itertools
import math
import numpy as np
import pandas as pd

ANCHOR='2026-11-20'
POOL='1101,1102,1210,1216,1301,1303,1312,1314,1319,1326,1402,1440,1476,1477,1503,1504,1513,1536,1560,1565,1590,1605,1609,1717,1718,1722,1795,1802,1904,1905,1907,1909,2002,2006,2027,2049,2059,2105,2201,2231,2301,2303,2308,2312,2313,2317,2323,2324,2327,2328,2330,2331,2332,2337,2338,2340,2344,2345,2347,2352,2353,2354,2355,2356,2357,2360,2368,2371,2376,2377,2379,2382,2383,2385,2388,2392,2393,2401,2404,2408,2409,2412,2439,2441,2449,2454,2455,2457,2458,2474,2481,2485,2486,2489,2492,2498,2515,2520,2542,2548,2603,2605,2606,2609,2610,2615,2618,2633,2634,2801,2834,2880,2881,2882,2883,2884,2885,2886,2887,2890,2891,2892,2913,2915,3005,3006,3008,3017,3019,3034,3035,3036,3037,3042,3044,3045,3078,3081,3105,3152,3189,3211,3227,3231,3260,3264,3293,3324,3374,3376,3380,3406,3443,3481,3529,3532,3533,3552,3653,3661,3673,3680,3691,3702,3706,3711,3714,4123,4128,4162,4736,4743,4904,4919,4938,4958,5009,5269,5274,5347,5388,5425,5457,5483,5534,5871,5880,5904,6005,6116,6121,6139,6147,6153,6173,6176,6182,6188,6213,6239,6245,6257,6269,6271,6274,6278,6279,6282,6285,6414,6443,6488,6510,6547,6669,6770,8039,8044,8046,8069,8086,8112,8150,8163,8299,8358,8436,9904,9914,9938,9939,9945,9958'.split(',')
# The original signal_generation/rebuild.py was rerun on all 2,437 sessions.
# Latches at the 11/20 trading day are all inactive with zero confirmation count.
# On 11/23 they consume the 11/20 CLOSE, not the 11/23 close.
# Rule fields: sign, confirmation, enter, recover, weight.
RULES={
 '0':(1,2,-.00948937073938,.00103091210434,0.),
 '122':(0,3,-.0743508970895,-.0340493612119,.65),
 '7':(1,3,-.791666666667,-.58024691358,.25),
 '121':(0,2,-.0972564504927,-.0491951582486,.25)
}
ANCHOR_DRAWDOWN=-.010699397187610149
ANCHOR_SHADOW_NAV=54.848696377097454
ANCHOR_MEDIAN=-.08015470125293261
ANCHOR_SHARE=.0048543689320388345
ANCHOR_SHADOW_NAVS=[50.4809890034113,51.47964053597551,51.8619302112058,53.02107043411433,52.24728165968887,52.17366256643015,51.976063723570505,52.67749255714872,55.44189119179069,54.62592776756897,55.04581358028464,54.98371484534579,54.63892845704163,53.41337004190587,55.16528379792514,51.754359867732845,51.11433662919889,50.55171036927286,50.19970381915863,50.92191854805497,50.00131178591065,50.26207358407592,50.41470054494528,49.868604052430136,49.65931214141196,49.52749839453092,49.49759116482144,49.49759116482144,49.49759116482144,50.10196197323811,51.18124531991203,52.114364858400776,53.508614858400776,53.45986485840078,54.91597717027578,54.91597717027578,54.88438669413328,54.848696377097454,54.848696377097454,54.848696377097454]

def step(rule,state,value):
    sign,confirm,enter,recover,_=RULES[rule]
    active,count=state
    v=-value if sign else value
    hit=v>=recover if active else v<=enter
    count=count+1 if hit else 0
    if count>=confirm:
        return not active,0
    return active,count

def weight(rule,state):
    return RULES[rule][-1] if state[0] else 1.

def market_features(close,volume,turnover,dates):
    if len(set(POOL))!=233 or not set(POOL).issubset(close.columns):
        raise ValueError('C31 frozen 233-stock universe incomplete')
    c=close[POOL]
    v=volume[POOL]
    a=turnover[POOL]
    r1=c.pct_change(fill_method=None)
    bad=(r1.abs()>.25).rolling(50,min_periods=1).max()>0
    eligible=(v.rolling(20).mean()>=1e6)&(a.rolling(20).mean()>=30e6)&c.notna()&c.ewm(span=120,min_periods=120,adjust=False).mean().notna()&~bad
    # Frozen archive stores C as float64 after source float32 normalization.
    c=c.astype(float)
    r5=c.pct_change(5,fill_method=None).where(eligible)
    med=c.pct_change(fill_method=None).where(eligible).median(axis=1)
    share=r5.gt(0).sum(axis=1)/r5.count(axis=1).clip(lower=1)
    if not np.isclose(med[ANCHOR],ANCHOR_MEDIAN,atol=1e-12,rtol=0) or not np.isclose(share[ANCHOR],ANCHOR_SHARE,atol=1e-12,rtol=0):
        raise ValueError('C31 frozen market features fail anchor parity')
    rows=[]
    for d in [ANCHOR,*dates]:
        if not math.isfinite(med[d]) or r5.loc[d].count()==0:
            raise ValueError('C31 market feature missing '+d)
        rows.append(dict(date=d,median1=float(med[d]),positive5=float(share[d])))
    return rows

def continue_latches(rows, shadow_closes=None):
    """Return only verified market-rule states until actual shadow NAVs exist.
    A shadow close list must be explicitly verified by the caller against the
    original engine and exact replay calendar; no C30 or constant NAV substitutes.
    """
    if not rows or rows[0]['date']!=ANCHOR:
        raise ValueError('C31 rule sequence must start at frozen close')
    states={r:(False,0) for r in RULES}
    values=[ANCHOR_DRAWDOWN]
    if shadow_closes is not None:
        if len(shadow_closes)!=len(rows)-1:
            raise ValueError('Ratio175 closes do not cover signal calendar')
        nav=list(ANCHOR_SHADOW_NAVS)
        for row,shadow in zip(rows[1:],shadow_closes):
            if row['date']!=shadow['date'] or not math.isfinite(shadow['nav']) or shadow['nav']<=0:
                raise ValueError('Ratio175 account marks invalid')
            nav.append(float(shadow['nav']))
            values.append(nav[-1]/max(nav[-40:])-1)
    for i,row in enumerate(rows):
        states['0']=step('0',states['0'],row['median1'])
        states['7']=step('7',states['7'],row['positive5'])
        if i<len(values):
            for rule in ('122','121'):
                states[rule]=step(rule,states[rule],values[i])
    weights=[.85*min(weight('0',states['0']),a)+.15*min(weight('7',states['7']),b)
             for a,b in itertools.product((.65,1.),(.25,1.))]
    out=dict(market_latches={k:dict(active=states[k][0],count=states[k][1],weight=weight(k,states[k])) for k in ('0','7')},
             target_min=min(weights),target_max=max(weights),
             shadow_verified=shadow_closes is not None)
    if shadow_closes is not None:
        out['target']=.85*min(weight('0',states['0']),weight('122',states['122']))+.15*min(weight('7',states['7']),weight('121',states['121']))
    return out
