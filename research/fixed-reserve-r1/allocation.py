"""Pure deterministic allocation engine; inputs must be available at the allocation cutoff.
No order execution or signal generation here. Missing candidate ranking is an error for live use.
"""
from math import floor, isfinite
from itertools import permutations

def reserve_batch(demand, order, positions, available, limit_down, limit_up, marks, fee=.0014275, max_names=8, cap=.30):
    if not isfinite(available) or available < -1e-5: raise ValueError('invalid cash')
    if len(order)!=len(set(order)) or set(demand)!=set(order): raise ValueError('ambiguous candidate ranking')
    if len(positions)>max_names: raise ValueError('too many holdings')
    if any(not isfinite(v) or v<0 for v in demand.values()): raise ValueError('bad demand')
    seats=[c for c in order if c not in positions][:max_names-len(positions)]
    eligible=set(seats)|set(positions)
    demand={c:demand[c] for c in order if c in eligible}
    total=sum(demand.values());k=min(1.,max(0.,available)/total) if total else 0.
    budget={c:v*k for c,v in demand.items()}
    floor_nav=available+sum(n*limit_down.get(c,marks.get(c,0.)) for c,n in positions.items())
    floor_nav-=sum(v*(1-limit_down[c]/(limit_up[c]*(1+fee))) if c in limit_down and c in limit_up else v for c,v in budget.items())
    floor_nav=max(0.,floor_nav)
    shares={c:max(0,floor(cap*floor_nav/limit_up[c]+1e-9)-positions.get(c,0)) if c in limit_up and limit_up[c]>0 else 0 for c in budget}
    return budget,shares,k

def fill_reserved(budget,remaining_shares,requested,price,limit_up,fee=.0014275):
    if not isfinite(price) or price<=0 or price>=limit_up-1e-7:return 0
    return max(0,min(requested,remaining_shares,floor(budget/(price*(1+fee))+1e-9)))

if __name__=='__main__':
    import json
    tests=0
    # 0/partial/full confirmed sale; partial sell still occupies a slot.
    for fill in [0,50,100]:
      for missing in [None,'A','B','C','D']:
        positions={'OLD':100-fill,'H1':100,'H2':100,'H3':100,'H4':100,'H5':100}
        positions={c:q for c,q in positions.items() if q}
        order=['A','B','C','D'];demand=dict(A=40000.,B=30000.,C=20000.,D=10000.)
        allc=order+list(positions);downs={c:90. for c in allc};ups={c:110. for c in allc}
        cash=60000.+fill*100*(1-.0044275)
        bud,shares,k=reserve_batch(demand,order,positions,cash,downs,ups,downs)
        assert len(set(bud)-set(positions))<=8-len(positions)
        assert sum(bud.values())<=cash+1e-8
        expected=None
        for p in permutations(order):
          fills={c:fill_reserved(bud.get(c,0),shares.get(c,0),10000,110. if missing==c else 100.,110.) for c in p}
          spent=sum(q*100*(1+.0014275) for q in fills.values())
          assert spent<=cash+1e-7
          assert all(q*100*(1+.0014275)<=bud.get(c,0)+1e-7 for c,q in fills.items())
          if expected is None:expected=fills
          assert fills==expected
          tests+=1
        if missing:assert expected[missing]==0
    # No permission to replace an unfilled ranked candidate with excluded D.
    b,q,k=reserve_batch(dict(A=20000.,B=20000.,C=20000.,D=20000.),['A','B','C','D'],{str(j):10 for j in range(5)},100000.,{c:90. for c in 'ABCD'},{c:110. for c in 'ABCD'},{str(j):100. for j in range(5)})
    assert set(b)=={'A','B','C'}
    assert fill_reserved(b.get('D',0),q.get('D',0),1000,100.,110.)==0
    try:reserve_batch({'A':100},['A','A'],{},100,{'A':90},{'A':110},{})
    except ValueError:pass
    else:raise AssertionError('duplicate ranking must fail')
    print(json.dumps({'permutations_checked':tests,'unfilled_no_replacement':True,'duplicate_rank_rejected':True,'all_pass':True}))
