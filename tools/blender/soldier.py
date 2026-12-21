# Soldier: adult proportions (1.84 m, ~7.5 heads), one rig for every class. Parts are bound to bones by name; joints are blended by overlapping sleeves.
from lib import *
import lib
# joint positions (game space, T-less rest pose: arms hang down). src/soldier.ts reads the same numbers from soldier.json
J = {'hips': (0, .98, 0), 'spine': (0, 1.16, -.01), 'chest': (0, 1.34, -.01), 'neck': (0, 1.58, -.02), 'head': (0, 1.65, 0),
     'armL': (-.205, 1.475, -.02), 'foreL': (-.225, 1.19, -.02), 'handL': (-.235, .93, .0), 'armR': (.205, 1.475, -.02), 'foreR': (.225, 1.19, -.02), 'handR': (.235, .93, .0),
     'legL': (-.1, .93, 0), 'shinL': (-.108, .51, .01), 'footL': (-.112, .1, -.02), 'legR': (.1, .93, 0), 'shinR': (.108, .51, .01), 'footR': (.112, .1, -.02)}
def soldier(P, kit='assault', name='soldier', lo=False):
    """P: palette dict cloth, cloth2, vest, helmet, boots, glove, skin, band (bright team colour), dark"""
    m = Model(name); g = 6 if lo else 10
    b = dict(bone='hips')
    m.loft('canvas', P['cloth2'], [(0, .86, 0, .15, .115, 2.4), (0, .93, 0, .172, .128, 2.4), (0, 1.03, 0, .158, .118, 2.3), (0, 1.09, 0, .15, .112)], g, bone='hips')
    m.loft('canvas', P['dark'], [(0, 1.03, 0, .168, .128, 2.4), (0, 1.075, 0, .168, .128, 2.4)], g, bone='hips')
    m.loft('canvas', P['cloth'], [(0, 1.03, 0, .15, .11), (0, 1.12, -.005, .148, .112), (0, 1.22, -.01, .16, .12, 2.2)], g, cap=False, bone='spine')
    m.loft('canvas', P['cloth'], [(0, 1.18, -.01, .158, .118, 2.2), (0, 1.30, -.01, .182, .128, 2.4), (0, 1.42, -.015, .19, .122, 2.6), (0, 1.50, -.02, .165, .10, 2.4), (0, 1.555, -.02, .085, .075)], g, bone='chest')
    m.loft('canvas', P['skin'], [(0, 1.53, -.015, .058, .06), (0, 1.62, -.005, .056, .06)], 6 if lo else 8, bone='neck')
    m.loft('canvas', P['band'], [(0, 1.525, -.018, .088, .085), (0, 1.565, -.012, .085, .088), (0, 1.60, -.005, .07, .075)], 6 if lo else 8, bone='neck')  # neck gaiter in the team colour
    # plate carrier
    m.box('canvas', P['vest'], (.30, .33, .075), (0, 1.325, .118), (4, 0, 0), .025, taper=.9, bone='chest'); m.box('canvas', P['vest'], (.31, .36, .07), (0, 1.33, -.142), (-3, 0, 0), .025, taper=.9, bone='chest')
    for x in (-1, 1):
        m.box('canvas', P['vest'], (.055, .05, .26), (x * .115, 1.497, -.015), (0, 0, -x * 8), .015, bone='chest'); m.box('canvas', P['vest'], (.05, .15, .2), (x * .178, 1.21, -.01), (0, 0, 0), .015, bone='chest')
    if not lo:
        for i in (-1, 0, 1): m.box('canvas', P['pouch'], (.085, .125, .05), (i * .093, 1.245, .17), (4, 0, 0), .014, bone='chest'); m.box('canvas', P['vest'], (.088, .04, .055), (i * .093, 1.298, .171), (4, 0, 0), .01, bone='chest')
        m.box('metal', P['band'], (.075, .042, .012), (.08, 1.425, .158), (6, 0, 0), .004, bone='chest'); m.box('metal', '#20242a', (.045, .1, .035), (-.105, 1.40, .165), (4, 0, 8), .008, bone='chest'); m.tube('metal', '#20242a', (-.115, 1.45, .165), (-.13, 1.58, .15), .005, 4, bone='chest')
        for x, z in ((-.16, .06), (.165, -.04)): m.box('canvas', P['pouch'], (.06, .11, .1), (x, 1.0, z), (0, 0, 0), .014, bone='hips')
    # pack by class
    if kit == 'assault':
        for x in (-.075, .075): m.loft('metal', P['dark'], [(0, 0, 0, .03, .03), (0, .04, 0, .062, .062), (0, .3, 0, .062, .062), (0, .35, 0, .035, .035)], g, (x, 1.16, -.225), bone='chest'); m.cyl('metal', '#5a5f66', .035, .07, (x, 1.13, -.225), rad2=.05, seg=g, bone='chest')
        m.box('metal', P['band'], (.18, .04, .1), (0, 1.36, -.2), bone='chest')
    elif kit == 'heavy':
        m.box('metal', P['vest'], (.34, .42, .16), (0, 1.32, -.24), bevel=.03, bone='chest')
        for x in (-1, 1): m.box('metal', P['vest'], (.16, .06, .2), (x * .245, 1.52, -.02), (0, 0, -x * 26), .02, bone='arm' + ('L' if x < 0 else 'R')); m.box('metal', P['vest'], (.17, .26, .05), (x * .102, .76, .1), (3, 0, 0), .02, bone='leg' + ('L' if x < 0 else 'R'))
    elif kit == 'medic':
        m.box('canvas', '#dfe3df', (.27, .33, .13), (0, 1.30, -.23), bevel=.03, bone='chest'); m.box('canvas', '#2f9e5b', (.15, .045, .01), (0, 1.32, -.299), bevel=.0, bone='chest'); m.box('canvas', '#2f9e5b', (.045, .15, .01), (0, 1.32, -.299), bevel=.0, bone='chest')
    elif kit == 'pilot':
        m.box('metal', '#2b2f36', (.27, .30, .11), (0, 1.32, -.225), bevel=.02, bone='chest')
        for x in (-.09, .09): m.tube('metal', '#15171b', (x, 1.45, -.24), (x * 1.6, 1.86, -.27), .008, 4, bone='chest')
    elif kit == 'engineer':
        m.box('canvas', P['pouch'], (.29, .34, .15), (0, 1.29, -.24), bevel=.04, bone='chest'); m.tube('planks', '#c9a06a', (.1, 1.12, -.33), (.1, 1.55, -.33), .013, 5, bone='chest'); m.box('metal', '#9aa0a6', (.13, .05, .045), (.1, 1.55, -.33), bone='chest')
    elif kit == 'recon':
        m.box('canvas', P['cloth2'], (.26, .3, .13), (0, 1.28, -.225), bevel=.05, bone='chest'); m.loft('canvas', P['cloth2'], [(0, 0, 0, .05, .05), (0, .34, 0, .05, .05)], g, (-.17, 1.47, -.24), (0, 0, -90), bone='chest'); m.tube('metal', '#15171b', (.1, 1.4, -.27), (.13, 1.95, -.31), .006, 4, bone='chest')
    # head: balaclava, eyes behind goggles, high-cut helmet with rails
    m.loft('canvas', P['skin'], [(0, 1.60, .0, .05, .06), (0, 1.635, .012, .068, .082), (0, 1.70, .008, .078, .096), (0, 1.77, .0, .08, .1), (0, 1.84, -.005, .062, .08)], g, bone='head')
    m.loft('canvas', P['dark'], [(0, 1.595, .0, .06, .068), (0, 1.63, .012, .075, .09), (0, 1.672, .012, .08, .102)], g, bone='head')
    H = P['helmet'] if kit != 'medic' else '#dfe3df'
    m.loft('metal', H, [(0, 1.70, -.022, .112, .118, 2.3), (0, 1.76, -.012, .118, .138, 2.2), (0, 1.82, -.012, .106, .126), (0, 1.865, -.014, .075, .092), (0, 1.885, -.016, .03, .038)], g if lo else 14, bone='head')
    m.loft('canvas', P['band'], [(0, 1.752, -.012, .1205, .1405, 2.2), (0, 1.782, -.012, .1185, .1385, 2.2)], g if lo else 14, cap=False, bone='head')  # team band
    m.box('metal', '#14171c', (.15, .058, .045), (0, 1.722, .098), (0, 0, 0), .02, seg=1 if lo else 2, bone='head'); m.box('metal', P['lens'], (.128, .038, .012), (0, 1.722, .122), bevel=.004, bone='head')
    if not lo:
        for x in (-1, 1): m.box('metal', '#23272d', (.02, .025, .13), (x * .118, 1.755, -.01), bevel=.005, bone='head'); m.cyl('metal', '#23272d', .043, .035, (x * .105, 1.695, -.01), (0, 0, 90), 8, bone='head')
        m.box('metal', '#23272d', (.04, .035, .02), (0, 1.805, .125), (-25, 0, 0), .005, bone='head')
        if kit in ('recon', 'pilot'):
            for x in (-.026, .026): m.cyl('metal', '#1a1d22', .019, .07, (x, 1.835, .15), (70, 0, 0), 7, bone='head')
    if kit == 'recon': m.loft('canvas', P['cloth2'], [(0, 1.56, -.05, .13, .10), (0, 1.66, -.055, .135, .11), (0, 1.80, -.045, .13, .13), (0, 1.90, -.03, .06, .07)], g, bone='head')
    for S, x in (('L', -1), ('R', 1)):
        a, f, h = 'arm' + S, 'fore' + S, 'hand' + S
        m.loft('canvas', P['cloth'], [(x * .222, 1.17, -.02, .047, .05), (x * .222, 1.30, -.02, .058, .062), (x * .21, 1.42, -.02, .068, .072), (x * .19, 1.50, -.02, .055, .062), (x * .165, 1.53, -.02, .03, .04)], g - 2, bone=a)
        m.loft('canvas', P['band'], [(x * .2205, 1.325, -.02, .0635, .068), (x * .2165, 1.385, -.02, .069, .073)], g - 2, cap=False, bone=a)  # arm band
        m.loft('canvas', P['cloth'], [(x * .235, .95, -.005, .037, .037), (x * .23, 1.06, -.012, .045, .046), (x * .225, 1.16, -.018, .05, .052), (x * .223, 1.215, -.02, .046, .049)], g - 2, bone=f)
        m.box('metal', P['dark'], (.07, .08, .04), (x * .225, 1.19, -.065), bevel=.015, bone=f)
        m.loft('canvas', P['glove'], [(x * .235, .925, 0, .038, .04), (x * .235, .975, -.003, .044, .044)], 6 if lo else 8, bone=f)
        m.box('canvas', P['glove'], (.042, .095, .088), (x * .236, .885, .006), bevel=.016, bone=h)
        if not lo:
            for i in range(4): m.box('canvas', P['glove'], (.03, .055, .019), (x * .232, .825, -.026 + i * .0215), (0, 0, x * 14), .007, bone=h); m.box('canvas', P['glove'], (.045, .022, .019), (x * .213, .80, -.026 + i * .0215), (0, 0, x * 18), .006, bone=h)
            m.box('canvas', P['glove'], (.024, .065, .024), (x * .212, .875, .055), (28, 0, x * 18), .008, bone=h)
        else: m.box('canvas', P['glove'], (.05, .06, .08), (x * .225, .825, .006), bevel=.012, bone=h)
        l, sh, ft = 'leg' + S, 'shin' + S, 'foot' + S
        m.loft('canvas', P['cloth2'], [(x * .108, .47, .012, .062, .068), (x * .107, .58, .012, .07, .078), (x * .103, .75, .004, .084, .094), (x * .098, .89, 0, .09, .108), (x * .09, .97, 0, .075, .1)], g, bone=l)
        m.box('canvas', P['pouch'], (.03, .17, .13), (x * .19, .72, .005), (0, 0, x * 3), .012, bone=l)
        m.loft('canvas', P['cloth2'], [(x * .112, .2, -.015, .056, .062), (x * .11, .34, -.01, .066, .073), (x * .108, .47, .005, .064, .07), (x * .108, .54, .012, .06, .066)], g, bone=sh)
        m.box('metal', P['dark'], (.095, .15, .045), (x * .108, .505, .075), bevel=.02, taper=.85, bone=sh)
        m.loft('canvas', P['boots'], [(x * .112, .06, -.03, .052, .066), (x * .112, .15, -.025, .054, .064), (x * .112, .265, -.018, .062, .07)], g - 2, bone=sh)
        m.box('canvas', P['boots'], (.098, .085, .27), (x * .112, .062, .032), bevel=.03, taper=.86, seg=1, bone=ft); m.box('metal', '#15161a', (.104, .03, .285), (x * .112, .016, .032), bevel=.01, bone=ft)
    if kit == 'heavy' : m.box('metal', P['vest'], (.17, .13, .03), (0, 1.63, .105), (-8, 0, 0), .015, bone='head')
    return m
