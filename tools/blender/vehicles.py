# Vehicles in the weathered style. Every moving part is its own node (tank, tank_turret, tank_barrel ...), modelled around its own pivot;
# src/vehicles.ts puts them together. Materials 'paint' (team paint) and 'band' (bright team stripe) get their colour in the game.
from lib import *
import lib
lib.TILE.update(paint=3, band=3)
N = {}
def node(f): N[f.__name__] = f; return f
P, B = '#ffffff', '#ffffff'; DK, RUB, STL, GUN, SAND = '#33373c', '#26282b', '#8b9097', '#3d4249', '#b8a27c'
def P2(m, *a, **k): [m.box(*a[:3], (s * a[3][0], *a[3][1:]), r=tuple(v * (s if i else 1) for i, v in enumerate(k.get('r', (0, 0, 0)))), **{q: w for q, w in k.items() if q != 'r'}) for s in (-1, 1)]
def bolts(m, pts, r=.035): [m.cyl('metal', STL, r, .03, p, (90, 0, 0), 6, bevel=0) for p in pts]
def cans(m, x, y, z, n=2): [m.box('metal', SAND if i % 2 else '#5f6a50', (.18, .46, .34), (x, y, z + i * .38), bevel=.04) for i in range(n)]

@node
def tank(m): # hull 3.4 x 5.4 m; tracks are drawn by the game
    m.prism('paint', P, [(-2.55, .62), (-2.62, 1.32), (-2.3, 1.55), (1.55, 1.55), (2.62, 1.02), (2.5, .68), (1.9, .42), (-2.2, .42)], 2.3, bevel=.05)
    m.prism('paint', P, [(-2.6, 1.1), (-2.55, 1.5), (1.75, 1.5), (2.5, 1.14), (2.5, 1.06)], 3.62, bevel=.03)
    for s in (-1, 1):
        for i in range(5): m.box('paint', '#d8d8d8' if i % 2 else P, (.07, .5, .9), (s * 1.86, .92, -1.98 + i * .96), (0, 0, s * 4), .025); bolts(m, [(s * 1.9, 1.08, -2.3 + i * .96)])
        m.box('metal', '#5f6a50', (.5, .28, 1.1), (s * 1.5, 1.66, -1.3), bevel=.04); m.tube('metal', STL, (s * 1.2, 1.6, .2), (s * 1.2, 1.6, 1.5), .035)
        m.box('metal', DK, (.34, .2, .16), (s * 1.12, 1.42, 2.08), (28, 0, 0), .03); m.box('metal', '#fff0c8', (.24, .13, .04), (s * 1.12, 1.43, 2.17), (28, 0, 0), .01); m.box('metal', '#c0392b', (.22, .1, .05), (s * 1.3, 1.3, -2.62), bevel=.01)
        m.tube('metal', STL, (s * .7, .72, 2.55), (s * .7, .72, 2.72), .07, 8); m.box('band', B, (.02, .26, .5), (s * 1.93, 1.02, -.06), (0, 0, s * 4), 0)
        for i in range(6): m.cyl('metal', '#5c5650', .33, .5, (s * 1.45, .4, -2.0 + i * .8), (0, 0, 90), 12); m.cyl('metal', DK, .13, .56, (s * 1.45, .4, -2.0 + i * .8), (0, 0, 90), 8)
    for i in range(5): m.box('louver', DK, (1.7, .05, .16), (0, 1.58, -2.2 + i * .22), (20, 0, 0), .01)
    m.cyl('metal', '#5a4638', .12, .8, (-1.05, 1.42, -2.7), (90, 0, 0), 10); m.tube('planks', '#8a7a5a', (-1.3, 1.6, .1), (-1.3, 1.6, 1.4), .05); m.tube('metal', '#4a4038', (-.9, 1.0, 2.5), (.9, 1.0, 2.5), .05)
    m.box('metal', STL, (.9, .06, .6), (.5, 1.57, 1.0), bevel=.02); m.cyl('metal', STL, .26, .1, (-.5, 1.58, 1.05), seg=12)
