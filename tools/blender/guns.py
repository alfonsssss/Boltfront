# Boltfront weapon models, built in Blender (bpy) and exported to public/models/guns.glb.
#
#   python tools/blender/guns.py [out.glb] [out.blend]      (bpy as a module: `pip install bpy`, Python 3.11)
#   blender -b -P tools/blender/guns.py -- [out.glb] [out.blend]
#
# Coordinates are the game's gun space: metres, origin at the grip, x = right, y = up, z = forward (muzzle along +z).
# Everything is authored in those coordinates and turned into Blender's z-up space only when the parts are joined,
# so the glTF exporter (y-up) gives back exactly the game's numbers.
#
# Every gun is a set of profile extrusions, boxes and cylinders with bevel modifiers (soft toy edges that still read
# as machined parts) plus boolean cuts (ejection ports, serrations, vent slots, flutes, bores). Material names are the
# game's palette keys (gm, st, dk, rb, pt, br, ln, wh, wd, pl, bk): the game colours the parts itself, so the look
# (slate bodies, cream steel, gold, team-coloured panels, outline) stays the same as the code-built guns.
#
# Objects per gun: "<id>" (static body), "<id>_mag" / "<id>_pump" (moving parts, same gun space) and a low-poly
# copy of each with the suffix "_lo" (world guns in soldiers' hands). Glow parts, sights/optics and the other
# attachments stay in src/guns.ts.
import bpy, bmesh, math, sys, os
from mathutils import Matrix, Vector

LOW = False
PALETTE = {  # viewport colours for the .blend (the game uses its own palette)
    'gm': '#4f5e82', 'st': '#efe6d2', 'dk': '#30384f', 'rb': '#33303a', 'pt': '#3fa9b5', 'br': '#f2b632',
    'ln': '#123048', 'wh': '#f4e6c8', 'wd': '#c27a3c', 'pl': '#383d4c', 'bk': '#6a7898',
}
G2B = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # game (x, y, z) -> blender (x, -z, y)

def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c] + [1]

_mats = {}
def material(name):
    m = _mats.get(name)
    if m is None:
        m = bpy.data.materials.new(name); m.diffuse_color = srgb(PALETTE[name]); m.use_nodes = True
        b = m.node_tree.nodes.get('Principled BSDF')
        if b: b.inputs['Base Color'].default_value = srgb(PALETTE[name]); b.inputs['Roughness'].default_value = 0.5
        _mats[name] = m
    return m

parts = []  # objects of the group being built

def _obj(bm, mat, bev, seg=None, cutter=False, angle=40):
    me = bpy.data.meshes.new('p'); bm.normal_update(); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new('cut' if cutter else 'p', me); bpy.context.scene.collection.objects.link(ob)
    if cutter: return ob
    me.materials.append(material(mat))
    for p in me.polygons: p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(42))
    if bev > 0:
        md = ob.modifiers.new('bev', 'BEVEL'); md.width = bev; md.segments = 1 if LOW else (seg or 2)
        md.limit_method = 'ANGLE'; md.angle_limit = math.radians(angle); md.use_clamp_overlap = True; md.harden_normals = True
    parts.append(ob); return ob

def _dedupe(pts):
    out = []
    for p in pts:
        if not out or abs(out[-1][0] - p[0]) + abs(out[-1][1] - p[1]) > 1e-5: out.append(p)
    if len(out) > 2 and abs(out[0][0] - out[-1][0]) + abs(out[0][1] - out[-1][1]) < 1e-5: out.pop()
    return out

def _extrude(bm, verts, d):
    f = bm.faces.new(verts)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=d, verts=[v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])

def prof(mat, pts, w, x=0.0, bev=0.004, seg=None, cutter=False, angle=40):
    """side profile: pts = [(z, y), ...] extruded across x (width w, centred on x)"""
    bm = bmesh.new(); pts = _dedupe(pts)
    _extrude(bm, [bm.verts.new((x - w / 2, y, z)) for z, y in pts], (w, 0, 0))
    return _obj(bm, mat, bev, seg, cutter, angle)

def proft(mat, pts, h, y=0.0, bev=0.004, seg=None, cutter=False):
    """top profile: pts = [(z, x), ...] extruded along y (height h, centred on y)"""
    bm = bmesh.new(); pts = _dedupe(pts)
    _extrude(bm, [bm.verts.new((x, y - h / 2, z)) for z, x in pts], (0, h, 0))
    return _obj(bm, mat, bev, seg, cutter)

def proff(mat, pts, d, z=0.0, bev=0.004, seg=None, cutter=False):
    """front profile: pts = [(x, y), ...] extruded along z (depth d, centred on z)"""
    bm = bmesh.new(); pts = _dedupe(pts)
    _extrude(bm, [bm.verts.new((x, y, z - d / 2)) for x, y in pts], (0, 0, d))
    return _obj(bm, mat, bev, seg, cutter)

def box(mat, w, h, d, x, y, z, bev=0.004, rx=0.0, rz=0.0, ry=0.0, seg=None, cutter=False):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(w, h, d), verts=bm.verts)
    m = Matrix.Translation((x, y, z)) @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(rx, 4, 'X')
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return _obj(bm, mat, min(bev, w / 2.2, h / 2.2, d / 2.2), seg, cutter)

def cyl(mat, r, ln, x, y, z, axis='z', seg=20, r2=None, bev=0.002, bore=0.0, bore_d=0.03, rx=0.0, cutter=False, rot=0.0):
    """cylinder centred at (x, y, z); r = radius at the back (-axis), r2 = at the front; bore = muzzle hole radius"""
    seg = max(6, seg // 2) if LOW and seg > 8 else seg
    bm = bmesh.new(); r2 = r if r2 is None else r2
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r2, depth=ln)
    if rot: bmesh.ops.rotate(bm, matrix=Matrix.Rotation(rot, 3, 'Z'), verts=bm.verts)
    if bore > 0 and not LOW:
        bm.faces.ensure_lookup_table()
        f = max(bm.faces, key=lambda f: f.calc_center_median().z)
        bmesh.ops.inset_region(bm, faces=[f], thickness=r2 - bore, depth=0)
        r_ = bmesh.ops.extrude_face_region(bm, geom=[f])
        bmesh.ops.translate(bm, vec=(0, 0, -bore_d), verts=[v for v in r_['geom'] if isinstance(v, bmesh.types.BMVert)])
    rotm = {'z': Matrix.Identity(4), 'x': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'y': Matrix.Rotation(-math.pi / 2, 4, 'X')}[axis]
    m = Matrix.Translation((x, y, z)) @ Matrix.Rotation(rx, 4, 'X') @ rotm
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return _obj(bm, mat, bev, 2, cutter, angle=50)

