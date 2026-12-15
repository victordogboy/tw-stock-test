"""Compare deployed daily model to independent no-BTC control, including nonfills."""
from pathlib import Path
import sys,json,tempfile
import pandas as pd
from dataclasses import replace
from engine import Market,Config,run

def compare(source,control):
    m=Market(source)
    cfg=Config(**json.loads(Path(__file__).with_name('config.json').read_text()))
    with tempfile.TemporaryDirectory() as d:
        for span,start in [('ten',cfg.start),('five','2021-11-21')]:
            out=Path(d)/span
            run(m,replace(cfg,start=start),out)
            for f in ('orders.csv','ledger.csv','corporate_actions.csv','annual.csv'):
                expected=control/span/f
                a=pd.read_csv(expected)
                b=pd.read_csv(out/f)
                pd.testing.assert_frame_equal(a,b,check_exact=True)
                assert expected.read_bytes()==(out/f).read_bytes()
                print(span,f,len(a),'identical')
if __name__=='__main__':compare(Path(sys.argv[1]),Path(sys.argv[2]))