@node
def tank_turret(m):
    m.loft('paint', P, [(0, 0, 0, 1.02, 1.08, 3), (0, .12, -.1, 1.28, 1.45, 3.4), (0, .5, -.16, 1.2, 1.38, 3.4), (0, .72, -.22, .92, 1.05, 3.2)], 16, smooth=28)
    m.prism('paint', P, [(.7, .06), (1.5, .16), (1.42, .5), (.7, .68)], 1.5, bevel=.04); m.box('metal', GUN, (.86, .5, .36), (0, .36, 1.32), bevel=.08)
    m.box('paint', P, (1.7, .5, .8), (0, .36, -1.5), bevel=.07); m.box('metal', SAND, (1.5, .3, .5), (0, .7, -1.62), bevel=.12); [m.tube('metal', DK, (x, .1, -1.95), (x, .74, -1.95), .02) for x in (-.8, -.3, .3, .8)]; m.tube('metal', DK, (-.85, .74, -1.95), (.85, .74, -1.95), .02)
    m.cyl('metal', GUN, .42, .16, (-.55, .8, .1), seg=14); m.box('metal', GUN, (.6, .06, .5), (-.55, 1.05, -.35), (-60, 0, 0), .03); m.cyl('metal', GUN, .34, .12, (.55, .78, -.1), seg=12)
    m.box('metal', DK, (.3, .3, .4), (.72, .95, .45), bevel=.05); m.box('metal', '#7fc6dd', (.2, .14, .03), (.72, .97, .66), bevel=0)
    for s in (-1, 1): [m.cyl('metal', DK, .055, .3, (s * (1.2 + i * .02), .52, .5 - i * .17), (50, 0, -s * 25), 7) for i in range(4)]; m.box('band', B, (.03, .3, .8), (s * 1.26, .34, -.5), (0, s * 3, -s * 4), 0)
    m.box('band', B, (.9, .02, .5), (0, .735, -.55), bevel=0)
@node
def tank_barrel(m):
    m.loft('metal', GUN, [(0, -.1, 0, .2, .2), (0, .5, 0, .17, .17), (0, .5, 0, .13, .13), (0, 1.55, 0, .12, .12), (0, 1.55, 0, .17, .17), (0, 2.0, 0, .17, .17), (0, 2.0, 0, .115, .115), (0, 3.05, 0, .105, .105)], 12, (0, 0, 0), (90, 0, 0))
    m.loft('metal', DK, [(0, 0, 0, .17, .15, 3), (0, .42, 0, .17, .15, 3)], 10, (0, 0, 2.75), (90, 0, 0)); m.cyl('metal', DK, .035, .8, (.3, .06, .3), (90, 0, 0), 7)
