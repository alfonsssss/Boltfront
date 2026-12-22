# Cover art for Squad Assault, rendered with Cycles from the game's own soldier and guns (more segments than in the game).
#   python3 marketing/cover/scene.py <land|port|square> hero <scale %> <samples> <out.png>
# needs /tmp/guns.blend (tools/blender/build.sh guns). title.cjs puts the layers and the title together.
import sys, os, math, random
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'); sys.path.insert(0, os.path.join(ROOT, 'tools/blender'))
import lib; from lib import *; import soldier as S
fmt, _, scale, samples, out = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), sys.argv[5]
reset(); lib.load_textures(); sc = bpy.context.scene; random.seed(5)

# smoother parts than the game uses
_loft, _box = Model.loft, Model.box
def loft(s, tex, col, rings, seg=10, *a, **k): return _loft(s, tex, col, rings, seg * 4, *a, **k)
def box(s, tex, col, size, p, r=(0, 0, 0), bevel=0.03, solid=False, taper=1.0, seg=1, **k): return _box(s, tex, col, size, p, r, max(bevel, .006), solid, taper, 4, **k)
Model.loft, Model.box = loft, box

def emis(name, col, st):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (0, 0, 0, 1); b.inputs['Emission Color'].default_value = srgb(col) + [1]; b.inputs['Emission Strength'].default_value = st; return m
def surface():  # cloth weave and scratches on the shared materials
    for t, m in lib._m.items():
        nt = m.node_tree; b = nt.nodes['Principled BSDF']; metal = t == 'metal'
        b.inputs['Roughness'].default_value = .42 if metal else .85
        if metal: b.inputs['Coat Weight'].default_value = .25
        tc = nt.nodes.new('ShaderNodeTexCoord'); n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 60 if metal else 22; n.inputs['Detail'].default_value = 6
        if not metal: n.inputs['Distortion'].default_value = 1.2
        bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .12 if metal else .45; bp.inputs['Distance'].default_value = .012
        nt.links.new(tc.outputs['Object'], n.inputs['Vector']); nt.links.new(n.outputs[0], bp.inputs['Height']); nt.links.new(bp.outputs[0], b.inputs['Normal'])

def look(o, d, up=(0, 1, 0)):  # game-space frame with +z along d
    z = Vector(d).normalized(); x = Vector(up).cross(z).normalized(); y = z.cross(x); return Matrix.Translation(Vector(o)) @ Matrix((x, y, z)).transposed().to_4x4()
def limb(a0, b0, A, B):  # moves the rest bone a0->b0 onto A->B
    q = (Vector(b0) - Vector(a0)).rotation_difference(B - A); return Matrix.Translation(A) @ q.to_matrix().to_4x4() @ Matrix.Translation(-Vector(a0))
def ik(A, C, l1, l2, pole):
    d = C - A; L = min(d.length, (l1 + l2) * .999); n = d.normalized(); a = (l1 * l1 - l2 * l2 + L * L) / (2 * L); h = math.sqrt(max(l1 * l1 - a * a, 0)); p = (pole - n * pole.dot(n)).normalized(); return A + n * a + p * h, A + n * L

