"""Computes wear tables for the CS-HG41-8 cogs and writes web/src/data/wear.json."""
import base64, json, pathlib, sys, time
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from model import *
from wear import evolve, normals, smooth

COGS = (11, 13, 15, 18, 21, 24, 28, 32)
K = 2.5                # Archard constant, the only calibrated number (see README)
E_MAX, STEP = 0.015, 0.001
OUT = pathlib.Path(__file__).parent.parent / 'src' / 'data' / 'wear.json'


def depth_along_normals(p0, n0, worn):
    """Distance from every point of the new outline to the worn one, along the normal."""
    a, b = worn[:-1], worn[1:]
    d = b - a
    out = np.zeros(len(p0))
    for j, (p, n) in enumerate(zip(p0, n0)):
        den = n[0] * d[:, 1] - n[1] * d[:, 0]
        den = np.where(abs(den) < 1e-12, 1e-12, den)
        w = a - p
        t = (w[:, 0] * d[:, 1] - w[:, 1] * d[:, 0]) / den
        u = (w[:, 0] * n[1] - w[:, 1] * n[0]) / den
        ok = (u >= -1e-6) & (u <= 1 + 1e-6) & (t > -0.05) & (t < 1.5)
        out[j] = max(0, t[ok][np.argmin(abs(t[ok]))]) if ok.any() else 0
    return out


def table(job):
    z, sched = job
    base = resample(iso606_gap(z), 0.1)
    n = normals(base)
    h = evolve(z, K, sched, save=STEP)
    rows = np.array([depth_along_normals(base, n, p) for _, _, p in h])
    # resampling rounds the sharp tip corner by a few microns, that is not wear
    rows = np.maximum(0, rows - rows[0])
    return z, base, [(c, e) for c, e, _ in h], rows


if __name__ == '__main__':
    t = time.time()
    one = [(z, [(0, E_MAX)]) for z in COGS]
    three = [(z, [(0, .005)] * 3) for z in COGS]
    with ProcessPoolExecutor(8) as ex:
        res = list(ex.map(table, one + three))
    b64 = lambda a, s: base64.b64encode(np.round(np.asarray(a) * s).astype('<i2').tobytes()).decode()
    data = dict(K=K, step=STEP, levels=int(E_MAX / STEP) + 1, cogs=[])
    for (z, base, key, rows), (_, _, key3, rows3) in zip(res[:8], res[8:]):
        assert len(rows) == data['levels'], (z, len(rows))
        off = base - [0, pitch_radius(z)]
        data['cogs'].append(dict(z=z, n=len(base), outline=b64(off, 1000), depth=b64(rows, 10000),
                                 three=b64(rows3[-1:], 10000)))
        print(z, 'one chain 0.5/1.0/1.5 %:', [round(float(rows[i].max()), 3) for i in (5, 10, 15)],
              '| three chains to 0.5 %:', round(float(rows3[-1].max()), 3), len(rows3))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data) + '\n')
    print(OUT, OUT.stat().st_size, 'bytes', round(time.time() - t), 's')
