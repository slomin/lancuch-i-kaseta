"""Checks of the solver against closed form theory. Run: uv run python validate.py"""
import math
import numpy as np
from model import *


def settle(z, prof, e, prm, pitches=2, steps=48, parity=0):
    c = Chain(z, prof, e, prm, parity=parity)
    c.relax()
    for _ in range(pitches):
        for _ in range(steps):
            c.advance(c.tau / steps)
        c.shift()
    return c


def check_sine_rule():
    """Every loaded roller must obey Tk/Tk-1 = sin(phi)/sin(phi+2b) (Binder, Tsubaki 2.1.2)
    with phi = angle between tooth normal and the tighter link."""
    worst = 0
    for z in (11, 15, 21, 32):
        for e in (0, .005, .01):
            c = settle(z, resample(iso606_gap(z)), e, Params())
            f = c.forces()
            for i in range(1, len(c.X) - 1):
                N = np.linalg.norm(f['F'][i])
                if N < 5 or f['T'][i] < 5:
                    continue
                a = c.X[i - 1] - c.X[i]; b = c.X[i] - c.X[i + 1]
                n = -f['F'][i] / N
                ang = lambda u, v: abs(math.atan2(u[0] * v[1] - u[1] * v[0], u @ v))
                phi, turn = ang(a, n), ang(a, b)
                worst = max(worst, abs(f['T'][i] / f['T'][i - 1] - math.sin(phi) / math.sin(phi + turn)))
    print(f"sine rule, largest error of the tension ratio: {worst:.4f}")


def check_global():
    c = settle(15, resample(iso606_gap(15)), .01, Params()); f = c.forces()
    r = f['F'].sum(0) + c.F0 + c.Fs
    print("global force balance, N:", np.round(r, 3))


def check_pitch_radius():
    """Mean climb of loaded rollers against dR = e * p / (2 sin(pi/z))."""
    for z in (11, 15, 21, 32):
        for e in (.005, .01, .015):
            prm = Params(k_link=1e6)
            v = []
            c = settle(z, resample(iso606_gap(z)), e, prm, 2)
            for _ in range(2):
                for _ in range(24):
                    c.advance(c.tau / 24)
                    f = c.forces(); N = np.linalg.norm(f['F'], axis=1)
                    d = np.hypot(*c.X.T) - pitch_radius(z)
                    k = [i for i in range(len(N)) if N[i] > .03 * prm.T0 and d[i] < 2][:2]
                    v.append(np.mean(d[k]))
                c.shift()
            print(f"z={z:2d} e={e*100:.1f}%  climb: model {np.mean(v):.3f} mm, theory {e*pitch_radius(z):.3f} mm")


def check_sensitivity():
    z = 15
    for kw in ({}, dict(k_link=2.5e4), dict(k_link=1e5), dict(k_w=1.5e5), dict(k_w=6e5), dict(T0=250), dict(T0=1500), dict(Ts=30)):
        out = []
        for e in (0, .005, .01):
            c = settle(z, resample(iso606_gap(z)), e, Params(**kw)); f = c.forces()
            N = np.linalg.norm(f['F'], axis=1) / c.prm.T0
            out.append(N.max())
        print(f"{str(kw):22s} peak tooth load / T0 at 0, 0.5, 1 %:", np.round(out, 3))


if __name__ == '__main__':
    check_sine_rule(); check_global(); check_pitch_radius(); check_sensitivity()
