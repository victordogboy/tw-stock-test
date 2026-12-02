import unittest
import numpy as np
import pandas as pd
from market_proxy import decode_seed, gate_passes, continue_proxy, SEED_DATE

class TestMarketProxy(unittest.TestCase):
    def test_gate_thresholds(self):
        self.assertTrue(gate_passes(20,100,.025,.075))
        self.assertFalse(gate_passes(19,100,.0,.0))
        self.assertFalse(gate_passes(20,100,.02501,.0))
        self.assertFalse(gate_passes(20,100,.0,.07501))
        self.assertFalse(gate_passes(20,100,np.nan,.0))
        self.assertFalse(gate_passes(0,0,.0,.0))
    def test_seed_and_causal_growth(self):
        codes,w=decode_seed()
        self.assertEqual(len(codes),200)
        self.assertAlmostEqual(float(w.sum()),1.,12)
        dates=pd.Index([SEED_DATE,'2026-10-28','2026-10-29'])
        close=pd.DataFrame(100.,index=dates,columns=sorted(codes))
        turnover=close*1e6
        close.loc['2026-10-28',codes[0]]=110.
        close.loc['2026-10-29',codes[0]]=110.
        ref=pd.Series([2.],index=dates[:1])
        levels=continue_proxy(close,turnover,ref)
        self.assertAlmostEqual(levels.iloc[1],2*(1+.1*w[0]),12)
        self.assertAlmostEqual(levels.iloc[1],levels.iloc[2],12)
        with self.assertRaises(AssertionError):
            continue_proxy(close,turnover,pd.Series([2.,3.],index=dates[:2]))
