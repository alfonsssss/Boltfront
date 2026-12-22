# Small modelling toolkit on top of bpy shared by the map kit, soldiers and vehicles.
# Everything is authored in game space (metres, x right, y up, z forward) and turned into Blender's z-up space on creation,
# so the glTF exporter (y-up) gives back the same numbers.
import bpy, bmesh, math, os, sys
from mathutils import Matrix, Vector, Euler
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
G2B = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
TILE = {'plaster': 4, 'stone': 2.4, 'concrete': 4, 'rooftile': 2.4, 'planks': 1.8, 'corrugated': 2.4, 'metal': 3, 'paving': 2.6, 'canvas': 2, 'louver': 1.2, 'rock': 5, 'dirt': 5, 'snow': 6, 'ash': 6, 'sand': 6, 'grass': 5}
def srgb(h):
    if not isinstance(h, str): return list(h)  # already linear (role markers of the soldiers)
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]

class Model:
    """collects bevelled parts; join() merges them into one mesh with box-projected UVs, vertex colours and baked AO"""
    def __init__(s, name): s.name = name; s.parts = []; s.solids = []; s.M = Matrix(); s.trim = None  # trim: (texture, colour) of door and window frames instead of wood and stone
    def _add(s, bm, tex, col, bevel, m, seg=1, smooth=None, bone=None):
        me = bpy.data.meshes.new('p'); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(me); bm.free()
        ob = bpy.data.objects.new('p', me); bpy.context.scene.collection.objects.link(ob)
        ob.matrix_world = Matrix(); me.transform(s.M @ m)
        if (s.M @ m).determinant() < 0: me.flip_normals()
        if bevel:
            md = ob.modifiers.new('b', 'BEVEL'); md.width = bevel; md.segments = seg; md.limit_method = 'ANGLE'; md.angle_limit = math.radians(35); md.use_clamp_overlap = True
        ob['tex'] = tex; ob['col'] = srgb(col); ob['smooth'] = -1 if smooth is None else smooth; ob['bone'] = bone or ''
        s.parts.append(ob); return ob
    @staticmethod
    def tr(p=(0, 0, 0), r=(0, 0, 0), sc=(1, 1, 1)): return Matrix.Translation(Vector(p)) @ Euler([math.radians(a) for a in r], 'YXZ').to_matrix().to_4x4() @ Matrix.Diagonal((*sc, 1))
    def box(s, tex, col, size, p, r=(0, 0, 0), bevel=0.03, solid=False, taper=1.0, seg=1, **k):
        bm = bmesh.new(); w, h, d = size
        v = [bm.verts.new((x * w / 2 * (taper if y > 0 else 1), y * h / 2, z * d / 2 * (taper if y > 0 else 1))) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
        for f in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)): bm.faces.new([v[i] for i in f])
        if solid: s.solid(p, size, r[1])
        return s._add(bm, tex, col, min(bevel, min(size) * .35), s.tr(p, r), seg, **k)
    def solid(s, p, size, ry=0, kind='b'):
        """collision box (kind b) or ramp rising along local +z (kind r; o = open treads, room to stand under)"""
        s.solids.append([kind] + [round(v, 3) for v in (*p, size[0] / 2, size[1] / 2, size[2] / 2, math.radians(ry))])
    def prism(s, tex, col, pts, width, p=(0, 0, 0), r=(0, 0, 0), bevel=0.03, seg=1, **k):
        """profile [(z, y)] extruded along x"""
        bm = bmesh.new(); a = [bm.verts.new((-width / 2, y, z)) for z, y in pts]; b = [bm.verts.new((width / 2, y, z)) for z, y in pts]; n = len(pts)
        bm.faces.new(a); bm.faces.new(b[::-1])
        for i in range(n): bm.faces.new((a[i], b[i], b[(i + 1) % n], a[(i + 1) % n]))
        return s._add(bm, tex, col, bevel, s.tr(p, r), seg, **k)
    def loft(s, tex, col, rings, seg=10, p=(0, 0, 0), r=(0, 0, 0), cap=True, bevel=0, bones=None, **k):
        """rings: [(cx, cy, cz, rx, rz, power=2)] superellipses around y, joined bottom to top"""
        bm = bmesh.new(); R = []
        for q in rings:
            cx, cy, cz, rx, rz = q[:5]; pw = q[5] if len(q) > 5 else 2.0; ring = []
            for i in range(seg):
                a = 2 * math.pi * (i + .5) / seg; c, sn = math.cos(a), math.sin(a)
                ring.append(bm.verts.new((cx + rx * math.copysign(abs(c) ** (2 / pw), c), cy, cz + rz * math.copysign(abs(sn) ** (2 / pw), sn))))
            R.append(ring)
        for a, b in zip(R, R[1:]):
            for i in range(seg): bm.faces.new((a[i], b[i], b[(i + 1) % seg], a[(i + 1) % seg]))
        if cap: bm.faces.new(R[0]); bm.faces.new(R[-1][::-1])
        k.setdefault('smooth', 50); return s._add(bm, tex, col, bevel, s.tr(p, r), 1, **k)
    def cyl(s, tex, col, rad, h, p, r=(0, 0, 0), seg=10, rad2=None, bevel=0.02, **k):
        r2 = rad if rad2 is None else rad2
        return s.loft(tex, col, [(0, -h / 2, 0, rad, rad), (0, h / 2, 0, r2, r2)], seg, p, r, bevel=bevel, **k)
    def tube(s, tex, col, a, b, rad, seg=6, **k):
        a, b = Vector(a), Vector(b); d = b - a; q = Vector((0, 1, 0)).rotation_difference(d.normalized())
        bm = bmesh.new(); R = []
        for y in (0, d.length): R.append([bm.verts.new((rad * math.cos(2 * math.pi * i / seg), y, rad * math.sin(2 * math.pi * i / seg))) for i in range(seg)])
        for i in range(seg): bm.faces.new((R[0][i], R[1][i], R[1][(i + 1) % seg], R[0][(i + 1) % seg]))
        bm.faces.new(R[0]); bm.faces.new(R[1][::-1]); k.setdefault('smooth', 50)
        return s._add(bm, tex, col, 0, Matrix.Translation(a) @ q.to_matrix().to_4x4(), **k)
    def wall(s, tex, col, a, b, h, t=0.3, y=0, holes=(), solid=True, frame='#6d5a48', shut=None, sill=True, bevel=0.02):
        """wall from a=(x,z) to b=(x,z); holes: (centre along wall, width, bottom, top); solids and visuals share the pieces"""
        ax, az = a; bx, bz = b; L = math.hypot(bx - ax, bz - az); ux, uz = (bx - ax) / L, (bz - az) / L; ry = math.degrees(math.atan2(-uz, ux))
        def seg(u0, u1, y0, y1, so=True):
            if u1 - u0 < .02 or y1 - y0 < .02: return
            um = (u0 + u1) / 2; s.box(tex, col, (u1 - u0, y1 - y0, t), (ax + ux * um, y + (y0 + y1) / 2, az + uz * um), (0, ry, 0), 0, solid=solid and so)
        u = 0
        for c, w, y0, y1 in sorted(holes):
            seg(u, c - w / 2, 0, h); seg(c - w / 2, c + w / 2, 0, y0); seg(c - w / 2, c + w / 2, y1, h); u = c + w / 2
            pos = lambda du, yy, dn=0: (ax + ux * (c + du) - uz * dn, y + yy, az + uz * (c + du) + ux * dn)
            f = .1
            for du in (-w / 2 - .02, w / 2 + .02): s.box(s.trim[0] if s.trim else 'planks', s.trim[1] if s.trim else frame, (f, y1 - y0 + .1, t + .08), pos(du, (y0 + y1) / 2), (0, ry, 0), .015)
            if s.trim: s.box(*s.trim, (w + .24, .1, t + .08), pos(0, y1 + .05), (0, ry, 0), .015)
            else: s.box('stone', '#e9dfca', (w + .5, .22, t + .1), pos(0, y1 + .1), (0, ry, 0), .02)
            if y0 > .1 and sill: s.box(*(s.trim or ('stone', '#e9dfca')), (w + .3, .1, t + (.12 if s.trim else .26)), pos(0, y0 - .04), (0, ry, 0), .02)
            if shut and y0 > .1:
                for sg in (-1, 1):
                    for dn in (shut[1],): s.box('louver', shut[0], (w / 2, y1 - y0, .06), pos(sg * (w * .75 + .06), (y0 + y1) / 2, dn * (t / 2 + .05)), (0, ry, 0), .01)
        seg(u, L, 0, h)
    def join(s, ao=True, aod=2.2, rays=24, floor=True, keep_bones=False, subdiv=2.6, lo=False, keep=False):
        """merge parts -> object with materials per texture layer, UV in tiles, corner colours (tint * AO)"""
        dg = bpy.context.evaluated_depsgraph_get(); V = []; F = []; FT = []; FC = []; FS = []; VB = []; bmA = bmesh.new()
        for ob in s.parts:
            bm = bmesh.new()
            if lo:
                d = sorted(ob.dimensions)
                if d[2] < .7 or d[1] < .28: bm.free(); continue
                bm.from_mesh(ob.data)
            else: ev = ob.evaluated_get(dg); me = ev.to_mesh(); bm.from_mesh(me); ev.to_mesh_clear()
            if subdiv:
                for _ in range(3):
                    es = [e for e in bm.edges if e.calc_length() > subdiv]
                    if not es: break
                    bmesh.ops.subdivide_edges(bm, edges=es, cuts=1, use_grid_fill=True)
            o = len(V); bm.verts.ensure_lookup_table()
            for v in bm.verts: V.append(v.co.copy()); VB.append(ob['bone'])
            for f in bm.faces: F.append([o + v.index for v in f.verts]); FT.append(ob['tex']); FC.append(tuple(ob['col'])); FS.append(ob['smooth'])
            bm.free()
        me = bpy.data.meshes.new(s.name); me.from_pydata(V, [], F); me.update()
        texs = sorted(set(FT)); ti = {t: i for i, t in enumerate(texs)}
        for t in texs: me.materials.append(mat(t))
        uv = me.uv_layers.new(name='UVMap'); ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
        occ = {}
        if ao:
            FF = F; VV = V
            if floor:
                k = 40; n = len(V); VV = V + [Vector((x, -.12, z)) for x, z in ((-k, -k), (-k, k), (k, k), (k, -k))]; FF = F + [[n, n + 1, n + 2, n + 3]]
            bvh = BVHTree.FromPolygons(VV, FF); D = hemi(rays)
        for i, poly in enumerate(me.polygons):
            poly.material_index = ti[FT[i]]; poly.use_smooth = FS[i] >= 0; n = poly.normal; T = TILE.get(FT[i], 3)
            a = max(range(3), key=lambda q: abs(n[q])); c = poly.center
            hyp = math.hypot(n.x, n.z)
            for li in poly.loop_indices:
                vi = me.loops[li].vertex_index; p = V[vi]
                if hyp > .25: # project along the face so slanted roofs and turned walls keep their texture scale
                    tx, tz = n.z / hyp, -n.x / hyp; u = p.x * tx + p.z * tz; w = p.y if abs(n.y) < .3 else (p.y / hyp if hyp > .3 else p.z)
                else: u, w = p.x, p.z
                uv.data[li].uv = (u / T, w / T)
                k = 1.0
                if ao:
                    key = (vi, round(n.x, 1), round(n.y, 1), round(n.z, 1))
                    if key not in occ:
                        o = p.lerp(c, .06) + n * .02; q = Vector((0, 1, 0)).rotation_difference(n); h = 0
                        for d in D:
                            r = bvh.ray_cast(o, q @ d, aod)
                            if r[0] is not None and r[1].dot(q @ d) < 0: h += 1 - r[3] / aod * .6  # back faces = the corner sits inside another part
                        occ[key] = 1 - .8 * h / len(D)
                    k = occ[key]
                cc = FC[i]; ca.data[li].color = (cc[0] * k, cc[1] * k, cc[2] * k, 1)
        for v in me.vertices: v.co = G2B @ v.co
        ob = bpy.data.objects.new(s.name + ('_lo' if lo else ''), me); bpy.context.scene.collection.objects.link(ob)
        if any(x >= 0 for x in FS): me.set_sharp_from_angle(angle=math.radians(50))
        if keep_bones:
            for bn in sorted(set(VB)):
                g = ob.vertex_groups.new(name=bn); g.add([i for i, b in enumerate(VB) if b == bn], 1, 'REPLACE')
        if not keep:
            for q in s.parts: bpy.data.objects.remove(q, do_unlink=True)
            s.parts = []
        me.update(); s.ob = ob; return ob
