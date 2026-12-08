"""Integration of research reversal policy with the SHA-locked core/outer engine.
Uses deterministic artificial quotes; it is not a historical return estimate.
"""
import importlib.util
import unittest
from pathlib import Path
NUMERIC=all(importlib.util.find_spec(k) is not None for k in ('numpy','pandas'))

@unittest.skipUnless(NUMERIC,'requires pinned numeric runtime')
class ReversalResearchFullTest(unittest.TestCase):
    def test_full_eod_with_new_side_episode(self):
        import numpy as np
        import pandas as pd
        from forward_model import run_model,ANCHOR,RAW_ANCHOR,SCALE,BUY,SELL
        D=pd.bdate_range('2026-11-02','2026-11-25').strftime('%Y-%m-%d').tolist()
        ds=[d for d in D if d>ANCHOR]
        K=[str(1000+i) for i in range(233)]
        code=K[0];N=len(D);P=np.full((N,len(K)),70.)
        for d,mark in zip(ds,[70.,71.,72.]):P[D.index(d),0]=mark
        z=dict(D=D,K=K,P=P,O=P,H=P,L=P,C=P,EMA20=P,E=np.ones_like(P,dtype=bool),market=np.arange(N)+100.)
        q=.01;flows=[-q*70*BUY,0.,q*72*SELL];values=[q*70,q*71,0.];counts=[1,1,0]
        orders=[dict(date=ds[0],code=code,sleeve='reversal',side='BUY',type='OPEN',price=70.,quantity=q/SCALE,minute=0,filled=True),dict(date=ds[2],code=code,sleeve='reversal',side='SELL',type='INTRADAY',price=72.,quantity=q/SCALE,minute=-1,filled=True)]
        daily=[];snapshots=[];cash=RAW_ANCHOR
        for i,d in enumerate(ds):
            cash+=flows[i]
            e=dict(source_index=0 if i==0 else 1,code=code,action='BUY' if i==0 else 'SELL',price=70. if i==0 else 72.,quantity=q,source_minute=0 if i==0 else -1,cash_flow=flows[i])
            daily.append(dict(date=d,source_events=[e] if i!=1 else [],source_reversal_cash_flow=flows[i],source_reversal_value=values[i],source_reversal_count=counts[i]))
            snapshots.append(dict(date=d,shadow_core=0,shadow_side=counts[i],shadow_nav=cash+values[i],prior=True,target=.2))
        source=dict(snapshots=snapshots,orders=orders,trade_date='2026-11-26',reversal_cash_contract=dict(status='daily_source_cash_reconciled',execution_ready=False,orders_published=False,source_unit_scale=SCALE,daily=daily))
        limits={(d,code):(70.,77.,63.) for d in ds}
        minutes={}
        ts=pd.date_range('2026-11-23 09:00','2026-11-23 13:30',freq='min').strftime('%H:%M:%S')
        for d in ds:
            p=P[D.index(d),0]
            minutes[d,code]=pd.DataFrame(dict(minute=ts,open=p,high=p,low=p,close=p,volume=1))
        rules=Path(__file__).with_name('frozen_rules_extracted.py')
        with self.assertRaisesRegex(ValueError,'original_side_episode'):run_model(z,source,[],limits,minutes,rules)
        result=run_model(z,source,[],limits,minutes,rules,research_original_reversal=True)
        self.assertEqual(result['scope'],'research_conditional_end_of_day_only')
        self.assertFalse(result['execution_ready'])
        self.assertFalse(result['orders_published'])
        self.assertEqual(len(result['source_reversal_orders']),2)
        self.assertEqual(result['source_reversal_close_positions'][ds[0]],{code:q})
        self.assertEqual(result['source_reversal_close_positions'][ds[2]],{})
        for route in result['paths']:
            self.assertEqual(route['rows'][0]['holdings'][0]['sleeve'],'reversal')
            self.assertEqual(route['rows'][2]['holdings'],[])
            self.assertEqual(route['guard10_floor_next'],1.)
            self.assertTrue(all(d['estimated_cash']>=0 for d in route['rows']))
            timing=route['research_reversal_timing']
            self.assertEqual(timing['proved_model_event_days'],[ds[0]])
            self.assertEqual(timing['unresolved_event_days'],[ds[2]])
            self.assertFalse(timing['whole_account_intraday_verified'])
            evidence=next(x for x in route['intraday_execution_evidence'] if x['date']==ds[0])
            self.assertEqual(evidence['events'][0]['sleeve'],'side')
            self.assertEqual(evidence['events'][0]['time'],0.)
            self.assertAlmostEqual(evidence['events'][0]['price'],70.)
            self.assertFalse(any(x['date']==ds[2] for x in route['intraday_execution_evidence']))

    def test_reversal_minute_requires_exact_open_and_trade_volume(self):
        import pandas as pd
        from reversal_research import reversal_event_time
        bars=pd.DataFrame([dict(minute='09:05:00',open=70.,high=75.,low=68.,close=74.,volume=1.)])
        event=dict(source_minute=5,price=70.)
        self.assertAlmostEqual(reversal_event_time(event,bars),5/270*3)
        self.assertIsNone(reversal_event_time(dict(event,price=74.),bars))
        self.assertIsNone(reversal_event_time(dict(event,source_minute=-1),bars))
        self.assertIsNone(reversal_event_time(dict(event,source_minute=6),bars))
        self.assertIsNone(reversal_event_time(event,bars.assign(volume=0)))


if __name__=='__main__':unittest.main()