@node
def buggy(m): # light strike vehicle: tube frame, bonnet, open top
    m.prism('paint', P, [(-1.75, .55), (-1.75, .95), (.6, .95), (1.3, .98), (2.0, .72), (2.02, .5), (1.6, .42), (-1.6, .42)], 1.42, bevel=.05); m.prism('paint', '#d0d0d0', [(.62, .95), (.7, 1.18), (1.35, 1.06), (1.95, .8), (1.9, .74)], 1.2, bevel=.04)
    for s in (-1, 1):
        for z in (1.2, -1.2): m.prism('paint', P, [(z - .62, .78), (z - .42, 1.08), (z + .42, 1.08), (z + .62, .78), (z + .55, .74), (z + .38, 1.0), (z - .38, 1.0), (z - .55, .74)], .42, (s * 1.0, 0, 0), bevel=.015)
        T = lambda *p: [m.tube('metal', DK, (s * a[0], *a[1:]), (s * b[0], *b[1:]), .042, 7) for a, b in zip(p, p[1:])]
        T((.72, .9, .75), (.6, 1.75, .3), (.6, 1.8, -.75), (.72, .95, -1.35)); T((.6, 1.8, -.75), (.72, .9, -.6)); T((.75, .95, .5), (.78, 1.0, -.6)); T((.55, .5, 2.0), (.55, .92, 2.12), (0, .92, 2.16)); T((.62, .5, 1.95), (0, .5, 2.1))
        m.box('metal', STL, (.2, .06, 1.2), (s * .86, .5, 0), bevel=.02); m.cyl('metal', DK, .13, .1, (s * .42, .82, 2.0), (90, 0, 0), 12); m.cyl('metal', '#fff0c8', .1, .02, (s * .42, .82, 2.06), (90, 0, 0), 12); m.box('metal', '#c0392b', (.16, .09, .04), (s * .55, .82, -1.77), bevel=.01)
        m.box('canvas', '#4a4438', (.46, .16, .46), (s * .32, 1.0, -.1), bevel=.05); m.box('canvas', '#4a4438', (.46, .56, .14), (s * .32, 1.28, -.36), (-12, 0, 0), .05); m.box('band', B, (.02, .2, .6), (s * .715, .74, .1), bevel=0)
    m.tube('metal', DK, (-.6, 1.75, .3), (.6, 1.75, .3), .042, 7); m.tube('metal', DK, (-.6, 1.8, -.75), (.6, 1.8, -.75), .042, 7); m.box('metal', DK, (.9, .06, .1), (0, 1.84, .32), bevel=.02); [m.cyl('metal', '#fff0c8', .07, .06, (x, 1.87, .36), (90, 0, 0), 8) for x in (-.36, -.12, .12, .36)]
    m.box('metal', DK, (1.1, .34, .7), (0, 1.0, -1.4), bevel=.05); [m.box('metal', STL, (.9, .03, .08), (0, 1.18, -1.65 + i * .14), bevel=.01) for i in range(4)]; cans(m, .62, 1.12, -1.65, 1); m.cyl('metal', RUB, .33, .2, (-.2, 1.1, -1.86), (90, 0, 0), 14, bevel=.05); m.cyl('metal', STL, .16, .22, (-.2, 1.1, -1.87), (90, 0, 0), 10)
    m.tube('metal', DK, (.32, 1.0, .55), (.32, 1.16, .36), .025); m.loft('metal', DK, [(0, -.02, 0, .16, .16), (0, .02, 0, .16, .16)], 12, (.32, 1.18, .34), (-60, 0, 0)); m.box('metal', DK, (1.2, .16, .12), (0, 1.12, .62), bevel=.03)
@node
def buggy_wheel(m): # axle along x, centre at the origin
    m.loft('metal', RUB, [(0, -.17, 0, .37, .37), (0, -.13, 0, .45, .45), (0, .13, 0, .45, .45), (0, .17, 0, .37, .37)], 18, r=(0, 0, 90), smooth=30); m.cyl('metal', SAND, .23, .36, (0, 0, 0), (0, 0, 90), 12); m.cyl('metal', DK, .08, .4, (0, 0, 0), (0, 0, 90), 8)
    for i in range(14): a = i / 14 * 6.2832; m.box('metal', '#1d1f22', (.32, .05, .09), (0, .445 * math.cos(a), .445 * math.sin(a)), (math.degrees(a), 0, 0), .012)
    for i in range(5): a = i / 5 * 6.2832; m.box('metal', DK, (.38, .05, .05), (0, .14 * math.cos(a), .14 * math.sin(a)), (math.degrees(a), 0, 0), 0)
@node
def buggy_turret(m):
    m.cyl('metal', DK, .3, .06, (0, 0, 0), seg=14); m.cyl('metal', GUN, .07, .24, (0, .1, 0), seg=8); [m.box('paint', P, (.3, .42, .035), (s * .25, .22, .3), (-8, s * 14, 0), .015) for s in (-1, 1)]; m.box('metal', '#5f6a50', (.16, .2, .28), (.2, .1, 0), bevel=.03)
@node
def buggy_barrel(m):
    m.box('metal', GUN, (.12, .14, .6), (0, 0, .05), bevel=.02); m.cyl('metal', DK, .028, .8, (0, .01, .72), (90, 0, 0), 8); m.cyl('metal', DK, .05, .34, (0, .01, .5), (90, 0, 0), 8); m.cyl('metal', DK, .042, .12, (0, .01, 1.1), (90, 0, 0), 8); [m.box('metal', DK, (.03, .12, .04), (x, -.02, -.32), bevel=.01) for x in (-.09, .09)]