PAL = {
    'tide': dict(cloth='#43718f', cloth2='#34495e', vest='#25323f', pouch='#2f4152', helmet='#3d6079', boots='#23262b', glove='#23282e', skin='#c2906b', band='#2ad4ea', dark='#1f262e', lens='#7fe6ff'),
    'ember': dict(cloth='#96402a', cloth2='#4b352c', vest='#33272a', pouch='#43322e', helmet='#6e3324', boots='#211d1c', glove='#241f1f', skin='#b07e5c', band='#ff8a1e', dark='#261d1c', lens='#ffb347'),
}
# two-bone IK + pose helper, used for stills (the game poses the same joints in src/soldier.ts)
def pose(ob, rot):
    """rot: bone -> Euler degrees (game space), applied hierarchically to the joined mesh"""
    par = {'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck'}
    for S in 'LR': par.update({'arm' + S: 'chest', 'fore' + S: 'arm' + S, 'hand' + S: 'fore' + S, 'leg' + S: 'hips', 'shin' + S: 'leg' + S, 'foot' + S: 'shin' + S})
    W = {}
    def w(b):
        if b in W: return W[b]
        R = Matrix.Translation(Vector(J[b])) @ Euler([math.radians(a) for a in rot.get(b, (0, 0, 0))], 'YXZ').to_matrix().to_4x4() @ Matrix.Translation(-Vector(J[b]))
        W[b] = w(par[b]) @ R if b in par else R; return W[b]
    inv = G2B.inverted(); names = {g.index: g.name for g in ob.vertex_groups}
    for v in ob.data.vertices: v.co = G2B @ (w(names[v.groups[0].group]) @ (inv @ v.co))
    ob.data.update(); return w

