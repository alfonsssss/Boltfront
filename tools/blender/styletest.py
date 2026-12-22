# Phase 0: the same motif (soldier, rifle, house, ground) in three art directions.   python tools/blender/styletest.py <a|b|c> out.png
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib; from lib import *; import soldier as S, random
which, out = sys.argv[1], sys.argv[2]; reset()
if which == 'a': lib.load_textures()
sc = bpy.context.scene
def house():
    m = Model('house'); pl = {'a': '#f3dfbd', 'b': '#e9b44c', 'c': '#efe6d2'}[which]; sh = {'a': '#3f7f86', 'b': '#1f5673', 'c': '#1b1b22'}[which]; rf = {'a': '#ffffff', 'b': '#c8452f', 'c': '#d2352b'}[which]
    w, d, h = 7, 6, 3.1
    for y in (0, h):
        gr = y == 0
        m.wall('plaster', pl, (-w / 2, d / 2), (w / 2, d / 2), h, y=y, holes=[(1.6, 1.2, 0 if gr else .9, 2.2), (5, 1.1, 1, 2.2)] if gr else [(1.8, 1.0, .9, 2.2), (5, 1.0, .9, 2.2)], shut=(sh, 1))
        m.wall('plaster', pl, (w / 2, d / 2), (w / 2, -d / 2), h, y=y, holes=[(3, 1.1, 1, 2.2)], shut=(sh, 1))
        m.wall('plaster', pl, (w / 2, -d / 2), (-w / 2, -d / 2), h, y=y); m.wall('plaster', pl, (-w / 2, -d / 2), (-w / 2, d / 2), h, y=y, holes=[(3, 1.1, 1, 2.2)], shut=(sh, 1))
        m.box('planks', '#b59a78', (w, .2, d), (0, y + h - .05, 0))
    for x in (-1, 1):
        for z in (-1, 1): m.box('stone', '#dccfb4' if which != 'c' else '#cfc6b2', (.5, 2 * h, .5), (x * w / 2, h, z * d / 2))
    m.box('stone', '#d6c8ac', (w + .42, .5, d + .42), (0, .2, 0))
    a = 27; L = (d / 2 + .5) / math.cos(math.radians(a))
    for z in (-1, 1): m.box('rooftile', rf, (w + .9, .16, L), (0, 2 * h + math.tan(math.radians(a)) * (d / 2 - (d / 2 - .5) / 2) - .05, z * (d / 2 + .5) / 2), (z * a, 0, 0))
    for x in (-w / 2, w / 2): m.prism('plaster', pl, [(-d / 2, 0), (d / 2, 0), (0, math.tan(math.radians(a)) * d / 2)], .3, (x, 2 * h, 0))
    m.box('canvas', {'a': '#c9563a', 'b': '#f2efe6', 'c': '#d2352b'}[which], (2.6, .06, 1.5), (-1.9, 2.75, d / 2 + .75), (18, 0, 0))
    for x in (-3.1, -.7): m.tube('metal', '#4a4a4a', (x, 0, d / 2 + 1.4), (x, 2.5, d / 2 + 1.4), .04)
    return m.join(ao=which != 'c', subdiv=1.5 if which == 'a' else 0)