@node
def heli(m): # gunship: tandem fuselage, engines on the shoulders, stub wings, tail boom
    m.loft('paint', P, [(0, 0, 0, .18, .16, 2.4), (0, .5, .04, .55, .5, 2.6), (0, 1.3, .02, .78, .68, 2.8), (0, 3.2, 0, .85, .82, 3), (0, 4.3, .2, .6, .56, 2.6), (0, 4.6, .32, .34, .34, 2.4), (0, 8.0, .7, .15, .2, 2.2)], 14, (0, 1.45, 2.75), (-90, 0, 0), smooth=35)
    m.prism('metal', '#273640', [(1.95, 1.75), (1.35, 2.35), (.1, 2.42), (.0, 1.9)], .86, bevel=.05); m.prism('metal', '#8fb6c4', [(1.86, 1.86), (1.36, 2.3), (.95, 2.34), (.95, 1.95)], .9, bevel=.02); [m.box('paint', P, (.92, .06, .06), (0, 2.2, z), (0, 0, 0), .01) for z in (.92, .1)]
    m.loft('paint', P, [(0, 0, 0, .5, .3, 3), (0, 1.9, 0, .6, .34, 3), (0, 2.4, 0, .35, .2, 3)], 12, (0, 2.62, .5), (-90, 0, 0), smooth=35); m.cyl('metal', GUN, .13, .5, (0, 3.0, -.2), seg=8)
    for s in (-1, 1):
        m.loft('metal', GUN, [(0, 0, 0, .2, .2), (0, .1, 0, .28, .28), (0, 1.3, 0, .28, .28), (0, 1.7, 0, .2, .2)], 10, (s * .62, 2.42, .35), (-90, 0, 0)); m.cyl('metal', '#1a1c1f', .17, .05, (s * .62, 2.42, .4), (90, 0, 0), 10); m.cyl('metal', '#5a4638', .15, .3, (s * .74, 2.42, -1.35), (90, s * 24, 0), 8)
        m.box('paint', P, (1.5, .1, .62), (s * 1.35, 1.55, -.1), (0, 0, -s * 5), .03); m.cyl('metal', DK, .2, 1.2, (s * 1.65, 1.24, .05), (90, 0, 0), 10); m.cyl('metal', '#17191b', .16, .04, (s * 1.65, 1.24, .66), (90, 0, 0), 10); m.box('band', B, (.02, .34, .8), (s * .845, 1.72, -.9), bevel=0)
        m.tube('metal', DK, (s * .6, 1.0, .9), (s * .95, .36, 1.05), .055); m.tube('metal', DK, (s * .6, 1.0, -.9), (s * .95, .36, -1.05), .055); m.tube('metal', DK, (s * .95, .33, -1.6), (s * .95, .33, 1.5), .06, 8); m.tube('metal', DK, (s * .95, .33, 1.5), (s * .95, .5, 1.85), .06, 8); m.box('paint', P, (.9, .05, .45), (s * .55, 2.12, -4.5), bevel=.02)
    m.prism('paint', P, [(-4.75, 2.0), (-5.45, 3.3), (-5.15, 3.35), (-4.3, 2.35)], .12, bevel=.02); m.box('band', B, (.14, .22, .3), (0, 3.18, -5.24), (-28, 0, 0), .01); m.prism('paint', P, [(-4.9, 1.95), (-5.3, 1.5), (-5.0, 1.55), (-4.6, 1.95)], .1, bevel=.02)
@node
def heli_rotor(m):
    m.cyl('metal', GUN, .2, .2, (0, 0, 0), seg=10); m.cyl('metal', DK, .32, .06, (0, .08, 0), seg=10)
    for i in range(4): c, s = [(1, 0), (0, 1), (-1, 0), (0, -1)][i]; m.box('metal', DK, (4.7, .04, .3), (c * 2.75, 0, s * 2.75), (0, -90 * i, 0), .015); m.box('metal', STL, (.6, .08, .14), (c * .4, 0, s * .4), (0, -90 * i, 0), .02); m.box('metal', '#d6a437', (.3, .045, .31), (c * 4.98, 0, s * 4.98), (0, -90 * i, 0), 0)
