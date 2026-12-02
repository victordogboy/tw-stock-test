import unittest
from overlay_checkpoint import *
class OverlayCheckpointTests(unittest.TestCase):
    def test_seed(self):
        self.assertEqual(len(POOL),233)
        self.assertAlmostEqual(ANCHOR_SHADOW_NAVS[-1]/max(ANCHOR_SHADOW_NAVS)-1,ANCHOR_DRAWDOWN,12)
    def test_signal_timing_and_missing_account(self):
        r=[dict(date=ANCHOR,median1=ANCHOR_MEDIAN,positive5=ANCHOR_SHARE),
           dict(date='2026-11-23',median1=.02,positive5=.9),
           dict(date='2026-11-24',median1=.02,positive5=.9)]
        result=continue_latches(r)
        self.assertTrue(result['market_latches']['0']['active'])
        self.assertFalse(result['shadow_verified'])
        self.assertNotIn('target',result)
        actual=continue_latches(r,[dict(date=x['date'],nav=ANCHOR_SHADOW_NAV) for x in r[1:]])
        self.assertEqual(actual['target'],.15)
    def test_reject_misaligned_shadow(self):
        r=[dict(date=ANCHOR,median1=ANCHOR_MEDIAN,positive5=ANCHOR_SHARE),
           dict(date='2026-11-23',median1=.02,positive5=.9)]
        with self.assertRaises(ValueError):continue_latches(r,[dict(date='2026-11-24',nav=50.)])
