import unittest
from continuation_plan import outer_step,ANCHOR_OUTER_NAV,ANCHOR_WEIGHT
class ContinuationTests(unittest.TestCase):
    def test_closed_gate_and_rebalance_cap(self):
        cash,held,reached,d=outer_step(ANCHOR_OUTER_NAV*(1-ANCHOR_WEIGHT),ANCHOR_OUTER_NAV*ANCHOR_WEIGHT,None,1.,.15,0,.9,.8)
        self.assertAlmostEqual(cash+held,ANCHOR_OUTER_NAV)
        self.assertAlmostEqual(d['transfer'],-.2)
        self.assertAlmostEqual(d['weight_end'],ANCHOR_WEIGHT-.2)
        self.assertIsNone(reached)
    def test_held_sleeve_return(self):
        cash,held,reached,d=outer_step(.85,.15,.15,.15,.15,1,.1,.5)
        self.assertAlmostEqual(cash+held,1.015)
        self.assertEqual(d['transfer'],0)
    def test_target_reset(self):
        cash,held,reached,d=outer_step(.1,.9,1.,1.,.15,0,0,0)
        self.assertAlmostEqual(d['transfer'],-.2)
