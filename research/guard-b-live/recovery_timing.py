from math import isfinite

def recovery_event_time(order, path, cross, price_at, lower, upper):
    """Certify a frozen recovery event against its validated minute path."""
    reason=order['reason'];action=order['action'];price=float(order['price'])
    if not all(isfinite(v) for v in (price,lower,upper)) or not 0<lower<upper or not lower<=price<=upper or (action=='BUY' and price>=upper-1e-7) or (action=='SELL' and price<=lower+1e-7):
        return None
    if (reason=='open' and action=='BUY') or (reason in ('gap_stop','market_failure','slot_guard') and action=='SELL'):
        hit=(0.,float(path[0]))
    elif reason=='time' and action=='SELL':
        hit=(0.,float(path[0])) if order.get('pending_at_open') else (3.,float(path[-1]))
    elif reason=='stop' and action=='SELL':
        hit=(0.,float(path[0])) if order.get('pending_at_open') else cross(path,price,False)
    else:
        return None
    if hit is None or abs(float(hit[1])-price)>1e-5 or abs(float(price_at(path,hit[0]))-price)>1e-5:
        return None
    return float(hit[0])