def man(pal, kit, name, rot, gunM, gun, handA, handB, extra=None, M=Matrix()):
    """rot: body angles; gunM: gun frame in body space; handA/B: grip points on the gun for the trigger hand (-x side) and the support hand"""
    m = S.soldier(S.PAL[pal], kit, name)
    if extra: extra(m)
    ob = m.join(ao=True, rays=24, aod=.3, floor=False, keep_bones=True, subdiv=0)
    par = {'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck'}
    for s in 'LR': par.update({'leg' + s: 'hips', 'shin' + s: 'leg' + s, 'foot' + s: 'shin' + s})
    W = {}
    def w(b):
        if b not in W:
            R = Matrix.Translation(Vector(S.J[b])) @ Euler([math.radians(a) for a in rot.get(b, (0, 0, 0))], 'YXZ').to_matrix().to_4x4() @ Matrix.Translation(-Vector(S.J[b])); W[b] = w(par[b]) @ R if b in par else R
        return W[b]
    for s, H, pole in (('L', handA, Vector((-.8, -.7, -.1))), ('R', handB, Vector((.55, -1, .1)))):
        A = w('chest') @ Vector(S.J['arm' + s]); wrist = gunM @ Vector(H[0]); l1 = (Vector(S.J['fore' + s]) - Vector(S.J['arm' + s])).length; l2 = (Vector(S.J['hand' + s]) - Vector(S.J['fore' + s])).length
        E, C = ik(A, wrist, l1, l2, pole); W['arm' + s] = limb(S.J['arm' + s], S.J['fore' + s], A, E); W['fore' + s] = limb(S.J['fore' + s], S.J['hand' + s], E, C)
        W['hand' + s] = Matrix.Translation(C) @ (gunM.to_3x3() @ Euler([math.radians(a) for a in H[1]], 'YXZ').to_matrix()).to_4x4() @ Matrix.Translation(-Vector(S.J['hand' + s]))
    inv = G2B.inverted(); names = {g.index: g.name for g in ob.vertex_groups}
    for v in ob.data.vertices: v.co = G2B @ (M @ w(names[v.groups[0].group]) @ (inv @ v.co))
    ob.data.update(); ob.data.set_sharp_from_angle(angle=math.radians(40))
    with bpy.data.libraries.load('/tmp/guns.blend') as (a, b): b.objects = gun
    col = {'gm': '#1c1f23', 'st': '#6b7178', 'dk': '#101214', 'rb': '#17181b', 'pt': '#1c1f23', 'wd': '#9a4c1c', 'pl': '#17191c', 'bk': '#1e2226'}
    for g in b.objects:
        sc.collection.objects.link(g); g.hide_set(False)
        for ms in g.material_slots:
            if not ms.material: continue
            k = ms.material.name.split('.')[0]; bs = ms.material.node_tree.nodes['Principled BSDF']; bs.inputs['Base Color'].default_value = srgb(col.get(k, '#444444')) + [1]; bs.inputs['Metallic'].default_value = .2 if k in ('gm', 'st', 'dk', 'bk') else 0; bs.inputs['Roughness'].default_value = .5
        g.matrix_world = G2B @ M @ gunM @ G2B.inverted()
    return ob, w

def visor(m):  # larger goggles with a lit lens, the one thing that must read at thumbnail size
    for q in m.parts[:]:
        if q['bone'] == 'head' and q['tex'] == 'metal' and abs(q.dimensions[0] - .128) < .01: m.parts.remove(q); bpy.data.objects.remove(q, do_unlink=True)

def drone(M, s=1.0):
    m = Model('drone'); D, C = '#23272d', '#e8661c'
    m.box('metal', D, (.12, .06, .34), (0, 0, 0), bevel=.015); m.box('metal', C, (.09, .05, .2), (0, .055, -.03), bevel=.015); m.box('metal', '#3b4148', (.07, .07, .07), (0, .0, .2), (-20, 0, 0), .015)
    m.cyl('metal', '#0c0d10', .026, .03, (0, .012, .245), (70, 0, 0), 12)
    for sx in (-1, 1):
        for sz in (-1, 1):
            m.tube('metal', D, (sx * .04, 0, sz * .08), (sx * .27, .01, sz * .25), .016, 10); m.cyl('metal', '#8b9198', .032, .05, (sx * .27, .03, sz * .25), seg=8)
            for a in range(3):
                t = math.radians(a * 120 + sx * 20 + sz * 35); m.box('metal', C if a == 0 else '#3b4148', (.028, .006, .15), (sx * .27 + math.sin(t) * .085, .06, sz * .25 + math.cos(t) * .085), (14, math.degrees(t), 0), .002)
    m.loft('metal', '#5f6a3f', [(0, -.22, 0, .02, .02), (0, -.12, 0, .055, .055), (0, .06, 0, .055, .055), (0, .2, 0, .012, .012)], 8, (0, -.085, .06), (90, 0, 0)); m.box('metal', D, (.13, .015, .03), (0, -.03, .02), bevel=.004)
    m.tube('metal', '#15171b', (0, .05, -.16), (0, .2, -.22), .005, 6)
    o = m.join(ao=False, subdiv=0); o.data.set_sharp_from_angle(angle=math.radians(40)); o.matrix_world = G2B @ M @ Matrix.Scale(s, 4) @ G2B.inverted()
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.024 * s); e = bpy.context.object; e.data.materials.append(emis('dl', '#ff2a10', 9)); e.matrix_world = G2B @ M @ Matrix.Translation((0, .017 * s, .262 * s)) @ G2B.inverted()
    return o

