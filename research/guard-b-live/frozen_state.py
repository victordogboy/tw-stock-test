"""Read-only capture of restoration inputs from the SHA-locked frozen engine."""
import sys
from math import isfinite

def run_with_restore_state(run, *args, **kwargs):
    captured={}
    previous=sys.getprofile()
    def profile(frame,event,arg):
        if previous is not None:
            previous(frame,event,arg)
        if event!='return' or frame.f_code is not run.__code__ or not isinstance(arg,tuple):
            return
        local=frame.f_locals
        state=local['state']
        captured['state_identity']=state
        captured['inner_cash']=float(local['cash'])
        captured['last_index']=int(local['i'])
        captured['positions']={}
        for c,s in state.items():
            target=float(local['qt'].get(c,0.))
            original=float(local['q0'].get(c,0.))
            sale=local['gap_sell_price'].get(c)
            fields=dict(target_quantity=target,original_quantity=original,
                        temporary_sale_index=local['gap_sell_day'].get(c),
                        temporary_sale_price=float(sale) if sale is not None else None,
                        temporary_early=bool(local['gap_early'].get(c,False)),
                        staged_sale_index=local['reduced_day'].get(c))
            if not all(isfinite(x) and x>=0 for x in (target,original,captured['inner_cash'])):
                raise ValueError('invalid frozen restoration state')
            captured['positions'][c]=fields
    try:
        sys.setprofile(profile)
        result=run(*args,**kwargs)
    finally:
        sys.setprofile(previous)
    if captured.get('state_identity') is not result[-1]:
        raise ValueError('frozen restoration capture incomplete')
    captured.pop('state_identity')
    return result,captured
