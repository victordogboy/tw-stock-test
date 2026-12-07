import unittest
from guard_reversal_source import reversal_source

class ReversalScreenTest(unittest.TestCase):
    def base(self,**changes):
        raw=dict(episode_id=2,ranked_day_present=True,enabled=True,excluded_episode=False,opening_route=True,repeat_allowed=False,risk_blocked=False,target=.1,target_limit=.4,core_entrants=0,pending_core_buys=0,side_pending=False,side_used=False,side_exited=False,side_first=-1,session_index=10,occupied_slots=2,cash=10.,previous_nav=20.,side_budget=.2,standing_blocked=False)
        raw.update(changes)
        return reversal_source(raw)
    def test_route_rules(self):
        a=self.base()
        self.assertTrue(a['opening_screen'])
        self.assertTrue(a['intraday_screen'])
        self.assertFalse(a['exact_entry_verified'])
        for key in ('excluded_episode','pending_core_buys'):
            x=self.base(**{key:True if key=='excluded_episode' else 1})
            self.assertFalse(x['opening_screen'])
            self.assertTrue(x['intraday_screen'])
        for changes in (dict(risk_blocked=True),dict(standing_blocked=True),dict(side_pending=True),dict(side_used=True),dict(core_entrants=1),dict(occupied_slots=8),dict(target=.4)):
            x=self.base(**changes)
            self.assertFalse(x['opening_screen'])
            self.assertFalse(x['intraday_screen'])
        self.assertEqual(self.base(side_used=True,side_first=9)['available_slots'],3)
        self.assertEqual(self.base(side_used=True,side_first=8)['available_slots'],0)
    def test_missing_and_invalid(self):
        self.assertEqual(reversal_source(None)['status'],'unverified')
        self.assertEqual(self.base(occupied_slots=9)['status'],'unverified')

if __name__=='__main__':unittest.main()
