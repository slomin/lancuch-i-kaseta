"""One handed controller, built from the sketch at 4.4 px/mm.

Frame: x to the right in the front view, y up, z towards the player.
y = 0 is the wheel centre, z = 0 is the front face of the main board. Units: mm.
Numbers in comments like (px 435) are pixel positions in the 1600 x 1200 sketch.
"""
import math
from build123d import *

W = 17.5                      # half width (guide lines 154 px apart)
Y0, Y1 = -69.8, 55.0          # bottom (px 895), top of the front plate (px 346)
FACE, SPLIT = 9.5, 0.4        # front face (side view px 887), parting plane
SLAB, GRIP = -5.7, -13.4      # rear face at the bottom (px 820), rear of the grip (px 786)
WALL = 1.6
ARC = (1.5, 36.0)             # centre of the big top left corner
PARTS = {}
META = {}


def add(name, solid, **meta):
    PARTS[name] = solid
    META[name] = meta
    return solid


def at(x=0, y=0, z=0):
    return Location((x, y, z))


def cyl(r, z0, z1, x=0.0, y=0.0):
    return at(x, y, z0) * extrude(Circle(r), z1 - z0)


def box(x0, x1, y0, y1, z0, z1):
    return at((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2) * Box(x1 - x0, y1 - y0, z1 - z0)


def prism(face, z0, z1):
    return at(0, 0, z0) * extrude(face, z1 - z0)


def poly(*pts):
    return make_face(Polyline(*pts, close=True))


def rounded(x0, x1, y0, y1, bl, br, tr, tl):
    f = poly((x0, y0), (x1, y0), (x1, y1), (x0, y1))
    for (x, y), r in (((x0, y0), bl), ((x1, y0), br), ((x1, y1), tr), ((x0, y1), tl)):
        v = min(f.vertices(), key=lambda v: (v.X - x) ** 2 + (v.Y - y) ** 2)
        f = fillet(v, r)
    return f


def outline(o=0.0):
    """Body outline of the front view, grown by o."""
    return rounded(-W - o, W + o, Y0 - o, Y1 + o, 12 + o, 12 + o, 6 + o, 19 + o)


def edge_fillet(solid, z, r):
    es = [e for e in solid.edges() if abs(e.bounding_box().min.Z - z) < 1e-3 and abs(e.bounding_box().max.Z - z) < 1e-3]
    return fillet(es, r)


def ring(r0, r1, z0, z1, x=0.0, y=0.0):
    return cyl(r1, z0, z1, x, y) - cyl(r0, z0 - 1, z1 + 1, x, y)


def rod(a, b, r):
    """Cylinder from a to b."""
    a, b = Vector(a), Vector(b)
    return Plane(origin=a, z_dir=(b - a)) * extrude(Circle(r), (b - a).length)


def involute_gear(m, z, thick, backlash=0.08, alpha=20.0, steps=5):
    """Full depth involute spur gear, tooth 0 centred on +x, bottom at z = 0."""
    a = math.radians(alpha)
    rp = m * z / 2
    rb, ra, rr = rp * math.cos(a), rp + m, rp - 1.25 * m
    inv = lambda r: math.tan(math.acos(min(1, rb / r))) - math.acos(min(1, rb / r))
    half = math.pi / (2 * z) - backlash / (2 * rp) + math.tan(a) - a     # half tooth angle at the base circle
    r0 = max(rb, rr)
    flank = [(r, half - inv(r)) for r in [r0 + (ra - r0) * i / steps for i in range(steps + 1)]]
    if rr < rb:
        flank = [(rr, half)] + flank
    pts = []
    for k in range(z):
        c = k * math.tau / z
        tooth = [(r, c - t) for r, t in flank] + [(r, c + t) for r, t in reversed(flank)]
        pts += [(r * math.cos(t), r * math.sin(t)) for r, t in tooth]
    return extrude(poly(*pts), thick)


# --- positions read from the sketch ----------------------------------------------------
STICK = (0.0, 34.8)           # guide line px 435
BTN = {'A': (-12.1, 21.0), 'B': (12.1, 21.0), 'C': (-10.1, -21.8), 'D': (0.0, -26.2), 'E': (10.1, -21.8)}
HOME = (0.0, -46.7)
LED = (4.5, -50.2)
WHEEL_SW = 12.6               # drawn at 14.1, moved in so the switches sit on the board
DPAD_SW = 7.0
GEAR_M, GEAR_Z, PIN_Z = 0.5, 48, 16
PIN_A = math.radians(132)     # drawn at 143 deg, moved so the pinion clears the side wall
PIN = (16 * math.cos(PIN_A), 16 * math.sin(PIN_A))
SCREWS = [(13.2, 43.0), (-13.4, -37.4), (-11.5, -59.0), (11.5, -59.0)]
H1, H2 = (12.4, 51.9), (-14.3, 27.2)          # hinge pins of the shoulder buttons
B2M, T, N = (-6.6, 39.9), (0.63, 0.777), (-0.777, 0.63)   # second board: middle, along, outward
b2 = lambda t, n: (B2M[0] + T[0] * t + N[0] * n, B2M[1] + T[1] * t + N[1] * n)
B2S = 5.6                     # switch offset along the second board
ZT12, ZT34 = -0.9, -7.1       # switch rows on the second board
TRIG = (2.4, 32.9, -10.6)     # trigger hinge: x, middle y, z


# --- bought parts, datasheet dimensions --------------------------------------------------
def tact():
    """Alps SKQG with stem: 5.2 x 5.2, body 0.8, stem 2.0 dia to 1.5, leads 6.4."""
    b = extrude(chamfer(Rectangle(5.2, 5.2).vertices(), 0.9), 0.8)
    leads = [box(-3.2, 3.2, y - .35, y + .35, 0, .2) for y in (-1.85, 1.85)]
    return b + leads, cyl(1.0, 0.8, 1.5)


def place(solids, loc):
    return [loc * s for s in solids]


def shoulder(r_in, r_out, z0, z1, part):
    """Cap of T1 (top) or T2 (left side) wrapped around the big corner."""
    cx, cy = ARC
    band = Circle(r_out) - Circle(r_in)
    band = at(cx, cy) * band
    split = math.radians(126)
    far = 60
    wedge = lambda a, b: poly((cx, cy), (cx + far * math.cos(a), cy + far * math.sin(a)),
                              (cx + far * math.cos((a + b) / 2) * 1.3, cy + far * math.sin((a + b) / 2) * 1.3),
                              (cx + far * math.cos(b), cy + far * math.sin(b)))
    g = 0.25 / r_out
    if part == 1:
        f = (band & wedge(math.radians(90), split - g)) + at((cx + 13.0) / 2, cy + (r_in + r_out) / 2) * Rectangle(13.0 - cx, r_out - r_in)
    else:
        f = (band & wedge(split + 1.15 / r_out, math.pi)) + at(cx - (r_in + r_out) / 2, (cy + 26.0) / 2) * Rectangle(r_out - r_in, cy - 26.0)
    return prism(f, z0, z1)


def corner_face(r, o=0.0, x_end=8.3):
    """Rear shoulder block (T3 + T4) at one depth. o insets the edge next to the grip."""
    cx, cy = ARC
    a, b, c = (cx, cy + r), (cx + r * math.cos(math.radians(135)), cy + r * math.sin(math.radians(135))), (cx - r, cy)
    inner = [(-9.6 - o, 30.2 - o * .2), (-7.8 - o, 35.9), (-6.7 - o * .9, 43.3 + o * .9), (3.2 - o * .2, min(45.8 + o, a[1] - 1.4)), (5.2 - o, min(49.2 + o * .4, a[1] - .7))]
    low = (cx - r, 27.6 + o)
    wires = [Line((x_end - o, a[1]), a), ThreePointArc(a, b, c), Line(c, low), Line(low, inner[0])]
    wires += [Line(p, q) for p, q in zip(inner, inner[1:])] + [Line(inner[-1], (x_end - o, a[1]))]
    return make_face(Wire(wires))


R34 = lambda z: 21.6 + (z + 3.5) / 16.5 * 9.4      # outer radius of the rear block at depth z


def rear_block(d=0.0, o=0.0, z0=-3.5, z1=-20.0):
    body = loft([at(0, 0, z0) * corner_face(R34(z0) - d, o, 8.3), at(0, 0, z1) * corner_face(R34(z1) - d, o, 8.3 + (z1 - z0) * .2)], ruled=True)
    # the back leans: z -20 at y 48 (px 757,377) to z -14.8 at y 26.8 (px 780,470)
    lean = math.degrees(math.atan(0.245))
    cut = Plane(origin=(0, 48, -20 + d), x_dir=(1, 0, 0), z_dir=(0, -math.sin(math.radians(lean)), -math.cos(math.radians(lean))))
    return body - cut * extrude(Rectangle(200, 200), 30)


def grip_body(d, z0, z1, rnd=2.0):
    """Tapered palm grip as a stack of lofted sections, inset by d, rear edge rounded."""
    a = (-16.4, 16.4, -47.0, 53.4, 7.0, 7.0, 6.0, 17.0)      # at SLAB
    b = (-12.8, 12.8, -25.0, 50.5, 5.0, 5.0, 6.0, 14.0)      # at GRIP
    def section(z, inset):
        u = (z - SLAB) / (GRIP - SLAB)
        q = [p + (r - p) * u for p, r in zip(a, b)]
        i = d + inset
        return at(0, 0, z) * rounded(q[0] + i, q[1] - i, q[2] + i, q[3] - i, *[max(1.0, r - i) for r in q[4:]])
    cuts = [(z0, 0), (z1 + rnd, 0), (z1 + rnd * .55, rnd * .12), (z1 + rnd * .2, rnd * .42), (z1, rnd)]
    return loft([section(z, i) for z, i in cuts], ruled=True)


def f_outline(o=0.0):
    """Side button F in the front view (px 421..432, 728..818), grown by o."""
    return poly((15.2 - o, -34.5 + o * .6), (21, -28.6 + o), (21, -55.6 - o), (15.2 - o, -49.3 - o * .6))


# --- shells ----------------------------------------------------------------------------------
def shells():
    outer = edge_fillet(prism(outline(), SPLIT, FACE), FACE, 4.5)
    inner = edge_fillet(prism(outline(-WALL), SPLIT - 1, FACE - WALL), FACE - WALL, 3.0)
    front = outer - inner
    # bosses for the case screws and for the stick module
    keep = edge_fillet(prism(outline(-0.4), SPLIT, FACE - 0.4), FACE - 0.4, 4.0)
    for x, y in SCREWS:
        front += cyl(2.2, SPLIT, FACE - 1, x, y) & keep
        front -= cyl(0.85, SPLIT - 1, 7.0, x, y)
    for x, y in ((7.05, 10.9), (-9.45, -6.95)):
        front += cyl(1.5, 4.8, FACE - 1, STICK[0] + x, STICK[1] + y)
        front -= cyl(0.65, 4.0, 7.6, STICK[0] + x, STICK[1] + y)
    # openings
    front -= cyl(8.8, 0, 20, *STICK)
    front -= at(STICK[0], STICK[1], FACE - .8) * Cone(8.8, 9.9, 1.1, align=(Align.CENTER, Align.CENTER, Align.MIN))
    front -= cyl(16.9, 4.6, 20)
    for x, y in BTN.values():
        front -= cyl(3.5, 0, 20, x, y)
    front -= cyl(2.85, 0, 20, *HOME)
    front -= cyl(4.07, FACE - .5, 20, *HOME)
    front -= cyl(0.85, 0, 20, *LED)
    skin = outer - edge_fillet(prism(outline(-.6), SPLIT, FACE - .6), FACE - .6, 3.9)
    front -= skin & at(-14.4, 40.7, 4) * extrude(SlotOverall(3.2, 1.8, rotation=90), 9)
    # thumb scoops that bare the rim of the wheel on both sides
    for s in (1, -1):
        t = math.radians(30)
        axis = Vector(s * math.cos(t), 0, -math.sin(t))
        low = Vector(s * W, 0, 5.7)
        up = Vector(s * math.sin(t), 0, math.cos(t))
        c = low + up * 34
        front -= rod(c - axis * 30, c + axis * 12, 34) - cyl(16.8, -5, 30)

    slab = edge_fillet(prism(outline(), SLAB, SPLIT), SLAB, 3.5)
    slab_in = edge_fillet(prism(outline(-WALL), SLAB + WALL, SPLIT + 1), SLAB + WALL, 2.0)
    # the grip had to grow 2.5 mm per side at the back for a 26 mm wide battery
    grip = grip_body(0.0, SLAB + 1, GRIP)
    grip_in = grip_body(1.55, SLAB + 2, GRIP + WALL)
    rear = (slab + grip) - slab_in - grip_in
    # room for the rear shoulder buttons
    rear -= rear_block(-0.35, -0.95, z0=-3.2)
    # screw towers and counterbores
    solid_rear = slab + grip
    for x, y in SCREWS:
        rear += cyl(2.2, -9, SPLIT, x, y) & solid_rear
        rear -= cyl(1.15, -20, 2, x, y)
        rear -= cyl(2.05, -20, -2.2, x, y)
        rear += ring(2.05, 2.9, -9, -2.2, x, y) & solid_rear
    # ledges and pins that carry the main board
    for s in (1, -1):
        for y0, y1 in ((-18, -11), (6, 14)):
            rear += box(*sorted((s * 14.2, s * 16.2)), y0, y1, SLAB + .8, -1.6) & solid_rear
        rear += box(*sorted((s * 14.2, s * 16.2)), -9.0, -6.4, SLAB + .8, -1.6) & solid_rear
        rear += cyl(1.3, -2, 1.2, s * 14.6, -7.7)
    for x, y in ((-6.0, -58), (6.0, -58)):
        rear += box(x - 1.2, x + 1.2, y - 2.5, y + 2.5, SLAB + .5, -1.0)
    rear += box(-5, 5, -42.8, -41.2, -12, -1.0) & solid_rear
    # holder of the second board
    hold = poly(b2(-11.2, -.55), b2(18.8, -.55), b2(18.8, -1.75), b2(-11.2, -1.75))
    short = prism(poly(b2(-11.2, -.55), b2(11.0, -.55), b2(11.0, -1.75), b2(-11.2, -1.75)), -9.6, -3.0)
    hold = (prism(hold, -3.3, 0.2) & prism(outline(-.8), -3.4, .3)) + (short & rear_block(3.0, .6, z0=-3.0, z1=-12.0))
    foot = prism(poly(b2(-12.6, -1.75), b2(-10.7, -1.75), b2(-10.7, 4.5), b2(-12.6, 4.5)), -3.1, 0.2) & prism(outline(-.8), -4, 1)
    rear += hold + foot
    # locking lip
    lip = prism(outline(-.85) - outline(-WALL), SPLIT, SPLIT + .9)
    groove = prism(outline(-.75) - outline(-WALL - .02), SPLIT - .1, SPLIT + 1.05)
    front -= groove
    rear += lip
    # USB-C opening
    port = at(0, Y0 - 1, 1.66) * (Plane.XZ * extrude(RectangleRounded(9.35, 3.7, 1.8), -4))
    front -= port
    rear -= port
    # slot of the side button F (px 728 to 815)
    slot = prism(f_outline(.25), -30, 30)
    front -= slot
    rear -= slot
    # windows for hinge arms and plungers of the shoulder buttons
    u, l = b2(B2S, 1.0), b2(-B2S, 1.0)
    win = [box(10.6, 14.2, 51.5, 60, -2.7, 3.9), box(-25, -14.6, 25.6, 29.2, -2.7, 3.9),
           prism(poly(b2(B2S - 3.4, 2), b2(B2S + 9.0, 2), b2(B2S + 9.0, 16), b2(B2S - 1.6, 16)), -2.6, .9),
           prism(poly(b2(-B2S - 2.4, 2), b2(-B2S + 2.8, 2), b2(-B2S + 2.8, 16), b2(-B2S - 2.4, 16)), -2.6, .9)]
    for w in win:
        front -= w
        rear -= w
    # lugs for the two hinge pins, above and below the arms
    for (x, y), zf in ((H1, 5.0), (H2, 5.0)):
        front += (cyl(1.7, 4.1, FACE - 1.2, x, y) & keep) - cyl(.77, 0, 6.5, x, y)
    rear += (box(H1[0] - 1.6, W, H1[1] - 1.6, Y1, -4.0, -2.8) & slab) - cyl(.77, -9, 0, *H1)
    rear += (box(-W, H2[0] + 1.6, H2[1] - 1.6, H2[1] + 1.7, -4.4, -2.8) & slab) - cyl(.77, -9, 0, *H2)
    rear -= box(4.0, 14.2, 49.6, 54.9, -7.8, -4.05) + box(-18.2, -12.7, 25.6, 30.8, -7.8, -4.45)
    for h in (H1, H2):
        rear -= cyl(.77, -9, 0, *h)
    # trigger pocket and hinge cheeks
    tx, ty, tz = TRIG
    pocket = box(0.6, 20, ty - 4.75, ty + 4.75, -30, -6.6)
    rear -= pocket
    for y in (ty - 6.2, ty + 4.75):
        rear += (box(0.4, 5.2, y, y + 1.45, -12.8, -7.4) & grip) - at(tx, y - 1, tz) * (Plane.XZ * extrude(Circle(.77), -4))
    skin = grip_body(0.0, SLAB + 1, GRIP) - grip_body(.6, SLAB + 2, GRIP + .6)
    rear -= skin & at(9.6, 48.0, 0) * extrude(SlotOverall(3.2, 1.8, rotation=90), -30)
    return front, rear


def build():
    front, rear = shells()
    add('front_shell', front, group='shell')
    add('rear_shell', rear, group='shell')

    # --- stick, calipered Joy-Con module --------------------------------------------------------
    sx, sy = STICK
    mod = box(sx - 7.75, sx + 9.25, sy - 9.2, sy + 9.2, 2.5, 7.5)
    for (x, y), d in (((7.05, 10.9), (0, -1)), ((-9.45, -6.95), (1, 0))):
        lug = cyl(1.9, 3.5, 4.75, sx + x, sy + y) + box(*sorted((sx + x - 1.9 * abs(d[1]), sx + x + (1.9 if d[1] else 2.2))), *sorted((sy + y - (2.2 if d[1] else 1.9), sy + y + (0 if d[1] else 1.9))), 3.5, 4.75)
        mod += lug - cyl(.8, 0, 9, sx + x, sy + y)
    mod -= box(-20, 20, 40, 60, 2, 9) & box(-20, 20, sy + 9.2 + 3.7, 70, 2, 9)
    mod += at(sx, sy, 7.5) * Cone(6.4, 5.2, .9, align=(Align.CENTER, Align.CENTER, Align.MIN)) - cyl(4.4, 7.6, 12, sx, sy)
    mod -= cyl(4.3, 4.9, 7.7, sx, sy)
    add('stick_module', mod, group='control')
    prof = Plane.XZ * make_face(Polyline((0, 6.2), (2.1, 6.2), (2.7, 9.2), (2.7, 13.6), (6.6, 14.5), (7.5, 15.2), (7.5, 16.6), (6.9, 17.5), (6.0, 17.5), (4.6, 16.9), (0, 16.6), close=True))
    cap = revolve(prof, Axis.Z)
    knurl = [cyl(.22, 15.3, 16.5, 7.55 * math.cos(a), 7.55 * math.sin(a)) for a in [k * math.tau / 36 for k in range(36)]]
    add('stick_cap', at(sx, sy) * (cap - knurl), group='rubber', pivot=(sx, sy, 4.6))
    scr = lambda d, L, hd, hh: cyl(d / 2, 0, L) + (cyl(hd / 2, -hh, 0) - at(0, 0, -hh) * extrude(RegularPolygon(d * .42, 6), hh * .6))
    add('stick_screws', Compound([at(sx + x, sy + y, 3.5) * scr(1.4, 3.6, 2.6, .8) for x, y in ((7.05, 10.9), (-9.45, -6.95))]), group='metal')

    # --- main board ---------------------------------------------------------------------------------
    pcb = poly((-11, -39.1), (11, -39.1), (11, -28.5), (15.5, -28.5), (15.5, 27), (13.9, 28.6), (13.9, 38.2), (.9, 38.2), (-15.5, 23.5), (-15.5, -28.5), (-11, -28.5))
    main = prism(pcb, -1.6, 0)
    for s in (1, -1):
        main -= cyl(1.45, -3, 1, s * 14.6, -7.7) + box(*sorted((s * 14.6, s * 17)), -9.15, -6.25, -3, 1)
    legs = [math.radians(a) for a in (45, 225, 315)]
    for a in legs:
        main -= at(13.7 * math.cos(a), 13.7 * math.sin(a), -3) * Rot(0, 0, math.degrees(a)) * extrude(Rectangle(2.4, 3.6), 5)
    main -= cyl(1.25, -3, 1, PIN[0], PIN[1])
    add('main_board', main, group='board')
    sw, stem = [], []
    def put(name, loc):
        b, s = tact()
        add('sw_' + name, loc * b, group='switch', stem=False)
        add('stem_' + name, loc * s, group='stem')
    for n, a in (('wheel_e', 0), ('wheel_n', 90), ('wheel_w', 180), ('wheel_s', 270)):
        r = math.radians(a)
        put(n, at(WHEEL_SW * math.cos(r), WHEEL_SW * math.sin(r)) * Rot(0, 0, a + 90))
        put(n.replace('wheel', 'dpad'), at(DPAD_SW * math.cos(r), DPAD_SW * math.sin(r)) * Rot(0, 0, a + 90) * Scale45())
    for k, (x, y) in BTN.items():
        put('btn_' + k.lower(), at(x, y) * Rot(0, 0, 90 if k in 'AB' else 0))
    add('mcu', at(3, 27.5, -1.6) * extrude(Rectangle(7, 7), -.85), group='chip')
    add('hall', box(9.8, 11.1, 31.4, 34.4, -2.72, -1.6), group='chip')
    f_sw = box(8.1, 11.0, -36.75, -33.25, 0, 1.35)
    add('sw_f', f_sw, group='switch')
    add('stem_f', box(11.0, 11.65, -35.85, -34.15, .3, 1.05), group='stem', dir=(-1, 0, 0))

    # --- encoder EC05E1220401 and pinion ---------------------------------------------------------------
    px, py = PIN
    enc = box(px - 2.85, px + 2.85, py - 2.5, py + 3.5, .1, 2.8)
    enc = fillet([e for e in enc.edges().filter_by(Axis.Z) if e.center().Y < py], 1.6)
    enc += box(px - 3.8, px + 3.8, py - .8, py + .8, 0, .9)
    enc += [box(px + d - .4, px + d + .4, py + 3.3, py + 4.4, 0, .25) for d in (-2, 0, 2)]
    enc -= cyl(1.1, -1, 5, px, py)
    add('encoder', enc, group='encoder')
    mesh = math.degrees(PIN_A)
    gear = involute_gear(GEAR_M, PIN_Z, 1.9)
    half = 360 / PIN_Z / 2
    # a tooth of the pinion has to face a gap of the wheel along the line of centres
    pin = at(px, py, 3.0) * Rot(0, 0, 180 + mesh + half) * gear + at(px, py, -1.2) * extrude(RegularPolygon(.85, 6, major_radius=False), 4.4)
    add('pinion', pin, group='encoder', pivot=(px, py, 0))

    # --- wheel ---------------------------------------------------------------------------------------------
    drum = at(0, 0, 3.2) * Rot(0, 0, mesh) * involute_gear(GEAR_M, GEAR_Z, 2.3)
    prof = Plane.XZ * make_face(Polyline((11.1, 5.25), (15.9, 5.25), (16.6, 5.8), (16.6, 9.0), (15.8, 9.8), (14.2, 9.55), (12.6, 9.8), (11.8, 9.3), (11.8, 6.6), (11.1, 6.6), close=True))
    wheel = revolve(prof, Axis.Z) + drum
    wheel -= cyl(10.4, 0, 5.3)
    wheel -= cyl(11.1, 5.3, 6.6)
    nicks = [Rot(0, 0, k * 5) * cyl(.3, 5.9, 8.9, 16.75, 0) for k in range(72)]
    marks = [Rot(0, 0, k * 10) * box(12.9, 15.3, -.17, .17, 9.35, 10) for k in range(36)]
    wheel = wheel - nicks - marks
    add('wheel', wheel, group='control', pivot=(0, 0, 2.0))
    base = ring(9.7, 15.5, 1.55, 2.55)
    sleeve = ring(9.7, 10.3, 2.5, 5.7) + ring(9.05, 10.3, 5.6, 6.15)
    lips = ring(10.2, 10.9, 5.38, 6.15) & sum_of([Rot(0, 0, a) * box(0, 12, -3, 3, 5, 7) for a in (0, 90, 180, 270)])
    car = base + sleeve + lips
    for a in (25, 65, 115, 155, 205, 245, 295, 335):
        car -= Rot(0, 0, a) * box(8.5, 12, -.35, .35, 3.4, 8)
    car -= box(px - 4.2, px + 4.2, py - 3.0, py + 5, 0, 2.7) - cyl(10.35, 0, 3)
    car -= cyl(4.9, 2.0, 5.2, px, py) - cyl(10.35, 0, 7)
    for a in legs:
        leg = box(13.2, 14.2, -1.5, 1.5, -2.55, 1.7) + box(13.9, 14.75, -1.5, 1.5, -2.55, -1.95)
        car += Rot(0, 0, math.degrees(a)) * leg
    for x, y in BTN.values():
        pass
    add('carrier', car, group='plastic', pivot=(0, 0, 2.0))

    # --- d-pad: cap, hub and silicone liner ---------------------------------------------------------------------
    disc = cyl(11.4, 9.0, 10.0) + cyl(8.7, 5.4, 9.1) - cyl(7.6, 5.0, 8.2)
    petal = poly((-3.6, 10.9), (-4.0, 6.4), (0, 2.0), (4.0, 6.4), (3.6, 10.9))
    petal = make_face(petal.wire()) & Circle(10.9)
    top = loft([at(0, 0, 9.9) * petal, at(0, 0, 13.6) * (at(0, .3) * scale(petal, .86))], ruled=True)
    pad = disc + [Rot(0, 0, a) * top for a in (0, 90, 180, 270)]
    pad = pad - [Rot(0, 0, a) * box(6.4, 8.3, -.45, .45, 5, 7.0) for a in (45, 135, 225, 315)]
    add('dpad', pad, group='control', pivot=(0, 0, 4.4))
    hub = cyl(9.4, 4.5, 5.2) + cyl(7.45, 5.1, 6.0) + cyl(1.1, 3.0, 4.6)
    hub += at(0, 0, 3.0) * Sphere(1.1)
    hub += [Rot(0, 0, a) * box(6.55, 8.2, -.35, .35, 5.1, 6.6) & cyl(8.6, 0, 9) for a in (45, 135, 225, 315)]
    hub -= [Rot(0, 0, a) * cyl(1.6, 5.2, 7, 4.4, 0) for a in (0, 90, 180, 270)]
    add('dpad_hub', hub, group='plastic', pivot=(0, 0, 4.4))
    add('pivot_post', cyl(1.6, 0, 1.0) + cyl(1.0, 1.0, 1.7), group='plastic')
    liner = cyl(9.55, 3.7, 4.4) - cyl(1.5, 3, 5)
    for a in (0, 90, 180, 270):
        x, y = DPAD_SW * math.cos(math.radians(a)), DPAD_SW * math.sin(math.radians(a))
        liner += at(x, y, 1.55) * Cone(1.1, 1.7, 2.3, align=(Align.CENTER, Align.CENTER, Align.MIN))
    add('liner', liner, group='silicone')

    # --- face buttons -----------------------------------------------------------------------------------------------
    for k, (x, y) in BTN.items():
        b = fillet(cyl(3.3, 6.6, 11.9, x, y).edges().sort_by(Axis.Z)[-1], .8)
        fl = cyl(4.2, 6.6, 7.6, x, y) & box(-13.7, 13.7, -60, 60, 0, 20)
        b += fl + cyl(1.5, 1.55, 6.7, x, y)
        glyph = at(x, y, 11.6) * extrude(Text(k, 3.6, font='Arial', font_style=FontStyle.BOLD), 1)
        add('btn_' + k.lower(), b - glyph, group='control')
    b = cyl(2.65, 1.55, 9.35, *HOME) + cyl(3.7, 6.6, 7.6, *HOME)
    b -= at(HOME[0], HOME[1], 9.35) * Sphere(1.0)
    add('btn_home', b, group='control')
    add('light_pipe', cyl(.75, 1.0, 9.5, *LED), group='clear')

    # --- lower board: accelerometer, home switch, USB-C (GCT USB4105) -------------------------------------------------
    add('lower_board', box(-6.5, 6.5, -68.0, -40.9, -1.0, 0), group='board')
    b, s = tact()
    add('sw_home', at(*HOME) * b, group='switch')
    add('stem_home', at(*HOME) * s, group='stem')
    add('led', box(LED[0] - .5, LED[0] + .5, LED[1] - .8, LED[1] + .8, 0, .7), group='clear')
    add('accelerometer', box(-1.5, 1.5, -48.8, -45.8, -2.0, -1.0), group='sensor')
    usb = at(0, -62.25, 1.66) * (Plane.XZ * (extrude(RectangleRounded(8.94, 3.31, 1.6), 7.35) - extrude(RectangleRounded(8.34, 2.56, 1.2), 7.35)))
    usb += at(0, -62.25, 1.66) * (Plane.XZ * (extrude(RectangleRounded(8.6, 3.0, 1.4), 1.2) + extrude(RectangleRounded(6.7, .7, .3), 6.4)))
    add('usb_c', usb, group='metal')

    # --- battery LPHD5026053: 26 x 53 x 5.0 ----------------------------------------------------------------------------
    bat = fillet(box(-13, 13, -33.7, 19.3, -8.4, -3.4).edges().filter_by(Axis.Y), 1.4)
    add('battery', bat + box(-9, 9, 19.3, 21.3, -5.0, -3.8), group='battery')
    add('foam', box(-10, 10, -23, 18, -11.75, -8.45), group='foam')

    # --- side button F ---------------------------------------------------------------------------------------------------
    # wraps around the edge: the sketch shows it from the front and from the back
    hug = edge_fillet(edge_fillet(prism(outline(.5), SLAB - .4, FACE + .4), FACE + .4, 4.9), SLAB - .4, 3.9)
    f = hug & prism(f_outline(), -5.4, 9.2)
    f += box(14.4, 15.8, -48.6, -35.2, -1.2, 3.2)
    f += box(13.9, 15.0, -51.1, -32.1, -1.2, 3.2) + box(11.7, 14.0, -35.9, -34.1, .2, 1.2)
    f += cyl(1.0, -1.2, 3.2, 13.6, -50.1) + box(13.0, 15, -51.1, -49.1, -1.2, 3.2)
    add('btn_f', f, group='control', pivot=(13.6, -50.1, 0), axis=(0, 0, 1))

    # --- second board and shoulder buttons ---------------------------------------------------------------------------------
    add('second_board', prism(poly(b2(-10.5, -.5), b2(10.5, -.5), b2(10.5, .5), b2(-10.5, .5)), -9.9, 2.2), group='board')
    face_n = lambda t, z: Plane(origin=(*b2(t, .5), z), x_dir=(0, 0, 1), z_dir=(N[0], N[1], 0)).location
    for n, t, z in (('t1', B2S, ZT12), ('t2', -B2S, ZT12), ('t3', B2S, ZT34), ('t4', -B2S, ZT34)):
        b, s = tact()
        add('sw_' + n, face_n(t, z) * Rot(0, 0, 90) * b, group='switch')
        add('stem_' + n, face_n(t, z) * s, group='stem', dir=(-N[0], -N[1], 0))
    cx, cy = ARC
    def plunger(t, z, tip):
        """Rounded rod whose tip rests 0.05 above the switch stem."""
        c = b2(t, 2.0 + .05 + 1.1)
        return rod((*c, z), (*tip, z), 1.1) + at(*c, z) * Sphere(1.1)
    arm = lambda pts, h, z0, z1: (prism(poly(*pts), z0, z1) + cyl(1.25, z0, z1, *h)) - cyl(.8, -30, 30, *h)
    t1 = shoulder(20.2, 22.5, -3.2, 4.4, 1) + plunger(B2S, ZT12, (-8.6, 54.9)) + arm([(11.2, 51.9), (13.6, 51.9), (12.9, 57.5), (11.2, 57.5)], H1, -2.5, 3.7)
    t2 = shoulder(20.2, 22.5, -3.2, 4.4, 2) + plunger(-B2S, ZT12, b2(-B2S, 11.6)) + arm([(-14.3, 26.0), (-14.3, 28.4), (-20, 28.4), (-20, 26.1)], H2, -2.5, 3.7)
    round_ = lambda s: fillet([e for e in s.edges() if e.length > 6 and abs(e.center().Z) > 2.9 and (e.center().X - cx) ** 2 + (e.center().Y - cy) ** 2 > 21.3 ** 2 or (e.length > 6 and abs(abs(e.center().Z - .6) - 3.8) < .01 and (e.center().Y > 58 or e.center().X < -20.9))], .9)
    add('t1', safe(round_, t1), group='control', pivot=(*H1, 0), axis=(0, 0, 1))
    add('t2', safe(round_, t2), group='control', pivot=(*H2, 0), axis=(0, 0, 1))

    block = rear_block()
    hollow = rear_block(1.5, 1.4, z0=-3.4, z1=-14.6)
    caps = block - hollow - rear_block(1.5, -.6, z0=-3.4, z1=-11.2)
    # dividing cut between T3 and T4 (back view px 1290,370 to 1262,398)
    d0, d1 = Vector(-14.5, 51.7), Vector(-3.5, 40.9)
    u = (d1 - d0).normalized()
    v = Vector(-u.Y, u.X)
    big = lambda s, g: prism(poly(*[(p.X, p.Y) for p in (d0 - u * 60 + v * g * s, d1 + u * 60 + v * g * s, d1 + u * 60 + v * 90 * s, d0 - u * 60 + v * 90 * s)]), -40, 10)
    t3 = (caps & big(1, .15)) + (plunger(B2S, ZT34, (-7.6, 52.6)) & block)
    t4 = (caps & big(-1, 1.15)) + (plunger(-B2S, ZT34, b2(-B2S, 10.4)) & block)
    t3 += arm([(5.6, 50.4), (12.4, 50.7), (12.4, 53.1), (5.6, 54.4)], H1, -7.4, -4.3)
    t4 += arm([(-14.3, 26.05), (-13.2, 28.4), (-14.2, 30.2), (-17.4, 30.2), (-17.4, 28.2)], H2, -7.4, -4.7)
    add('t3', t3, group='control', pivot=(*H1, 0), axis=(0, 0, 1))
    add('t4', t4, group='control', pivot=(*H2, 0), axis=(0, 0, 1))
    add('pin_t13', cyl(.75, -7.6, 6.3, *H1), group='metal')
    add('pin_t24', cyl(.75, -7.6, 6.3, *H2), group='metal')

    # --- analog trigger ---------------------------------------------------------------------------------------------------------
    tx, ty, tz = TRIG
    side = Plane.XZ * make_face(Wire([*Polyline((1.0, -9.4), (1.0, -12.4), (4.6, -13.6)).edges(), ThreePointArc((4.6, -13.6), (10.0, -13.7), (15.6, -15.4)),
                                      *Polyline((15.6, -15.4), (16.6, -14.4), (16.2, -11.3), (12.6, -10.4), (4.2, -9.0), (1.0, -9.4)).edges()]))
    trig = at(0, ty + 4.4) * extrude(side, 8.8)
    sweep_ = lambda rad, a: (tx + rad * math.cos(math.radians(a)), tz + rad * math.sin(math.radians(a)))
    skirt = Plane.XZ * make_face(Wire([ThreePointArc(sweep_(11.3, -2), sweep_(11.3, 9), sweep_(11.3, 20)), Line(sweep_(11.3, 20), sweep_(12.1, 20)),
                                       ThreePointArc(sweep_(12.1, 20), sweep_(12.1, 9), sweep_(12.1, -2)), Line(sweep_(12.1, -2), sweep_(11.3, -2))]))
    trig += at(0, ty + 4.4) * extrude(skirt, 8.8)
    trig = trig - at(tx, ty + 6, tz) * (Plane.XZ * extrude(Circle(.8), 12))
    trig -= box(1.0, 4.6, ty - 1.4, ty + 1.4, -12.0, -8)
    trig -= cyl(1.55, -11.6, -9, 10.45, ty)
    add('trigger', trig, group='control', pivot=TRIG, axis=(0, 1, 0))
    add('magnet', cyl(1.5, -11.5, -9.95, 10.45, ty), group='metal', pivot=TRIG, axis=(0, 1, 0))
    add('pin_trigger', at(tx, ty + 6.0, tz) * (Plane.XZ * extrude(Circle(.75), 12.0)), group='metal')
    helix = Helix(.55, 2.2, 1.15)
    coil = sweep(Plane(origin=helix @ 0, z_dir=helix % 0) * Circle(.2), path=helix)
    add('trigger_spring', at(tx, ty + 1.1, tz) * Rot(90, 0, 0) * coil, group='metal')

    # --- case screws M2 x 8 ------------------------------------------------------------------------------------------------------
    add('case_screws', Compound([at(x, y, -2.25) * scr(1.9, 8.0, 3.8, 1.5) for x, y in SCREWS]), group='metal')
    return PARTS


def sum_of(items):
    out = items[0]
    for i in items[1:]:
        out += i
    return out


def Scale45():
    return Rot(0, 0, 0)


def safe(fn, s):
    try:
        return fn(s)
    except Exception as e:
        print('  fillet skipped:', type(e).__name__)
        return s


if __name__ == '__main__':
    import time
    t = time.time()
    build()
    print(len(PARTS), 'parts in', round(time.time() - t, 1), 's')
    for n, s in PARTS.items():
        b = s.bounding_box()
        k = len(s.solids())
        flag = '' if s.is_valid and (k == 1 or n.endswith('screws') or n.startswith('sw_')) else f'   <-- valid {s.is_valid}, {k} solids'
        print(f'{n:15s} {s.volume:9.1f} mm3  x {b.min.X:6.1f} {b.max.X:6.1f}  y {b.min.Y:6.1f} {b.max.Y:6.1f}  z {b.min.Z:6.1f} {b.max.Z:6.1f}{flag}')
