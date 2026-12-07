import unittest
from recovery_timing import recovery_event_time

def price_at(path,t):
    k=min(2,int(t))
    return path[k]+(t-k)*(path[k+1]-path[k])

def cross(path,level,buy):
    passed=lambda p:p>=level if buy else p<=level
    if passed(path[0]):return 0.,path[0]
    for i in range(1,4):
        if passed(path[i]):
            t=i-1+(level-path[i-1])/(path[i]-path[i-1])
            return t,level
    return None

class RecoveryEventTest(unittest.TestCase):
    def test_open_stop_expiry_and_pending(self):
        path=[100.,105.,91.,98.]
        def check(reason,price,action='SELL',pending=False):
            return recovery_event_time(dict(reason=reason,price=price,action=action,pending_at_open=pending),path,cross,price_at,90.,110.)
        self.assertEqual(check('open',100.,'BUY'),0.)
        self.assertEqual(check('time',98.),3.)
        self.assertEqual(check('time',100.,pending=True),0.)
        self.assertEqual(check('stop',100.,pending=True),0.)
        self.assertAlmostEqual(check('stop',95.),1+10/14)
        self.assertIsNone(check('stop',90.))
        self.assertIsNone(check('time',97.))
        self.assertIsNone(check('market_failure',99.))
        self.assertIsNone(check('stop',89.))
        self.assertIsNone(check('unknown',100.))
    def test_gap_cross_price_mismatch_rejected(self):
        path=[100.,105.,91.,98.]
        self.assertIsNone(recovery_event_time(dict(reason='stop',price=95.,action='SELL'),path,lambda *args:(2.,91.),price_at,90.,110.))

if __name__=='__main__':unittest.main()