P = {'land': dict(res=(1920, 1080), lens=31, eye=(.10, 1.16, 1.90), at=(.30, 1.47, 0)),
     'port': dict(res=(800, 1200), lens=52, eye=(.12, 1.12, 1.95), at=(.10, 1.46, 0)),
     'square': dict(res=(800, 800), lens=59, eye=(.12, 1.16, 1.90), at=(.075, 1.51, 0))}[fmt]
def light(kind, p, at, col, e, size=1.0):
    d = bpy.data.lights.new('l', kind); d.energy = e; d.color = srgb(col)
    if kind == 'AREA': d.size = size
    o = bpy.data.objects.new('l', d); sc.collection.objects.link(o); a, b = G2B @ Vector(p), G2B @ Vector(at); o.location = a; o.rotation_euler = (b - a).to_track_quat('-Z', 'Y').to_euler(); return o
wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; bg = wd.node_tree.nodes['Background']; bg.inputs[0].default_value = (.35, .55, .95, 1); bg.inputs[1].default_value = .55
if True:
    gM = look((-.10, 1.365, .29), (.56, -.01, .83) if fmt == 'land' else (.40, -.03, .92), (.12, 1, 0))
    ob, w = man('tide', 'pilot', 'hero', {'hips': (6, -14, 0), 'spine': (10, -6, 0), 'chest': (12, -24, 6), 'neck': (-6, 12, 0), 'head': (-12, 24, -7)}, gM, ['ak47', 'ak47_mag'],
                ((-.02, -.02, -.06), (-70, 0, 0)), ((.0, -.09, .40), (-90, 0, 0)), visor)
    HM = w('head')
    bpy.ops.mesh.primitive_cube_add(size=1); v = bpy.context.object; v.scale = (.134, .012, .042); bpy.ops.object.transform_apply(scale=True)
    b = v.modifiers.new('b', 'BEVEL'); b.width = .005; b.segments = 4; v.matrix_world = G2B @ HM @ Matrix.Translation((0, 1.722, .1225)) @ G2B.inverted()
    lm = emis('lens', '#12b8ff', 1.7); v.data.materials.append(lm); lm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .05; lm.node_tree.nodes['Principled BSDF'].inputs['Coat Weight'].default_value = 1
    light('AREA', (2.2, 2.6, 2.6), (0, 1.5, 0), '#fff4e4', 190, 1.2)      # key, front and to one side
    light('AREA', (-1.3 if fmt == 'land' else -.5, 2.5, -2.4), (0, 1.5, 0), '#ff7a1c', 520, 1.2)    # explosion rim
    light('AREA', (2.0, 2.6, -1.8), (0, 1.5, 0), '#ff9a3c', 260, 1.0)
    light('AREA', (-2.4, 1.2, 1.8), (0, 1.4, 0), '#38b6ff', 70, 1.5)      # cool fill
    if fmt == 'land': drone(look((1.20, 2.10, -.35), (-.5, -.42, 1), (-.3, 1, 0)), 1.0)
    elif fmt == 'square': drone(look((.47, 1.98, -.2), (-.4, -.42, 1), (-.3, 1, 0)), .68)
    else: drone(look((.33, 2.17, -.2), (-.4, -.42, 1), (-.3, 1, 0)), .75)
    m = Model('chunks')  # pieces of wall in the air
    for i in range(26):
        a = random.uniform(0, 6.28); d = random.uniform(-4.5, .4); rr = random.uniform(1.0, 2.6) * (1 + max(0, -d) * .35); z = random.uniform(.05, .17) * (1 if d < -1 else .55)
        m.box('concrete' if i % 3 else 'plaster', '#b9ac98' if i % 3 else '#e2c79c', (z * random.uniform(.7, 1.7), z * random.uniform(.5, 1), z * random.uniform(.7, 1.6)), (math.cos(a) * rr * 1.5, 1.55 + math.sin(a) * rr * .8, d), tuple(random.uniform(0, 360) for _ in range(3)), .01, taper=random.uniform(.5, .9))
    m.join(ao=False, subdiv=0)
surface()
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = P['lens']
e, t = G2B @ Vector(P['eye']), G2B @ Vector(P['at']); cam.location = e; q = (t - e).to_track_quat('-Z', 'Y'); cam.rotation_euler = (q @ Euler((0, 0, math.radians(-3))).to_quaternion()).to_euler()
sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 4; sc.render.film_transparent = True
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - High Contrast'; sc.view_settings.exposure = .3
sc.render.resolution_x, sc.render.resolution_y = P['res']; sc.render.resolution_percentage = scale; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.filepath = os.path.abspath(out)
bpy.ops.render.render(write_still=True)