# ---------- export for the game: roles instead of colours (the game paints every soldier itself), rigid bone per vertex ----------
ROLES = ['cloth', 'cloth2', 'vest', 'pouch', 'helmet', 'boots', 'glove', 'skin', 'band', 'dark', 'lens', 'black', 'grey', 'white', 'green', 'wood']
BONES = ['hips', 'spine', 'chest', 'neck', 'head'] + [a + S for S in 'LR' for a in ('arm', 'fore', 'hand', 'leg', 'shin', 'foot')]
role = lambda n: (ROLES.index(n) / 15, 1.0, 0.0)
def viewhand(m, left):
    """first-person glove and forearm. Right hand: wraps a pistol grip standing along y. Left hand: carries a handguard lying along z. Forearm runs back along -z"""
    G, C, B, D = role('glove'), role('cloth'), role('band'), role('dark')
    if left:
        m.box('canvas', G, (.085, .03, .10), (0, -.045, 0), (0, 0, 0), .013, seg=2)
        for i in range(4):
            z = .036 - i * .024; m.box('canvas', G, (.024, .05, .022), (.05, -.022, z), (0, 0, -14), .009, seg=2); m.box('canvas', G, (.02, .032, .02), (.047, .012, z), (0, 0, 24), .008, seg=2); m.box('canvas', D, (.012, .02, .017), (.062, -.03, z), (0, 0, -14), .004)
        m.box('canvas', G, (.024, .06, .026), (-.048, -.014, .018), (18, 0, 10), .01, seg=2); m.box('canvas', G, (.02, .034, .022), (-.044, .02, .03), (30, 0, -16), .008, seg=2)
        P, R = (0, -.055, -.04), (-24, 0, 0)
    else:
        m.box('canvas', G, (.05, .095, .075), (.004, 0, -.032), (0, 0, 0), .018, seg=2)
        for i in range(4):
            y = .034 - i * .023; ex = i == 0
            m.box('canvas', G, (.022, .021, .062), (.03, y, .012), (0, -8, 0), .009, seg=2)
            if ex: m.box('canvas', G, (.02, .019, .04), (.03, y + .004, .056), (-6, 6, 0), .008, seg=2)
            else: m.box('canvas', G, (.046, .02, .02), (.006, y, .043), (0, 16, 0), .008, seg=2)
            m.box('canvas', D, (.012, .016, .022), (.043, y, .004), (0, -8, 0), .004)
        m.box('canvas', G, (.022, .024, .06), (-.03, .034, -.004), (-8, 8, 0), .009, seg=2)
        P, R = (.004, -.012, -.05), (0, 0, 0)
    k = dict(p=P, r=(R[0] - 90, 0, 0))
    m.loft('canvas', G, [(0, -.03, 0, .03, .028), (0, .035, 0, .034, .033), (0, .06, 0, .042, .041)], 12, **k)
    m.loft('canvas', D, [(0, .03, 0, .0365, .0355), (0, .05, 0, .0405, .0395)], 12, **k)
    m.loft('canvas', C, [(0, .05, 0, .04, .038), (0, .062, 0, .05, .048), (0, .09, 0, .048, .046), (0, .14, 0, .053, .051), (0, .17, .004, .051, .049), (0, .26, 0, .06, .058), (0, .55, 0, .072, .07)], 14, **k)
    m.loft('canvas', B, [(0, .185, 0, .0575, .0555), (0, .215, 0, .0605, .0585)], 14, cap=False, **k)
