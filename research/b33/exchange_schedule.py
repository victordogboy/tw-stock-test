"""TWSE published sessions for the B33 live period.
2026-12-25 closure: TWSE announcement 1150207467 (2026-12-11).
2027: https://www.twse.com.tw/holidaySchedule/holidaySchedule?response=html
Scheduled sessions are not evidence of actual trade; source.build must verify
the settled TAIEX date and complete market inputs before advancing the account.
Do not silently extrapolate beyond the last published year.
"""
import datetime as dt

FIRST=dt.date(2026,11,20)
LAST=dt.date(2027,12,31)
CLOSED={
    '2026-12-25','2027-01-01',
    *[f'2027-02-{d:02}' for d in range(2,11)],
    '2027-03-01','2027-04-05','2027-04-06','2027-04-30',
    '2027-06-09','2027-09-15','2027-09-28','2027-10-11',
    '2027-10-25','2027-12-24','2027-12-31',
}
def sessions(start,end):
    a,b=map(dt.date.fromisoformat,(start,end))
    if not FIRST<=a<=b<=LAST:
        raise ValueError('TWSE published calendar out of range')
    return [(a+dt.timedelta(days=i)).isoformat() for i in range((b-a).days+1)
            if (a+dt.timedelta(days=i)).weekday()<5 and (a+dt.timedelta(days=i)).isoformat() not in CLOSED]

def next_session(signal):
    a=dt.date.fromisoformat(signal)
    end=min(a+dt.timedelta(days=21),LAST).isoformat()
    dates=sessions(signal,end)
    if len(dates)<2 or dates[0]!=signal:
        raise ValueError('exchange calendar missing or closed signal date')
    return dates[1]
