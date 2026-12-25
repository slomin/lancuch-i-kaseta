"""Does a NEW chain still run on a cog after one long lived chain / several short lived ones?"""
import base64, json, pathlib
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from model import *
from wear import normals
from skip import run

D = json.loads((pathlib.Path(__file__).parent.parent / 'src/data/wear.json').read_text())
dec = lambda s, k: np.frombuffer(base64.b64decode(s), '<i2') / k


def cog(z):
    c = next(c for c in D['cogs'] if c['z'] == z)
    p = dec(c['outline'], 1000).reshape(-1, 2) + [0, pitch_radius(z)]
    return p, dec(c['depth'], 10000).reshape(D['levels'], -1), dec(c['three'], 10000)


def job(a):
    z, what, T0 = a
    p, dep, three = cog(z)
    d = three if what == 'three' else dep[what]
    w = resample(p + normals(p) * d[:, None])
    r = run(z, w, 0.0, Params(T0=T0), pitches=5, steps=32)
    tip = np.hypot(*p.T).max() - pitch_radius(z)
    pr = d * np.gradient(np.arange(len(d)))
    y = np.hypot(*p.T) - pitch_radius(z)
    return a, r['climb'], r['climb'] > tip or r['skips'] > 0, (pr * y).sum() / max(pr.sum(), 1e-9)


if __name__ == '__main__':
    jobs = [(z, w, 1000.) for z in (11, 13, 15, 18, 21, 32) for w in (0, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 'three')]
    with ProcessPoolExecutor(10) as ex:
        out = list(ex.map(job, jobs))
    for z in (11, 13, 15, 18, 21, 32):
        print(z, ' '.join(f"{a[1] if a[1]=='three' else a[1]/10}:{c:.2f}{'!' if s else ''}" for a, c, s, y in out if a[0] == z),
              '| pocket centre height one 1.5% / three:', [round(y, 2) for a, c, s, y in out if a[0] == z and a[1] in (15, 'three')])