@node
def heli_tail(m): m.cyl('metal', GUN, .08, .16, (0, 0, 0), (0, 0, 90), 8); [m.box('metal', DK, (.03, 1.45, .13), (0, 0, 0), (a, 0, 0), .01) for a in (0, 90)]
@node
def heli_turret(m): m.loft('metal', GUN, [(0, -.24, 0, .16, .16), (0, -.05, 0, .24, .24), (0, .14, 0, .24, .24)], 12); m.box('metal', DK, (.16, .16, .2), (0, -.22, .18), bevel=.04)
@node
def heli_barrel(m): m.box('metal', GUN, (.16, .16, .4), (0, -.1, .05), bevel=.03); [m.cyl('metal', DK, .025, 1.0, (.045 * math.cos(a), -.1 + .045 * math.sin(a), .7), (90, 0, 0), 6, bevel=0) for a in (0, 2.09, 4.19)]; m.cyl('metal', DK, .085, .06, (0, -.1, .95), (90, 0, 0), 9)
@node
def jet(m): # single-seat attack aircraft
    m.loft('paint', P, [(0, 0, 0, .06, .06), (0, .9, .02, .32, .3), (0, 2.2, .06, .52, .52, 2.3), (0, 4.2, .04, .66, .6, 2.6), (0, 6.6, .02, .7, .56, 2.6), (0, 8.4, 0, .52, .46, 2.2), (0, 8.8, 0, .42, .42)], 14, (0, 1.6, 5.0), (-90, 0, 0), smooth=40)
    m.loft('metal', '#5b5f64', [(0, 0, 0, .025, .025), (0, .55, 0, .06, .06)], 8, (0, 1.6, 5.5), (-90, 0, 0)); m.loft('metal', '#273640', [(0, 0, -.1, .1, .05), (0, .5, 0, .33, .28), (0, 1.3, .04, .38, .36), (0, 2.3, -.06, .2, .12)], 12, (0, 2.06, 3.0), (-90, 0, 0)); m.box('metal', STL, (.74, .1, .05), (0, 2.28, 2.05), bevel=.01)
    m.cyl('metal', '#4a4038', .44, .5, (0, 1.6, -3.95), (90, 0, 0), 14); m.cyl('metal', '#ff9a50', .33, .06, (0, 1.6, -4.18), (90, 0, 0), 12)
    def plate(pts, y, t, s, roll=0, x=0): # flat wing from (x, z) points
        import bmesh as bmm; bm = bmm.new(); a = [bm.verts.new((s * px, 0, pz)) for px, pz in pts]; b = [bm.verts.new((s * px, t, pz)) for px, pz in pts]; n = len(pts); bm.faces.new(a); bm.faces.new(b[::-1]); [bm.faces.new((a[i], b[i], b[(i + 1) % n], a[(i + 1) % n])) for i in range(n)]; m._add(bm, 'paint', P, .02, m.tr((s * x, y, 0), (0, 0, s * roll)))
    for s in (-1, 1):
        plate([(.5, 1.6), (3.9, -1.3), (3.9, -2.0), (.5, -1.9)], 1.5, .1, s, -3); plate([(.3, -2.7), (1.7, -3.8), (1.7, -4.3), (.3, -3.9)], 1.6, .07, s); plate([(0, -1.9), (1.45, -3.3), (1.45, -3.9), (0, -3.6)], 1.95, .08, s, 72, .42)
        m.box('band', B, (.55, .03, .75), (s * 3.55, 1.45, -1.55), (0, 0, -s * 3), 0); m.box('metal', GUN, (.4, .6, 1.5), (s * .78, 1.5, 1.1), bevel=.1); m.box('metal', '#17191b', (.28, .46, .05), (s * .78, 1.5, 1.87), bevel=.05); m.cyl('metal', '#77806a', .11, 1.7, (s * 2.4, 1.18, -.3), (90, 0, 0), 8); m.box('metal', DK, (.06, .16, .7), (s * 2.4, 1.33, -.4), bevel=.01); m.cyl('metal', '#77806a', .09, 1.5, (s * 3.92, 1.38, -1.4), (90, 0, 0), 8)
        m.tube('metal', STL, (s * .7, 1.2, -.9), (s * 1.2, .35, -.9), .06); m.cyl('metal', RUB, .32, .2, (s * 1.25, .32, -.9), (0, 0, 90), 12)
    m.tube('metal', STL, (0, 1.2, 2.7), (0, .3, 2.8), .06); m.cyl('metal', RUB, .26, .16, (0, .27, 2.8), (0, 0, 90), 12)
