import unittest
from pending_signal_evidence import pending_rank_evidence,pending_topup_evidence

class PendingSignalEvidenceTest(unittest.TestCase):
    def test_flat_mapping_is_diagnostic(self):
        k=dict(side_ranked=[1,0],guard_rank_symbols=['1476','2412'])
        r=pending_rank_evidence(k,'2026-12-11','2026-12-14')
        self.assertEqual(r['candidate_codes'],['2412','1476'])
        self.assertFalse(r['rule_verified'])
        self.assertFalse(r['prior_day_feature_provenance_verified'])
    def test_unknown_schema_is_not_guessed(self):
        for ranked in ([(1,.3),(0,.2)],{'rank':[0,1]},[1,1],[3],[True]):
            r=pending_rank_evidence(dict(side_ranked=ranked,guard_rank_symbols=['1476','2412']),'2026-12-11','2026-12-14')
            self.assertEqual(r['candidate_codes'],[])
            self.assertFalse(r['orders_published'])
    def test_prev_vector_evidence_does_not_authorize_ranking(self):
        k=dict(side_ranked={'t':3,'date':'2026-12-14','prev':[100.,200.]},guard_rank_symbols=['1476','2412'],
               guard_rank_prev_comparison=dict(signal_index=2,pending_index=3,signal_date='2026-12-11',pending_date='2026-12-14',
                   comparisons={'signal_mark':dict(compared=2,total=2,all_close=True)}))
        r=pending_rank_evidence(k,'2026-12-11','2026-12-14')
        self.assertTrue(r['prev_matches_prior_row'])
        self.assertFalse(r['ranking_semantics_verified'])
        self.assertFalse(r['prior_day_feature_provenance_verified'])
        self.assertEqual(r['candidate_codes'],[])
        self.assertFalse(pending_rank_evidence(k,'2026-12-10','2026-12-14')['prev_matches_prior_row'])
    def test_mixed_index_calendar_and_exact_rank(self):
        k=dict(side_ranked={'t':3,'date':'2026-12-14','prev':[100.,200.]},guard_rank_symbols=['1476','2412'],
               guard_rank_prev_comparison=dict(signal_index=246,pending_index=3,signal_date='2026-12-11',pending_date='2026-12-14',
                   comparisons={'signal_mark':dict(compared=2,total=2,all_close=True)}),
               guard_a59_prefix_rank=dict(signal_date='2026-12-11',trade_date='2026-12-14',runtime_rank_exact_match=True,candidate_codes=['2412']))
        r=pending_rank_evidence(k,'2026-12-11','2026-12-14')
        self.assertEqual(r['candidate_codes'],['2412'])
        self.assertTrue(r['ranking_semantics_verified'])
        self.assertFalse(r['rule_verified'])
        self.assertFalse(r['orders_published'])
        k['guard_a59_prefix_rank']['runtime_rank_exact_match']=False
        self.assertEqual(pending_rank_evidence(k,'2026-12-11','2026-12-14')['candidate_codes'],[])
    def test_topup_flags_are_not_an_authorization(self):
        k=dict(guard_topup_enabled=True,next_open_rebalance=True,guard_pending_target=.3,entry_stockcap=.16,guard_topup_held_indices=[0],guard_rank_symbols=['1476'])
        r=pending_topup_evidence(k,'2026-12-11','2026-12-14')
        self.assertEqual(r['held_codes'],['1476'])
        self.assertTrue(r['enabled'])
        self.assertFalse(r['candidate_order_verified'])
        self.assertFalse(r['fixed_quantity_equivalence_verified'])
        self.assertEqual(pending_topup_evidence({**k,'guard_topup_enabled':None},'2026-12-11','2026-12-14')['status'],'capture_missing_or_invalid')
if __name__=='__main__':unittest.main()
