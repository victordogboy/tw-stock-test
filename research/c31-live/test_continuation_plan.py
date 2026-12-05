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

    def test_held_atr_uses_actual_status_and_plan_level(self):
        from continuation_plan import protection_fields
        p=protection_fields(dict(standing_stop=78.,atr_stop_enabled=True,
                                 atr_stop_active=True,atr_stop_active_at_reference=False,
                                 atr_stop_reference=81.,take_mode='strategy_exit'),92.,None)
        self.assertEqual(p['stop'],78.)
        self.assertEqual(p['atr_stop'],92.)
        self.assertTrue(p['atr_stop_active'])
        self.assertEqual(p['atr_stop_status'],'active')
        self.assertIsNone(p['take'])

    def test_missing_is_not_inactive_or_standing_atr_fallback(self):
        from continuation_plan import protection_fields
        p=protection_fields({},92.,None)
        self.assertIsNone(p['stop'])
        self.assertIsNone(p['atr_stop_active'])
        self.assertEqual(p['atr_stop_status'],'unknown')
        self.assertEqual(p['take_mode'],'unknown')

    def test_entry_protection_is_reference_only(self):
        from continuation_plan import protection_fields
        p=protection_fields(dict(standing_stop=78.,standing_stop_reference=80.,
                                 atr_stop_active=False,atr_stop_active_at_reference=True,
                                 atr_stop_reference=94.,atr_stop_enabled=True),92.,None,True)
        self.assertEqual(p['stop'],80.)
        self.assertEqual(p['stop_kind'],'entry_reference')
        self.assertEqual(p['atr_stop'],94.)
        self.assertEqual(p['atr_stop_status'],'reference_active')

    def test_inactive_and_disabled_are_distinct(self):
        from continuation_plan import protection_fields
        self.assertEqual(protection_fields(dict(atr_stop_active=False),92.)['atr_stop_status'],'inactive')
        self.assertEqual(protection_fields(dict(atr_stop_enabled=False))['atr_stop_status'],'disabled')

    def test_active_without_price_is_unknown(self):
        from continuation_plan import protection_fields
        p=protection_fields(dict(atr_stop_active=True),float('nan'))
        self.assertEqual(p['atr_stop_status'],'unknown')
        self.assertIsNone(p['atr_stop_active'])