@node
def boat(m): # rigid patrol boat with a V hull and wheelhouse
    H = lambda y, w, z0, z1: (y, w, z0, z1); bm = bmesh.new(); R = []
    for z, w, k, d in ((-3.2, 1.15, -.35, .95), (-1, 1.3, -.4, .95), (1.2, 1.2, -.35, 1.05), (2.6, .72, -.1, 1.2), (3.7, .06, .55, 1.35)): R.append([bm.verts.new(p) for p in ((-w, d, z), (-w * .86, .25 if z < 3 else .8, z), (0, k, z), (w * .86, .25 if z < 3 else .8, z), (w, d, z))])
    for a, b in zip(R, R[1:]): [bm.faces.new((a[i], b[i], b[i + 1], a[i + 1])) for i in range(4)]
    bm.faces.new(R[0][::-1]); bm.faces.new(R[-1]); [bm.faces.new((a[4], b[4], b[0], a[0])) for a, b in zip(R, R[1:])]
    m._add(bm, 'paint', P, .02, Matrix())
    for s in (-1, 1): m.tube('metal', RUB, (s * 1.18, .95, -3.2), (s * 1.33, .95, -1), .12, 8); m.tube('metal', RUB, (s * 1.33, .95, -1), (s * 1.23, 1.05, 1.2), .12, 8); m.tube('metal', RUB, (s * 1.23, 1.05, 1.2), (s * .74, 1.2, 2.6), .12, 8); m.tube('metal', RUB, (s * .74, 1.2, 2.6), (0, 1.35, 3.72), .12, 8); m.box('band', B, (.03, .3, 1.4), (s * 1.27, .62, -.3), (0, 0, -s * 14), 0); m.box('metal', GUN, (.42, .8, .5), (s * .5, .95, -3.45), bevel=.08); m.box('metal', DK, (.12, .9, .2), (s * .5, .2, -3.5), bevel=.03)
    m.box('planks', '#9a917f', (2.1, .04, 3.6), (0, 1.0, -1.2), bevel=0); m.prism('paint', '#e2e2e2', [(-1.7, 1.0), (-1.55, 2.3), (-.35, 2.3), (.1, 1.55), (.15, 1.0)], 1.5, bevel=.04); m.prism('metal', '#273640', [(-.33, 2.22), (.06, 1.62), (.1, 1.62), (-.28, 2.24)], 1.3, bevel=.005); P2(m, 'metal', '#273640', (.02, .42, .8), (.76, 1.98, -.95), bevel=0)
    m.tube('metal', DK, (-.6, 2.3, -1.4), (-.6, 3.1, -1.6), .03); m.tube('metal', DK, (.6, 2.3, -1.4), (.6, 3.1, -1.6), .03); m.tube('metal', DK, (-.6, 3.1, -1.6), (.6, 3.1, -1.6), .03); m.box('metal', '#dfe3df', (.9, .1, .16), (0, 3.2, -1.6), bevel=.04); cans(m, .8, 1.25, -2.6)
@node
def boat_turret(m): m.cyl('metal', DK, .42, .1, (0, 0, 0), seg=14); m.cyl('metal', GUN, .1, .34, (0, .16, 0), seg=8); [m.box('paint', P, (.4, .55, .04), (s * .3, .34, .34), (-8, s * 16, 0), .015) for s in (-1, 1)]
@node
def boat_barrel(m): buggy_barrel(m)
@node
def mech(m): # walker: hip block
    m.box('metal', GUN, (1.9, .55, 1.2), (0, 3.45, 0), bevel=.1); m.cyl('metal', DK, .75, .3, (0, 3.78, 0), seg=16); m.box('paint', P, (.9, .7, .3), (0, 3.4, .62), (8, 0, 0), .06); m.box('band', B, (.5, .2, .03), (0, 3.5, .79), (8, 0, 0), 0)
