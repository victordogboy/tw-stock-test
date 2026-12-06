import unittest
from types import SimpleNamespace
from guard_source_state import build_guard_source

class Trace:
    def __init__(self,rows): self.rows=rows
    def itertuples(self): return iter(SimpleNamespace(**r) for r in self.rows)

def fixture():
    a,d,n='2026-11-20','2026-11-23','2026-11-24'
    trace=Trace([dict(date=a,nav=100.,cash=100.,core_names=0,side_names=0,core_value=0.,side_value=0.),
        dict(date=d,nav=101.,cash=80.,core_names=1,side_names=1,core_value=10.,side_value=11.),
        dict(date=n,nav=101.,cash=80.,core_names=1,side_names=1,core_value=10.,side_value=11.)])
    pos={d:[dict(sleeve='core',code='1111',q=1.,p=10.,entry=9.),
            dict(sleeve='reversal',code='2222',q=1.,p=11.,entry=10.)]}
    plan=dict(snapshots=[dict(date=d,shadow_nav=202.,shadow_core=1,shadow_side=1)],
        shadow_orders=[dict(date=d,sleeve=h['sleeve'],code=h['code'],side='BUY',quantity=1.,price=h['entry'],filled=True) for h in pos[d]])
    return trace,pos,plan,a,d,n

class GuardSourceTests(unittest.TestCase):
    def test_real_side_state_contract(self):
        t,p,s,a,d,n=fixture()
        v=build_guard_source(t,p,s,a,d,n)
        self.assertEqual(v['daily'][0]['reversal_value'],22.)
        self.assertEqual(v['daily'][0]['cash'],160.)
        self.assertFalse(v['execution_ready'])
    def test_reject_missing_side_fill(self):
        t,p,s,a,d,n=fixture();s['shadow_orders'].pop()
        with self.assertRaisesRegex(ValueError,'inventory_change'): build_guard_source(t,p,s,a,d,n)
    def test_reject_cash_mismatch(self):
        t,p,s,a,d,n=fixture();t.rows[1]['cash']=81.
        with self.assertRaisesRegex(ValueError,'nav_or_cash'): build_guard_source(t,p,s,a,d,n)
    def test_reject_pending_session_fill(self):
        t,p,s,a,d,n=fixture();s['shadow_orders'][0]['date']=n
        with self.assertRaisesRegex(ValueError,'order_schema'): build_guard_source(t,p,s,a,d,n)
