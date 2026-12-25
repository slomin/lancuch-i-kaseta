"""Reference numbers for tests/physics.test.js."""
import json, pathlib, numpy as np
from model import *; from strategy import cog; from wear import normals
out = []
for z, e, lvl in [(11, 0, 0), (11, .01, 0), (15, 0, 0), (15, .005, 5), (15, .01, 0), (15, .01, 10), (24, .015, 15), (32, .01, 0)]:
    p, dep, _ = cog(z)
    c = Chain(z, resample(p + normals(p) * dep[lvl][:, None], 0.05), e, Params(), n_slack=2); c.relax()
    peak = []; climb = []
    for q in range(4):
        for _ in range(40):
            c.advance(c.tau / 40)
            if q > 1:
                N = np.linalg.norm(c.forces()['F'], axis=1); d = np.hypot(*c.X.T) - pitch_radius(z)
                peak.append(N.max() / 500); climb.append(d[N > 25].max())
        c.shift()
    out.append(dict(z=z, e=e, level=lvl, peak=round(max(peak), 4), mean=round(float(np.mean(peak)), 4), climb=round(float(max(climb)), 4)))
pathlib.Path('../tests/reference.json').write_text(json.dumps(out, indent=1) + '\n')
for o in out: print(o)
