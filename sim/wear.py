"""Co-evolution of chain elongation and tooth wear (Archard: dh = K p ds)."""
import math, sys, time
import numpy as np
from model import *


def pass_wear(z, prof, e, prm, steps=48, warm=2):
    """Archard integral of p*ds on one gap for one inner and one outer roller pass."""
    c = Chain(z, prof, e, prm)
    c.relax()
    for _ in range(warm):
        for _ in range(steps):
            c.advance(c.tau / steps)
        c.shift()
    acc = np.zeros(len(prof))
    prev = None
    ok = True
    for _ in range(2):
        for _ in range(steps):
            c.advance(c.tau / steps)
            f = c.forces()
            # orientation of the inner link that carries every roller, sprocket frame
            X = c.X; n = len(X); th = np.zeros(n)
            for i in range(n):
                j = i if (i < n - 1 and not f['outer'][i]) else i - 1
                if j < 0: j = 0
                d = X[j] - X[j + 1]
                th[i] = math.atan2(d[1], d[0]) + c.psi
            cur = (f['loc'].copy(), th, f['gap'].copy())
            if prev is not None:
                for i in range(1, n - 1):
                    if f['press'][i].max() <= 0 or prev[2][i] != cur[2][i]:
                        if prev[2][i] != cur[2][i] and np.hypot(*X[i]) < pitch_radius(z) + 1.5: ok = False
                        continue
                    dc = cur[0][i] - prev[0][i]
                    dth = (cur[1][i] - prev[1][i] + math.pi) % (2 * math.pi) - math.pi
                    # contact normal in the gap frame from the pressure centroid
                    pr = f['press'][i] * c.w
                    q = (pr[:, None] * c.prof).sum(0) / pr.sum()
                    r = q - cur[0][i]
                    t = np.array([-r[1], r[0]]) / np.hypot(*r)
                    slip = abs(dc @ t + dth * np.hypot(*r))
                    acc += f['press'][i] * slip
            prev = cur
        c.shift()
        prev = tuple(a[1:] if a.ndim == 1 else a[1:] for a in prev)
        prev = tuple(np.concatenate([a, a[-1:]]) for a in prev)
    return acc / 2, ok


def normals(p):
    t = np.gradient(p, axis=0); t /= np.hypot(*t.T)[:, None]
    return np.c_[t[:, 1], -t[:, 0]]      # into the metal (outline runs left tip to right tip)


def smooth(a, k):
    ker = np.exp(-0.5 * (np.arange(-3 * k, 3 * k + 1) / k) ** 2); ker /= ker.sum()
    return np.convolve(np.pad(a, 3 * k, mode='edge'), ker, 'valid')


HMAX = 0.006      # largest metal removal per sub step, mm
SCATTER = (0.85, 1.0, 1.15)   # links of a real chain do not wear equally


def evolve(z, K, schedule, prm=None, tip=0.0, form=0.5, save=0.001):
    """schedule = list of (e_start, e_end) chain lives run one after another.

    Chain travel is proportional to elongation (steady state pin wear), and a tooth
    of a z tooth cog meets a roller once per z pitches of travel, hence the 1/z."""
    prm = prm or Params()
    prof = resample(iso606_gap(z, form, tip))
    hist = [(0, 0.0, prof.copy())]
    for n, (e, e_end) in enumerate(schedule):
        nxt = e + save
        if n:
            hist.append((n, e, prof.copy()))
        while e < e_end - 1e-9:
            acc = sum(pass_wear(z, prof, max(e, 1e-5) * s, prm)[0] for s in SCATTER) / len(SCATTER)
            rate = smooth(K / z * acc, 4)
            de = min(HMAX / rate.max(), nxt - e, e_end - e)
            prof = resample(prof + normals(prof) * (rate * de)[:, None])
            e += de
            if e >= nxt - 1e-9:
                hist.append((n, round(e, 6), prof.copy()))
                nxt += save
    return hist


def depth(orig, prof):
    """Depth of removed metal for every point of the worn outline."""
    d = np.hypot(prof[:, None, 0] - orig[None, :, 0], prof[:, None, 1] - orig[None, :, 1])
    return d.min(1)

if __name__ == '__main__':
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    z = 15
    for z in (11,15,24):
        t = time.time(); acc, ok = pass_wear(z, resample(iso606_gap(z)), 0.005, Params())
        p = resample(iso606_gap(z)); j = acc.argmax()
        print(z, 'max p*s', round(acc.max(), 2), 'at', p[j].round(2), 'ok', ok, f'{time.time()-t:.1f}s',
              'left/right share', round(acc[:len(acc)//2].sum()/acc.sum(), 3))
