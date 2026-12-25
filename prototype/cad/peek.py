import sys, traceback, controller as c, time
t=time.time()
try: c.build()
except Exception: traceback.print_exc(limit=-3)
for q in sorted(c.PARTS['rear_shell'].solids(),key=lambda q:q.volume)[:-1]:
    b=q.bounding_box(); print('loose bit', round(q.volume,1), b.min, b.max)
print(len(c.PARTS),'parts',round(time.time()-t,1),'s')
for n,s in c.PARTS.items():
    b=s.bounding_box(); k=len(s.solids()); ok=s.is_valid and (k==1 or n.endswith('screws') or n.startswith('sw_'))
    print(f'{n:14s}{s.volume:9.1f}  x{b.min.X:6.1f}{b.max.X:6.1f}  y{b.min.Y:6.1f}{b.max.Y:6.1f}  z{b.min.Z:6.1f}{b.max.Z:6.1f}', '' if ok else f'<-- valid {s.is_valid} solids {k} {[round(q.volume,1) for q in s.solids()][:5]}')
