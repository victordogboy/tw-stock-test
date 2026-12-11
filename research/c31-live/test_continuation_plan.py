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

    def test_cost_export_uses_first_fill_and_proportional_cost_release(self):
        from continuation_plan import attach_holding_costs
        day='2026-12-02'
        h=dict(code='2355',sleeve='core',q=2.)
        plan=dict(shadow_holdings=[dict(code='2355',sleeve='core')])
        def order(date,side,price,quantity):
            return dict(code='2355',sleeve='core',date=date,side=side,price=price,quantity=quantity,filled=True)
        orders=[order('2026-11-30','BUY',70.,2.),order('2026-12-01','BUY',80.,2.),
                order(day,'SELL',75.,2.),order('2026-12-03','BUY',99.,3.)]
        attach_holding_costs(plan,{day:[h]},orders,day)
        x=plan['shadow_holdings'][0]
        self.assertEqual(x['first_buy_date'],'2026-11-30')
        self.assertEqual(x['first_buy_price'],70.)
        self.assertEqual(x['last_buy_price'],80.)
        self.assertAlmostEqual(x['average_buy_price'],75.)
        self.assertAlmostEqual(x['cost_basis'],75.*1.0014275)
        self.assertEqual(x['cost_status'],'shadow_fills_reconciled')
    def test_cost_export_does_not_guess_when_inventory_differs(self):
        from continuation_plan import attach_holding_costs
        day='2026-12-02'
        p=dict(shadow_holdings=[dict(code='2355',sleeve='core')])
        attach_holding_costs(p,{day:[dict(code='2355',sleeve='core',q=2.)]},[],day)
        self.assertEqual(p['shadow_holdings'][0]['cost_status'],'unreconciled')
        self.assertNotIn('first_buy_price',p['shadow_holdings'][0])

    def test_topup_capture_does_not_treat_hold_as_no_addition(self):
        from continuation_plan import guard_topup_diagnostic
        k=dict(next_open_rebalance=True,pending_limit_buys=[],next_buy_intents=[])
        holdings=[dict(code='1476',sleeve='core')]
        candidates=[dict(code='1476',method='HOLD')]
        d=guard_topup_diagnostic(k,holdings,candidates,'2026-12-09','2026-12-10')
        self.assertEqual(d['held_without_explicit_buy'],['1476'])
        self.assertTrue(d['next_open_rebalance'])
        self.assertFalse(d['topup_rule_verified'])
        self.assertFalse(d['orders_published'])
        self.assertFalse(d['execution_ready'])
        missing=guard_topup_diagnostic({},holdings,candidates,'2026-12-09','2026-12-10')
        self.assertEqual(missing['status'],'capture_missing')
        self.assertIsNone(missing['next_open_rebalance'])

    def test_pending_topup_intents_never_export_execution(self):
        from continuation_plan import pending_core_order_evidence
        row=dict(date='2026-12-10',signal_date='2026-12-09',code='1476',action='BUY',
                 type='MARKET_OPEN',reason='topup',filled=False,level=None,price=387.5,shares=792.91)
        result=pending_core_order_evidence([row],'2026-12-09','2026-12-10')
        self.assertEqual(result['topup_intent_count'],1)
        self.assertIsNone(result['orders'][0]['execution_price'])
        self.assertIsNone(result['orders'][0]['execution_quantity'])
        self.assertFalse(result['orders_published'])
        row['filled']=True
        result=pending_core_order_evidence([row],'2026-12-09','2026-12-10')
        self.assertEqual(result['status'],'capture_blocked')
        self.assertEqual(result['orders'],[])
        row['date']='2026-12-09'
        result=pending_core_order_evidence([row],'2026-12-09','2026-12-10')
        self.assertEqual(result['status'],'no_pending_order_log_rows')
        self.assertEqual(result['topup_intent_count'],0)