def torus(mat, R, r, x, y, z, axis='z', seg=24, rseg=8):
    if LOW: seg, rseg = 12, 5
    bm = bmesh.new()
    vs = []
    for i in range(seg):
        a = 2 * math.pi * i / seg; ring = []
        for j in range(rseg):
            b = 2 * math.pi * j / rseg; rr = R + r * math.cos(b)
            ring.append(bm.verts.new((rr * math.cos(a), rr * math.sin(a), r * math.sin(b))))
        vs.append(ring)
    for i in range(seg):
        for j in range(rseg):
            bm.faces.new((vs[i][j], vs[(i + 1) % seg][j], vs[(i + 1) % seg][(j + 1) % rseg], vs[i][(j + 1) % rseg]))
    rotm = {'z': Matrix.Identity(4), 'x': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'y': Matrix.Rotation(-math.pi / 2, 4, 'X')}[axis]
    bmesh.ops.transform(bm, matrix=Matrix.Translation((x, y, z)) @ rotm, verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return _obj(bm, mat, 0)

def tube(mat, pts, r, seg=8, n=16):
    """hose along a smooth curve through pts [(x, y, z)]"""
    if LOW: seg, n = 5, 8
    P = [Vector(p) for p in pts]
    def at(t):  # Catmull-Rom
        k = t * (len(P) - 1); i = min(int(k), len(P) - 2); u = k - i
        p0, p1, p2, p3 = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, len(P) - 1)]
        return 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3)
    bm = bmesh.new(); rings = []
    for i in range(n + 1):
        c = at(i / n); tng = (at(min(1, i / n + 0.01)) - at(max(0, i / n - 0.01))).normalized()
        a = tng.orthogonal().normalized(); b = tng.cross(a)
        rings.append([bm.verts.new(c + r * (math.cos(2 * math.pi * j / seg) * a + math.sin(2 * math.pi * j / seg) * b)) for j in range(seg)])
    for i in range(n):
        for j in range(seg):
            bm.faces.new((rings[i][j], rings[i][(j + 1) % seg], rings[i + 1][(j + 1) % seg], rings[i + 1][j]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return _obj(bm, mat, 0)

def sphere(mat, r, x, y, z, seg=16):
    if LOW: seg = 8
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2 + 1, radius=r)
    bmesh.ops.translate(bm, vec=(x, y, z), verts=bm.verts)
    return _obj(bm, mat, 0)

def cut(target, *cutters):
    """boolean difference (after the bevel). Small detail cuts are skipped in the low-poly copy."""
    cutters = [c for c in cutters if c is not None]
    if not cutters: return
    if LOW:
        for c in cutters: bpy.data.objects.remove(c, do_unlink=True)
        return
    if len(cutters) > 1:
        with bpy.context.temp_override(active_object=cutters[0], selected_editable_objects=cutters, selected_objects=cutters):
            bpy.ops.object.join()
    c = cutters[0]; c.hide_set(True); c.hide_render = True
    md = target.modifiers.new('cut', 'BOOLEAN'); md.operation = 'DIFFERENCE'; md.object = c; md.solver = 'EXACT'
    target['_cutters'] = target.get('_cutters', []) + [c.name]

# ---------- shape helpers ----------
def qb(p0, p1, p2, n=6):
    """quadratic bezier points from p0 to p2 (inclusive)"""
    return [((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0], (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1]) for t in [i / n for i in range(n + 1)]]

def arc(cz, cy, r, a0, a1, n=8):
    return [(cz + r * math.cos(a0 + (a1 - a0) * i / n), cy + r * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]

def rot_pts(pts, ang, oz, oy):
    """rotate (z, y) points around (oz, oy); positive ang turns +y toward -z (rakes a grip's bottom backward)"""
    c, s = math.cos(ang), math.sin(ang)
    return [(oz + (z - oz) * c + (y - oy) * s, oy - (z - oz) * s + (y - oy) * c) for z, y in pts]

def grip(mat, z, y, h, w, rake=0.3, depth=0.055, fingers=True, bev=0.008):
    """pistol grip hanging from (z, y): front edge with finger swells, palm swell at the back, raked backward"""
    d = depth; pts = [(z + d * 0.55, y)]
    if fingers:
        for i in range(3):
            y0 = y - h * (0.18 + i * 0.25)
            pts += [(z + d * 0.5, y0), (z + d * 0.58, y0 - h * 0.08), (z + d * 0.5, y0 - h * 0.16)]
    pts += [(z + d * 0.52, y - h), (z - d * 0.5, y - h), (z - d * 0.6, y - h * 0.55), (z - d * 0.52, y - h * 0.2), (z - d * 0.62, y)]
    return prof(mat, rot_pts(pts, rake, z, y), w, bev=bev)

def guard(mat, zf, zb, yt, yb, w, t=0.008, bev=0.003):
    """trigger guard: U-shaped loop from (zf, yt) down to yb and back up to (zb, yt)"""
    pts = [(zf + t * 0.5, yt), (zf + t * 0.5, yb + t * 2.5)] + qb((zf + t * 0.5, yb + t * 1.2), (zf, yb - t * 0.5), (zf - t * 2.5, yb - t * 0.5), 4)[1:] + [(zb, yb - t * 0.5), (zb, yb + t * 0.5)] + [(zf - t * 2.5, yb + t * 0.5)] + qb((zf - t * 2.5, yb + t * 0.5), (zf - t * 0.5, yb + t * 0.5), (zf - t * 0.5, yb + t * 2.5), 3)[1:] + [(zf - t * 0.5, yt)]
    return prof(mat, pts, w, bev=bev)

def trigger(mat, z, y, h=0.028, w=0.008):
    pts = [(z + 0.004, y)] + qb((z + 0.004, y), (z + 0.01, y - h * 0.6), (z - 0.002, y - h), 5)[1:] + [(z - 0.006, y - h + 0.002)] + qb((z - 0.004, y - h + 0.003), (z + 0.002, y - h * 0.55), (z - 0.004, y), 4)[1:]
    return prof(mat, pts, w, bev=0.0015)

def rail(mat, z0, z1, y, w=0.03, h=0.012, pitch=0.011):
    """picatinny rail: base y..y+h*0.55, teeth to y+h (dovetail sides), cross slots every `pitch`"""
    base = proff(mat, [(-w * 0.36, y), (w * 0.36, y), (w * 0.36, y + h * 0.3), (w * 0.5, y + h * 0.5), (w * 0.5, y + h * 0.78), (w * 0.38, y + h), (-w * 0.38, y + h), (-w * 0.5, y + h * 0.78), (-w * 0.5, y + h * 0.5), (-w * 0.36, y + h * 0.3)], z1 - z0, (z0 + z1) / 2, bev=0.0015, seg=1)
    if not LOW:
        n = int((z1 - z0 - pitch * 0.6) / pitch)
        cut(base, *[box('', w * 1.2, h * 0.5, pitch * 0.45, 0, y + h, z0 + pitch * 0.8 + i * pitch, 0, cutter=True) for i in range(n)])
    return base

def slots(target, n, z0, dz, y, h, d, w=0.3, x=0.0, rx=0.0):
    """row of through-slots (vents, M-LOK, serrations) across x"""
    cut(target, *[box('', w, h, d, x, y, z0 + i * dz, 0, rx=rx, cutter=True) for i in range(n)])

def bandz(mat, r, z, y, ln=0.012, x=0.0, seg=20):
    return cyl(mat, r, ln, x, y, z, seg=seg, bev=0.0015)

# ---------- guns ----------
K = 1.4  # fictional guns keep the toy widths of the code-built models (glow parts sit on those surfaces)
R = 1.25  # real-world guns: a bit narrower, closer to the real proportions

def g_ak47(an):
    w = 0.068
    rec = prof('bk', [(-0.09, 0.066), (0.34, 0.066), (0.34, -0.028), (0.24, -0.028), (0.24, -0.04), (0.12, -0.04), (0.12, -0.028), (0.03, -0.028), (-0.05, -0.03), (-0.09, -0.005)], w, bev=0.005)
    cut(rec, box('', 0.02, 0.026, 0.1, w / 2, 0.042, 0.17, 0, cutter=True))  # ejection port
    cut(rec, *[box('', 0.006, 0.05, 0.006, s * w / 2, 0.012, 0.31, 0, cutter=True) for s in (1, -1)])  # rivets dimples
    box('st', 0.012, 0.02, 0.09, 0.0, 0.044, 0.17, 0.002)  # bolt face in the port
    prof('bk', [(-0.105, 0.062)] + qb((-0.105, 0.062), (-0.1, 0.094), (-0.07, 0.096)) + [(0.29, 0.096), (0.31, 0.066)], 0.06, bev=0.012, seg=3)  # dust cover
    box('dk', 0.016, 0.012, 0.014, 0, 0.078, -0.105, 0.003)  # cover latch
    cyl('st', 0.008, 0.026, w / 2 + 0.012, 0.05, 0.262, axis='x', bev=0.002); sphere('st', 0.011, w / 2 + 0.026, 0.05, 0.262)  # charging handle
    prof('dk', [(0.0, 0.035), (0.24, 0.048), (0.245, 0.036), (0.02, 0.022), (-0.01, 0.026)], 0.006, x=w / 2 + 0.003, bev=0.0015)  # safety lever
    prof('bk', [(0.33, 0.066), (0.40, 0.066), (0.40, 0.08), (0.36, 0.1), (0.33, 0.1)], 0.05, bev=0.004)  # rear sight block
    box('bk', 0.03, 0.006, 0.07, 0, 0.1, 0.37, 0.002, rx=0.06)  # sight leaf
    prof('wd', [(0.37, 0.046), (0.6, 0.046), (0.61, 0.02)] + qb((0.61, 0.02), (0.6, -0.035), (0.55, -0.038)) + [(0.42, -0.038)] + qb((0.42, -0.038), (0.37, -0.035), (0.37, 0.0)), 0.078, bev=0.012, seg=3)  # lower handguard
    for z in (0.365, 0.612): bandz('bk', 0.043, z, 0.004, 0.012)
    prof('wd', [(0.4, 0.05), (0.59, 0.05), (0.59, 0.085)] + qb((0.59, 0.085), (0.57, 0.1), (0.54, 0.1)) + [(0.44, 0.1)] + qb((0.44, 0.1), (0.4, 0.1), (0.4, 0.085)), 0.058, bev=0.012, seg=3)  # upper handguard
    cyl('bk', 0.017, 0.15, 0, 0.074, 0.66, bev=0.002)  # gas tube
    prof('bk', [(0.71, 0.09), (0.76, 0.09), (0.77, 0.02), (0.7, 0.02)], 0.042, bev=0.006)  # gas block
    cyl('bk', 0.014, 0.66, 0, 0.03, 0.72, seg=18, bore=0.006)  # barrel
    cyl('bk', 0.0045, 0.36, 0, 0.004, 0.8, seg=8, bev=0.001)  # cleaning rod
    prof('bk', [(0.89, 0.02), (0.95, 0.02), (0.945, 0.045), (0.93, 0.085), (0.915, 0.085), (0.9, 0.045)], 0.03, bev=0.004)  # front sight base
    box('bk', 0.004, 0.03, 0.006, 0, 0.098, 0.922, 0.001)
    brake = cyl('bk', 0.02, 0.07, 0, 0.03, 1.035, seg=18, bore=0.007)  # slant brake
    cut(brake, box('', 0.1, 0.05, 0.06, 0, 0.068, 1.09, 0, rx=-0.45, cutter=True), box('', 0.02, 0.06, 0.012, 0.0, 0.05, 1.03, 0, cutter=True))
    grip('pl', -0.02, -0.03, 0.115, 0.042, rake=0.32, depth=0.05)
    guard('bk', 0.115, -0.005, -0.03, -0.068, 0.016, t=0.007)
    trigger('bk', 0.045, -0.03, 0.027)
    prof('wd', [(-0.085, 0.056), (-0.44, 0.012), (-0.45, -0.12), (-0.34, -0.11)] + qb((-0.34, -0.11), (-0.18, -0.07), (-0.09, -0.032)), 0.05, bev=0.012, seg=3)  # stock
    prof('bk', [(-0.44, 0.014), (-0.458, 0.012), (-0.468, -0.12), (-0.45, -0.122)], 0.054, bev=0.004)  # butt plate
    # magazine: steel banana mag with ribs
    if an:
        rear = qb((0.135, -0.03), (0.13, -0.2), (0.245, -0.29), 8); front = qb((0.36, -0.255), (0.265, -0.17), (0.245, -0.03), 8)
        m = prof('bk', rear + [(0.36, -0.255)] + front[1:], 0.058, bev=0.006)
        for t in (0.35, 0.65):  # ribs
            pr = rear[int(t * 8)]; pf = front[8 - int(t * 8)]
            prof('bk', [(pr[0] + 0.006, pr[1]), (pf[0] - 0.006, pf[1]), (pf[0] - 0.006, pf[1] - 0.012), (pr[0] + 0.006, pr[1] - 0.012)], 0.064, bev=0.003)
        prof('dk', [(0.245, -0.29), (0.365, -0.258), (0.36, -0.245), (0.248, -0.276)], 0.066, bev=0.003)  # floor plate

def g_m4(an):
    w = 0.062
    up = prof('bk', [(-0.07, 0.012), (0.27, 0.012), (0.27, 0.08), (-0.07, 0.08)], w, bev=0.005)
    cut(up, box('', 0.02, 0.026, 0.085, w / 2, 0.04, 0.115, 0, cutter=True))  # ejection port
    box('dk', 0.006, 0.03, 0.09, w / 2 + 0.002, 0.042, 0.115, 0.002)  # dust cover (open)
    box('st', 0.012, 0.018, 0.07, w / 2 - 0.008, 0.04, 0.115, 0.002)  # bolt carrier in the port
    cyl('bk', 0.012, 0.03, w / 2 + 0.008, 0.055, 0.03, rx=0.4, bev=0.002); box('bk', 0.016, 0.03, 0.022, w / 2 + 0.006, 0.05, 0.0, 0.004)  # forward assist
    prof('bk', [(0.02, 0.06), (0.05, 0.075), (0.065, 0.06), (0.06, 0.03)], 0.012, x=w / 2 + 0.004, bev=0.002)  # brass deflector
    rail('bk', -0.065, 0.585, 0.08, 0.034, 0.016, 0.0125)
    prof('bk', [(-0.09, 0.07), (-0.06, 0.074), (-0.06, 0.09), (-0.1, 0.088)], 0.05, bev=0.004)  # charging handle
    lo = prof('bk', [(-0.06, 0.012), (0.2, 0.012), (0.2, -0.02), (0.19, -0.06), (0.08, -0.068), (0.075, -0.03), (-0.02, -0.03), (-0.06, 0.0)], 0.058, bev=0.005)  # lower + magwell
    cut(lo, box('', 0.07, 0.05, 0.072, 0, -0.07, 0.135, 0, rx=0.12, cutter=True))
    box('dk', 0.004, 0.022, 0.02, 0.031, -0.01, 0.09, 0.001)  # mag release
    box('dk', 0.004, 0.01, 0.024, -0.031, 0.0, 0.005, 0.002)  # selector
    hg = prof('pl', [(0.27, 0.078), (0.575, 0.078), (0.575, -0.005), (0.27, -0.005)], 0.074, bev=0.016, seg=3)  # free-float handguard
    slots(hg, 5, 0.31, 0.05, 0.035, 0.012, 0.032)
    slots(hg, 4, 0.335, 0.06, -0.003, 0.012, 0.03, w=0.03, rx=math.pi / 2)
    box('bk', 0.09, 0.09, 0.012, 0, 0.034, 0.268, 0.004)  # barrel nut ring
    cyl('bk', 0.0125, 0.3, 0, 0.045, 0.72, seg=18, bore=0.005)
    prof('bk', [(0.6, 0.062), (0.64, 0.062), (0.64, 0.025), (0.6, 0.025)], 0.04, bev=0.005); rail('bk', 0.598, 0.642, 0.08, 0.034, 0.02, 0.011)  # gas block
    prof('bk', [(0.6, 0.08), (0.64, 0.08), (0.64, 0.062), (0.6, 0.062)], 0.03, bev=0.002)
    fh = cyl('bk', 0.019, 0.055, 0, 0.045, 0.872, seg=18, bore=0.008)  # A2 birdcage
    slots(fh, 1, 0.878, 0, 0.045 + 0.012, 0.012, 0.034, w=0.008)
    cut(fh, box('', 0.04, 0.008, 0.034, 0, 0.045, 0.878, 0, rz=1.05, cutter=True), box('', 0.04, 0.008, 0.034, 0, 0.045, 0.878, 0, rz=-1.05, cutter=True))
    grip('pl', -0.03, -0.025, 0.11, 0.04, rake=0.42, depth=0.05)
    guard('bk', 0.075, -0.008, -0.03, -0.058, 0.018, t=0.008)
    trigger('bk', 0.035, -0.028, 0.024)
    cyl('bk', 0.022, 0.2, 0, 0.034, -0.17, seg=18)  # buffer tube
    cyl('bk', 0.024, 0.012, 0, 0.034, -0.075, seg=18)  # castle nut
    prof('pl', [(-0.22, 0.068), (-0.39, 0.07), (-0.395, -0.075), (-0.37, -0.078), (-0.3, -0.03)] + qb((-0.3, -0.03), (-0.24, -0.0), (-0.22, 0.0)), 0.054, bev=0.01, seg=3)  # stock
    prof('rb', [(-0.39, 0.072), (-0.412, 0.072), (-0.414, -0.078), (-0.395, -0.078)], 0.058, bev=0.006)
    if an:
        m = prof('bk', qb((0.1, -0.025), (0.1, -0.15), (0.125, -0.215), 6) + qb((0.19, -0.2), (0.17, -0.12), (0.17, -0.025), 6), 0.046, bev=0.004)
        prof('dk', [(0.12, -0.212), (0.193, -0.197), (0.196, -0.21), (0.124, -0.226)], 0.052, bev=0.003)

def g_mp5(an):
    w = 0.064
    rc = prof('bk', [(-0.045, 0.06)] + qb((-0.045, 0.06), (-0.04, 0.075), (-0.02, 0.075)) + [(0.33, 0.075), (0.33, -0.012), (0.25, -0.012), (0.25, -0.02), (0.19, -0.02), (0.19, -0.012), (-0.045, -0.012)], w, bev=0.014, seg=3)
    cut(rc, box('', 0.02, 0.024, 0.07, w / 2, 0.032, 0.16, 0, cutter=True))
    box('st', 0.01, 0.016, 0.06, w / 2 - 0.006, 0.032, 0.16, 0.002)
    cyl('bk', 0.02, 0.24, 0, 0.062, 0.43, seg=18, bev=0.003)  # cocking tube
    prof('bk', [(0.46, 0.07), (0.49, 0.07), (0.52, 0.1), (0.505, 0.104)], 0.012, x=-0.03, bev=0.003)  # cocking handle
    prof('bk', [(-0.02, 0.075), (0.04, 0.075), (0.035, 0.09), (-0.015, 0.09)], 0.04, bev=0.004); cyl('bk', 0.016, 0.024, 0, 0.09, 0.01, axis='x', seg=16)  # drum sight
    hg = prof('pl', [(0.33, 0.042)] + qb((0.33, 0.042), (0.42, 0.05), (0.49, 0.03)) + qb((0.49, 0.03), (0.495, -0.02), (0.46, -0.035)) + qb((0.46, -0.035), (0.4, -0.045), (0.33, -0.03)), 0.084, bev=0.018, seg=3)
    slots(hg, 4, 0.36, 0.03, 0.0, 0.012, 0.014, w=0.2)
    cyl('bk', 0.014, 0.12, 0, 0.03, 0.53, seg=18, bore=0.005)
    prof('bk', [(0.49, 0.06), (0.52, 0.06), (0.52, 0.03), (0.49, 0.03)], 0.03, bev=0.004)  # front sight base
    torus('bk', 0.014, 0.004, 0, 0.083, 0.505, axis='z'); box('bk', 0.004, 0.02, 0.005, 0, 0.078, 0.505, 0.001)  # hooded post
    for z in (0.575, 0.585): bandz('bk', 0.017, z, 0.03, 0.006)  # lugs
    prof('pl', [(-0.06, -0.012), (0.1, -0.012), (0.1, -0.03), (-0.04, -0.03)], 0.056, bev=0.006)  # trigger housing
    grip('pl', -0.03, -0.02, 0.11, 0.044, rake=0.3, depth=0.052)
    guard('pl', 0.085, -0.0, -0.026, -0.062, 0.02, t=0.009)
    trigger('dk', 0.04, -0.028, 0.024)
    for s in (1, -1): cyl('bk', 0.007, 0.27, s * 0.028, 0.03, -0.19, seg=10)  # stock rails
    prof('bk', [(-0.31, 0.065), (-0.34, 0.065), (-0.345, -0.065), (-0.315, -0.065)], 0.07, bev=0.008)  # butt
    prof('rb', [(-0.34, 0.065), (-0.352, 0.065), (-0.355, -0.065), (-0.345, -0.065)], 0.074, bev=0.004)
    if an:
        prof('bk', qb((0.198, -0.012), (0.2, -0.12), (0.255, -0.19), 8) + qb((0.3, -0.172), (0.252, -0.1), (0.248, -0.012), 8), 0.036, bev=0.004)
        prof('dk', [(0.25, -0.188), (0.302, -0.17), (0.306, -0.18), (0.254, -0.2)], 0.042, bev=0.003)

def g_m249(an):
    w = 0.12
    rc = prof('bk', [(-0.13, 0.09), (0.32, 0.09), (0.32, -0.035), (0.22, -0.035), (0.21, -0.045), (0.1, -0.045), (0.1, -0.035), (-0.13, -0.035)], w, bev=0.008)
    cut(rc, box('', 0.02, 0.02, 0.08, w / 2, -0.01, 0.15, 0, cutter=True))
    fc = prof('bk', [(-0.0, 0.09), (0.23, 0.09), (0.23, 0.11)] + qb((0.23, 0.11), (0.2, 0.125), (0.16, 0.125)) + [(0.02, 0.125), (-0.0, 0.112)], 0.104, bev=0.008)  # feed cover
    slots(fc, 4, 0.04, 0.045, 0.125, 0.012, 0.016, w=0.08)
    box('st', 0.02, 0.012, 0.02, w / 2 + 0.004, 0.1, 0.0, 0.004)  # cover latch
    prof('bk', [(0.0, 0.125), (0.04, 0.125), (0.035, 0.14), (0.005, 0.14)], 0.04, bev=0.003)  # rear sight
    prof('dk', [(-0.1, 0.03), (-0.02, 0.03), (-0.02, 0.06), (-0.1, 0.06)], 0.012, x=w / 2 + 0.004, bev=0.003)  # charging handle track
    box('bk', 0.022, 0.016, 0.03, w / 2 + 0.016, 0.045, -0.03, 0.005)
    hg = prof('pl', [(0.32, 0.075), (0.5, 0.075), (0.51, 0.0)] + qb((0.51, 0.0), (0.5, -0.03), (0.47, -0.03)) + [(0.34, -0.03), (0.32, -0.02)], 0.1, bev=0.014, seg=3)
    slots(hg, 4, 0.35, 0.04, 0.05, 0.012, 0.016, w=0.2)
    cyl('bk', 0.02, 0.48, 0, 0.03, 0.7, seg=18, bore=0.007)  # barrel
    cyl('bk', 0.016, 0.34, 0, -0.012, 0.62, seg=14)  # gas tube
    prof('bk', [(0.78, 0.04), (0.82, 0.04), (0.82, -0.03), (0.78, -0.03)], 0.03, bev=0.004)  # gas block
    prof('bk', [(0.8, 0.045), (0.84, 0.045), (0.835, 0.07), (0.825, 0.098), (0.815, 0.098), (0.805, 0.07)], 0.024, bev=0.003)  # front sight
    for s in (1, -1):  # folded bipod
        cyl('bk', 0.008, 0.28, s * 0.024, -0.035, 0.66, seg=10); box('rb', 0.018, 0.018, 0.03, s * 0.024, -0.035, 0.52, 0.006)
    box('bk', 0.06, 0.02, 0.03, 0, -0.03, 0.8, 0.006)
    fh = cyl('bk', 0.022, 0.06, 0, 0.03, 0.95, seg=18, bore=0.009)
    slots(fh, 1, 0.955, 0, 0.03, 0.08, 0.035, w=0.01)
    cyl('dk', 0.012, 0.12, w / 2 + 0.01, 0.08, 0.52, axis='z', seg=10); box('dk', 0.01, 0.03, 0.02, w / 2 + 0.006, 0.07, 0.46, 0.003); box('dk', 0.01, 0.03, 0.02, w / 2 + 0.006, 0.07, 0.58, 0.003)  # carry handle
    grip('pl', -0.05, -0.03, 0.12, 0.044, rake=0.32, depth=0.055)
    guard('bk', 0.07, -0.03, -0.035, -0.07, 0.02, t=0.009)
    trigger('bk', 0.02, -0.035, 0.026)
    prof('pl', [(-0.13, 0.07), (-0.44, 0.06), (-0.45, -0.07), (-0.32, -0.07)] + qb((-0.32, -0.07), (-0.2, -0.035), (-0.13, -0.035)), 0.07, bev=0.014, seg=3)
    st = prof('pl', [(-0.2, 0.03), (-0.36, 0.03), (-0.36, -0.03), (-0.22, -0.01)], 0.1, bev=0.0, cutter=True); cut(parts[-1], st)
    prof('rb', [(-0.45, 0.062), (-0.468, 0.062), (-0.47, -0.072), (-0.45, -0.072)], 0.074, bev=0.005)
    for i in range(5):  # ammo belt into the feed tray (left side)
        z = 0.2 - i * 0.004; y = 0.04 - i * 0.026
        cyl('br', 0.008, 0.05, -w / 2 - 0.012 - i * 0.006, y, z, axis='x', seg=10)
        box('dk', 0.04, 0.006, 0.018, -w / 2 - 0.012 - i * 0.006, y - 0.008, z, 0.002)
    if an:
        m = prof('pl', [(0.1, -0.04), (0.23, -0.04), (0.235, -0.2), (0.095, -0.2)], 0.1, x=-0.01, bev=0.016, seg=3)
        box('dk', 0.104, 0.01, 0.06, -0.01, -0.12, 0.165, 0.003)  # pouch strap

def g_m870(an):
    w = 0.064
    rc = prof('bk', [(-0.07, 0.068)] + qb((-0.07, 0.068), (-0.06, 0.08), (-0.03, 0.08)) + [(0.17, 0.08), (0.19, 0.075), (0.19, -0.016), (0.03, -0.016), (-0.03, -0.012), (-0.07, 0.0)], w, bev=0.01, seg=3)
    cut(rc, box('', 0.02, 0.024, 0.08, w / 2, 0.042, 0.1, 0, cutter=True), box('', 0.04, 0.02, 0.09, 0, -0.016, 0.11, 0, cutter=True))
    box('st', 0.012, 0.016, 0.07, w / 2 - 0.007, 0.042, 0.1, 0.002)  # bolt
    box('dk', 0.012, 0.01, 0.02, w / 2 + 0.004, 0.025, 0.14, 0.003)  # action bar lock
    cyl('bk', 0.019, 0.57, 0, 0.06, 0.475, seg=20, bore=0.013, bore_d=0.04)  # barrel
    rib = prof('bk', [(0.19, 0.078), (0.76, 0.078), (0.76, 0.084), (0.19, 0.084)], 0.012, bev=0.001)  # vent rib
    sphere('br', 0.005, 0, 0.09, 0.745)  # bead
    cyl('bk', 0.018, 0.46, 0, 0.014, 0.42, seg=18)  # mag tube
    cyl('bk', 0.02, 0.03, 0, 0.014, 0.66, seg=18, bev=0.004); prof('bk', [(0.6, 0.075), (0.625, 0.075), (0.625, 0.0), (0.6, 0.0)], 0.03, bev=0.005)  # cap + barrel clamp
    cyl('bk', 0.011, 0.05, 0, 0.014, 0.25, seg=12)  # action bars
    st = prof('wd', [(-0.07, 0.066), (-0.2, 0.034), (-0.43, 0.022), (-0.435, -0.128), (-0.33, -0.11)] + qb((-0.33, -0.11), (-0.2, -0.085), (-0.13, -0.1)) + qb((-0.13, -0.1), (-0.09, -0.11), (-0.05, -0.06)) + [(-0.03, -0.015)], 0.052, bev=0.014, seg=3)
    prof('rb', [(-0.43, 0.024), (-0.455, 0.024), (-0.458, -0.13), (-0.435, -0.13)], 0.058, bev=0.006)
    guard('bk', 0.06, -0.03, -0.014, -0.05, 0.018, t=0.008)
    trigger('bk', 0.025, -0.016, 0.022)
    box('dk', 0.04, 0.008, 0.008, 0, -0.01, -0.025, 0.002)  # safety
    if an:
        pump = prof('wd', [(0.29, 0.038)] + qb((0.29, 0.038), (0.3, 0.045), (0.32, 0.045)) + [(0.42, 0.045)] + qb((0.42, 0.045), (0.44, 0.045), (0.445, 0.035)) + [(0.445, -0.01)] + qb((0.445, -0.01), (0.44, -0.022), (0.42, -0.022)) + [(0.32, -0.022)] + qb((0.32, -0.022), (0.29, -0.022), (0.29, -0.01)), 0.07, bev=0.016, seg=3)
        slots(pump, 6, 0.315, 0.022, -0.026, 0.02, 0.008, w=0.2)

def g_svd(an):
    w = 0.066
    rec = prof('bk', [(-0.07, 0.066), (0.3, 0.066), (0.3, -0.02), (0.26, -0.03), (0.16, -0.03), (0.1, -0.02), (-0.07, -0.01)], w, bev=0.005)
    cut(rec, box('', 0.02, 0.022, 0.09, w / 2, 0.04, 0.16, 0, cutter=True))
    box('st', 0.012, 0.016, 0.08, w / 2 - 0.007, 0.04, 0.16, 0.002)
    prof('bk', [(-0.085, 0.062)] + qb((-0.085, 0.062), (-0.08, 0.09), (-0.05, 0.09)) + [(0.27, 0.09), (0.29, 0.066)], 0.058, bev=0.012, seg=3)
    cyl('st', 0.008, 0.024, w / 2 + 0.012, 0.05, 0.23, axis='x', bev=0.002); sphere('st', 0.01, w / 2 + 0.024, 0.05, 0.23)
    prof('dk', [(0.0, 0.03), (0.2, 0.042), (0.205, 0.032), (0.02, 0.02)], 0.006, x=w / 2 + 0.003, bev=0.0015)
    prof('bk', [(-0.03, 0.065), (0.12, 0.065), (0.12, 0.03), (-0.03, 0.03)], 0.012, x=-w / 2 - 0.005, bev=0.002)  # side scope rail (dovetail)
    hg = prof('wd', [(0.3, 0.068), (0.6, 0.06)] + qb((0.6, 0.06), (0.62, 0.03), (0.6, -0.01)) + [(0.32, -0.02)] + qb((0.32, -0.02), (0.3, -0.018), (0.3, 0.0)), 0.08, bev=0.014, seg=3)
    slots(hg, 3, 0.4, 0.06, 0.03, 0.016, 0.03, w=0.2)
    for z in (0.295, 0.61): bandz('bk', 0.044, z, 0.024, 0.012)
    cyl('bk', 0.013, 0.5, 0, 0.03, 0.84, seg=18)
    prof('bk', [(0.94, 0.02), (0.98, 0.02), (0.975, 0.06), (0.965, 0.085), (0.955, 0.085), (0.945, 0.06)], 0.026, bev=0.003)
    fh = cyl('bk', 0.019, 0.1, 0, 0.03, 1.08, seg=18, bore=0.008)
    for a in range(5):
        ang = a * math.pi * 2 / 5
        cut(fh, box('', 0.008, 0.05, 0.07, 0.02 * math.cos(ang), 0.03 + 0.02 * math.sin(ang), 1.095, 0, rz=ang + math.pi / 2, cutter=True))
    # skeleton (thumbhole) stock
    st = prof('wd', [(-0.06, 0.062), (-0.43, 0.04), (-0.445, -0.135), (-0.38, -0.13)] + qb((-0.38, -0.13), (-0.25, -0.1), (-0.15, -0.115)) + [(-0.05, -0.12), (-0.03, -0.02)], 0.046, bev=0.012, seg=3)
    hole = prof('', [(-0.14, 0.03), (-0.36, 0.015), (-0.36, -0.07), (-0.16, -0.05), (-0.12, -0.02)], 0.2, bev=0, cutter=True); cut(st, hole)
    prof('pl', [(-0.2, 0.062), (-0.36, 0.06)] + qb((-0.36, 0.06), (-0.37, 0.085), (-0.34, 0.09)) + [(-0.22, 0.09)] + qb((-0.22, 0.09), (-0.19, 0.08), (-0.2, 0.062)), 0.05, bev=0.01, seg=3)  # cheek rest
    prof('rb', [(-0.43, 0.042), (-0.455, 0.042), (-0.46, -0.138), (-0.445, -0.138)], 0.05, bev=0.005)
    guard('bk', 0.1, 0.0, -0.02, -0.055, 0.016, t=0.007)
    trigger('bk', 0.055, -0.02, 0.022)
    if an:
        prof('bk', qb((0.16, -0.025), (0.16, -0.1), (0.185, -0.155), 5) + qb((0.27, -0.14), (0.25, -0.08), (0.255, -0.025), 5), 0.052, bev=0.005)
        prof('dk', [(0.185, -0.152), (0.272, -0.138), (0.274, -0.15), (0.188, -0.165)], 0.058, bev=0.003)

def g_m24(an):
    w = 0.072
    st = prof('dk', [(0.4, 0.022), (0.08, 0.026), (-0.04, 0.03), (-0.14, 0.036)] + qb((-0.14, 0.036), (-0.2, 0.05), (-0.27, 0.05)) + [(-0.48, 0.05), (-0.49, -0.12), (-0.33, -0.11)] + qb((-0.33, -0.11), (-0.2, -0.08), (-0.15, -0.06)) + qb((-0.15, -0.06), (-0.12, -0.155), (-0.07, -0.16)) + [(-0.02, -0.15), (0.0, -0.065), (0.12, -0.065), (0.32, -0.058)] + qb((0.32, -0.058), (0.4, -0.052), (0.405, -0.02)), w, bev=0.014, seg=3)
    cut(st, box('', 0.04, 0.03, 0.27, 0, 0.04, 0.06, 0, cutter=True))  # action inlet
    cyl('bk', 0.028, 0.28, 0, 0.045, 0.055, seg=22, bev=0.004)  # receiver
    rc = parts[-1]; cut(rc, box('', 0.03, 0.03, 0.08, 0.03, 0.055, 0.08, 0, cutter=True))
    cyl('st', 0.016, 0.07, 0, 0.05, 0.08, seg=14)  # bolt body in the port
    cyl('st', 0.007, 0.05, 0.034, 0.05, -0.04, axis='x', seg=10, bev=0.002); sphere('st', 0.014, 0.062, 0.04, -0.045)  # bolt handle + knob
    cyl('bk', 0.022, 0.022, 0, 0.05, -0.09, seg=16, r2=0.026, bev=0.003)  # bolt shroud
    rail('bk', -0.05, 0.17, 0.072, 0.03, 0.012, 0.0115)
    cyl('bk', 0.02, 0.82, 0, 0.045, 0.6, seg=20, r2=0.015, bore=0.0055, bore_d=0.03)  # heavy tapered barrel
    cyl('bk', 0.017, 0.02, 0, 0.045, 1.02, seg=20, bev=0.004, bore=0.0055)  # crown
    guard('bk', 0.075, -0.01, -0.06, -0.1, 0.022, t=0.008)
    trigger('bk', 0.035, -0.06, 0.026)
    prof('bk', [(-0.0, -0.064), (0.12, -0.064), (0.12, -0.072), (0.0, -0.072)], 0.05, bev=0.002)  # floor plate
    prof('rb', [(-0.48, 0.052), (-0.505, 0.052), (-0.508, -0.122), (-0.49, -0.122)], 0.076, bev=0.006)
    for z, y in ((0.33, -0.065), (-0.36, -0.115)): torus('st', 0.012, 0.003, 0, y - 0.012, z, axis='x')  # sling swivels
    if an: box('bk', 0.04, 0.014, 0.09, 0, -0.07, 0.07, 0.003)

def g_1911(an, slide_mat='bk', grip_mat='wd', frame_mat='bk', z1=0.18, rail_y=0.063):
    w = 0.04
    sl = prof(slide_mat, [(-0.04, 0.027), (z1, 0.027), (z1, 0.054)] + qb((z1, 0.054), (z1, rail_y), (z1 - 0.012, rail_y)) + [(-0.025, rail_y), (-0.04, 0.056)], w, bev=0.005)
    slots(sl, 8, -0.033, 0.0045, 0.045, 0.04, 0.0022, w=0.06) if not LOW else None  # rear serrations
    cut(sl, box('', 0.02, 0.014, 0.045, w / 2, 0.052, 0.07, 0, cutter=True))
    cyl('bk', 0.011, 0.012, 0, 0.045, z1 + 0.004, seg=14, bore=0.0055, bore_d=0.01)  # barrel bushing
    fr = prof(frame_mat, [(-0.035, 0.027), (0.16, 0.027), (0.16, 0.012), (0.075, 0.004), (0.03, 0.002), (-0.04, 0.005)], 0.036, bev=0.004)
    guard(frame_mat, 0.075, 0.015, 0.004, -0.032, 0.012, t=0.0065)
    trigger('st', 0.035, 0.0, 0.02, w=0.007)
    g = [(-0.0, 0.0), (0.01, -0.03), (0.01, -0.06)] + qb((0.01, -0.06), (0.015, -0.09), (0.005, -0.112)) + [(-0.045, -0.112), (-0.052, -0.04), (-0.048, 0.005)]
    prof(frame_mat, rot_pts(g, 0.3, 0, 0), 0.034, bev=0.006)
    prof(grip_mat, rot_pts([(0.0, -0.012), (0.004, -0.04), (0.004, -0.095), (-0.042, -0.098), (-0.046, -0.02), (-0.04, -0.012)], 0.3, 0, 0), 0.041, bev=0.006, seg=3)
    prof(frame_mat, [(-0.04, 0.03), (-0.06, 0.02), (-0.062, 0.012), (-0.04, 0.012)], 0.03, bev=0.004)  # beavertail
    prof('st', [(-0.035, 0.05), (-0.045, 0.072), (-0.056, 0.074), (-0.05, 0.056), (-0.045, 0.04)], 0.01, bev=0.002)  # hammer
    box(frame_mat, 0.005, 0.012, 0.03, w / 2 + 0.002, 0.03, -0.012, 0.002)  # thumb safety
    box(frame_mat, 0.005, 0.01, 0.03, -w / 2 - 0.002, 0.024, 0.06, 0.002); cyl(frame_mat, 0.004, 0.006, -w / 2 - 0.004, 0.022, 0.075, axis='x', seg=10)  # slide stop
    if an: prof('dk', rot_pts([(0.006, -0.108), (-0.048, -0.108), (-0.05, -0.122), (0.008, -0.122)], 0.3, 0, 0), 0.03, bev=0.003)

def g_m9(an):
    w = 0.04
    sl = prof('bk', [(-0.04, 0.034), (0.175, 0.034), (0.178, 0.06), (0.17, 0.066), (-0.03, 0.066), (-0.04, 0.058)], w, bev=0.005)
    cut(sl, box('', 0.024, 0.03, 0.09, 0, 0.068, 0.12, 0, cutter=True))  # open top
    slots(sl, 7, -0.034, 0.005, 0.05, 0.04, 0.0024, w=0.06)
    cyl('st', 0.011, 0.1, 0, 0.055, 0.125, seg=16, bore=0.005)  # barrel (shows through the open top)
    fr = prof('bk', [(-0.035, 0.034), (0.165, 0.034), (0.165, 0.016), (0.08, 0.01), (0.03, 0.008), (-0.04, 0.01)], 0.036, bev=0.004)
    guard('bk', 0.085, 0.02, 0.01, -0.03, 0.012, t=0.007)
    trigger('bk', 0.04, 0.005, 0.022, w=0.007)
    g = [(0.0, 0.01), (0.012, -0.02), (0.012, -0.08)] + qb((0.012, -0.08), (0.016, -0.1), (0.004, -0.112)) + [(-0.05, -0.112)] + qb((-0.05, -0.112), (-0.06, -0.05), (-0.048, 0.012))
    prof('pl', rot_pts(g, 0.25, 0, 0), 0.044, bev=0.008, seg=3)
    prof('bk', [(-0.035, 0.05), (-0.047, 0.07), (-0.056, 0.07), (-0.05, 0.05), (-0.045, 0.04)], 0.012, bev=0.002)  # hammer
    cyl('bk', 0.006, 0.05, 0, 0.05, -0.022, axis='x', seg=12, bev=0.001)  # decocker
    box('dk', 0.004, 0.012, 0.012, -w / 2 - 0.002, 0.008, 0.05, 0.002)
    if an: prof('dk', rot_pts([(0.008, -0.108), (-0.05, -0.108), (-0.052, -0.122), (0.01, -0.122)], 0.25, 0, 0), 0.032, bev=0.003)

def g_m93r(an):
    w = 0.04
    sl = prof('bk', [(-0.04, 0.034), (0.2, 0.034), (0.2, 0.062), (0.19, 0.068), (-0.03, 0.068), (-0.04, 0.058)], w, bev=0.005)
    slots(sl, 7, -0.034, 0.005, 0.05, 0.04, 0.0024, w=0.06)
    cut(sl, box('', 0.02, 0.014, 0.04, w / 2, 0.055, 0.07, 0, cutter=True))
    comp = cyl('bk', 0.018, 0.05, 0, 0.052, 0.225, seg=18, bore=0.006)  # compensator
    slots(comp, 3, 0.212, 0.012, 0.075, 0.03, 0.006, w=0.012)
    prof('bk', [(-0.035, 0.034), (0.19, 0.034), (0.19, 0.018), (0.09, 0.01), (0.03, 0.008), (-0.04, 0.01)], 0.036, bev=0.004)
    guard('bk', 0.115, 0.02, 0.01, -0.03, 0.012, t=0.007)  # enlarged guard
    trigger('bk', 0.045, 0.005, 0.022, w=0.007)
    g = [(0.0, 0.01), (0.012, -0.02), (0.012, -0.08)] + qb((0.012, -0.08), (0.016, -0.1), (0.004, -0.112)) + [(-0.05, -0.112)] + qb((-0.05, -0.112), (-0.06, -0.05), (-0.048, 0.012))
    prof('pl', rot_pts(g, 0.25, 0, 0), 0.044, bev=0.008, seg=3)
    prof('bk', [(0.13, -0.02), (0.165, -0.02), (0.175, -0.075), (0.155, -0.085), (0.14, -0.03)], 0.026, bev=0.006)  # fold-down front grip
    box('bk', 0.03, 0.02, 0.04, 0, -0.008, 0.15, 0.005)
    prof('bk', [(-0.035, 0.05), (-0.047, 0.07), (-0.056, 0.07), (-0.05, 0.05), (-0.045, 0.04)], 0.012, bev=0.002)
    if an:
        prof('bk', rot_pts([(0.004, -0.1), (-0.048, -0.1), (-0.052, -0.19), (0.004, -0.19)], 0.25, 0, 0), 0.034, bev=0.004)
        prof('dk', rot_pts([(0.006, -0.188), (-0.054, -0.188), (-0.056, -0.2), (0.008, -0.2)], 0.25, 0, 0), 0.038, bev=0.003)

def g_revolver(an):
    w = 0.036
    fr = prof('st', [(-0.045, 0.06), (0.06, 0.06), (0.06, 0.004), (0.035, 0.002), (-0.02, 0.0), (-0.05, 0.015)], w, bev=0.005)
    cut(fr, box('', 0.1, 0.05, 0.056, 0, 0.032, 0.025, 0, cutter=True))  # cylinder window
    cy = cyl('st', 0.032, 0.052, 0, 0.032, 0.025, seg=24, bev=0.004)
    if not LOW:
        for i in range(6):  # flutes + chambers
            a = i / 6 * math.pi * 2 + math.pi / 6
            cut(cy, cyl('', 0.008, 0.04, math.cos(a) * 0.034, 0.032 + math.sin(a) * 0.034, 0.025, seg=10, cutter=True))
            cut(cy, cyl('', 0.0055, 0.03, math.cos(a + math.pi / 6) * 0.019, 0.032 + math.sin(a + math.pi / 6) * 0.019, 0.05, seg=10, cutter=True))
    cyl('st', 0.006, 0.06, 0, 0.032, 0.025, seg=12)  # crane axis
    cyl('st', 0.012, 0.18, 0, 0.045, 0.145, seg=18, bore=0.0055)  # barrel
    prof('st', [(0.055, 0.04), (0.235, 0.04), (0.235, 0.008), (0.215, 0.005), (0.055, 0.008)], 0.026, bev=0.006)  # full underlug
    rib = prof('st', [(0.05, 0.056), (0.235, 0.056), (0.235, 0.064), (0.05, 0.064)], 0.014, bev=0.002)
    slots(rib, 5, 0.08, 0.03, 0.062, 0.006, 0.014, w=0.03)
    prof('st', [(0.2, 0.064), (0.23, 0.064), (0.225, 0.078), (0.215, 0.078)], 0.006, bev=0.001)  # front ramp
    cyl('st', 0.004, 0.1, 0, 0.014, 0.12, seg=8)  # ejector rod
    guard('st', 0.04, -0.012, 0.002, -0.032, 0.012, t=0.0065)
    trigger('st', 0.012, 0.0, 0.022, w=0.007)
    prof('st', [(-0.04, 0.045), (-0.055, 0.068), (-0.068, 0.07), (-0.06, 0.05), (-0.05, 0.035)], 0.01, bev=0.002)  # hammer
    g = [(-0.01, 0.0), (0.002, -0.03), (0.0, -0.08)] + qb((0.0, -0.08), (-0.005, -0.105), (-0.025, -0.108)) + [(-0.05, -0.105)] + qb((-0.05, -0.105), (-0.062, -0.05), (-0.05, 0.012))
    prof('wd', rot_pts(g, 0.38, -0.02, 0), 0.042, bev=0.01, seg=3)

def g_magnum(an):
    w = 0.046
    sl = prof('st', [(-0.045, 0.028), (0.235, 0.028), (0.235, 0.064), (0.225, 0.072), (-0.035, 0.072), (-0.045, 0.062)], w, bev=0.006)
    slots(sl, 7, -0.038, 0.006, 0.05, 0.05, 0.003, w=0.07)
    cut(sl, box('', 0.02, 0.016, 0.05, w / 2, 0.058, 0.09, 0, cutter=True))
    prof('st', [(-0.035, 0.072), (0.225, 0.072), (0.225, 0.084), (-0.03, 0.084)], 0.014, bev=0.002)  # ribbed top
    bore = cyl('', 0.007, 0.03, 0, 0.05, 0.236, seg=12, cutter=True); cut(sl, bore)
    prof('st', [(0.15, 0.028), (0.235, 0.028), (0.235, 0.006), (0.15, 0.016)], 0.04, bev=0.004)  # triangular barrel nose
    fr = prof('gm', [(-0.04, 0.028), (0.15, 0.028), (0.15, 0.014), (0.09, 0.006), (0.04, 0.004), (-0.045, 0.008)], 0.042, bev=0.005)
    guard('gm', 0.095, 0.025, 0.006, -0.032, 0.014, t=0.0075)
    trigger('st', 0.045, 0.002, 0.022, w=0.008)
    g = [(0.0, 0.008), (0.014, -0.02), (0.014, -0.085)] + qb((0.014, -0.085), (0.018, -0.11), (0.004, -0.122)) + [(-0.056, -0.122)] + qb((-0.056, -0.122), (-0.066, -0.05), (-0.05, 0.01))
    prof('pl', rot_pts(g, 0.24, 0, 0), 0.05, bev=0.009, seg=3)
    prof('gm', [(-0.04, 0.05), (-0.054, 0.072), (-0.066, 0.072), (-0.058, 0.05), (-0.05, 0.04)], 0.012, bev=0.002)
    box('gm', 0.006, 0.014, 0.034, w / 2 + 0.002, 0.04, -0.015, 0.002)
    if an: prof('gm', rot_pts([(0.01, -0.118), (-0.058, -0.118), (-0.06, -0.132), (0.012, -0.132)], 0.24, 0, 0), 0.04, bev=0.003)

# ---- fictional guns: same volumes as the code models (x1.4 wide), machined details added ----
def tg(mat, z, y, h=0.15, d=0.07, w=0.06):
    """fictional grip: chunky, finger grooves, raked back"""
    return grip(mat, z, y, h, w * K, rake=0.3, depth=d)

def g_rifle(an):
    w = 0.11 * K
    b = prof('gm', [(-0.16, 0.095), (0.33, 0.095), (0.4, 0.07), (0.4, -0.04), (0.3, -0.055), (0.06, -0.055), (-0.16, -0.055)], w, bev=0.016, seg=3)
    cut(b, box('', 0.03, 0.03, 0.12, w / 2, 0.06, 0.06, 0, cutter=True), box('', 0.2, 0.012, 0.006, 0, 0.02, 0.26, 0, cutter=True), box('', 0.2, 0.012, 0.006, 0, 0.02, -0.1, 0, cutter=True))
    box('st', 0.018, 0.022, 0.1, w / 2 - 0.01, 0.06, 0.06, 0.003)
    prof('pt', [(-0.07, 0.035), (0.15, 0.035), (0.17, 0.0), (0.15, -0.035), (-0.07, -0.035)], 0.116 * K, bev=0.01, seg=3)  # accent panels
    sh = prof('dk', [(0.34, 0.075), (0.6, 0.075)] + qb((0.6, 0.075), (0.66, 0.07), (0.66, 0.02)) + qb((0.66, 0.02), (0.66, -0.03), (0.6, -0.035)) + [(0.34, -0.035)], 0.1 * K, bev=0.018, seg=3)
    slots(sh, 5, 0.39, 0.048, 0.035, 0.016, 0.022)
    cyl('st', 0.026 * 1.45, 0.36, 0, 0.03, 0.78, seg=20); bandz('st', 0.042 * 1.45, 0.62, 0.03, 0.018); bandz('st', 0.042 * 1.45, 0.8, 0.03, 0.018)
    br = cyl('dk', 0.04 * 1.45, 0.09, 0, 0.03, 0.95, seg=20, bore=0.02)
    slots(br, 2, 0.935, 0.028, 0.03, 0.04, 0.014, w=0.2)
    tg('rb', -0.04, -0.045, 0.13)
    guard('gm', 0.1, -0.01, -0.055, -0.095, 0.017 * K, t=0.01)
    trigger('st', 0.04, -0.055, 0.03, w=0.01)
    prof('gm', [(-0.13, 0.065), (-0.39, 0.065), (-0.39, -0.065), (-0.2, -0.065), (-0.13, -0.035)], 0.08 * K, bev=0.016, seg=3)
    prof('rb', [(-0.39, 0.07), (-0.415, 0.07), (-0.415, -0.07), (-0.39, -0.07)], 0.086 * K, bev=0.008)
    prof('pt', [(-0.17, 0.065), (-0.33, 0.065), (-0.32, 0.09), (-0.18, 0.09)], 0.07 * K, bev=0.01)
    rail('dk', -0.03, 0.39, 0.095, 0.04 * K, 0.022, 0.05)
    box('st', 0.02 * K, 0.02, 0.05, 0.065 * K, 0.06, 0.1, 0.006)  # charging knob
    tube('rb', [(0.056 * K, -0.06, 0.24), (0.07 * K, -0.02, 0.4), (0.05 * K, 0.02, 0.6)], 0.014)
    cyl('st', 0.016, 0.03, 0.056 * K, -0.06, 0.23, seg=12)
    if an:
        prof('dk', rot_pts([(0.15, -0.03), (0.25, -0.03), (0.25, -0.23), (0.15, -0.23)], -0.25, 0.2, -0.13), 0.07 * K, bev=0.012, seg=3)
        prof('gm', rot_pts([(0.148, -0.025), (0.252, -0.025), (0.252, -0.05), (0.148, -0.05)], -0.25, 0.2, -0.13), 0.074 * K, bev=0.006)

def g_smg(an):
    w = 0.1 * K
    b = prof('gm', [(-0.08, 0.09), (0.25, 0.09), (0.28, 0.06), (0.28, -0.05), (0.2, -0.05), (0.18, -0.06), (0.1, -0.06), (0.08, -0.05), (-0.08, -0.05)], w, bev=0.016, seg=3)
    cut(b, box('', 0.03, 0.028, 0.09, w / 2, 0.05, 0.05, 0, cutter=True))
    box('st', 0.018, 0.02, 0.08, w / 2 - 0.01, 0.05, 0.05, 0.003)
    prof('pt', [(0.02, 0.09), (0.22, 0.09), (0.21, 0.1), (0.03, 0.1)], 0.104 * K, bev=0.008)
    sh = cyl('dk', 0.046 * 1.45, 0.2, 0, 0.03, 0.38, seg=22, bev=0.006)
    if not LOW:
        for i in range(4):
            for a in (0, math.pi):
                cut(sh, cyl('', 0.012, 0.2, 0, 0.03, 0.33 + i * 0.035, axis='x', seg=12, cutter=True))
    for i in range(3): bandz('br', 0.05 * 1.45, 0.31 + i * 0.07, 0.03, 0.02)
    cyl('st', 0.022 * 1.45, 0.06, 0, 0.03, 0.51, seg=18)
    m = prof('gm', [(0.5, 0.058), (0.56, 0.058), (0.56, 0.0), (0.5, 0.0)], 0.052 * K, bev=0.012)
    cut(m, cyl('', 0.012, 0.03, 0, 0.03, 0.56, seg=12, cutter=True), box('', 0.2, 0.01, 0.01, 0, 0.05, 0.535, 0, cutter=True))
    tg('rb', -0.05, -0.04, 0.13)
    guard('gm', 0.08, -0.01, -0.05, -0.09, 0.016 * K, t=0.01)
    trigger('st', 0.03, -0.05, 0.028, w=0.01)
    for s in (1, -1): cyl('st', 0.012, 0.24, s * 0.04 * K, 0.0, -0.2, seg=12)
    prof('rb', [(-0.31, 0.055), (-0.34, 0.055), (-0.34, -0.055), (-0.31, -0.055)], 0.1 * K, bev=0.012)
    box('st', 0.018 * K, 0.018, 0.04, -0.06 * K, 0.05, 0.16, 0.005)
    cyl('st', 0.012 * 1.45, 0.03, 0.06 * K, 0.0, -0.08, axis='x', seg=12)
    tube('rb', [(-0.05 * K, -0.02, 0.2), (-0.06 * K, 0.02, 0.3), (-0.05 * K, 0.03, 0.36)], 0.014)
    if an:
        prof('dk', [(0.105, -0.03), (0.175, -0.03), (0.175, -0.37), (0.105, -0.37)], 0.055 * K, bev=0.01)
        for i in range(3): box('gm', 0.058 * K, 0.01, 0.072, 0, -0.1 - i * 0.08, 0.14, 0.003)

def g_carbine(an):
    w = 0.1 * K
    b = prof('gm', [(-0.14, 0.09), (0.31, 0.09), (0.34, 0.06), (0.34, -0.05), (0.24, -0.05), (0.13, -0.06), (-0.14, -0.05)], w, bev=0.016, seg=3)
    cut(b, box('', 0.03, 0.028, 0.09, w / 2, 0.05, 0.12, 0, cutter=True))
    box('st', 0.018, 0.02, 0.08, w / 2 - 0.01, 0.05, 0.12, 0.003)
    prof('pt', [(0.09, 0.025), (0.27, 0.025), (0.27, -0.025), (0.09, -0.025)], 0.104 * K, bev=0.01)
    hg = prof('dk', [(0.31, 0.08), (0.55, 0.08), (0.57, 0.04), (0.55, -0.04), (0.31, -0.04)], 0.11 * K, bev=0.018, seg=3)
    slots(hg, 4, 0.37, 0.05, 0.05, 0.014, 0.024)
    cyl('st', 0.026 * 1.45, 0.2, 0, 0.03, 0.66, seg=20)
    m = prof('gm', [(0.75, 0.06), (0.83, 0.06), (0.83, 0.0), (0.75, 0.0)], 0.06 * K, bev=0.014)
    cut(m, cyl('', 0.012, 0.04, 0, 0.03, 0.83, seg=12, cutter=True))
    for i in range(3):
        a = (i / 3) * math.pi * 2 + math.pi / 2
        box('st', 0.014 * K, 0.014, 0.07, math.cos(a) * 0.035 * K, 0.03 + math.sin(a) * 0.035, 0.85, 0.004)
    prof('rb', rot_pts([(0.43, -0.03), (0.49, -0.03), (0.5, -0.14), (0.45, -0.14)], -0.25, 0.46, -0.03), 0.06 * K, bev=0.014)  # vertical grip
    tg('rb', -0.04, -0.045, 0.13)
    guard('gm', 0.1, -0.01, -0.05, -0.09, 0.016 * K, t=0.01)
    trigger('st', 0.04, -0.05, 0.028, w=0.01)
    prof('gm', [(-0.12, 0.06), (-0.36, 0.06), (-0.36, -0.06), (-0.2, -0.06), (-0.12, -0.03)], 0.07 * K, bev=0.016, seg=3)
    prof('rb', [(-0.36, 0.065), (-0.383, 0.065), (-0.383, -0.065), (-0.36, -0.065)], 0.076 * K, bev=0.008)
    rail('dk', 0.3, 0.6, 0.09, 0.04 * K, 0.02, 0.012)
    box('st', 0.05 * K, 0.016, 0.026, 0.06 * K, 0.06, 0.05, 0.004)
    box('dk', 0.04 * K, 0.012, 0.06, -0.052 * K, 0.07, 0.06, 0.003)
    tube('rb', [(-0.05 * K, -0.04, 0.2), (-0.065 * K, 0.0, 0.32), (-0.055 * K, 0.02, 0.44)], 0.014)
    if an:
        rear = qb((0.14, -0.04), (0.14, -0.16), (0.18, -0.235), 6); front = qb((0.27, -0.215), (0.23, -0.13), (0.225, -0.04), 6)
        prof('dk', rear + front, 0.065 * K, bev=0.012)
        prof('gm', [(0.135, -0.04), (0.23, -0.04), (0.23, -0.06), (0.135, -0.06)], 0.068 * K, bev=0.005)

def g_lmg(an):
    w = 0.15 * K
    b = prof('gm', [(-0.2, 0.11), (0.36, 0.11), (0.4, 0.08), (0.4, -0.06), (0.25, -0.075), (0.08, -0.075), (-0.2, -0.075)], w, bev=0.02, seg=3)
    cut(b, box('', 0.03, 0.03, 0.1, -w / 2, 0.03, 0.15, 0, cutter=True))
    prof('pt', [(-0.05, 0.05), (0.21, 0.05), (0.21, -0.03), (-0.05, -0.03)], 0.156 * K, bev=0.012)
    cyl('dk', 0.07 * 1.45, 0.05, 0, 0.04, 0.42, seg=24, bev=0.006); cyl('dk', 0.07 * 1.45, 0.04, 0, 0.04, 0.86, seg=24, bev=0.006)
    hs = prof('dk', [(0.42, 0.095), (0.86, 0.095), (0.86, 0.125), (0.42, 0.125)], 0.09 * K, bev=0.008)
    slots(hs, 4, 0.48, 0.1, 0.125, 0.02, 0.03, w=0.08)
    tg('rb', -0.08, -0.06, 0.13, 0.08, 0.07)
    guard('gm', 0.04, -0.05, -0.07, -0.11, 0.018 * K, t=0.011)
    trigger('st', 0.0, -0.07, 0.03, w=0.011)
    prof('gm', [(-0.18, 0.075), (-0.48, 0.075), (-0.48, -0.095), (-0.26, -0.095), (-0.18, -0.06)], 0.11 * K, bev=0.02, seg=3)
    prof('rb', [(-0.48, 0.08), (-0.505, 0.08), (-0.505, -0.1), (-0.48, -0.1)], 0.116 * K, bev=0.01)
    for s in (1, -1): box('st', 0.02 * K, 0.24, 0.02, s * 0.05 * K, -0.12, 0.74, 0.006, rx=0.4)
    box('gm', 0.12 * K, 0.03, 0.04, 0, -0.02, 0.78, 0.01)
    for i in range(5):
        cyl('br', 0.011, 0.04 * K, 0.05 * K + i * 0.006, -0.05 - i * 0.02, 0.2 + i * 0.012, axis='x', seg=12)
    cyl('st', 0.02 * 1.45, 0.04, 0.09 * K, 0.05, 0.0, axis='x', seg=14)
    prof('dk', [(-0.1, 0.11), (0.25, 0.11), (0.25, 0.125), (-0.1, 0.125)], 0.06 * K, bev=0.004)
    tube('rb', [(-0.07 * K, -0.05, 0.25), (-0.09 * K, 0.0, 0.38), (-0.06 * K, 0.04, 0.42)], 0.016)
    if an:
        dr = cyl('dk', 0.13 * 1.45, 0.09 * K, 0, -0.15, 0.18, axis='x', seg=28, bev=0.012)
        cyl('pt', 0.135 * 1.45, 0.02, 0.045 * K, -0.15, 0.18, axis='x', seg=28, bev=0.004)
        cyl('st', 0.04 * 1.45, 0.1 * K, 0, -0.15, 0.18, axis='x', seg=14, bev=0.004)

def g_scatter(an):
    w = 0.17 * K
    b = prof('gm', [(-0.17, 0.115), (0.24, 0.115), (0.29, 0.08), (0.29, -0.075), (0.1, -0.075), (-0.17, -0.075)], w, bev=0.022, seg=3)
    cut(b, box('', 0.03, 0.04, 0.1, w / 2, 0.05, 0.12, 0, cutter=True))
    prof('pt', [(-0.12, 0.01), (0.12, 0.01), (0.12, -0.05), (-0.12, -0.05)], 0.176 * K, bev=0.012)
    for s in (1, -1):
        cyl('st', 0.046 * 1.45, 0.52, s * 0.047 * K, 0.05, 0.52, seg=22, bore=0.05, bore_d=0.05)
        cyl('dk', 0.054 * 1.45, 0.05, s * 0.047 * K, 0.05, 0.76, seg=22, bev=0.006)
    box('gm', 0.19 * K, 0.05, 0.07, 0, 0.05, 0.66, 0.012)
    hs = prof('dk', [(0.32, 0.12), (0.68, 0.12), (0.68, 0.135), (0.32, 0.135)], 0.12 * K, bev=0.004)
    slots(hs, 6, 0.36, 0.055, 0.13, 0.03, 0.022, w=0.2)
    cyl('gm', 0.04 * 1.45, 0.4, 0, -0.07, 0.4, seg=18)
    cyl('br', 0.055 * 1.45, 0.1, 0, -0.11, 0.17, seg=20, bev=0.006)
    tg('rb', -0.05, -0.06, 0.13, 0.08, 0.07)
    guard('gm', 0.06, -0.03, -0.075, -0.11, 0.018 * K, t=0.011)
    trigger('st', 0.02, -0.075, 0.028, w=0.011)
    prof('gm', [(-0.15, 0.07), (-0.45, 0.07), (-0.45, -0.09), (-0.24, -0.09), (-0.15, -0.06)], 0.1 * K, bev=0.02, seg=3)
    prof('rb', [(-0.45, 0.075), (-0.475, 0.075), (-0.475, -0.095), (-0.45, -0.095)], 0.106 * K, bev=0.01)
    box('dk', 0.012 * K, 0.09, 0.2, -0.092 * K, 0.0, 0.0, 0.004)
    for i in range(4):  # side saddle shells
        cyl('rb', 0.018 * 1.45, 0.06, -0.106 * K, 0.005, -0.06 + i * 0.042, axis='y', seg=14); cyl('br', 0.019 * 1.45, 0.016, -0.106 * K, -0.035, -0.06 + i * 0.042, axis='y', seg=14)
    if an:
        p = prof('rb', [(0.36, 0.0)] + qb((0.36, 0.0), (0.35, -0.01), (0.355, -0.06)) + qb((0.355, -0.06), (0.36, -0.11), (0.38, -0.11)) + [(0.5, -0.11)] + qb((0.5, -0.11), (0.53, -0.11), (0.53, -0.06)) + qb((0.53, -0.06), (0.53, -0.01), (0.52, 0.0)), 0.16 * K, bev=0.02, seg=3)
        slots(p, 4, 0.38, 0.04, -0.11, 0.016, 0.014, w=0.4)

def g_dmr(an):
    w = 0.09 * K
    b = prof('gm', [(-0.15, 0.09), (0.33, 0.09), (0.35, 0.07), (0.35, -0.05), (0.21, -0.05), (0.13, -0.05), (-0.15, -0.05)], w, bev=0.016, seg=3)
    cut(b, box('', 0.03, 0.028, 0.09, w / 2, 0.05, 0.1, 0, cutter=True))
    box('st', 0.018, 0.02, 0.08, w / 2 - 0.01, 0.05, 0.1, 0.003)
    prof('pt', [(-0.05, 0.02), (0.21, 0.02), (0.21, -0.02), (-0.05, -0.02)], 0.094 * K, bev=0.01)
    hg = prof('dk', [(0.35, 0.07), (0.75, 0.07)] + qb((0.75, 0.07), (0.78, 0.07), (0.78, 0.03)) + [(0.77, -0.03), (0.35, -0.03)], 0.085 * K, bev=0.018, seg=3)
    cyl('st', 0.024 * 1.45, 0.25, 0, 0.03, 0.88, seg=20)
    mb = cyl('dk', 0.034 * 1.45, 0.1, 0, 0.03, 1.04, seg=20, bore=0.016)
    slots(mb, 3, 1.01, 0.025, 0.03, 0.06, 0.01, w=0.2)
    for i in range(3): bandz('br', 0.037 * 1.45, 1.0 + i * 0.04, 0.03, 0.012)
    tg('rb', -0.05, -0.045, 0.13)
    guard('gm', 0.1, -0.01, -0.05, -0.09, 0.016 * K, t=0.01)
    trigger('st', 0.04, -0.05, 0.028, w=0.01)
    prof('gm', [(-0.13, 0.06), (-0.45, 0.06), (-0.45, -0.085), (-0.22, -0.085), (-0.13, -0.05)], 0.07 * K, bev=0.016, seg=3)
    prof('pt', [(-0.23, 0.06), (-0.33, 0.06), (-0.33, 0.11), (-0.23, 0.11)], 0.08 * K, bev=0.014)
    prof('rb', [(-0.45, 0.07), (-0.475, 0.07), (-0.475, -0.09), (-0.45, -0.09)], 0.076 * K, bev=0.008)
    for s in (1, -1): box('st', 0.014 * K, 0.014, 0.2, s * 0.03 * K, -0.04, 0.6, 0.004)
    tube('rb', [(0.045 * K, -0.04, 0.25), (0.06 * K, 0.0, 0.38), (0.046 * K, 0.03, 0.46)], 0.014)
    if an:
        prof('gm', rot_pts([(0.135, -0.04), (0.205, -0.04), (0.205, -0.16), (0.135, -0.16)], -0.1, 0.17, -0.1), 0.055 * K, bev=0.012)

def g_rail(an):
    w = 0.1 * K
    b = prof('gm', [(-0.2, 0.075), (0.25, 0.075), (0.3, 0.05), (0.3, -0.075), (0.17, -0.075), (0.07, -0.075), (-0.2, -0.075)], w, bev=0.016, seg=3)
    prof('pt', [(-0.15, 0.01), (0.15, 0.01), (0.15, -0.05), (-0.15, -0.05)], 0.104 * K, bev=0.01)
    for y in (0.075, -0.035):
        r = prof('st', [(0.25, y + 0.0175), (1.19, y + 0.0175), (1.2, y), (1.19, y - 0.0175), (0.25, y - 0.0175)], 0.05 * K, bev=0.01)
    for y in (0.096, -0.056): prof('pt', [(0.27, y + 0.006), (1.17, y + 0.006), (1.17, y - 0.006), (0.27, y - 0.006)], 0.056 * K, bev=0.004)
    for i in range(5):
        c = prof('dk', [(0.345 + i * 0.18, 0.095), (0.375 + i * 0.18, 0.095), (0.375 + i * 0.18, -0.055), (0.345 + i * 0.18, -0.055)], 0.09 * K, bev=0.008)
        cyl('st', 0.006, 0.01, 0.07 * K, 0.07, 0.36 + i * 0.18, axis='x', seg=10)
    tg('rb', -0.06, -0.05, 0.13)
    guard('gm', 0.08, -0.02, -0.075, -0.11, 0.016 * K, t=0.01)
    trigger('st', 0.03, -0.075, 0.026, w=0.01)
    prof('gm', [(-0.17, 0.08), (-0.5, 0.08), (-0.5, -0.08), (-0.27, -0.08), (-0.17, -0.05)], 0.08 * K, bev=0.016, seg=3)
    prof('pt', [(-0.28, 0.08), (-0.38, 0.08), (-0.38, 0.125), (-0.28, 0.125)], 0.09 * K, bev=0.014)
    prof('rb', [(-0.5, 0.085), (-0.525, 0.085), (-0.525, -0.085), (-0.5, -0.085)], 0.086 * K, bev=0.008)
    slots(b, 4, -0.18, 0.04, 0.05, 0.012, 0.016)
    box('dk', 0.03 * K, 0.03, 0.06, 0, 0.02, 1.2, 0.008)
    tube('rb', [(0.05 * K, -0.08, 0.1), (0.07 * K, -0.05, 0.3), (0.04 * K, 0.0, 0.42)], 0.014)
    tube('rb', [(-0.05 * K, -0.08, 0.1), (-0.07 * K, -0.05, 0.3), (-0.04 * K, 0.0, 0.42)], 0.014)
    if an: prof('dk', [(0.075, -0.04), (0.165, -0.04), (0.165, -0.16), (0.075, -0.16)], 0.06 * K, bev=0.012)

def g_rocket(an):
    t = cyl('gm', 0.075 * 1.45, 1.0, 0, 0.06, 0.2, seg=28, bev=0.004, bore=0.095, bore_d=0.2)
    cyl('dk', 0.095 * 1.45, 0.06, 0, 0.06, -0.28, seg=28, r2=0.082 * 1.45, bev=0.006)
    cyl('dk', 0.08 * 1.45, 0.05, 0, 0.06, 0.68, seg=28, bev=0.006)
    for z in (0.05, 0.45): cyl('pt', 0.078 * 1.45, 0.05, 0, 0.06, z, seg=28, bev=0.004)
    for z in (-0.2, 0.2, 0.6): bandz('br', 0.079 * 1.45, z, 0.06, 0.012, seg=28)
    grip('rb', 0.02, -0.03 + 0.06 - 0.105, 0.13, 0.06 * K, rake=0.25, depth=0.07)
    prof('rb', rot_pts([(0.27, -0.06), (0.33, -0.06), (0.34, -0.17), (0.28, -0.17)], -0.2, 0.3, -0.06), 0.06 * K, bev=0.014)
    guard('gm', 0.1, 0.0, -0.045, -0.085, 0.016 * K, t=0.01)
    trigger('st', 0.06, -0.045, 0.026, w=0.01)
    for s in (1, -1): prof('dk', [(-0.065, 0.12), (-0.035, 0.12), (-0.04, 0.18), (-0.06, 0.18)], 0.012 * K, x=s * 0.02 * K, bev=0.003)
    box('dk', 0.05 * K, 0.07, 0.008, -0.1 * K, 0.1, 0.25, 0.002); box('gm', 0.03 * K, 0.04, 0.14, -0.08 * K, 0.09, 0.2, 0.006)
    box('dk', 0.02 * K, 0.04, 0.02, 0, 0.142, 0.55, 0.004)
    tube('rb', [(0.06 * K, -0.02, 0.0), (0.09 * K, 0.02, 0.15), (0.07 * K, 0.06, 0.3)], 0.014)
    if an:
        cyl('st', 0.05 * 1.45, 0.08, 0, 0.06, 0.72, seg=22)
        bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=12 if LOW else 22, radius1=0.05 * 1.45, radius2=0.004, depth=0.14)
        bmesh.ops.translate(bm, vec=(0, 0.06, 0.83), verts=bm.verts); _obj(bm, 'pt', 0.003)

GUNS = {
    'ak47': (g_ak47, ['mag']), 'm4': (g_m4, ['mag']), 'mp5': (g_mp5, ['mag']), 'm249': (g_m249, ['mag']), 'm870': (g_m870, ['pump']),
    'svd': (g_svd, ['mag']), 'm24': (g_m24, ['mag']), 'm1911': (g_1911, ['mag']), 'm9': (g_m9, ['mag']), 'm93r': (g_m93r, ['mag']),
    'revolver': (g_revolver, []), 'magnum': (g_magnum, ['mag']),
    'rifle': (g_rifle, ['mag']), 'smg': (g_smg, ['mag']), 'carbine': (g_carbine, ['mag']), 'lmg': (g_lmg, ['mag']),
    'scatter': (g_scatter, ['pump']), 'dmr': (g_dmr, ['mag']), 'rail': (g_rail, ['mag']), 'rocket': (g_rocket, ['warhead']),
}

def finish(name, coll):
    """apply modifiers (bevel, booleans), join into one object, move into Blender space, smooth by angle"""
    global parts
    obs = parts; parts = []
    if not obs: return None
    dg = bpy.context.evaluated_depsgraph_get()
    for ob in obs:
        if ob.modifiers:
            me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg)); old = ob.data
            for m in list(ob.modifiers): ob.modifiers.remove(m)
            ob.data = me; bpy.data.meshes.remove(old)
        for cn in ob.get('_cutters', []):
            c = bpy.data.objects.get(cn)
            if c: bpy.data.objects.remove(c, do_unlink=True)
    with bpy.context.temp_override(active_object=obs[0], selected_editable_objects=obs, selected_objects=obs):
        bpy.ops.object.join()
    ob = obs[0]; ob.name = name; ob.data.name = name
    for c in list(ob.users_collection): c.objects.unlink(ob)
    coll.objects.link(ob)
    ob.data.transform(G2B)
    # bevelled parts carry hardened custom normals (flat faces stay flat, the bevels shade round); the rest
    # (cylinders, hoses, unbevelled parts) is smoothed by angle
    if not ob.data.has_custom_normals:
        for p in ob.data.polygons: p.use_smooth = True
        ob.data.set_sharp_from_angle(angle=math.radians(42))
    bake_ao(ob)
    return ob

