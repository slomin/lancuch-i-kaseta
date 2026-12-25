"""New chain on a worn cog: does it seat, ride up, or skip?"""
import math
import numpy as np
from model import *


def run(z, prof, e, prm, pitches=None, steps=48, record=False, T_ramp=True):
    """Lay the chain on at low load, raise the load, then turn the cog.
    Returns number of skipped teeth, max climb and frames."""
    lo = Params(**{**prm.__dict__, 'T0': 20.0})
    c = Chain(z, prof, e, lo)
    c.relax()
    for T in np.geomspace(20, prm.T0, 12):
        c.prm.T0 = T; c.F0 = np.array([T, 0.0]); c.relax()
    pitches = pitches or z + 4
    frames = []; skips = 0; climb = 0; bad = 0
    ids = list(range(len(c.X)))
    gap0 = c.forces()['gap'] + np.arange(len(c.X))
    for q in range(pitches):
        for s in range(steps):
            c.advance(c.tau / steps)
            f = c.forces()
            N = np.linalg.norm(f['F'], axis=1)
            d = np.hypot(*c.X.T) - pitch_radius(z)
            bad = max(bad, c.res)
            on = [i for i in range(len(N)) if N[i] > 0.05 * prm.T0]
            if on: climb = max(climb, d[on].max())
            # a skip = the loaded rollers moved to the next gap of the cog
            if on:
                off = np.median((f['gap'] + np.arange(len(N)) + q)[on] - np.median(gap0))
                skips = max(skips, abs(off))
            if record:
                frames.append((c.psi, c.X.copy(), f, c.parity))
        c.shift()
    return dict(skips=skips, climb=climb, bad=bad, frames=frames, chain=c)
