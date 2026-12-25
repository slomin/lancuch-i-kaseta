"""Models the parts that never change shape and exports src/assets/parts.glb.

Run:  /Applications/Blender.app/Contents/MacOS/Blender -b -P blender/build_parts.py
Everything is drawn in the XY plane (x forward, y up, z towards the viewer), in mm.
Teeth, pins and bushings are not here: the web app builds them from the wear model.
"""
import math
import os
import bpy

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'assets', 'parts.glb')
P = 12.7
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def arc(cx, cy, r, a0, a1, n):
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)),
             cy + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def circle(cx, cy, r, n=28):
    return arc(cx, cy, r, 0, 360 - 360 / n, n - 1)


def smooth_poly(pts, r, n=5):
    """Round the corners of a polygon with radius r (quadratic blend)."""
    out = []
    m = len(pts)
    for i in range(m):
        p0, p1, p2 = pts[i - 1], pts[i], pts[(i + 1) % m]
        def toward(a, b):
            d = math.dist(a, b); t = min(r, d * 0.48) / d
            return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
        a, b = toward(p1, p0), toward(p1, p2)
        for k in range(n + 1):
            t = k / n
            out.append(((1 - t) ** 2 * a[0] + 2 * t * (1 - t) * p1[0] + t * t * b[0],
                        (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * p1[1] + t * t * b[1]))
    return out


def solid(name, outline, holes=(), t=1.0, z=0.0, bevel=0.12, res=1, join=None):
    """Extruded flat part with rounded edges, centred at height z."""
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
    cu.extrude = max(t / 2 - bevel, 0.001); cu.bevel_depth = bevel; cu.bevel_resolution = res
    cu.offset = -bevel
    for ring in (outline, *holes):
        sp = cu.splines.new('POLY'); sp.points.add(len(ring) - 1); sp.use_cyclic_u = True
        for pt, (x, y) in zip(sp.points, ring):
            pt.co = (x, y, 0, 1)
    ob = bpy.data.objects.new(name, cu); scene.collection.objects.link(ob)
    ob.location.z = z
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    me.transform(ob.matrix_world)
    bpy.data.objects.remove(ob)
    return me


def finish(name, meshes, angle=40):
    obs = []
    for m in meshes:
        o = bpy.data.objects.new(name, m); scene.collection.objects.link(o); obs.append(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name; o.data.name = name
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=0.001); bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
    o.data.materials.clear()
    print(f'{name}: {sum(len(p.vertices) - 2 for p in o.data.polygons)} triangles')
    return o


# --- chain plates, 1/2 x 3/32 in, 8 speed. Origin = middle of the link --------------
def plate(h_end, waist):
    r = h_end / 2; c = P / 2; w = waist / 2
    right = arc(c, 0, r, -118, 118, 12)
    left = arc(-c, 0, r, 62, 298, 12)
    top = [(1.6, w + 0.12), (0, w), (-1.6, w + 0.12)]
    return right + top + left + [(-x, -y) for x, y in top]


pin_hole = lambda r: [circle(-P / 2, 0, r, 16), circle(P / 2, 0, r, 16)]
finish('plate_outer', [solid('a', plate(8.3, 5.9), pin_hole(1.78), t=1.0, bevel=0.16)])
finish('plate_inner', [solid('a', plate(8.5, 6.5), pin_hole(2.3), t=1.0, bevel=0.2)])

# --- crank and spider, origin = bottom bracket axis --------------------------------
L = 170
crank = smooth_poly([(-15, -14), (0, -18), (18, -13), (60, -9.5), (L - 8, -11), (L + 13, -8), (L + 13, 8),
                     (L - 8, 11), (60, 9.5), (18, 13), (0, 18), (-15, 14)], 9)
finish('crank', [solid('a', crank, [circle(0, 0, 7), circle(L, 0, 4.4)], t=13, z=19, bevel=2.6, res=3),
                 solid('b', circle(0, 0, 9.5), t=3, z=25.6, bevel=0.8),
                 solid('c', circle(L, 0, 6.6), [circle(L, 0, 3)], t=2, z=26, bevel=0.5)])
arms = []
for k in range(4):
    a = 90 * k + 45
    arms += [(17 * math.cos(math.radians(a - 45)), 17 * math.sin(math.radians(a - 45))),
             (54 * math.cos(math.radians(a - 8)), 54 * math.sin(math.radians(a - 8))),
             (60 * math.cos(math.radians(a)), 60 * math.sin(math.radians(a))),
             (54 * math.cos(math.radians(a + 8)), 54 * math.sin(math.radians(a + 8)))]
bolts = [(52 * math.cos(math.radians(90 * k + 45)), 52 * math.sin(math.radians(90 * k + 45))) for k in range(4)]
finish('spider', [solid('a', smooth_poly(arms, 7), t=5, z=5.2, bevel=1.1, res=2)]
       + [solid('b', circle(x, y, 5.2, 6 * 4), [circle(x, y, 2.4, 6)], t=2.4, z=8.6, bevel=0.5) for x, y in bolts])

# --- rear derailleur after a plain long cage 7/8 speed (Altus class) ----------------
# cage: origin = guide pulley axis, tension pulley at (78, 0)
C = 78
cage_o = smooth_poly([(-13, -9), (0, -14), (18, -11), (C - 14, -9), (C, -13), (C + 12, -8), (C + 12, 8),
                      (C, 13), (C - 14, 9), (18, 11), (0, 14), (-13, 9)], 10)
slot = smooth_poly([(20, -5), (C - 20, -4), (C - 20, 4), (20, 5)], 4)
finish('cage_outer', [solid('a', cage_o, [slot, circle(0, 0, 2.6), circle(C, 0, 2.6)], t=1.8, z=6.2, bevel=0.45, res=2)]
       + [solid('b', circle(x, 0, 4.4), [circle(x, 0, 1.9, 6)], t=1.6, z=7.7, bevel=0.45) for x in (0, C)])
cage_i = smooth_poly([(-9, -7), (4, -9), (26, -12), (C - 20, -12), (C, -9), (C + 9, -6), (C + 9, 6),
                      (C, 9), (C - 24, -3), (24, -3), (4, 9), (-9, 7)], 7)
finish('cage_inner', [solid('a', cage_i, [circle(0, 0, 2.6), circle(C, 0, 2.6)], t=1.6, z=-6.0, bevel=0.4)])
# P knuckle: origin = guide pulley axis
pk = smooth_poly([(-15, -9), (-4, -17), (12, -14), (17, 0), (10, 14), (-6, 17), (-17, 8)], 9)
finish('knuckle_p', [solid('a', pk, t=15, z=17, bevel=2.6, res=3), solid('b', circle(0, 0, 9), [circle(0, 0, 3, 6)], t=3, z=25.6, bevel=0.9, res=2)])
# B knuckle: origin = hanger bolt axis
bk = smooth_poly([(-10, 12), (9, 12), (13, -2), (6, -22), (-10, -27), (-18, -16), (-13, 0)], 8)
finish('knuckle_b', [solid('a', bk, t=15, z=0, bevel=2.6, res=3), solid('b', circle(0, 0, 8.5), [circle(0, 0, 3, 6)], t=4, z=9, bevel=1.0, res=2)])
# parallelogram link: 40 mm along +x, stretched between the knuckles by the app
finish('link_bar', [solid('a', smooth_poly([(-5, -8), (45, -8), (45, 8), (-5, 8)], 6), [smooth_poly([(6, -3.6), (34, -3.6), (34, 3.6), (6, 3.6)], 3)], t=3.2, bevel=0.9, res=2)])

# --- cassette lockring and freehub end, origin = cassette axis ----------------------
notch = []
for i in range(12 * 4):
    a = 360 * i / 48; r = 12.4 if i % 4 < 2 else 11.2
    notch.append((r * math.cos(math.radians(a)), r * math.sin(math.radians(a))))
finish('lockring', [solid('a', circle(0, 0, 15.6, 48), [notch], t=2.4, bevel=0.5, res=2)])
finish('axle', [solid('a', circle(0, 0, 13.4, 48), t=2, z=-2.2, bevel=0.3),
                solid('b', circle(0, 0, 8.6, 6), t=5, z=0.6, bevel=0.5, res=2),
                solid('c', circle(0, 0, 5, 28), [circle(0, 0, 2.6, 20)], t=9, z=3, bevel=0.4, res=2)], 30)

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=False, export_materials='NONE',
                          export_texcoords=False, export_apply=True)
print('written', os.path.abspath(OUT), os.path.getsize(OUT), 'bytes')