def bake_ao(ob, dist=0.035):
    """ambient occlusion per vertex corner (Cycles bake) -> colour attribute 'ao' (exported as COLOR_0):
    darkens the inside of ports, slots, the gap under a rail or behind a trigger guard. Only this object is visible
    while it bakes (all guns sit on the origin)."""
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 64
    if sc.world is None: sc.world = bpy.data.worlds.new('w')
    sc.world.light_settings.distance = dist; sc.render.bake.target = 'VERTEX_COLORS'
    ca = ob.data.color_attributes.new('ao', 'FLOAT_COLOR', 'CORNER'); ob.data.color_attributes.active_color = ca
    hidden = [o for o in bpy.data.objects if o is not ob and not o.hide_render]
    for o in hidden: o.hide_render = True
    for o in bpy.context.view_layer.objects: o.select_set(False)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bpy.ops.object.bake(type='AO')
    for o in hidden: o.hide_render = False
    ob.select_set(False)

def build_gun(gid, low, coll):
    """body = everything built with an=False; the moving part = what an=True adds on top"""
    global LOW, parts
    LOW = low; suf = '_lo' if low else ''
    fn, anim = GUNS[gid]
    fn(False); n_body = len(parts)
    body = finish(gid + suf, coll)
    res = {gid + suf: body}
    if anim:
        fn(True)
        extra = parts[n_body:]
        for ob in parts[:n_body]:  # discard the repeated body parts
            for cn in ob.get('_cutters', []):
                c = bpy.data.objects.get(cn)
                if c: bpy.data.objects.remove(c, do_unlink=True)
            bpy.data.objects.remove(ob, do_unlink=True)
        parts = extra
        res[gid + '_' + anim[0] + suf] = finish(gid + '_' + anim[0] + suf, coll)
    return res

