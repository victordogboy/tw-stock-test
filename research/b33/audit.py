"""Independent audit of the published no-BTC daily-model order stream."""

import csv
from collections import Counter, defaultdict
from pathlib import Path
from math import isclose


def rows(path):
    with open(path) as file:
        return list(csv.DictReader(file))


def audit(public, reference):
    orders = rows(public / "backtest.csv")
    ledger = rows(reference / "ledger.csv")
    events = defaultdict(list)
    for e in rows(reference / "corporate_actions.csv"):
        events[e["date"]].append(e)
    byday = defaultdict(list)
    for o in orders:
        assert o["date"] > o["signal_date"]
        byday[o["date"]].append(o)
    assert set(byday) <= set(row["date"] for row in ledger)
    days = [x["date"] for x in ledger]
    from bisect import bisect_left

    dividends = defaultdict(list)
    for item in rows(reference / "entitlements.csv"):
        dividends[item["date"]].append(item)
    due = Counter()
    qty = Counter()
    cash = 3000000.0
    filled = 0
    for i, r in enumerate(ledger):
        date = r["date"]
        cash += due.pop(i, 0.0)
        for div in dividends[date]:
            assert qty[div["symbol"]] > 0
            due[bisect_left(days, div["pay"])] += float(div["amount"])
        for e in events[date]:
            if e["type"] != "stock_entitlement":
                qty[e["symbol"]] += int(e["shares_delta"])
            assert not float(e["cash"])
        assert isclose(cash, float(r["preopen_cash"]), abs_tol=0.00001, rel_tol=0), date
        assert sum(float(o["reserved"]) for o in byday[date]) <= cash + 1e-6
        for o in byday[date]:
            buy = o["side"] == "BUY"
            n = int(o["fill_shares"])
            assert 0 <= n <= int(o["shares"])
            assert (o["status"] == "filled") == (n == int(o["shares"]))
            assert (o["status"] == "partial") == (0 < n < int(o["shares"]))
            if not n:
                continue
            filled += 1
            px = float(o["fill_price"])
            assert px <= float(o["limit"]) if buy else px >= float(o["limit"])
            value = px * n
            fee = value * (0.001425 if buy else 0.00443)
            assert isclose(fee, float(o["fee"]), abs_tol=1e-7)
            if buy:
                assert value + fee <= float(o["reserved"]) + 1e-6
                cash -= value + fee
            else:
                due[i + 2] += value - fee
            qty[o["symbol"]] += n if buy else -n
            assert qty[o["symbol"]] >= 0
        positions = ";".join(f"{s}:{qty[s]}" for s in sorted(qty) if qty[s])
        assert positions == r["positions"], date
        assert isclose(cash, float(r["cash"]), abs_tol=0.00001, rel_tol=0), date
        assert isclose(
            sum(due.values()), float(r["receivable"]), abs_tol=0.00001, rel_tol=0
        ), date
    assert (len(orders), filled, len(ledger)) == (1163, 1132, 2454)
    print(
        "B33 audited orders, fills, daily balances:", len(orders), filled, len(ledger)
    )


if __name__ == "__main__":
    audit(Path("public/r1494a/b33"), Path(__file__).parent / "control")

