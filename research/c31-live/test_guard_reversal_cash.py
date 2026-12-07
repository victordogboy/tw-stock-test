import unittest
from guard_reversal_cash import reversal_cash_contract,BUY,SELL

class ReversalCashTest(unittest.TestCase):
    def test_source_cash_and_minute_distinction(self):
        def order(d,c,a,p,q,m):
            return dict(date=d,code=c,sleeve='reversal',side=a,price=p,quantity=q,minute=m,filled=True)
        a,b,c='2026-01-05','2026-01-06','2026-01-07'
        orders=[order(a,'2355','BUY',70.,1.,20),order(a,'1476','BUY',100.,1.,1),order(b,'2355','SELL',71.,1.,-1),order(c,'1476','SELL',102.,1.,3)]
        cash=1000-170*BUY
        def row(d,cash,holdings):
            value=sum(q*m for _,q,m in holdings)
            return dict(date=d,cash=cash,nav=cash+value,core_value=0,reversal_value=value,holdings=[dict(code=k,sleeve='reversal',quantity=q,mark=m) for k,q,m in holdings])
        rows=[row(a,cash,[('2355',1.,70.),('1476',1.,100.)]),row(b,cash+71*SELL,[('1476',1.,101.)]),row(c,cash+173*SELL,[])]
        r=reversal_cash_contract(rows,orders,1000)
        self.assertEqual(r['status'],'daily_source_cash_reconciled')
        self.assertFalse(r['daily'][0]['source_list_time_ordered'])
        self.assertFalse(r['daily'][1]['source_timing_complete'])
        self.assertFalse(r['daily'][2]['source_intraday_execution_verified'])
        self.assertAlmostEqual(r['daily'][0]['source_reversal_cash_flow'],-170*BUY)
        self.assertAlmostEqual(r['daily'][1]['source_reversal_cash_flow'],71*SELL)
        self.assertEqual(r['daily'][2]['source_reversal_count'],0)
        self.assertFalse(r['execution_ready'])
        rows[1]['cash']+=1
        with self.assertRaisesRegex(ValueError,'cash_fee_reconciliation'):
            reversal_cash_contract(rows,orders,1000)
    def test_scale_and_invalid_timestamp(self):
        orders=[dict(date='2026-01-05',sleeve='reversal',code='2355',side='BUY',quantity=.5,price=70.,minute=0,filled=True)]
        cash=200-70*BUY
        rows=[dict(date='2026-01-05',cash=cash,nav=cash+70,core_value=0,reversal_value=70,holdings=[dict(sleeve='reversal',code='2355',quantity=1.,mark=70.)])]
        self.assertAlmostEqual(reversal_cash_contract(rows,orders,200,2)['daily'][0]['source_events'][0]['quantity'],1)
        orders[0]['minute']=271
        with self.assertRaisesRegex(ValueError,'source_minute'):
            reversal_cash_contract(rows,orders,200,2)
if __name__=='__main__':unittest.main()
