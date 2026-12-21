"""Report regressions: successful no-event source, no-op, and stale status recovery."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import daily
import source

class ReportTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.public = Path(self.temp.name)
        self.account = {"signal_date":"2026-12-21","trade_date":"2026-12-22",
                        "full_replay":True,"orders":[],"history":[]}
        daily.save(self.public/"account.json",self.account)
        daily.save(self.public/"coverage.json",{"signal":"2026-12-21",
                   "trade":"2026-12-22","ready":True,"benchmark_days":21})
        source.reset_coverage()
        self.addCleanup(source.reset_coverage)

    def run_noop(self):
        with patch.object(daily,"PUBLIC",self.public),patch.object(daily,"next_pair",return_value=None):
            daily.daily()
        return json.loads((self.public/"status.json").read_text())

    def test_successful_empty_event_coverage(self):
        source._seen["TaiwanStockSplitPrice"]={}
        source._seen["TaiwanStockPrice"]={"2026-12-21":1900}
        result=source.coverage()
        self.assertEqual(result["TaiwanStockSplitPrice"],{"first":None,"last":None,"days":0,"rows":0,"empty":True})
        self.assertEqual(result["TaiwanStockPrice"]["last"],"2026-12-21")

    def test_noop_preserves_success_timestamp_and_coverage(self):
        status={"status":"READY","signal":"2026-12-21","trade":"2026-12-22",
                "as_of":"2026-12-22T00:14:08+08:00","coverage":{"p":{"days":99}}}
        daily.save(self.public/"status.json",status)
        result=self.run_noop()
        self.assertEqual(result["as_of"],status["as_of"])
        self.assertEqual(result["coverage"],status["coverage"])
        self.assertIn("last_checked_at",result)

    def test_stale_error_cannot_replace_verified_account(self):
        daily.save(self.public/"status.json",{"status":"UNVERIFIED","signal":"2026-12-18",
                   "trade":"2026-12-21","error":"old error"})
        result=self.run_noop()
        self.assertEqual(result["status"],"READY")
        self.assertEqual(result["signal"],self.account["signal_date"])
        self.assertNotIn("error",result)
        self.assertEqual(result["coverage_basis"],"verified_replay_only")

if __name__=="__main__":
    unittest.main()