def hemi(n):
    out = []
    for i in range(n):
        y = math.sqrt(1 - (i + .5) / n); r = math.sqrt(1 - y * y); a = i * 2.39996; out.append(Vector((r * math.cos(a), y, r * math.sin(a))))
    return out
_m = {}
TEXIMG = None
def mat(t):
    if t in _m: return _m[t]
    m = bpy.data.materials.new(t); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = .82
    at = nt.nodes.new('ShaderNodeVertexColor'); at.layer_name = 'Color'
    if TEXIMG and t in TEXIMG:
        im = nt.nodes.new('ShaderNodeTexImage'); im.image = TEXIMG[t]; mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1
        nt.links.new(im.outputs[0], mx.inputs[6]); nt.links.new(at.outputs[0], mx.inputs[7]); nt.links.new(mx.outputs[2], b.inputs['Base Color'])
    else: nt.links.new(at.outputs[0], b.inputs['Base Color'])
    _m[t] = m; return m
def load_textures():
    global TEXIMG
    import textures, numpy as np
    TEXIMG = {}
    for k, a in textures.make().items():
        im = bpy.data.images.new(k, 512, 512); buf = np.ones((512, 512, 4), np.float32); buf[..., :3] = np.clip(a[::-1], 0, 1); im.pixels.foreach_set(buf.ravel()); im.pack(); TEXIMG[k] = im
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); _m.clear()
