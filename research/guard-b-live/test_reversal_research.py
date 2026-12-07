import unittest
from reversal_research import build_research_side,handoff_floors,BUY,SELL,POLICY

class ReversalResearchTest(unittest.TestCase):
    def fixture(self):
        days=['2026-12-09','2026-12-10','2026-12-11']
        orders=[dict(date=days[0],code='2355',sleeve='reversal',side='BUY',price=70.,quantity=.5,minute=0,filled=True),
                dict(date=days[2],code='2355',sleeve='reversal',side='SELL',price=72.,quantity=.5,minute=-1,filled=True)]
        flows=[-70*BUY,0,72*SELL];values=[70.,71.,0.];counts=[1,1,0]
        events=[dict(source_index=0,code='2355',action='BUY',price=70.,quantity=1.,source_minute=0,cash_flow=flows[0]),dict(source_index=1,code='2355',action='SELL',price=72.,quantity=1.,source_minute=-1,cash_flow=flows[2])]
        contract=dict(status='daily_source_cash_reconciled',execution_ready=False,orders_published=False,source_unit_scale=2.,daily=[dict(date=d,source_events=[events[0]] if i==0 else [events[1]] if i==2 else [],source_reversal_cash_flow=flows[i],source_reversal_value=values[i],source_reversal_count=counts[i]) for i,d in enumerate(days)])
        source=dict(orders=orders,snapshots=[dict(date=d,shadow_side=counts[i]) for i,d in enumerate(days)],reversal_cash_contract=contract)
        marks={(d,'2355'):p for d,p in zip(days,[70.,71.,72.])}
        limits={(d,'2355'):(70.,77.,63.) for d in days}
        return source,days,marks,limits
    def test_exact_original_quantity_and_no_execution_claim(self):
        a,ds,m,l=self.fixture()
        r=build_research_side(a,ds,m,l,2.)
        self.assertEqual(r['policy'],POLICY)
        self.assertEqual(r['positions'][ds[0]],{'2355':1.})
        self.assertEqual(r['positions'][ds[2]],{})
        self.assertAlmostEqual(sum(r['flows'].values()),72*SELL-70*BUY)
        self.assertEqual(r['orders'][1]['source_minute'],-1)
        self.assertFalse(r['execution_ready'])
        self.assertFalse(r['orders_published'])
    def test_mismatch_and_limit_are_blocked(self):
        a,ds,m,l=self.fixture()
        a['orders'][0]['quantity']=1.
        with self.assertRaisesRegex(ValueError,'source order mismatch'):build_research_side(a,ds,m,l,2.)
        a,ds,m,l=self.fixture();l[ds[0],'2355']=(64.,70.,58.)
        with self.assertRaisesRegex(ValueError,'price limit'):build_research_side(a,ds,m,l,2.)
        a,ds,m,l=self.fixture();a['reversal_cash_contract']=None
        with self.assertRaisesRegex(ValueError,'contract missing'):build_research_side(a,ds,m,l,2.)
        a,ds,m,l=self.fixture();m[ds[1],'2355']=72.
        with self.assertRaisesRegex(ValueError,'close mismatch'):build_research_side(a,ds,m,l,2.)
    def test_handoff_only_uses_prior_dates(self):
        idx={'prior':5,'today':6}
        market=[100+i for i in range(20)]
        self.assertEqual(handoff_floors(idx,{'today':{'2355':1.}},[],market,[6,7,16,17]),[0.,1.,1.,0.])
        self.assertEqual(handoff_floors(idx,{},['prior'],[100-i for i in range(20)],[6,7]),[1.,0.])

if __name__=='__main__':unittest.main()
