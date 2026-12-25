"""Writes ../src/model.json + model.bin for the web page, and STEP / STL files into out/."""
import json, math, pathlib, sys, time
import numpy as np
from build123d import *
import controller as c

HERE = pathlib.Path(__file__).parent
SRC = HERE.parent / 'src'
OUT = HERE / 'out'
S = 400                       # quantisation: 1/400 mm
COARSE = {'switch', 'stem', 'chip', 'metal', 'foam', 'clear', 'sensor'}


def mesh(shape, tol, ang):
    v, t = shape.tessellate(tol, ang)
    v = np.array([(p.X, p.Y, p.Z) for p in v]); t = np.array(t)
    e1, e2 = v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]
    fn = np.cross(e1, e2)
    n = np.zeros_like(v)
    for k in range(3):
        np.add.at(n, t[:, k], fn)
    n /= np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]
    keep = np.linalg.norm(fn, axis=1) > 1e-9
    return v, n, t[keep]


def ink(shape, limit=24):
    """Sharp edges only, as line segments: these become the ink lines."""
    owner = {}
    for f in shape.faces():
        for e in f.edges():
            m = e @ .5
            owner.setdefault((round(m.X, 3), round(m.Y, 3), round(m.Z, 3), round(e.length, 3)), []).append((e, f))
    seg = []
    for (x, y, z, l), fs in owner.items():
        if len(fs) < 2 or l < .12:
            continue
        p = fs[0][0] @ .5
        try:
            a, b = fs[0][1].normal_at(p), fs[1][1].normal_at(p)
        except Exception:
            continue
        if a.get_angle(b) < limit:
            continue
        e = fs[0][0]
        n = 1 if e.geom_type == GeomType.LINE else max(2, min(48, math.ceil(l / .55)))
        pts = [e @ (i / n) for i in range(n + 1)]
        for q, r in zip(pts, pts[1:]):
            seg.append(((q.X, q.Y, q.Z), (r.X, r.Y, r.Z)))
    return np.array(seg).reshape(-1, 3)


if __name__ == '__main__':
    t0 = time.time()
    c.build()
    blob = bytearray(); parts = []
    def put(a):
        while len(blob) % 4: blob.append(0)
        o = len(blob); blob.extend(a.tobytes()); return o
    tris = 0
    for name, s in c.PARTS.items():
        m = c.META[name]
        coarse = m['group'] in COARSE
        v, n, t = mesh(s, .05 if coarse else .02, .5 if coarse else .22)
        e = ink(s)
        vol = s.volume; ctr = s.center(CenterOf.BOUNDING_BOX); bb = s.bounding_box()
        q = np.round(v * S).astype('<i2'); nn = np.round(n * 127).astype('i1')
        p = dict(name=name, group=m['group'], n=len(v), tri=len(t), seg=len(e),
                 pos=put(q), nor=put(np.c_[nn, np.zeros(len(nn), 'i1')]), idx=put(t.astype('<u2' if len(v) < 65536 else '<u4')), edge=put(np.round(e * S).astype('<i2')),
                 center=[round(k, 3) for k in ctr], size=[round(k, 2) for k in bb.size], volume=round(vol, 1))
        for k in ('pivot', 'axis', 'dir'):
            if k in m: p[k] = [round(x, 4) for x in m[k]]
        parts.append(p); tris += len(t)
    pin = [round(x, 4) for x in c.PIN]
    SRC.mkdir(exist_ok=True)
    (SRC / 'model.bin').write_bytes(blob)
    (SRC / 'model.json').write_text(json.dumps(dict(scale=S, pin=pin, stick=c.STICK, buttons=c.BTN, wheelSwitch=c.WHEEL_SW, dpadSwitch=c.DPAD_SW, inward=[-c.N[0], -c.N[1]], parts=parts)) + '\n')
    print(f'{len(parts)} parts, {tris} triangles, {sum(p["seg"] for p in parts) // 2} ink segments, {len(blob) / 1e6:.2f} MB, {time.time() - t0:.0f} s')
    big = sorted(parts, key=lambda p: -p['tri'])[:5]
    print('largest:', [(p['name'], p['tri']) for p in big])
    if '--files' in sys.argv:
        OUT.mkdir(exist_ok=True)
        kids = []
        for name, s in c.PARTS.items():
            k = Compound(s.solids()); k.label = name; kids.append(k)
        export_step(Compound(label='controller', children=kids), str(OUT / 'controller.step'))
        printed = [n for n in c.PARTS if c.META[n]['group'] in ('shell', 'control', 'plastic', 'rubber', 'silicone', 'encoder') and n not in ('stick_module', 'stick_cap', 'encoder')]
        for n in printed:
            export_stl(c.PARTS[n], str(OUT / f'{n}.stl'), tolerance=.02, angular_tolerance=.2)
        print('STEP', round((OUT / 'controller.step').stat().st_size / 1e6, 1), 'MB,', len(printed), 'STL files,', round(time.time() - t0), 's')