def props():
    m = Model('props')
    for i, (x, z, s) in enumerate([(2.6, 5.0, 1), (3.7, 5.3, .8), (2.9, 5.05, .7)]):
        m.box('planks', '#c9a878', (s, s, s), (x, s / 2 + (1 if i == 2 else 0), z), (0, 12 * i, 0), .03)
    for i in range(9): m.loft('canvas', '#b9a67e' if which != 'c' else '#cfc6b2', [(0, -.33, 0, .12, .10), (0, -.2, 0, .18, .13), (0, .2, 0, .18, .13), (0, .33, 0, .12, .10)], 8, (-3.6 + (i % 5) * .62 + (i // 5) * .3, .13 + (i // 5) * .24, 5.3), (0, 0, 90))
    return m.join(ao=which != 'c', subdiv=0)
house(); props()
P = dict(S.PAL['tide']); P2 = dict(S.PAL['ember'])
def man(P, x, z, ry, nm):
    m = S.soldier(P, 'heavy' if which == 'b' else 'pilot', nm); ob = m.join(ao=which != 'c', rays=16, aod=.35, floor=False, keep_bones=True, subdiv=0)
    w = S.pose(ob, {'hips': (0, 18, 0), 'spine': (6, 0, 0), 'chest': (8, 6, 0), 'head': (-4, -22, 0), 'armR': (-12, 0, 30), 'foreR': (-105, -30, 0), 'armL': (-52, 10, 0), 'foreL': (-62, 34, 0), 'legL': (-30, 0, -4), 'shinL': (38, 0, 0), 'legR': (16, 0, 6), 'shinR': (22, 0, 0), 'footR': (-20, 0, 0)})
    ob.matrix_world = G2B @ (Matrix.Translation((x, -.04, z)) @ Matrix.Rotation(math.radians(ry), 4, 'Y')) @ G2B.inverted(); return ob, w
def gun(ob, w):
    with bpy.data.libraries.load('/tmp/guns.blend') as (a, b): b.objects = ['ak47', 'ak47_mag']
    col = {'gm': '#33373c', 'st': '#6f757b', 'dk': '#1d2024', 'rb': '#17181b', 'pt': '#33373c', 'br': '#8d6a35', 'ln': '#123048', 'wh': '#9da2a6', 'wd': '#8a4f28', 'pl': '#24272b', 'bk': '#4b5157'}
    for g in b.objects:
        sc.collection.objects.link(g)
        for ms in g.material_slots:
            if not ms.material: continue
            k = ms.material.name.split('.')[0]; bs = ms.material.node_tree.nodes['Principled BSDF']; bs.inputs['Base Color'].default_value = srgb(col.get(k, '#444444')) + [1]; bs.inputs['Metallic'].default_value = .5 if k in ('gm', 'st', 'dk', 'bk') and which == 'a' else 0; bs.inputs['Roughness'].default_value = .42
        h = w('handR') @ Vector((.215, .835, .02)); g.matrix_world = ob.matrix_world @ G2B @ (Matrix.Translation(h) @ Matrix.Rotation(math.radians(-6), 4, 'Y') @ Matrix.Scale(.78, 4)) @ G2B.inverted()
a, w = man(P, -.55, 9.0, 20, 'tide'); gun(a, w)
b, w = man(P2, 3.4, 6.3, -160, 'ember'); gun(b, w)
# ground
bpy.ops.mesh.primitive_grid_add(x_subdivisions=60, y_subdivisions=60, size=60); g = bpy.context.object; random.seed(3)
from mathutils import noise
for v in g.data.vertices: v.co.z = .5 * noise.noise(v.co * .12) * min(1, max(0, (abs(v.co.x) - 7) / 6)) - .02
gm = bpy.data.materials.new('g'); gm.use_nodes = True; nt = gm.node_tree; bs = nt.nodes['Principled BSDF']; bs.inputs['Roughness'].default_value = .95
if which == 'a':
    tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.35, .35, .35); nt.links.new(tc.outputs['Object'], mp.inputs[0])
    def ti(k): t = nt.nodes.new('ShaderNodeTexImage'); t.image = lib.TEXIMG[k]; nt.links.new(mp.outputs[0], t.inputs[0]); return t.outputs[0]
    ns = nt.nodes.new('ShaderNodeTexNoise'); ns.inputs['Scale'].default_value = .25; nt.links.new(tc.outputs['Object'], ns.inputs['Vector']); rp = nt.nodes.new('ShaderNodeValToRGB'); rp.color_ramp.elements[0].position = .45; rp.color_ramp.elements[1].position = .56; nt.links.new(ns.outputs[0], rp.inputs[0])
    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; nt.links.new(rp.outputs[0], mx.inputs[0]); nt.links.new(ti('paving'), mx.inputs[6]); nt.links.new(ti('dirt'), mx.inputs[7]); nt.links.new(mx.outputs[2], bs.inputs['Base Color'])
else: bs.inputs['Base Color'].default_value = srgb({'b': '#7fae55', 'c': '#d9cfb8'}[which]) + [1]
g.data.materials.append(gm)
# light + camera
wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; bg = wd.node_tree.nodes['Background']
bg.inputs[0].default_value = {'a': (.42, .60, .85, 1), 'b': (.45, .75, .95, 1), 'c': (.90, .82, .68, 1)}[which]; bg.inputs[1].default_value = {'a': 1.15, 'b': .9, 'c': .8}[which]
sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sc.collection.objects.link(sun); sun.data.energy = {'a': 6, 'b': 3.6, 'c': 3.2}[which]; sun.data.color = {'a': (1, .78, .52), 'b': (1, .97, .9), 'c': (1, .95, .85)}[which]; sun.data.angle = .01 if which == 'c' else .03; sun.rotation_euler = (math.radians(52), 0, math.radians(38))
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 27
e = G2B @ Vector((-3.4, 1.7, 14.0)); t = G2B @ Vector((.9, 2.5, 4.5)); cam.location = e; cam.rotation_euler = (t - e).to_track_quat('-Z', 'Y').to_euler()
sc.render.engine = 'CYCLES'; sc.cycles.samples = 40; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 4
sc.view_settings.view_transform = 'AgX' if which == 'a' else 'Standard'; sc.view_settings.look = 'AgX - Medium High Contrast' if which == 'a' else 'None'
sc.render.resolution_x, sc.render.resolution_y = 1280, 720; sc.render.filepath = out
if which != 'c': bpy.ops.render.render(write_still=True)
else:  # ink: flat colour x hard two-tone light + black contour lines from normals and depth
    import numpy as np; from PIL import Image
    vl = bpy.context.view_layer; sc.cycles.use_denoising = False; sc.cycles.samples = 16; sc.cycles.max_bounces = 0; bg.inputs[1].default_value = 0
    def shot(nm):
        sc.render.filepath = '/tmp/ink_%s.png' % nm; bpy.ops.render.render(write_still=True); return np.asarray(Image.open(sc.render.filepath).convert('RGB')).astype(np.float32) / 255
    w = bpy.data.materials.new('white'); w.use_nodes = True; w.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (1, 1, 1, 1); w.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 1
    vl.material_override = w; light = shot('light')
    nm = bpy.data.materials.new('n'); nm.use_nodes = True; nt = nm.node_tree; em = nt.nodes.new('ShaderNodeEmission'); ge = nt.nodes.new('ShaderNodeNewGeometry'); ma = nt.nodes.new('ShaderNodeVectorMath'); ma.operation = 'MULTIPLY_ADD'; ma.inputs[1].default_value = ma.inputs[2].default_value = (.5, .5, .5)
    nt.links.new(ge.outputs['Normal'], ma.inputs[0]); nt.links.new(ma.outputs[0], em.inputs[0]); nt.links.new(em.outputs[0], [x for x in nt.nodes if x.type == 'OUTPUT_MATERIAL'][0].inputs[0]); vl.material_override = nm; nrm = shot('normal'); vl.material_override = None
    for m in bpy.data.materials:
        if m.use_nodes and m.node_tree.nodes.get('Principled BSDF'):
            n = m.node_tree; src = n.nodes['Principled BSDF'].inputs['Base Color']; e_ = n.nodes.new('ShaderNodeEmission')
            if src.links: n.links.new(src.links[0].from_socket, e_.inputs[0])
            else: e_.inputs[0].default_value = src.default_value
            n.links.new(e_.outputs[0], [x for x in n.nodes if x.type == 'OUTPUT_MATERIAL'][0].inputs[0])
    alb = shot('albedo'); sky = nrm.sum(2) < .12; lit = light.max(2) > .35
    edge = np.zeros(sky.shape, bool)
    for src, th in ((nrm, .22), (alb, .16)):
        for ax in (0, 1):
            d = np.abs(src - np.roll(src, 2, ax)).max(2) > th; edge |= d
    ink = np.array([.07, .07, .11]); c = np.where(lit[..., None], np.clip(alb * 1.12, 0, 1), alb * .22 + ink * .8); c[edge] = ink; c[sky] = np.array([.93, .80, .56])
    Image.fromarray((np.clip(c, 0, 1) * 255).astype(np.uint8)).save(out)
