import sys
import unittest
from frozen_state import run_with_restore_state

class FrozenStateTest(unittest.TestCase):
    def test_capture_does_not_change_engine_result_or_profile(self):
        def engine():
            i=10
            cash=100.
            qt={'2355':1.0}
            q0={'2355':.8}
            gap_sell_price={'2355':70.9}
            gap_sell_day={'2355':10}
            gap_early={'2355':True}
            reduced_day={}
            state={'2355':{'quantity':.75,'gap_reduced':.25}}
            return (['original orders'],state)
        prev=sys.getprofile()
        result,captured=run_with_restore_state(engine)
        self.assertIs(sys.getprofile(),prev)
        self.assertEqual(result,engine())
        self.assertEqual(captured['inner_cash'],100.)
        self.assertEqual(captured['last_index'],10)
        self.assertEqual(captured['positions']['2355'],dict(target_quantity=1.,original_quantity=.8,temporary_sale_index=10,temporary_sale_price=70.9,temporary_early=True,staged_sale_index=None))
        self.assertNotIn('target_quantity',result[-1]['2355'])

    def test_missing_capture_fails_closed(self):
        def engine():return None
        before=sys.getprofile()
        with self.assertRaises((ValueError,TypeError)):
            run_with_restore_state(engine)
        self.assertIs(sys.getprofile(),before)

if __name__=='__main__':unittest.main()
