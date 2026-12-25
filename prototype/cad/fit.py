"""Collision checks: at rest, and with every control at the end of its travel."""
import itertools, math, sys, time
from build123d import *
import controller as c

TRAVEL = 0.285       # 0.05 free play, then the switch closes within its 0.25 mm


def move(names, loc):
    return {n: loc for n in names}


def about(p, axis, deg):
    p = Vector(*p)
    return Location(p) * Rot(*[a * deg for a in axis]) * Location(-p)


def poses():
    """name -> {part: Location}"""
    out = {'rest': {}}
    W = ['wheel', 'carrier']
    D = ['dpad', 'dpad_hub']
    for k in (0, 1, 2, 3, 5):
        a = k * 360 / 48 / 6
        out[f'wheel turned {a:.2f} deg'] = {'wheel': Rot(0, 0, a), 'pinion': about((*c.PIN, 0), (0, 0, 1), -3 * a)}
    tw, td = math.degrees(TRAVEL / 2 / c.WHEEL_SW), math.degrees(TRAVEL / 2 / c.DPAD_SW)
    down = Location((0, 0, -TRAVEL / 2))
    for d, ax in (('n', (-1, 0, 0)), ('s', (1, 0, 0)), ('e', (0, 1, 0)), ('w', (0, -1, 0))):
        out['wheel pressed ' + d] = {**move(W, down * about((0, 0, 1.5), ax, tw)), 'stem_wheel_' + d: Location((0, 0, -.25)), **move(['stem_wheel_' + k for k in ('ew' if d in 'ns' else 'ns')], Location((0, 0, -.1)))}
        out['dpad pressed ' + d] = {**move(D, down * about((0, 0, 3), ax, td)), 'liner': None, 'stem_dpad_' + d: Location((0, 0, -.25))}
        s = {'e': (0, 1, 0), 'w': (0, -1, 0), 'n': (-1, 0, 0), 's': (1, 0, 0)}[d]
        out['stick 20 deg ' + d] = {'stick_cap': about(c.META['stick_cap']['pivot'], s, 20)}
    for b in 'abcde':
        out['button ' + b] = {'btn_' + b: Location((0, 0, -TRAVEL)), 'stem_btn_' + b: Location((0, 0, -.25))}
    out['home'] = {'btn_home': Location((0, 0, -TRAVEL)), 'stem_home': Location((0, 0, -.25))}
    out['F'] = {'btn_f': about(c.META['btn_f']['pivot'], (0, 0, 1), math.degrees(.2 / 15.1)), 'stem_f': Location((-.2, 0, 0))}
    n = Vector(-c.N[0], -c.N[1], 0) * .25
    for t, h, s, a in (('t1', c.H1, 1, 18.2), ('t3', c.H1, 1, 18.2), ('t2', c.H2, -1, 8.6), ('t4', c.H2, -1, 8.6)):
        lever = TRAVEL / .87 if h is c.H1 else TRAVEL / .92
        out[t] = {t: about((*h, 0), (0, 0, 1), s * math.degrees(lever / a)), 'stem_' + t: Location(n)}
    for d in (4, 8, 12, 16):
        out[f'trigger {d} deg'] = {p: about(c.TRIG, (0, 1, 0), -d) for p in ('trigger', 'magnet')}
    return out


FIX = {('case_screws', 'front_shell'), ('front_shell', 'stick_screws')}        # threads cut into plastic


def candidates(ps):
    """Part pairs whose boxes overlap, for every pose; still pairs are only checked at rest."""
    box0 = {n: s.bounding_box() for n, s in c.PARTS.items()}
    jobs = []
    for name, moved in ps:
        bb = dict(box0)
        for n, l in moved.items():
            if l is None: bb.pop(n)
            else: bb[n] = (l * c.PARTS[n]).bounding_box()
        for a, b in itertools.combinations(sorted(bb), 2):
            if (name != 'rest' and a not in moved and b not in moved) or (a, b) in FIX or a.replace('stem_', 'sw_') == b: continue
            p, q = bb[a], bb[b]
            if p.min.X < q.max.X and q.min.X < p.max.X and p.min.Y < q.max.Y and q.min.Y < p.max.Y and p.min.Z < q.max.Z and q.min.Z < p.max.Z:
                jobs.append((name, a, b, moved.get(a), moved.get(b)))
    return jobs


def check(job):
    name, a, b, la, lb = job
    t = time.time()
    p = la * c.PARTS[a] if la else c.PARTS[a]
    q = lb * c.PARTS[b] if lb else c.PARTS[b]
    try:
        r = p & q
    except Exception as e:
        return name, a, b, -1, type(e).__name__, time.time() - t
    if r is None: return name, a, b, 0, None, time.time() - t
    items = [r] if hasattr(r, 'volume') else list(r)
    v = sum(getattr(i, 'volume', 0) for i in items)
    ctr = None
    if v > 0.004:
        q = Compound(items).bounding_box()
        ctr = tuple(round(k, 1) for k in (*q.min, *q.max))
    return name, a, b, round(v, 3), ctr, time.time() - t


if __name__ == '__main__':
    t = time.time()
    c.build()
    ps = list(poses().items())
    if len(sys.argv) > 1:
        ps = [p for p in ps if any(k in p[0] for k in sys.argv[1:])]
    jobs = candidates(ps)
    print(f'built in {time.time() - t:.0f} s, {len(ps)} poses, {len(jobs)} pairs to intersect', flush=True)
    bad = {}
    slow = []
    # serial on purpose: the CAD kernel deadlocks after fork, and this takes seconds
    for name, a, b, v, ctr, dt in map(check, jobs):
        slow.append((dt, a, b))
        if v > 0.004 or v < 0: bad.setdefault(name, []).append((v, a, b, ctr))
    for name, _ in ps:
        h = sorted(bad.get(name, []), key=lambda x: -x[0])
        print(('OK    ' if not h else 'CLASH ') + name)
        for x in h: print('        ', *x)
    print(f'{len(c.PARTS)} parts, {len(ps)} poses, {len(jobs)} pairs, {sum(map(len, bad.values()))} clashes, {time.time() - t:.0f} s; slowest {[(round(d, 1), a, b) for d, a, b in sorted(slow, reverse=True)[:4]]}')