@node
def mech_hip(m):
    m.cyl('metal', GUN, .42, .7, (0, 0, 0), (0, 0, 90), 14); m.box('metal', DK, (.42, 1.6, .5), (0, -.9, .03), bevel=.06); m.box('paint', P, (.72, 1.15, .62), (0, -.72, .08), (0, 0, 0), .1, taper=1.12); [m.tube('metal', STL, (s * .2, -.3, -.36), (s * .2, -1.6, -.3), .06, 8) for s in (-1, 1)]; m.box('metal', DK, (.5, .3, .1), (0, -.55, .42), bevel=.03)
@node
def mech_knee(m):
    m.cyl('metal', GUN, .36, .66, (0, 0, 0), (0, 0, 90), 14); m.box('metal', DK, (.34, 1.4, .4), (0, -.8, -.08), bevel=.05); m.box('paint', P, (.6, .95, .3), (0, -.68, .2), (-4, 0, 0), .07, taper=1.15); m.tube('metal', STL, (0, -.15, -.35), (0, -1.35, -.32), .07, 8)
    m.box('metal', GUN, (.9, .26, .9), (0, -1.6, .05), bevel=.07); [m.box('metal', DK, (.34, .22, .75), (s * .27, -1.63, .62), (6, s * 6, 0), .06) for s in (-1, 1)]; m.box('metal', DK, (.5, .2, .5), (0, -1.64, -.5), bevel=.05)
@node
def mech_turret(m):
    m.loft('paint', P, [(0, 0, 0, .8, .7, 3), (0, .3, 0, 1.2, .95, 3.4), (0, 1.35, -.05, 1.3, 1.0, 3.4), (0, 1.75, -.15, .95, .75, 3)], 16, smooth=28); m.prism('metal', '#273640', [(.75, .8), (1.05, .85), (1.02, 1.25), (.72, 1.55)], 1.3, bevel=.05); m.box('metal', DK, (1.5, .08, .4), (0, 1.52, .78), (24, 0, 0), .02); m.box('metal', DK, (1.5, .1, .3), (0, .78, .95), bevel=.02)
    m.box('metal', GUN, (1.5, 1.0, .6), (0, .85, -1.15), bevel=.08); [m.cyl('metal', '#5a4638', .16, .7, (s * .5, 1.45, -1.25), (-15, 0, 0), 9) for s in (-1, 1)]; [m.box('louver', DK, (1.2, .05, .1), (0, .6 + i * .16, -1.47), bevel=0) for i in range(4)]; m.box('band', B, (.7, .3, .02), (0, .5, .96), bevel=0)
    m.cyl('metal', GUN, .3, .7, (-1.4, 1.35, 0), (0, 0, 90), 12); m.box('paint', P, (.95, .85, 1.3), (-1.75, 1.55, .1), bevel=.08); m.box('metal', DK, (.8, .7, .1), (-1.75, 1.55, .74), bevel=.02); [m.cyl('metal', '#17191b', .11, .06, (-1.95 + (i % 2) * .4, 1.8 - (i // 2) * .25, .8), (90, 0, 0), 9) for i in range(6)]
    m.cyl('metal', GUN, .3, .7, (1.4, .95, .1), (0, 0, 90), 12); m.tube('metal', DK, (-.9, 1.7, -.7), (-.95, 3.3, -.8), .02, 5)
@node
def mech_barrel(m):
    m.box('paint', P, (.62, .72, 1.3), (0, 0, .35), bevel=.09); m.box('metal', GUN, (.42, .5, .7), (0, -.02, 1.2), bevel=.05); [m.cyl('metal', DK, .085, 1.7, (0, y, 2.1), (90, 0, 0), 10) for y in (-.13, .13)]; [m.cyl('metal', GUN, .12, .3, (0, y, 2.75), (90, 0, 0), 10) for y in (-.13, .13)]; m.box('metal', '#5f6a50', (.34, .5, .6), (.42, -.1, .1), bevel=.05)
if __name__ == '__main__':
    reset()
    for k, f in N.items(): m = Model(k); f(m); o = m.join(rays=16, floor=False, subdiv=0, aod=1.2); print(k, sum(len(p.vertices) - 2 for p in o.data.polygons), end='; ')
    bpy.ops.export_scene.gltf(filepath=sys.argv[1], export_format='GLB', export_apply=True, export_yup=True, export_materials='EXPORT', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False)