def main(out_glb, out_blend=None, only=None):
    for ob in list(bpy.data.objects): bpy.data.objects.remove(ob, do_unlink=True)
    for c in list(bpy.data.collections): bpy.data.collections.remove(c)
    stats = {}
    for low in (False, True):
        coll = bpy.data.collections.new('guns_lo' if low else 'guns'); bpy.context.scene.collection.children.link(coll)
        for gid in GUNS:
            if only and gid not in only: continue
            for k, ob in build_gun(gid, low, coll).items():
                if ob: stats[k] = len(ob.data.loop_triangles) if ob.data.calc_loop_triangles() is None else 0
    # leftover cutters / temp objects
    for ob in list(bpy.data.objects):
        if not ob.users_collection or ob.users_collection[0] == bpy.context.scene.collection: bpy.data.objects.remove(ob, do_unlink=True)
    bpy.ops.object.select_all(action='DESELECT')
    for ob in bpy.data.objects: ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=out_glb, export_format='GLB', use_selection=True, export_texcoords=False, export_normals=True,
                              export_materials='EXPORT', export_yup=True, export_apply=True, export_tangents=False, export_attributes=False,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False)
    if out_blend:
        # lay the guns out in a grid so the .blend is easy to look at (the export above used the origin of each gun)
        for i, ob in enumerate(o for o in bpy.data.objects):
            lo = ob.name.endswith('_lo'); base = ob.name.replace('_lo', '').split('_')[0]
            j = list(GUNS).index(base)
            ob.location = ((j % 5) * 1.8 + (0.9 if lo else 0) * 0, -(j // 5) * 0.6 - (3.2 if lo else 0), 0)
            if lo: ob.hide_set(True)
        bpy.ops.wm.save_as_mainfile(filepath=out_blend)
    return stats

if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    out = argv[0] if argv else 'public/models/guns.glb'
    blend = argv[1] if len(argv) > 1 else None
    only = argv[2].split(',') if len(argv) > 2 else None
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    st = main(os.path.abspath(out), os.path.abspath(blend) if blend else None, only)
    print('TRIS', st)
