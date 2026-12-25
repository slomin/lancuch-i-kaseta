"""Quasi-static model of a roller chain on a DRIVEN sprocket (bicycle cassette cog).

World frame = view from the drive side, bike facing right:
  * sprocket turns clockwise, tight strand leaves the top towards +x (chainring),
  * slack strand arrives from the derailleur guide pulley at the lower right.

Unknowns are the roller centres. Equilibrium = minimum of potential energy of
  * links: stiff bars. Inner link has fixed pitch p. Outer link spans two worn
    pin/bushing joints, so its length is free between p-2d and p+2d,
  * roller/tooth contact: Winkler foundation along the real tooth outline,
  * dead loads: tight side tension T0 and slack side tension Ts.
No friction, no inertia, plane problem. Units: mm, N.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
from numba import njit

P = 12.7      # chain pitch, ISO 606 / ISO 9633 (1/2 in)
D1 = 7.75     # roller diameter, ISO 9633 max (082 C)
R = D1 / 2


@dataclass
class Params:
    T0: float = 500.0          # tight side tension
    Ts: float = 15.0           # slack side tension (derailleur spring)
    slack_dir: float = -15.0   # direction of slack strand, deg from +x
    k_link: float = 5.0e4      # tensile stiffness of one link, N/mm
    k_w: float = 3.0e5         # Winkler modulus, N/mm per mm of arc


def pitch_radius(z: int, p: float = P) -> float:
    return p / (2 * math.sin(math.pi / z))


def iso606_gap(z: int, form: float = 0.5, tip: float = 0.0, ds: float = 0.04):
    """Outline of one tooth gap, from tip centre to tip centre.

    form: 0 = tighter ISO 606 gap, 1 = looser gap, 0.5 = middle of the envelope.
    tip:  0 = minimum ISO tip diameter (short, cassette like), 1 = maximum.
    Gap centre is on the +y axis, sprocket centre at the origin.
    """
    rp = pitch_radius(z)
    ri = 0.505 * D1 + form * 0.069 * D1 ** (1 / 3)
    al = math.radians((140 - 20 * form) - 90 / z)
    re = (1 - form) * 0.12 * D1 * (z + 2) + form * 0.008 * D1 * (z * z + 180)
    da_min = 2 * rp + P * (1 - 1.6 / z) - D1
    da_max = 2 * rp + 1.25 * P - D1
    ra = 0.5 * (da_min + tip * (da_max - da_min))
    # the seat arc touches the root circle at the gap centre
    rf = rp - D1 / 2
    cy = rf + ri
    a = al / 2
    seat = [(ri * math.sin(t), cy - ri * math.cos(t))
            for t in np.linspace(0, a, max(8, int(ri * a / ds)))]
    # convex flank arc: centre lies beyond the contact point, on the tooth side
    tx, ty = seat[-1]
    nx, ny = math.sin(a), -math.cos(a)
    ex, ey = tx + re * nx, ty + re * ny
    pts = list(seat)
    half = math.pi / z
    for i in range(1, 4000):
        b = i * ds / re
        # rotate the vector (contact - centre) towards the tip
        vx, vy = -nx * re, -ny * re
        x = ex + vx * math.cos(b) + vy * math.sin(b)
        y = ey - vx * math.sin(b) + vy * math.cos(b)
        r = math.hypot(x, y)
        if r >= ra or math.atan2(x, y) >= half:
            break
        pts.append((x, y))
    a0 = math.atan2(pts[-1][0], pts[-1][1])
    r0 = math.hypot(*pts[-1])
    n = max(2, int((half - a0) * r0 / ds))
    for t in np.linspace(a0, half, n + 1)[1:]:
        pts.append((r0 * math.sin(t), r0 * math.cos(t)))
    right = np.array(pts)
    left = right[::-1] * np.array([-1, 1])
    # from the left tip to the right tip
    return np.vstack([left[:-1], right])


def resample(poly: np.ndarray, ds: float = 0.04) -> np.ndarray:
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(poly, axis=0).T))]
    n = int(round(s[-1] / ds)) + 1
    t = np.linspace(0, s[-1], n)
    return np.c_[np.interp(t, s, poly[:, 0]), np.interp(t, s, poly[:, 1])]


def weights(poly: np.ndarray) -> np.ndarray:
    d = np.hypot(*np.diff(poly, axis=0).T)
    w = np.zeros(len(poly))
    w[:-1] += d / 2
    w[1:] += d / 2
    return w


@njit(cache=True, fastmath=True)
def _assemble(X, Lmax, Lmin, k_link, prof, w, k_w, z, psi, F0, Fs, H, g, want_h):
    """Energy, gradient and Hessian. psi = clockwise rotation of the sprocket."""
    n = X.shape[0]
    E = 0.0
    g[:] = 0.0
    if want_h:
        H[:, :] = 0.0
    for i in range(n - 1):
        dx = X[i + 1, 0] - X[i, 0]
        dy = X[i + 1, 1] - X[i, 1]
        L = math.sqrt(dx * dx + dy * dy)
        if L > Lmax[i]:
            e, L0 = L - Lmax[i], Lmax[i]
        elif L < Lmin[i]:
            e, L0 = L - Lmin[i], Lmin[i]
        else:
            continue
        ux, uy = dx / L, dy / L
        E += 0.5 * k_link * e * e
        f = k_link * e
        a, b = 2 * i, 2 * i + 2
        g[a] -= f * ux; g[a + 1] -= f * uy
        g[b] += f * ux; g[b + 1] += f * uy
        if want_h:
            geo = k_link * (1 - L0 / L)
            if geo < 0:
                geo = 0.0
            hxx = k_link * ux * ux + geo * (1 - ux * ux)
            hyy = k_link * uy * uy + geo * (1 - uy * uy)
            hxy = (k_link - geo) * ux * uy
            for (r_, c_, s_) in ((a, a, 1.0), (b, b, 1.0), (a, b, -1.0), (b, a, -1.0)):
                H[r_, c_] += s_ * hxx
                H[r_ + 1, c_ + 1] += s_ * hyy
                H[r_, c_ + 1] += s_ * hxy
                H[r_ + 1, c_] += s_ * hxy
    tau = 2 * math.pi / z
    m = prof.shape[0]
    rmax = 0.0
    for j in range(m):
        q = prof[j, 0] ** 2 + prof[j, 1] ** 2
        if q > rmax:
            rmax = q
    rmax = math.sqrt(rmax)
    for i in range(n):
        x, y = X[i, 0], X[i, 1]
        rc = math.sqrt(x * x + y * y)
        if rc > rmax + R + 0.01:
            continue
        # sprocket frame: gap k is centred at angle k*tau clockwise from +y
        th = math.atan2(x, y) - psi
        k0 = round(th / tau)
        for k in (k0 - 1, k0, k0 + 1):
            a = k * tau + psi
            ca, sa = math.cos(a), math.sin(a)
            # roller centre in the frame of this gap
            lx = ca * x - sa * y
            ly = sa * x + ca * y
            gx = gy = 0.0
            hxx = hyy = hxy = 0.0
            for j in range(m):
                dx = lx - prof[j, 0]
                if dx > R or dx < -R:
                    continue
                dy = ly - prof[j, 1]
                d2 = dx * dx + dy * dy
                if d2 >= R * R:
                    continue
                d = math.sqrt(d2)
                pen = R - d
                kk = k_w * w[j]
                nx, ny = dx / d, dy / d
                E += 0.5 * kk * pen * pen
                gx -= kk * pen * nx
                gy -= kk * pen * ny
                if want_h:
                    c = kk * pen / d
                    hxx += kk * nx * nx - 0.5 * c * (1 - nx * nx)
                    hyy += kk * ny * ny - 0.5 * c * (1 - ny * ny)
                    hxy += (kk + 0.5 * c) * nx * ny
            if gx != 0.0 or gy != 0.0:
                a = 2 * i
                g[a] += ca * gx + sa * gy
                g[a + 1] += -sa * gx + ca * gy
                if want_h:
                    # rotate the block back to the world frame
                    r00, r01, r10, r11 = ca, sa, -sa, ca
                    t00 = r00 * hxx + r01 * hxy
                    t01 = r00 * hxy + r01 * hyy
                    t10 = r10 * hxx + r11 * hxy
                    t11 = r10 * hxy + r11 * hyy
                    H[a, a] += t00 * r00 + t01 * r01
                    H[a, a + 1] += t00 * r10 + t01 * r11
                    H[a + 1, a] += t10 * r00 + t11 * r01
                    H[a + 1, a + 1] += t10 * r10 + t11 * r11
    E -= F0[0] * X[0, 0] + F0[1] * X[0, 1]
    E -= Fs[0] * X[n - 1, 0] + Fs[1] * X[n - 1, 1]
    g[0] -= F0[0]; g[1] -= F0[1]
    g[2 * n - 2] -= Fs[0]; g[2 * n - 1] -= Fs[1]
    return E


@njit(cache=True)
def solve(X, Lmax, Lmin, k_link, prof, w, k_w, z, psi, F0, Fs, itmax=400, tol=0.02, maxstep=0.25):
    """Damped Newton (Levenberg) minimisation. Returns (X, residual, iterations)."""
    n = X.shape[0]
    N = 2 * n
    H = np.zeros((N, N)); g = np.zeros(N); g2 = np.zeros(N)
    X = X.copy()
    lam = 1.0
    E = _assemble(X, Lmax, Lmin, k_link, prof, w, k_w, z, psi, F0, Fs, H, g, True)
    res = np.max(np.abs(g))
    it = 0
    for it in range(itmax):
        if res < tol:
            break
        A = H.copy()
        for i in range(N):
            A[i, i] += lam
        step = np.linalg.solve(A, -g)
        slope = np.dot(step, g)
        if not (slope < 0):
            lam = max(lam * 10, 1.0)
            if lam > 1e12:
                break
            continue
        big = np.max(np.abs(step))
        if big > maxstep:
            step *= maxstep / big
        Xn = X + step.reshape(n, 2)
        En = _assemble(Xn, Lmax, Lmin, k_link, prof, w, k_w, z, psi, F0, Fs, H, g2, False)
        if En <= E + 1e-9 * abs(E):
            X = Xn
            E = _assemble(X, Lmax, Lmin, k_link, prof, w, k_w, z, psi, F0, Fs, H, g, True)
            res = np.max(np.abs(g))
            lam = max(lam * 0.25, 1e-3)
        else:
            lam *= 6
            if lam > 1e12:
                break
    return X, res, it


@njit(cache=True)
def contact(X, prof, w, k_w, z, psi):
    """Contact force on every roller (world frame) and pressure on the gap outline.

    Returns F[n,2], gap index [n], pressure[n, m] (N per mm of arc, on gap k0-1..k0+1
    folded onto the canonical outline).
    """
    n = X.shape[0]; m = prof.shape[0]
    F = np.zeros((n, 2)); gap = np.zeros(n, np.int64)
    press = np.zeros((n, m)); loc = np.zeros((n, 2)); cp = np.zeros((n, 2))
    tau = 2 * math.pi / z
    for i in range(n):
        x, y = X[i, 0], X[i, 1]
        th = math.atan2(x, y) - psi
        k0 = round(th / tau)
        gap[i] = k0
        a = k0 * tau + psi
        loc[i, 0] = math.cos(a) * x - math.sin(a) * y
        loc[i, 1] = math.sin(a) * x + math.cos(a) * y
        s = 0.0
        for k in (k0 - 1, k0, k0 + 1):
            a = k * tau + psi
            ca, sa = math.cos(a), math.sin(a)
            lx = ca * x - sa * y
            ly = sa * x + ca * y
            for j in range(m):
                dx = lx - prof[j, 0]; dy = ly - prof[j, 1]
                d2 = dx * dx + dy * dy
                if d2 >= R * R:
                    continue
                d = math.sqrt(d2)
                q = k_w * (R - d)
                press[i, j] += q
                f = q * w[j]
                fx, fy = f * dx / d, f * dy / d
                F[i, 0] += ca * fx + sa * fy
                F[i, 1] += -sa * fx + ca * fy
                cp[i, 0] += f * (ca * prof[j, 0] + sa * prof[j, 1])
                cp[i, 1] += f * (-sa * prof[j, 0] + ca * prof[j, 1])
                s += f
        if s > 0:
            cp[i] /= s
    return F, gap, press, loc, cp


def link_tension(X, Lmax, Lmin, k_link):
    L = np.hypot(*np.diff(X, axis=0).T)
    return np.where(L > Lmax, k_link * (L - Lmax), np.where(L < Lmin, k_link * (L - Lmin), 0.0))


class Chain:
    """Chain laid on the sprocket; index 0 is the far end of the tight strand."""

    def __init__(self, z, prof, elong, prm: Params, n_tight=3, n_slack=4, parity=0):
        self.z, self.prm = z, prm
        self.set_profile(prof)
        self.d = elong * P              # radial play added by wear in each joint
        self.tau = 2 * math.pi / z
        self.psi = 0.0
        self.n_tight, self.n_slack = n_tight, n_slack
        self.parity = parity            # parity of link 0: 0 = outer, 1 = inner
        rp = pitch_radius(z)
        sd = math.radians(prm.slack_dir)
        self.F0 = np.array([prm.T0, 0.0])
        self.Fs = prm.Ts * np.array([math.cos(sd), math.sin(sd)])
        wrap = math.pi + sd
        ne = int(round(wrap / self.tau)) + 1
        X = [(rp * math.sin(-k * self.tau), rp * math.cos(-k * self.tau)) for k in range(ne)]
        head = [(X[0][0] + P * i, X[0][1]) for i in range(n_tight, 0, -1)]
        tail = [(X[-1][0] + P * i * math.cos(sd), X[-1][1] + P * i * math.sin(sd))
                for i in range(1, n_slack + 1)]
        self.X = np.array(head + X + tail)

    def set_profile(self, prof):
        self.prof = np.ascontiguousarray(prof)
        self.w = weights(prof)

    def lengths(self):
        n = len(self.X) - 1
        outer = (np.arange(n) + self.parity) % 2 == 0
        c0 = 0.02
        return np.where(outer, P + 2 * self.d, P), np.where(outer, P - 2 * self.d - 2 * c0, P), outer

    def relax(self, **kw):
        a, b, _ = self.lengths()
        self.X, self.res, self.it = solve(self.X, a, b, self.prm.k_link, self.prof, self.w,
                                          self.prm.k_w, self.z, self.psi, self.F0, self.Fs, **kw)
        return self.res

    def advance(self, dpsi):
        """Turn the sprocket clockwise by dpsi, chain follows, then relax."""
        self.psi += dpsi
        c, s = math.cos(dpsi), math.sin(dpsi)
        X = self.X
        r = np.hypot(X[:, 0], X[:, 1])
        on = r < pitch_radius(self.z) + 3.0
        v = pitch_radius(self.z) * dpsi
        Y = X.copy()
        Y[on] = np.c_[c * X[on, 0] + s * X[on, 1], -s * X[on, 0] + c * X[on, 1]]
        Y[~on] += np.where(np.arange(len(X))[~on, None] < len(X) / 2,
                           np.array([[v, 0.0]]), -v * self.Fs / np.linalg.norm(self.Fs))
        self.X = Y
        self.relax()

    def shift(self):
        """Drop one roller of the tight strand, add one at the slack end."""
        u = self.Fs / np.linalg.norm(self.Fs)
        self.X = np.vstack([self.X[1:], self.X[-1] + P * u])
        self.parity ^= 1

    def forces(self):
        a, b, outer = self.lengths()
        F, gap, press, loc, cp = contact(self.X, self.prof, self.w, self.prm.k_w, self.z, self.psi)
        return dict(F=F, gap=gap, press=press, loc=loc, cp=cp, outer=outer,
                    T=link_tension(self.X, a, b, self.prm.k_link))