def export(out):
    import json, struct
    P = {k: role(k) for k in ROLES}; blob = b''; head = {'joints': J, 'roles': ROLES, 'bones': BONES, 'parts': {}}
    fix = {'#5a5f66': 'grey', '#9aa0a6': 'grey', '#dfe3df': 'white', '#2f9e5b': 'green', '#c9a06a': 'wood'}; keep = lib.srgb
    lib.srgb = lambda h: list(h) if not isinstance(h, str) else list(role(fix.get(h, 'black')))
    global viewhand
    jobs = [(k + ('_lo' if lo else ''), k, lo) for k in ('rifleman', 'assault', 'heavy', 'medic', 'pilot', 'engineer', 'recon') for lo in (False, True)] + [('viewR', 0, False), ('viewL', 1, False)]
    for name, k, lo in jobs:
        if isinstance(k, str): m = soldier(P, k, name, lo)
        else: m = Model(name); viewhand(m, k); [q.__setitem__('bone', 'hips') for q in m.parts]
        if lo: # far model: no bevels, small parts dropped
            for q in m.parts[:]:
                q.modifiers.clear()
                if sorted(q.dimensions)[1] < .055: bpy.data.objects.remove(q, do_unlink=True); m.parts.remove(q)
        o = m.join(ao=not lo, floor=False, keep_bones=True, subdiv=0, aod=.5); me = o.data; names = {g.index: g.name for g in o.vertex_groups}; me.calc_loop_triangles()
        inv = G2B.inverted(); I3 = inv.to_3x3(); uv = me.uv_layers['UVMap'].data; ca = me.color_attributes['Color'].data; cn = me.corner_normals; V = {}; idx = []; rows = []
        for t in me.loop_triangles:
            layer = 0 if me.materials[t.material_index].name.startswith('canvas') else 1
            for li in t.loops:
                vi = me.loops[li].vertex_index; p = inv @ me.vertices[vi].co; n = I3 @ cn[li].vector; c = ca[li].color; g = max(c[1], 1e-4)
                key = (*(round(x * 13000) for x in p), *(round(x * 126) for x in n), round(c[0] / g * 15), BONES.index(names[me.vertices[vi].groups[0].group]), max(0, min(255, round(g * 255 / 4) * 4)), layer, *(round(x * 2048) for x in uv[li].uv))
                if key not in V: V[key] = len(rows); rows.append(key)
                idx.append(V[key])
        while len(idx) % 2: idx.append(idx[-1])
        head['parts'][name] = [len(blob), len(rows), len(idx)]
        blob += b''.join(struct.pack('<3h2h3b4Bx', *r[:3], *r[10:12], *r[3:6], *r[6:10]) for r in rows) + struct.pack('<%dH' % len(idx), *idx)
        while len(blob) % 4: blob += b'\0'
        print(name, len(rows), len(idx) // 3); bpy.data.objects.remove(o, do_unlink=True)
    h = json.dumps(head, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); os.makedirs(os.path.dirname(out), exist_ok=True); open(out, 'wb').write(struct.pack('<I', len(h)) + h + blob)
    print(out, 4 + len(h) + len(blob))
if __name__ == '__main__': reset(); export(sys.argv[1])
