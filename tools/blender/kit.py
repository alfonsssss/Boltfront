# Map kit: every building, wall and prop on the maps, modelled in Blender in the "weathered" style (QUALITY_PLAN.md).
#   python tools/blender/kit.py .models/kit-raw.glb src/kit.json [preview.png [module]]
# Each module exports two meshes: <name> (full) and <name>_lo (big parts only, no bevels: far LOD + shadow caster) and its
# collision boxes / ramps go to kit.json, authored in the same call as the visible part so the two can never drift apart.
import random
import sys, os, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib; from lib import *
reset(); K = {}
def mod(f): K[f.__name__] = f; return f
CREAM, STONE, WOOD, DARKW, TEAL, RUST, STEEL, CONC, WHITE = '#f0ddbc', '#d9ccb0', '#b48a5c', '#6d5a48', '#3f7f86', '#a8492f', '#6b7278', '#c9c6bd', '#ffffff'

def stairs(m, x, z, y0, y1, run, w, ry=0, tex='planks', col='#a98660', rail=True):
    """flight rising along local +z from (x, z) = foot centre"""
    n = max(3, round((y1 - y0) / .27)); a = math.radians(ry); fx, fz = math.sin(a), math.cos(a)
    for i in range(n):
        d = (i + .5) * run / n; h = (y1 - y0) / n * (i + 1); m.box(tex, col, (w, .09 if tex == 'planks' else h, run / n + .03), (x + fx * d, y0 + (h - .045 if tex == 'planks' else h / 2), z + fz * d), (0, ry, 0), .012)
    if tex == 'planks':
        for s in (-1, 1): L = math.hypot(run, y1 - y0); m.box('planks', DARKW, (.07, .28, L), (x + fx * run / 2 + fz * s * w / 2, (y0 + y1) / 2 - .08, z + fz * run / 2 - fx * s * w / 2), (-math.degrees(math.atan2(y1 - y0, run)), ry, 0), .01)
    m.solid((x + fx * run / 2, (y0 + y1) / 2, z + fz * run / 2), (w, y1 - y0, run + .02), ry, 'o' if tex == 'planks' else 'r')
def slab(m, tex, col, x0, x1, z0, z1, y, t=.2, hole=None, solid=True):
    """floor at height y (top), optional rectangular hole (x0, x1, z0, z1)"""
    R = [(x0, x1, z0, z1)] if not hole else [(x0, hole[0], z0, z1), (hole[1], x1, z0, z1), (hole[0], hole[1], z0, hole[2]), (hole[0], hole[1], hole[3], z1)]
    for a, b, c, d in R:
        if b - a > .05 and d - c > .05: m.box(tex, col, (b - a, t, d - c), ((a + b) / 2, y - t / 2, (c + d) / 2), bevel=0, solid=solid)
def gable(m, w, d, y, a=26, rf=WHITE, wall=CREAM, over=.45, solid=True):
    tn = math.tan(math.radians(a)); L = (d / 2 + over) / math.cos(math.radians(a))
    for s in (-1, 1):
        yy = y + tn * (d / 2) - tn * (d / 2 + over) / 2 + .1; m.box('rooftile', rf, (w + 2 * over, .18, L), (0, yy, s * (d / 2 + over) / 2), (s * a, 0, 0), .02)
        m.box('planks', DARKW, (w + 2 * over + .02, .16, .1), (0, y - tn * over + .06, s * (d / 2 + over)), bevel=.01)
    m.cyl('rooftile', rf, .16, w + 2 * over + .1, (0, y + tn * d / 2 + .16, 0), (0, 0, 90), 7)
    for x in (-w / 2, w / 2): m.prism('plaster', wall, [(-d / 2, 0), (d / 2, 0), (0, tn * d / 2)], .3, (x, y, 0), bevel=0)
    if solid:
        for s in (-1, 1): m.solid((0, y + tn * d / 4, s * d / 4), (w, tn * d / 2, d / 2), 0 if s < 0 else 180, 'r')
def quoins(m, w, d, h, col=STONE):
    for x in (-1, 1):
        for z in (-1, 1): m.box('stone', col, (.46, h, .46), (x * w / 2, h / 2, z * d / 2), bevel=.03)
def plinth(m, w, d, doors=()):
    """stone base course on every side, cut open at doors [(side, centre, width)]"""
    for side, L in (('f', w), ('b', w), ('l', d), ('r', d)):
        cuts = sorted((c - q / 2 - .06, c + q / 2 + .06) for s_, c, q in doors if s_ == side); u = -L / 2 - .2
        for c0, c1 in cuts + [(L / 2 + .2, None)]:
            if c0 - u > .1:
                c = (u + c0) / 2; ln = c0 - u; p, sz = {'f': ((c, .1, d / 2), (ln, .8, .42)), 'b': ((c, .1, -d / 2), (ln, .8, .42)), 'l': ((-w / 2, .1, c), (.42, .8, ln)), 'r': ((w / 2, .1, c), (.42, .8, ln))}[side]
                m.box('stone', STONE, sz, p, bevel=.03)
            u = c1
def shell(m, w, d, h, y, col, F=(), B=(), Lh=(), R=(), shut=None):
    """four walls; holes given in centred coordinates (u, width, y0, y1) per side seen in +x / +z direction"""
    sh = (shut, 1) if shut else None; si = (shut, -1) if shut else None; q = lambda H, L: [(u + L / 2, a, b, c) for u, a, b, c in H]
    m.wall('plaster', col, (-w / 2, d / 2), (w / 2, d / 2), h, y=y, holes=q(F, w), shut=sh); m.wall('plaster', col, (-w / 2, -d / 2), (w / 2, -d / 2), h, y=y, holes=q(B, w), shut=si)
    m.wall('plaster', col, (-w / 2, -d / 2), (-w / 2, d / 2), h, y=y, holes=q(Lh, d), shut=sh); m.wall('plaster', col, (w / 2, -d / 2), (w / 2, d / 2), h, y=y, holes=q(R, d), shut=si)
WIN = lambda u, w=1.1: (u, w, 1.0, 2.25)
DOOR = lambda u, w=1.7: (u, w, 0, 2.4)

@mod
def house2(m): # two floors, stairs inside, windows to shoot from
    w, d, h = 9, 7.4, 3.2; plinth(m, w, d, [('f', -2.2, 1.7), ('b', 2.4, 1.7)])
    shell(m, w, d, h, 0, CREAM, [DOOR(-2.2), WIN(1.8, 1.3)], [DOOR(2.4), WIN(-2)], [WIN(1.4)], [WIN(-.6)], TEAL)
    shell(m, w, d, 2.9, h, CREAM, [WIN(-2.2), WIN(1.8, 1.3)], [WIN(2.4), WIN(-2)], [WIN(1.4)], [WIN(1.2)], TEAL)
    slab(m, 'planks', WOOD, -w / 2, w / 2, -d / 2, d / 2, h, hole=(-4.2, -2.8, -3.2, 1.2)); slab(m, 'paving', STONE, -w / 2 + .1, w / 2 - .1, -d / 2 + .1, d / 2 - .1, .08, .3)
    stairs(m, -3.5, -3.1, .08, h, 4.3, 1.3); quoins(m, w, d, h + 2.9); gable(m, w, d, h + 2.9)
    m.box('planks', WOOD, (1.6, .8, .7), (2.8, .48, -2.6), solid=True); m.box('planks', DARKW, (1.2, 1, .5), (3.6, h + .5, 2.7), solid=True)
    m.box('canvas', '#c2553a', (2.8, .05, 1.3), (-2.2, 2.85, d / 2 + .75), (17, 0, 0)); [m.tube('metal', '#4a4a4a', (x, 2.65, d / 2 + 1.35), (x, 2.4, d / 2 + .15), .025) for x in (-3.5, -.9)]
    m.box('metal', '#c8b27a', (.2, .3, .16), (-.95, 2.15, d / 2 + .3)); m.tube('metal', STEEL, (w / 2 + .1, .2, d / 2 + .3), (w / 2 + .1, h + 2.8, d / 2 + .3), .05)
    m.box('stone', STONE, (.7, 1.5, .7), (2.6, h + 5.0, -1.1)); m.box('rooftile', WHITE, (.95, .12, .95), (2.6, h + 5.8, -1.1))
@mod
def houseflat(m): # roof terrace with parapet, outside stairs
    w, d, h = 9, 8, 3.3; col = '#e6b98a'; plinth(m, w, d, [('f', 1.8, 1.7), ('l', -1.6, 1.7)])
    shell(m, w, d, h, 0, col, [DOOR(1.8), WIN(-2.2, 1.4)], [WIN(-2), WIN(2)], [DOOR(-1.6)], [WIN(1.5)], '#54718a')
    slab(m, 'paving', STONE, -w / 2 + .1, w / 2 - .1, -d / 2 + .1, d / 2 - .1, .08, .3); slab(m, 'concrete', CONC, -w / 2 - .25, w / 2 + .25, -d / 2 - .25, d / 2 + .25, h + .2, .28)
    quoins(m, w, d, h, '#cdb48f'); T = h + .2
    for a, b in (((-w / 2, d / 2), (w / 2, d / 2)), ((-w / 2, -d / 2), (w / 2, -d / 2)), ((-w / 2, -d / 2), (-w / 2, d / 2)), ((w / 2, -d / 2), (w / 2, 1.6))): m.wall('plaster', col, a, b, 1.0, .28, T)
    for a, b in (((-w / 2, d / 2), (w / 2, d / 2)), ((-w / 2, -d / 2), (w / 2, -d / 2)), ((-w / 2, -d / 2), (-w / 2, d / 2)), ((w / 2, -d / 2), (w / 2, 1.6))): L = math.hypot(b[0] - a[0], b[1] - a[1]); m.box('stone', STONE, (L + .3, .1, .4) if a[1] == b[1] else (.4, .1, L + .3), ((a[0] + b[0]) / 2, T + 1.03, (a[1] + b[1]) / 2))
    stairs(m, w / 2 + .95, -d / 2 + 1.2, 0, T, 5.0, 1.5, tex='stone', col=STONE); slab(m, 'stone', STONE, w / 2 + .15, w / 2 + 1.7, 2.18, d / 2, T, .3); m.box('stone', STONE, (1.3, T - .3, .4), (w / 2 + .95, (T - .3) / 2, d / 2 - .3), solid=True)
    m.box('canvas', '#d8c9a3', (3.4, .05, 3), (-2.2, T + 2.35, -1.6), (5, 0, 0)); [m.tube('planks', DARKW, (x, T, z), (x, T + 2.4, z), .045) for x in (-3.8, -.6) for z in (-3, -.2)]
    m.loft('metal', '#7d9196', [(0, 0, 0, .8, .8), (0, 1.3, 0, .8, .8), (0, 1.5, 0, .3, .3)], 12, (2.6, T, -2.4)); m.solid((2.6, T + .7, -2.4), (1.4, 1.4, 1.4))
@mod
def house1(m): # small one-room house, two doors
    w, d, h = 7, 5.6, 2.9; col = '#ead0a4'; plinth(m, w, d, [('f', 0, 1.7), ('b', 1.4, 1.7)])
    shell(m, w, d, h, 0, col, [DOOR(0), WIN(2.4, .9), WIN(-2.4, .9)], [DOOR(1.4), WIN(-1.8)], [WIN(0)], [WIN(0)], '#8c4a3a')
    slab(m, 'paving', STONE, -w / 2 + .1, w / 2 - .1, -d / 2 + .1, d / 2 - .1, .08, .3); quoins(m, w, d, h); gable(m, w, d, h); m.box('planks', WOOD, (1.4, .85, .8), (-2.4, .5, 1.6), solid=True); m.box('stone', STONE, (.6, 1.3, .6), (-2, 4.2, -.9))
@mod
def shop(m): # wide open front, counter, walkable roof reached by crates
    w, d, h = 11, 7, 3.4; col = '#dfa27c'; plinth(m, w, d, [('f', -2.9, 3), ('f', 2.9, 3), ('r', 0, 1.7)])
    shell(m, w, d, h, 0, col, [(-2.9, 3, 0, 2.6), (2.9, 3, 0, 2.6)], [WIN(-3), WIN(3)], [], [DOOR(0)], '#456f5c'); slab(m, 'paving', STONE, -w / 2 + .1, w / 2 - .1, -d / 2 + .1, d / 2 - .1, .08, .3)
    slab(m, 'concrete', CONC, -w / 2 - .3, w / 2 + .3, -d / 2 - .3, d / 2 + .3, h + .2, .3); quoins(m, w, d, h); m.box('planks', WOOD, (4.4, 1.05, .8), (-1.8, .6, -1), solid=True); m.box('planks', DARKW, (4.4, .08, 1), (-1.8, 1.16, -1))
    for i, x in enumerate((-2.9, 2.9)):
        for k in range(6): m.box('canvas', ('#c2553a', '#f1e6cc')[k % 2], (.62, .05, 1.7), (x - 1.55 + k * .62, 2.95, d / 2 + .95), (20, 0, 0), .0)
    m.box('planks', '#2f4f52', (4.6, .7, .1), (0, 3.15, d / 2 + .22)); m.box('stone', STONE, (w + .7, .35, .35), (0, h + .4, d / 2 + .1), solid=True)
    for x, z, s_ in ((-4.4, 2.6, .9), (4.4, -2.5, 1.0), (4.2, 2.5, .7)): m.box('planks', '#c9a878', (s_, s_, s_), (x, s_ / 2 + .08, z), (0, 10 * x, 0), solid=True)
@mod
def ruin(m): # shelled house: broken walls, rubble, upper floor corner
    w, d = 9, 7.4; C = '#dcc6a0'
    for a, b, H in (((-4.5, 3.7), (-1.4, 3.7), [3.2, 5.6, 2.6]), ((.6, 3.7), (4.5, 3.7), [1.1, .8, 1.6]), ((-4.5, -3.7), (1.2, -3.7), [5.8, 4.4, 1.3]), ((-4.5, -3.7), (-4.5, 3.7), [5.8, 3.0, 5.2]), ((4.5, -3.7), (4.5, -.8), [1.2, 2.4]), ((4.5, 1.4), (4.5, 3.7), [2.0, 1.2])):
        n = len(H)
        for i, hh in enumerate(H):
            A = [a[k] + (b[k] - a[k]) * i / n for k in (0, 1)]; B = [a[k] + (b[k] - a[k]) * (i + 1) / n for k in (0, 1)]; m.wall('plaster', C, A, B, hh, .34); m.box('stone', '#c9a98a', (.55, .3, .42), ((A[0] + B[0]) / 2, hh + .05, (A[1] + B[1]) / 2), (0, 90 if a[0] == b[0] else 0, 12), .06)
    slab(m, 'paving', STONE, -4.4, 4.4, -3.6, 3.6, .06, .3); slab(m, 'planks', DARKW, -4.4, -1.2, -3.6, .2, 3.1, .22); stairs(m, -.6, -2.9, .06, 1.2, 1.5, 1.1, 90, 'stone', STONE)
    for i in range(16): a = i * 2.4; r = 1 + (i * 37 % 10) * .28; s_ = .35 + (i * 13 % 7) * .09; m.box('stone', '#cdb999', (s_ * 1.3, s_, s_), (1.4 + math.cos(a) * r, s_ * .3, .4 + math.sin(a) * r), (i * 23, i * 41, i * 17), .05)
    for i in range(3): m.box('planks', DARKW, (.18, .18, 4.6), (-.4 + i * 1.3, 1.5 - i * .35, .6), (-28 + i * 9, 24 * i, 0), .01)
    m.solid((1.6, .45, .5), (3, .9, 2.4))
@mod
def wall_low(m): m.box('stone', STONE, (4, 1.15, .42), (0, .47, 0), bevel=.05, solid=True); m.box('stone', '#e8dcc2', (4.06, .14, .56), (0, 1.1, 0), bevel=.03)
@mod
def wall_high(m): m.wall('plaster', '#e9d3ab', (-2.05, 0), (2.05, 0), 2.9, .36); m.box('stone', STONE, (4.1, .7, .5), (0, .15, 0), bevel=.03); m.box('rooftile', WHITE, (4.15, .12, .7), (0, 2.98, 0), (0, 0, 0), .03)
@mod
def archway(m):
    m.wall('plaster', '#e9d3ab', (-3, 0), (3, 0), 4.2, .6, holes=[(3, 2.8, 0, 3)]); m.box('rooftile', WHITE, (6.2, .16, 1.1), (0, 4.3, 0), bevel=.03)
    for x in (-1.7, 1.7): m.box('stone', STONE, (.6, 3.1, .85), (x, 1.5, 0), solid=True)
    m.box('stone', STONE, (4, .5, .85), (0, 3.2, 0)); m.box('stone', '#efe4cc', (.5, .8, .95), (0, 3.25, 0))
@mod
def fountain(m):
    m.loft('stone', STONE, [(0, -.3, 0, 2.6, 2.6), (0, .75, 0, 2.6, 2.6), (0, .8, 0, 2.7, 2.7), (0, .92, 0, 2.7, 2.7), (0, .92, 0, 2.2, 2.2), (0, .55, 0, 2.15, 2.15)], 12, smooth=None); m.loft('paving', '#3f8f96', [(0, .5, 0, 2.2, 2.2), (0, .66, 0, 2.2, 2.2)], 12)
    m.loft('stone', STONE, [(0, .4, 0, .5, .5), (0, 1.7, 0, .3, .3), (0, 1.8, 0, 1.1, 1.1), (0, 2.0, 0, 1.2, 1.2), (0, 1.95, 0, .3, .3), (0, 2.8, 0, .16, .16), (0, 3.0, 0, .3, .3), (0, 3.2, 0, .05, .05)], 10)
    for a in (0, 45): m.solid((0, .45, 0), (4.9, .95, 2.1), a); m.solid((0, .45, 0), (2.1, .95, 4.9), a)
    m.solid((0, 1.4, 0), (.8, 2.8, .8))
@mod
def stall(m):
    m.box('planks', WOOD, (3, .95, 1), (0, .47, 0), solid=True); [m.tube('planks', DARKW, (x, 0, z), (x, 2.4 - z * .25, z), .05) for x in (-1.5, 1.5) for z in (-.9, .9)]
    for k in range(6): m.box('canvas', ('#3f7f86', '#f1e6cc')[k % 2], (.58, .05, 2.5), (-1.45 + k * .58, 2.45, 0), (14, 0, 0), 0)
    for i in range(4): m.box('planks', '#c9a878', (.6, .25, .7), (-1.05 + i * .7, 1.06, 0), bevel=.02); m.box('canvas', ('#d2743a', '#c8b03a', '#8aa04a', '#a83a34')[i], (.5, .12, .6), (-1.05 + i * .7, 1.2, 0), bevel=.05)
def container(m, y=0, op=False, x=0, z=0, col=WHITE):
    L, H, W = 6.1, 2.6, 2.44
    for s in (-1, 1): m.box('corrugated', col, (L, H - .2, .08), (x, y + H / 2, z + s * (W / 2 - .06)), bevel=0)
    m.box('corrugated', col, (L, .08, W), (x, y + H - .1, z), bevel=0); m.box('planks', DARKW, (L, .1, W - .1), (x, y + .12, z), bevel=0)
    for ex in (-1, 1):
        if not op: m.box('corrugated', col, (.08, H - .2, W - .1), (x + ex * (L / 2 - .06), y + H / 2, z), bevel=0)
        for s in (-1, 1): m.box('metal', col, (.16, H, .16), (x + ex * (L / 2 - .05), y + H / 2, z + s * (W / 2 - .06)), bevel=.02)
        for yy in (.08, H - .08): m.box('metal', col, (.16, .16, W), (x + ex * (L / 2 - .05), y + yy, z), bevel=.02)
        if not op and ex > 0: [m.tube('metal', '#8a8f92', (x + L / 2 + .04, y + .2, z + q), (x + L / 2 + .04, y + H - .2, z + q), .025) for q in (-.75, -.3, .3, .75)]
    for s in (-1, 1):
        for yy in (.08, H - .08): m.box('metal', col, (L, .16, .14), (x, y + yy, z + s * (W / 2 - .04)), bevel=.02)
    if op:
        for s in (-1, 1): m.solid((x, y + H / 2, z + s * (W / 2 - .08)), (L, H, .16)); m.box('corrugated', col, (1.15, H - .3, .06), (x + L / 2 + .5, y + H / 2, z + s * (W / 2 + .25)), (0, s * -25, 0), 0)
        m.solid((x, y + H - .1, z), (L, .2, W)); m.solid((x, y + .08, z), (L, .16, W))
    else: m.solid((x, y + H / 2, z), (L, H, W))
@mod
def cont(m): container(m)
@mod
def cont_open(m): container(m, op=True)
@mod
def cont2(m): container(m); container(m, 2.6, x=.5)
@mod
def crane(m): # harbour gantry crane, landmark of B
    Y = '#d9a02f'
    for x in (-5, 5):
        for z in (-4, 4): m.box('metal', Y, (.7, 16, .7), (x, 8, z), bevel=.05); m.box('metal', '#3a3d42', (1.3, .9, 1.5), (x, .45, z), solid=True); m.solid((x, 5, z), (.8, 10, .8))
        m.box('metal', Y, (.55, .8, 8.6), (x, 4.2, 0)); m.box('metal', Y, (.55, .8, 8.6), (x, 15.6, 0)); L = math.hypot(8, 10.6); [m.box('metal', Y, (.3, .3, L), (x, 9.9, 0), (s * math.degrees(math.atan2(10.6, 8)), 0, 0)) for s in (-1, 1)]
    for z in (-1.4, 1.4): m.box('metal', Y, (34, 1.1, .5), (6, 16.4, z)); [m.box('metal', Y, (.16, .16, 2.8), (-10 + i * 2.9, 16.2, 0)) for i in range(12)] if z > 0 else None
    m.box('metal', '#e8e4da', (2.6, 2.4, 2.4), (3, 14.4, 0), bevel=.08); m.box('metal', '#2a4a58', (2.7, 1, 2.5), (3, 14.7, 0)); m.box('corrugated', '#a8492f', (6, 2.6, 3.2), (-7, 18.2, 0)); m.box('metal', Y, (.5, 6, .5), (0, 19.5, 0))
    for x in (-10, 22): m.tube('metal', '#3a3d42', (0, 22.4, 0), (x, 17, 0), .08)
    for z in (-.5, .5): m.tube('metal', '#2a2a2a', (14, 16, z), (14, 8, z), .05)
    m.box('metal', '#c0392b', (3.4, .5, 1.6), (14, 7.8, 0))
@mod
def warehouse(m): # big doors both ends, mezzanine with stairs
    w, d, h = 18, 13, 6.4; C = '#b9c4c4'
    m.wall('corrugated', C, (-w / 2, d / 2), (w / 2, d / 2), h, .24, holes=[(5, 1.8, 0, 2.5), (12, 3.4, 2.9, 4.6)], sill=False); m.wall('corrugated', C, (-w / 2, -d / 2), (w / 2, -d / 2), h, .24, holes=[(13, 1.8, 0, 2.5), (5, 3.4, 2.9, 4.6)], sill=False)
    for x in (-1, 1): m.wall('corrugated', C, (x * w / 2, -d / 2), (x * w / 2, d / 2), h, .24, holes=[(d / 2, 5.4, 0, 4.4)], sill=False); m.prism('corrugated', C, [(-d / 2, 0), (d / 2, 0), (0, 2)], .24, (x * w / 2, h, 0), bevel=0)
    a = math.degrees(math.atan2(2, d / 2)); L = math.hypot(2, d / 2 + .4)
    for s in (-1, 1): m.box('corrugated', '#a4604a', (w + .9, .14, L + .3), (0, h + 1.02, s * d / 4), (s * a, 0, 0), 0); m.solid((0, h + 1, s * d / 4), (w, 2, d / 2), 0 if s < 0 else 180, 'r')
    for i in range(5):
        x = -w / 2 + .35 + i * (w - .7) / 4
        for z in (-1, 1): m.box('metal', STEEL, (.28, h, .3), (x, h / 2, z * (d / 2 - .25)))
        for s in (-1, 1): m.box('metal', STEEL, (.2, .3, L), (x, h + .8, s * d / 4), (s * a, 0, 0))
    slab(m, 'concrete', CONC, -w / 2, w / 2, -d / 2, d / 2, .08, .4); slab(m, 'planks', WOOD, -w / 2 + .2, w / 2 - .2, -d / 2 + .2, -d / 2 + 3.4, 2.9, .2); stairs(m, 1, .55, .08, 2.9, 3.7, 1.6, 180)
    for x in (-8.6, -4, 4, 8.6): m.box('metal', STEEL, (.2, 2.8, .2), (x, 1.4, -d / 2 + 3.3), solid=True)
    for a_, b_ in ((-8.7, .1), (1.9, 8.7)): m.box('planks', DARKW, (b_ - a_, 1, .07), ((a_ + b_) / 2, 3.4, -d / 2 + 3.35), solid=True)
    for x, z, y in ((-5.5, 1.6, 0), (-4.2, 1.9, 0), (-5, 1.7, 1.2), (5, 2.6, 0), (5.2, 1.2, 0), (0, 3.6, 0)): m.box('planks', '#c9a878', (1.2, 1.2, 1.2), (x, y + .68, z), (0, x * 9, 0), solid=True)
@mod
def crates(m):
    for x, z, y, s_, r in ((0, 0, 0, 1.2, 4), (1.25, .15, 0, 1.0, -8), (.3, .05, 1.2, .9, 20)):
        m.box('planks', '#c9a878', (s_, s_, s_), (x - .5, y + s_ / 2, z), (0, r, 0), solid=True)
        for yy in (.06, s_ - .06): m.box('planks', '#8f6b45', (s_ + .05, .1, s_ + .05), (x - .5, y + yy, z), (0, r, 0), .01)
@mod
def crate(m): m.box('planks', '#c9a878', (1.3, 1.2, 1.3), (0, .6, 0), solid=True); [m.box('planks', '#8f6b45', (1.36, .12, 1.36), (0, y, 0), bevel=.01) for y in (.06, 1.14)]; m.box('canvas', '#5f6b4a', (1.0, .22, .8), (0, 1.3, 0), (0, 14, 0), .06)
@mod
def pallets(m):
    for i in range(6): [m.box('planks', '#b99a6c', (1.3, .05, .16), (0, i * .17 + .14, -.5 + k * .25), (0, i * 5, 0), 0) for k in range(5)]; m.box('planks', '#94784f', (1.2, .1, 1.1), (0, i * .17 + .06, 0), (0, i * 5, 0), 0)
    m.solid((0, .55, 0), (1.3, 1.1, 1.2))
@mod
def sandbags(m): # straight breastwork 3.2 m
    for row in range(4):
        n = 5 - (row == 3); 
        for i in range(n): m.loft('canvas', ('#b7a47c', '#a8966f', '#c2b08a')[(i + row) % 3], [(0, -.36, 0, .13, .13), (0, -.24, 0, .17, .21), (0, .24, 0, .17, .21), (0, .36, 0, .13, .13)], 7, (-1.3 + i * .65 + (row % 2) * .16 + (row == 3) * .2, .15 + row * .27, 0), (0, 3 * (i % 3 - 1), 90))
    m.solid((0, .55, 0), (3.3, 1.12, .5))
@mod
def sandring(m): # horseshoe position
    for k in range(-3, 4):
        a = math.radians(k * 30); r = 1.9
        for row in range(4): b = a + (row % 2) * .15; m.loft('canvas', ('#b7a47c', '#a8966f', '#c2b08a')[(k + row) % 3], [(0, -.42, 0, .13, .13), (0, -.28, 0, .17, .22), (0, .28, 0, .17, .22), (0, .42, 0, .13, .13)], 7, (math.sin(b) * r, .15 + row * .27, math.cos(b) * r), (0, math.degrees(b), 90))
        m.solid((math.sin(a) * r, .55, math.cos(a) * r), (1.05, 1.12, .5), math.degrees(a))
@mod
def barrier(m): m.prism('concrete', CONC, [(-.38, 0), (.38, 0), (.34, .22), (.14, .5), (.11, 1.1), (-.11, 1.1), (-.14, .5), (-.34, .22)], 3, bevel=.02); m.solid((0, .55, 0), (3, 1.1, .55)); m.box('metal', '#d9a02f', (3.02, .12, .25), (0, .9, 0), bevel=0)
@mod
def hesco(m):
    for i in (-1, 0, 1): m.box('canvas', '#b3a17c', (1.4, 1.5, 1.3), (i * 1.42, .75, 0), bevel=.08); m.box('dirt', '#c8b08a', (1.2, .16, 1.1), (i * 1.42, 1.52, 0), bevel=.06); [m.box('metal', '#7d7a70', (.04, 1.5, 1.34), (i * 1.42 + s * .71, .75, 0), bevel=0) for s in (-1, 1)]
    m.solid((0, .78, 0), (4.3, 1.56, 1.3))
@mod
def car(m): # rusted-out saloon
    C = '#8fa6a0'; m.prism('metal', C, [(-2.1, .35), (2.1, .35), (2.15, .75), (1.9, .92), (.95, 1.0), (.35, 1.45), (-1.0, 1.47), (-1.6, 1.0), (-2.1, .95)], 1.65, bevel=.06, seg=2); m.prism('metal', '#1c2226', [(.88, 1.02), (.34, 1.4), (-.96, 1.42), (-1.45, 1.02)], 1.69, bevel=0)
    m.box('metal', C, (1.72, .09, 1.2), (0, 1.47, -.33)); [m.box('metal', C, (1.72, .5, .09), (0, 1.22, z)) for z in (-.35,)]
    for x in (-.8, .8):
        for z in (-1.35, 1.35): m.cyl('metal', '#1b1c1e', .33, .24, (x, .33, z), (0, 0, 90), 12); m.cyl('metal', '#8a8f92', .17, .26, (x, .33, z), (0, 0, 90), 8)
    for z in (-2.12, 2.14): m.box('metal', '#50565a', (1.7, .16, .1), (0, .48, z))
    for x in (-.6, .6): m.box('metal', '#e8e2c8', (.3, .16, .05), (x, .72, 2.14))
    m.solid((0, .55, 0), (1.75, .95, 4.3)); m.solid((0, 1.2, -.35), (1.6, .55, 2.1))
@mod
def truck(m): # canvas-back army truck
    C = '#6e7656'; m.box('metal', '#2c2e2b', (1.1, .3, 6.6), (0, .85, 0)); m.box('metal', C, (2.3, 1.5, 1.7), (0, 1.85, 2.1), bevel=.12, taper=.92, solid=True); m.box('metal', '#1c2a30', (2.1, .62, 1.5), (0, 2.12, 2.25), bevel=.03); m.box('metal', C, (2.2, .95, 1.1), (0, 1.35, 3.2), bevel=.12, solid=True)
    m.box('planks', '#7d6a4a', (2.4, .7, 4.2), (0, 1.4, -1.2), solid=True); m.loft('canvas', '#8b8a63', [(0, -2.1, 0, 1.2, .85, 5), (0, 2.1, 0, 1.2, .85, 5)], 10, (0, 2.35, -1.2), (90, 0, 0)); m.solid((0, 2.4, -1.2), (2.4, 1.5, 4.2)); m.solid((0, .7, 0), (2.2, .8, 6.6))
    for x in (-1, 1):
        for z in (-2.5, -1.3, 2.5): m.cyl('metal', '#1b1c1e', .5, .35, (x, .5, z), (0, 0, 90), 12); m.cyl('metal', '#6e7656', .24, .37, (x, .5, z), (0, 0, 90), 8)
    for x in (-.8, .8): m.box('metal', '#efe6c4', (.25, .25, .06), (x, 1.45, 3.77))
@mod
def bridge(m): # steel arch road bridge, landmark of C. Deck top at y=0, spans z -20..20
    RED = '#a8503a'; W = 9.4; m.box('concrete', CONC, (W, .5, 44), (0, -.25, 0), bevel=0, solid=True); m.box('dirt', '#6a6660', (6.4, .04, 44), (0, .02, 0), bevel=0)
    for x in (-1, 1):
        m.box('metal', RED, (.45, 1.3, 44), (x * W / 2, -.5, 0)); N = 12; P = [(-19 + i * 38 / N, 13 * (1 - (2 * i / N - 1) ** 2) - .2) for i in range(N + 1)]
        for (z0, y0), (z1, y1) in zip(P, P[1:]): L = math.hypot(z1 - z0, y1 - y0); m.box('metal', RED, (.75, .95, L + .25), (x * W / 2, (y0 + y1) / 2, (z0 + z1) / 2), (-math.degrees(math.atan2(y1 - y0, z1 - z0)), 0, 0), .04)
        for z, y in P[1:-1]: m.box('metal', RED, (.22, y, .22), (x * W / 2, y / 2, z), bevel=.02); m.solid((x * W / 2, min(y, 6) / 2, z), (.35, min(y, 6), .35))
        m.box('metal', '#8a8f92', (.1, .1, 44), (x * (W / 2 - .3), 1.02, 0)); m.box('concrete', CONC, (.3, .62, 44), (x * (W / 2 - .3), .3, 0), bevel=.03); m.solid((x * (W / 2 - .2), .5, 0), (.4, 1.05, 44)); [m.box('metal', '#8a8f92', (.08, .5, .08), (x * (W / 2 - .3), .8, -21 + i * 3), bevel=0) for i in range(15)]
        for z in (-14, 14): m.box('concrete', CONC, (1.5, 9, 2.2), (x * 3.4, -5, z), taper=.85, solid=True)
    for i in (3, 5, 7, 9): z, y = -19 + i * 38 / 12, 13 * (1 - (2 * i / 12 - 1) ** 2); m.box('metal', RED, (W, .4, .5), (0, y, z)); 
    for z in (-14, 14): m.box('concrete', CONC, (W, .9, 2.4), (0, -.95, z))
@mod
def bunker(m): # concrete strongpoint: firing slits, two entrances, roof reached by a ramp
    w, d, h = 12, 9, 3; C = '#b5b3a6'
    m.wall('concrete', C, (-w / 2, d / 2), (w / 2, d / 2), h, .8, holes=[(3, 3, 1.15, 1.95), (9, 3, 1.15, 1.95)], sill=False); m.wall('concrete', C, (-w / 2, -d / 2), (w / 2, -d / 2), h, .8, holes=[(6, 2.2, 0, 2.4)], sill=False)
    m.wall('concrete', C, (-w / 2, -d / 2), (-w / 2, d / 2), h, .8, holes=[(5.8, 2.6, 1.15, 1.95)], sill=False); m.wall('concrete', C, (w / 2, -d / 2), (w / 2, d / 2), h, .8, holes=[(2.4, 2, 0, 2.4), (6.6, 2, 1.15, 1.95)], sill=False)
    slab(m, 'concrete', C, -w / 2 - .7, w / 2 + .7, -d / 2 - .7, d / 2 + .7, h + .5, .6); slab(m, 'concrete', C, -w / 2, w / 2, -d / 2, d / 2, .06, .4)
    for a, b in (((-w / 2 - .4, d / 2 + .4), (w / 2 + .4, d / 2 + .4)), ((w / 2 + .4, -d / 2 - .4), (w / 2 + .4, d / 2 + .4)), ((-w / 2 - .4, -.5), (-w / 2 - .4, d / 2 + .4))): m.wall('concrete', C, a, b, .8, .5, h + .5)
    stairs(m, -w / 2 - 1.6, -d / 2 - 1.8, 0, h + .5, 5.6, 1.8, tex='concrete', col=C); m.box('concrete', C, (2.6, 1.2, 1.4), (0, .6, 0), solid=True); m.cyl('metal', '#5c6650', .9, .5, (2.5, h + .7, 1), seg=12); m.solid((2.5, h + .7, 1), (1.6, .5, 1.6))
    m.tube('metal', '#3a3d42', (-4, h + .5, -3), (-4, h + 6, -3), .05); [m.tube('metal', '#3a3d42', (-4.8, h + 3 + i, -3), (-3.2, h + 3 + i, -3), .025) for i in range(3)]
@mod
def shipshed(m): # open boat shed over the slipway (D)
    w, d, h = 13, 22, 8
    for i in range(5):
        z = -d / 2 + i * d / 4
        for x in (-1, 1): m.box('metal', '#4e6a72', (.45, h, .45), (x * w / 2, h / 2, z)); m.solid((x * w / 2, 3, z), (.55, 6, .55)); m.box('metal', '#4e6a72', (.35, .45, 7.1), (x * w / 4, h + 1.2, z), (0, 90, 0)) if False else None
        for x in (-1, 1): L = math.hypot(w / 2, 2.4); m.box('metal', '#4e6a72', (L, .4, .35), (x * w / 4, h + 1.1, z), (0, 0, -x * math.degrees(math.atan2(2.4, w / 2))))
        m.box('metal', '#4e6a72', (w, .3, .3), (0, h - .1, z))
    for x in (-1, 1): L = math.hypot(w / 2 + .7, 2.6); m.box('corrugated', '#8fa9a8', (L, .12, d + 1.6), (x * (w / 4 + .3), h + 1.35, 0), (0, 0, -x * math.degrees(math.atan2(2.4, w / 2))), 0); m.wall('corrugated', '#8fa9a8', (x * w / 2, -d / 2), (x * w / 2, d / 2), 2.6, .14, holes=[(5.5, 3, 0, 2.6), (16.5, 3, 0, 2.6)], sill=False); m.box('corrugated', '#8fa9a8', (.14, 2.4, d), (x * w / 2, 6.6, 0), bevel=0)
    for x in (-1.2, 1.2): m.box('metal', RUST, (.22, .2, d + 8), (x, .1, 4))
    m.box('metal', '#d9a02f', (w - 1, .5, .6), (0, h - .6, 3)); m.tube('metal', '#222222', (1, h - .8, 3), (1, 4.6, 3), .05); m.box('metal', '#c0392b', (.6, .6, .4), (1, 4.4, 3))
@mod
def hull(m): # fishing boat on cradles, deck reached by a ladder ramp
    R = []; 
    m.loft('planks', '#d9cbb0', [(0, -6.2, -.1, .9, 1.0, 2.6), (0, -3, 0, 1.75, 1.35, 3), (0, 1, 0, 1.8, 1.4, 3), (0, 4, .12, 1.3, 1.45, 2.4), (0, 6.6, .45, .12, 1.2, 2)], 12, (0, 2.1, 0), (90, 0, 0)); m.loft('metal', '#a8492f', [(0, -6.1, .25, .7, .8, 2.6), (0, -3, .3, 1.5, 1.15, 3), (0, 1, .3, 1.55, 1.2, 3), (0, 4, .4, 1.0, 1.2, 2.4), (0, 6.2, .7, .1, .9, 2)], 12, (0, 1.95, 0), (90, 0, 0))
    m.box('planks', '#3f7f86', (3.7, .22, 9.4), (0, 3.45, -1.3), bevel=.04); m.solid((0, 2.0, -1), (3.4, 3.1, 10.4)); m.solid((0, 2.2, 5), (1.8, 2.8, 2.4))
    m.box('planks', '#efe6d2', (2.1, 2.1, 2.4), (0, 4.5, -2.6), solid=True); m.box('metal', '#22343c', (2.16, .7, 2.0), (0, 5.0, -2.5), bevel=0); m.box('planks', '#3f7f86', (2.5, .14, 2.9), (0, 5.62, -2.6)); m.tube('planks', DARKW, (0, 3.5, 1.6), (0, 9.2, 1.6), .08); m.tube('planks', DARKW, (0, 5.2, 1.6), (0, 7.4, 5.6), .06)
    for z in (-4, 0, 3): m.box('planks', DARKW, (3.8, .4, .5), (0, .2, z)); [m.box('planks', DARKW, (.25, 1.9, .3), (s * 1.75, 1.0, z), (0, 0, s * 12)) for s in (-1, 1)]
    stairs(m, 2.5, -5.2, 0, 3.5, 5.2, 1.3); slab(m, 'planks', WOOD, 1.7, 3.2, 0, 1.6, 3.5, .15)
@mod
def scaffold(m): # climbable work platform
    for x in (-2.4, 0, 2.4):
        for z in (-1.1, 1.1): m.tube('metal', '#8a8f92', (x, 0, z), (x, 4.2, z), .05); m.solid((x, 1.6, z), (.16, 3.2, .16))
    slab(m, 'planks', WOOD, -2.5, 2.5, -1.2, 1.2, 3.1, .1); [m.tube('metal', '#8a8f92', (-2.4, y, z), (2.4, y, z), .035) for y in (3.6, 4.1) for z in (-1.1, 1.1)]; m.tube('metal', '#8a8f92', (-2.4, 0, 1.1), (2.4, 3, 1.1), .035)
    m.solid((0, 3.6, -1.15), (5, .9, .08)); m.solid((0, 3.6, 1.15), (5, .9, .08)); stairs(m, 6.4, 0, 0, 3.1, 3.9, 1.2, -90)
@mod
def hangar(m): # HQ hangar: half-round, open front
    N = 10; R = 6.5; d = 14
    for i in range(N): a0, a1 = math.pi * i / N, math.pi * (i + 1) / N; am = (a0 + a1) / 2; m.box('corrugated', '#8f9a86', (2 * R * math.sin(math.pi / N / 2) + .06, .14, d), (R * math.cos(am), R * .95 * math.sin(am), 0), (0, 0, math.degrees(am) - 90), 0)
    m.wall('corrugated', '#7d8876', (-R + .3, -d / 2), (R - .3, -d / 2), 3.6, .2, holes=[(6.2, 2, 0, 2.5)], sill=False); m.box('corrugated', '#7d8876', (8.6, 1.9, .2), (0, 4.55, -d / 2), bevel=0)
    for s in (-1, 1): m.solid((s * (R - .1), 1.4, 0), (.5, 2.8, d)); m.solid((s * (R - 1.1), 3.4, 0), (.5, 1.8, d)); m.box('concrete', CONC, (.7, .8, d + .2), (s * R, .3, 0))
    m.solid((0, 6, 0), (8, .4, d)); slab(m, 'concrete', CONC, -R, R, -d / 2, d / 2 + 2, .05, .3); 
    for i in range(3): m.box('planks', '#7d8a5c', (1.4, .6, .7), (-4.4, .36 + i * .62, -4), (0, 4 * i, 0), solid=True)
    m.box('metal', STEEL, (2.4, .9, .9), (4, .5, -4.5), solid=True)
@mod
def tent(m):
    m.prism('canvas', '#8d8f68', [(-2.4, 0), (-2.2, 1.5), (0, 2.8), (2.2, 1.5), (2.4, 0)], 6, bevel=.05); m.box('canvas', '#3a3b2c', (.06, 2.0, 1.4), (3.0, 1.0, 0), bevel=0); m.solid((0, .8, 0), (6, 1.6, 4.5)); m.solid((0, 2.1, 0), (6, 1.2, 2.2)); [m.tube('canvas', '#c9c2a4', (x, 1.5, s * 2.2), (x, 0, s * 3.4), .015, 4) for x in (-2.8, 0, 2.8) for s in (-1, 1)]
@mod
def tower(m): # steel guard tower, 5 m platform, zig stairs
    for x in (-1.5, 1.5):
        for z in (-1.5, 1.5): m.box('metal', '#5f6a5a', (.2, 7.4, .2), (x, 3.7, z)); m.solid((x, 2.5, z), (.25, 5, .25))
    for y in (1.6, 3.4): [m.box('metal', '#5f6a5a', (3, .1, .1), (0, y, z)) for z in (-1.5, 1.5)]; [m.box('metal', '#5f6a5a', (.1, .1, 3), (x, y, 0)) for x in (-1.5, 1.5)]
    slab(m, 'planks', WOOD, -1.9, 1.9, -1.9, 1.9, 5, .16); m.box('corrugated', '#7d8876', (4.6, .12, 4.6), (0, 7.5, 0), (4, 0, 0), 0)
    for a, b in (((-1.9, 1.9), (1.9, 1.9)), ((-1.9, -1.9), (-1.9, 1.9)), ((1.9, -1.9), (1.9, 1.9)), ((-1.9, -1.9), (.3, -1.9))): m.wall('planks', '#8a7a58', a, b, 1.05, .1, 5)
    stairs(m, 1.1, -8.9, 0, 5, 7.0, 1.4)
@mod
def mast(m): # radio mast with dish
    for i in range(9):
        w0 = 1.3 - i * .12; w1 = w0 - .12; y = i * 2.4
        for a in range(3): p = lambda w, q: (w * math.cos(q * 2.094), w * math.sin(q * 2.094)); (x0, z0), (x1, z1), (x2, z2) = p(w0, a), p(w1, a), p(w1, a + 1); m.tube('metal', ('#c0442f', '#e8e2d4')[i % 2], (x0, y, z0), (x1, y + 2.4, z1), .07, 5); m.tube('metal', ('#c0442f', '#e8e2d4')[i % 2], (x0, y, z0), (x2, y + 2.4, z2), .035, 4)
    m.loft('metal', '#dcdcd6', [(0, 0, 0, .15, .15), (0, .35, 0, 1.0, 1.0), (0, .7, 0, 1.4, 1.4)], 12, (.4, 14, .5), (60, 30, 0)); m.box('concrete', CONC, (3, .5, 3), (0, .1, 0), solid=True); m.solid((0, 2, 0), (1.6, 4, 1.6))
@mod
def pier(m): # timber jetty, deck at y=0
    slab(m, 'planks', '#a08a6a', -2.2, 2.2, -9, 9, 0, .18); [m.cyl('planks', DARKW, .2, 5, (x, -2.2, z), seg=7) for x in (-2, 2) for z in (-8, -4, 0, 4, 8)]; [m.cyl('metal', '#2e3236', .16, .5, (x, .2, z), seg=8, rad2=.22) for x in (-1.8, 1.8) for z in (-6, 6)]
@mod
def quay(m): # harbour wall segment, deck at y=0, water side +z
    m.box('concrete', CONC, (10, 4.6, 3), (0, -2.3, 0), bevel=.06, solid=True); m.box('stone', STONE, (10.02, .35, .7), (0, .06, 1.2), bevel=.05); [m.cyl('metal', '#2e3236', .2, .5, (x, .3, .9), seg=9, rad2=.27) for x in (-3.5, 3.5)]
    for x in (-4, -1.4, 1.4, 4): m.cyl('metal', '#1d1e20', .5, .3, (x, -.75, 1.62), (90, 0, 0), 12); m.cyl('metal', '#0e0f10', .24, .32, (x, -.75, 1.62), (90, 0, 0), 8)
@mod
def d_crate(m): m.box('planks', '#c9a878', (.86, .82, .86), (0, .43, 0)); [m.box('planks', '#8f6b45', (.92, .1, .92), (0, y, 0), bevel=.01) for y in (.06, .8)]; [m.box('planks', '#8f6b45', (.1, .8, .92), (x, .43, 0), bevel=.01) for x in (-.4, .4)]
@mod
def d_barrel(m): # red fuel drum: goes off when shot
    m.loft('metal', '#b8412c', [(0, 0, 0, .3, .3), (0, .3, 0, .3, .3), (0, .32, 0, .325, .325), (0, .36, 0, .3, .3), (0, .6, 0, .3, .3), (0, .62, 0, .325, .325), (0, .66, 0, .3, .3), (0, .92, 0, .3, .3), (0, .92, 0, .27, .27), (0, .89, 0, .27, .27)], 14); m.box('metal', '#e8b63a', (.26, .24, .02), (0, .48, .3), bevel=0); m.cyl('metal', '#3a3d42', .04, .05, (.12, .92, 0), seg=6)
@mod
def d_fence(m):
    for x in (-1.1, 0, 1.1): m.box('planks', DARKW, (.12, 1.15, .12), (x, .55, 0), (0, 0, x * 2), .01)
    for y in (.4, .85): m.box('planks', WOOD, (2.4, .14, .05), (0, y, .07), (0, 0, y * 3 - 2), .01)
@mod
def lamp(m): m.tube('metal', '#3a4144', (0, 0, 0), (0, 5, 0), .07); m.tube('metal', '#3a4144', (0, 4.9, 0), (0, 5.2, 1.3), .05); m.box('metal', '#f4dfa6', (.3, .14, .6), (0, 5.15, 1.4), bevel=.04); m.box('concrete', CONC, (.4, .4, .4), (0, .1, 0)); m.solid((0, 1.5, 0), (.25, 3, .25))
@mod
def pole(m): m.cyl('planks', DARKW, .14, 8, (0, 4, 0), seg=7, rad2=.1); m.box('planks', DARKW, (2, .14, .14), (0, 7.4, 0)); [m.cyl('metal', '#5c8a86', .05, .18, (x, 7.55, 0), seg=6) for x in (-.85, 0, .85)]; m.solid((0, 1.5, 0), (.3, 3, .3))
def boulder(m, col, size, p, seed, ry=0, n=26, bevel=.05, sink=.25): # angular stone: hull of points spread over a squared ellipsoid, flat underneath
    r = random.Random(seed); bm = bmesh.new(); w, h, d = size
    for k in range(n):
        y = 1 - 2 * (k + .5) / n; a = k * 2.39996 + r.random() * .9; q = math.sqrt(1 - max(y, 0) ** 2) * (1 + .12 * max(0, -y)); v = [q * math.cos(a), y, q * math.sin(a)]; e = max(abs(c) for c in v) ** .55; g = (.86 + .26 * r.random()) / (e if e > .2 else 1) * .9
        bm.verts.new((v[0] * g * w / 2, (.5 + v[1] * g * .5) * h if y > -.45 else -sink * h - .5, v[2] * g * d / 2))
    o = bmesh.ops.convex_hull(bm, input=bm.verts[:]); junk = {q for q in o['geom_interior'] + o['geom_unused'] if isinstance(q, bmesh.types.BMVert)}; bmesh.ops.delete(bm, geom=list(junk), context='VERTS')
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(9), verts=bm.verts[:], edges=bm.edges[:]); m._add(bm, 'rock', col, bevel, m.tr(p, (0, ry, 0)))
@mod
def rock_a(m):
    boulder(m, '#d5cbbb', (4.3, 2.35, 3.3), (0, 0, 0), 3); boulder(m, '#c9beac', (2.1, 1.15, 1.8), (2.2, 0, .8), 8, 40, 18); boulder(m, '#ddd2c0', (1.1, .6, .9), (-2.0, 0, 1.4), 5, 10, 14, .03)
    m.solid((0, .7, 0), (3.5, 1.8, 2.7)); m.solid((0, 1.7, 0), (2.2, .8, 1.6)); m.solid((2.2, .4, .8), (1.5, 1, 1.3), 40)
@mod
def cliff(m): # tall rock face, 9 m wide
    for i, (x, h, s_) in enumerate(((-3.2, 5.2, 2.4), (0, 7, 2.9), (3.1, 5.8, 2.5))):
        z = (i % 2) * .5; boulder(m, ('#d5cbbb', '#c9beac', '#ddd2c0')[i], (s_ * 2.1, h, s_ * 1.8), (x, 0, z), 11 + i, 20 * i, 34, .1, .2); m.solid((x, h / 2 - .6, z), (s_ * 1.7, h + .6, s_ * 1.45), 20 * i)
    boulder(m, '#c9beac', (2.6, 1.5, 2.0), (-1.6, 0, 2.5), 21, 30, 18); boulder(m, '#d5cbbb', (1.5, .8, 1.3), (1.6, 0, 2.9), 23, 0, 14); m.solid((-1.6, .5, 2.5), (1.9, 1.3, 1.5), 30)
# ---- small places that give cover along the routes (Layout.cover): each one is something somebody built, not a loose box
def bags(m, x, z, ry, n=4, rows=4):
    M = m.M; m.M = M @ m.tr((x, 0, z), (0, ry, 0))
    for row in range(rows):
        for i in range(n - (row % 2)): m.loft('canvas', ('#b7a47c', '#a8966f', '#c2b08a')[(i + row) % 3], [(0, -.36, 0, .13, .13), (0, -.24, 0, .17, .21), (0, .24, 0, .17, .21), (0, .36, 0, .13, .13)], 7, ((i - (n - 1) / 2) * .65 + (row % 2) * .32, .15 + row * .27, 0), (0, 3 * (i % 3 - 1), 90))
    m.M = M; m.solid((x, rows * .135, z), (n * .66, rows * .27 + .04, .5), ry)
def drum(m, col, x, z, h=.9): m.cyl('metal', col, .29, h, (x, h / 2, z), seg=12); [m.cyl('metal', col, .31, .05, (x, y, z), seg=12) for y in (.3, .6)]
@mod
def nest(m): # machine-gun nest: two breastworks at an angle, ammunition, camouflage net on poles
    bags(m, -.75, 1.35, -18); bags(m, 1.65, .55, 58, 3); m.box('canvas', '#5f6a45', (.9, .42, .5), (-1.1, .21, .3), (0, 12, 0), .03, True); m.box('canvas', '#6c774f', (.8, .36, .45), (-1.05, .6, .3), (0, -6, 0), .03)
    for x, z, h in ((-2.0, 1.6, 2.3), (2.3, 1.4, 2.5), (-1.8, -1.5, 2.2), (1.9, -1.5, 2.3)): m.tube('planks', DARKW, (x, 0, z), (x, h, z), .05)
    m.loft('canvas', '#6d7447', [(0, 0, 0, 2.5, 2.0, 3), (.1, .16, 0, 1.7, 1.3, 3), (.2, .3, .1, .7, .5)], 9, (.1, 2.24, 0), cap=False, smooth=None); m.tube('metal', '#2c2e2b', (-.6, 1.3, 1.15), (-.75, 1.42, 2.3), .035); m.box('metal', '#2c2e2b', (.14, .2, .6), (-.52, 1.28, .85), (0, -8, 0), .02)
@mod
def farm(m): # corner of an old field: tumbled stone wall, clay jars, a cart wheel
    m.box('stone', STONE, (3.4, 1.2, .5), (-.3, .5, 1.1), bevel=.06, solid=True); m.box('stone', '#c9bca4', (1.0, .6, .5), (1.9, .22, 1.1), (0, 0, -9), .06, True); m.box('stone', STONE, (.5, 1.35, 2.6), (-1.9, .6, -.1), bevel=.06, solid=True)
    for i, (x, y, z, s_) in enumerate(((2.8, .1, 1.3, .5), (2.4, .1, .5, .36), (-1.9, 1.32, .6, .4), (.6, 1.1, 1.1, .34), (-.9, 1.1, 1.1, .38))): m.box('stone', ('#b5a890', STONE)[i % 2], (s_ * 1.3, s_ * .7, s_), (x, y + s_ * .25, z), (0, 31 * i, 4), .05)
    for x, z, k in ((-1.2, .45, 1), (-.55, .5, .82)): m.loft('plaster', '#c06f4a', [(0, 0, 0, .16 * k, .16 * k), (0, .3 * k, 0, .34 * k, .34 * k), (0, .62 * k, 0, .3 * k, .3 * k), (0, .8 * k, 0, .14 * k, .14 * k), (0, .92 * k, 0, .2 * k, .2 * k)], 11, (x, 0, z)); m.solid((x, .4, z), (.5, .85, .5))
    for i in range(12): a = i * math.pi / 6; m.box('planks', DARKW, (.3, .1, .09), (.75 + .52 * math.cos(a), .55 + .52 * math.sin(a), .74), (0, 0, math.degrees(a) + 90), 0); i % 2 and m.box('planks', WOOD, (.5, .05, .05), (.75 + .26 * math.cos(a), .55 + .26 * math.sin(a), .74), (0, 0, math.degrees(a)), 0)
@mod
def camp(m): # firewood under a lean-to, chopping block with an axe
    for x in (-1.9, 1.9): m.box('planks', DARKW, (.14, 1.9, .14), (x, .95, .9), solid=True); m.box('planks', DARKW, (.14, 1.35, .14), (x, .67, -.7), solid=True)
    m.box('planks', '#8f6b45', (4.5, .09, 2.3), (0, 1.72, .1), (-19, 0, 0), .01); m.box('snow', '#f4f8ff', (4.4, .16, 2.2), (0, 1.83, .1), (-19, 0, 0), .07)
    for r in range(4): [m.cyl('planks', ('#a9794f', '#93704d', '#b98a5c')[(i + r) % 3], .15, .95, (-1.62 + i * .32 + (r % 2) * .16, .16 + r * .27, .15), (90, 0, 0), 7, bevel=0) for i in range(11 - (r % 2))]
    m.solid((0, .6, .15), (3.6, 1.2, 1.0)); m.cyl('planks', '#a9794f', .32, .55, (1.2, .27, -1.5), seg=10); m.solid((1.2, .27, -1.5), (.55, .55, .55)); m.tube('planks', '#c9a878', (1.25, .6, -1.5), (1.6, 1.2, -1.3), .03); m.box('metal', STEEL, (.1, .16, .32), (1.22, .6, -1.52), (0, 30, 20), .01)
@mod
def claim(m): # a prospector's shaft: timber frame with a windlass, bucket, spoil heap
    for x in (-1, 1): m.box('planks', DARKW, (.16, 1.9, .16), (x, .95, 0)); m.tube('planks', DARKW, (x, 1.5, 0), (x, 0, .9), .06); m.solid((x, .95, 0), (.2, 1.9, .3))
    m.cyl('planks', WOOD, .13, 2.3, (0, 1.75, 0), (0, 0, 90), 9); m.tube('metal', '#4a4642', (1.15, 1.75, 0), (1.3, 1.45, .1), .03); m.tube('canvas', '#c9b58a', (.1, 1.7, .1), (.1, .9, .1), .025, 5); m.cyl('metal', '#8a5a3c', .2, .34, (.1, .78, .1), seg=10, rad2=.24)
    for a, b, l in ((0, -.75, 2.3), (0, .75, 2.3)): m.box('planks', '#8a6f4d', (l, .7, .16), (a, .3, b), bevel=.02)
    for x in (-1.08, 1.08): m.box('planks', '#8a6f4d', (.16, .7, 1.6), (x, .3, 0), bevel=.02)
    m.box('dirt', '#2a1a12', (2.0, .05, 1.4), (0, .45, 0), bevel=0); m.solid((0, .33, 0), (2.4, .7, 1.7)); boulder(m, '#c98a62', (2.4, 1.1, 1.8), (2.3, 0, -.5), 31, 20, 20); m.solid((2.3, .45, -.5), (1.8, 1.0, 1.4), 20)
    drum(m, '#7d5a3a', -1.75, .5); drum(m, '#8a6440', -1.9, -.2); m.solid((-1.82, .45, .15), (.7, .9, 1.3)); m.tube('planks', '#c9a878', (-1.3, .0, 1.2), (-1.15, 1.0, .85), .03); m.box('metal', STEEL, (.7, .07, .07), (-1.15, 1.0, .85), (0, 20, 12), .01)
@mod
def valve(m): # pipe junction with hand wheels and a gauge on concrete feet
    P = '#b06a3c'
    m.tube('metal', P, (-2.3, .75, 0), (2.3, .75, 0), .34, 12); [m.cyl('metal', '#8a4f2c', .44, .12, (x, .75, 0), (0, 0, 90), 12) for x in (-2.2, -.9, .9, 2.2)]; [m.box('concrete', CONC, (.6, .7, 1.1), (x, .2, 0), bevel=.05) for x in (-1.6, 1.6)]
    m.tube('metal', P, (0, .75, 0), (0, .75, 1.5), .3, 12); m.tube('metal', P, (0, .75, 1.5), (0, -.2, 1.5), .3, 12); m.cyl('metal', '#8a4f2c', .4, .1, (0, .75, .95), (90, 0, 0), 12)
    for x in (-.5, .55): m.tube('metal', '#4a4642', (x, 1.0, 0), (x, 1.5, 0), .05); m.loft('metal', '#c0442f', [(0, -.03, 0, .3, .3), (0, .03, 0, .3, .3)], 14, (x, 1.5, 0)); m.cyl('metal', '#2c2e2b', .22, .075, (x, 1.5, 0), seg=14)
    m.cyl('metal', '#e8e2d4', .17, .07, (0, 1.32, .0), (90, 0, 0), 12); m.tube('metal', '#4a4642', (0, 1.0, 0), (0, 1.2, 0), .035); m.solid((0, .6, 0), (4.7, 1.2, .8)); m.solid((0, .5, 1.1), (.7, 1.1, 1.3))
    m.box('metal', '#5f6a5a', (.9, 1.3, .5), (-1.4, .6, 1.1), bevel=.04, solid=True); m.box('metal', '#e0b53a', (.4, .34, .02), (-1.4, .85, 1.36), bevel=0)
@mod
def gen(m): m.box('metal', '#c79a35', (2.4, 1.3, 1.2), (0, .85, 0), bevel=.06, solid=True); m.box('louver', '#5a5f58', (.9, .8, .04), (.5, .9, .61), bevel=0); m.box('metal', '#2c2e2b', (2.6, .2, 1.4), (0, .15, 0)); m.tube('metal', '#3a3d42', (-.8, 1.5, 0), (-.8, 2.1, 0), .06); m.solid((0, .1, 0), (2.4, .4, 1.2))
@mod
def tank(m): # fuel tank on legs
    m.loft('metal', '#d6d2c4', [(0, -2.6, 0, .5, .5), (0, -2.3, 0, 1.2, 1.2), (0, 2.3, 0, 1.2, 1.2), (0, 2.6, 0, .5, .5)], 14, (0, 1.9, 0), (0, 0, 90)); m.box('metal', '#b4452f', (.5, .02, .02), (0, 2, 1.2)); m.loft('metal', '#b4452f', [(0, -.2, 0, 1.215, 1.215), (0, .2, 0, 1.215, 1.215)], 14, (0, 1.9, 0), (0, 0, 90), cap=False); [m.box('concrete', CONC, (.5, 1.4, 2), (x, .5, 0), solid=True) for x in (-1.6, 1.6)]; m.solid((0, 1.9, 0), (4.8, 2.2, 2.1))
# ---- headquarters (HQ in maps.ts): shelters for the vehicles, gate, command post, helicopter pad, signs to the flags
@mod
def carport(m): # vehicle shelter, 13 m wide, 9 m deep, open at the front (+z): a tank drives in and out
    P = '#5f6a5a'
    for x in (-6.3, -2.1, 2.1, 6.3): m.box('metal', P, (.22, 4.1, .22), (x, 2.05, -4.2), solid=True)
    for x in (-6.3, 6.3): m.box('metal', P, (.24, 4.5, .24), (x, 2.25, 3.9), solid=True); m.box('metal', P, (.14, .22, 8.4), (x, 4.15, -.1), (-2.6, 0, 0)); m.tube('metal', P, (x, 3.2, 3.9), (x * .86, 4.25, 3.9), .06)
    for z, y in ((-4.2, 4.05), (-.2, 4.25), (3.9, 4.45)): m.box('metal', P, (13, .24, .16), (0, y, z))
    m.box('corrugated', '#8a9484', (13.6, .1, 9.4), (0, 4.42, -.1), (-2.6, 0, 0), 0); m.solid((0, 4.42, -.1), (13.6, .3, 9.4))
    m.box('corrugated', '#77826f', (8.4, 2.2, .08), (0, 1.5, -4.32), bevel=0); m.solid((0, 1.5, -4.32), (8.4, 2.6, .2))
    m.box('concrete', CONC, (13, .06, 8.8), (0, .03, 0), bevel=0)
    for x in (-3.2, 3.2): m.box('metal', '#3a4144', (1.9, .16, .4), (x, 4.0, .2)); m.box('metal', '#fff0c8', (1.7, .05, .3), (x, 3.9, .2), bevel=0); m.solids.append(['g', x, 3.85, .2, 0, -1, 0, 3.4])
    m.box('planks', '#8a6f4d', (3.2, .1, .8), (-4.1, .95, -3.7), solid=True); [m.box('metal', '#3a4144', (.08, .9, .08), (x, .45, z)) for x in (-5.6, -2.6) for z in (-4, -3.4)]
    m.box('metal', '#b4452f', (.7, .34, .36), (-4.8, 1.17, -3.7), bevel=.03); m.box('metal', STEEL, (.5, .2, .3), (-3.6, 1.1, -3.7), bevel=.03); m.cyl('metal', '#2f4f73', .3, .9, (5.4, .5, -3.7), seg=12); m.cyl('metal', '#2f4f73', .3, .9, (4.7, .5, -3.8), seg=12); m.solid((5.05, .5, -3.75), (1.3, .95, .65))
    for i in range(3): m.cyl('metal', '#1b1c1e', .46, .28, (2.9, .2 + i * .29, -3.6), seg=14)
    m.solid((2.9, .5, -3.6), (.9, .9, .9))
@mod
def gate(m): # way out of the base: two sandbag-filled towers, beam with lamps between them, 9 m clear
    for s_ in (-1, 1):
        for y, w in ((.75, 2.6), (2.2, 2.2)): m.box('canvas', '#a8946a', (w, 1.4, w), (s_ * 6, y, 0), bevel=.14, seg=2, solid=True); [m.box('metal', '#6d6a5c', (.05, 1.42, w + .06), (s_ * 6 + x, y, 0), bevel=0) for x in (-w / 2 + .1, 0, w / 2 - .1)]
        m.box('metal', '#5f6a5a', (.26, 3.4, .26), (s_ * 5.2, 4.4, 0)); m.box('metal', '#3a4144', (.7, .45, .3), (s_ * 3.6, 5.45, -.3), (20, 0, 0), .04); m.box('metal', '#fff0c8', (.56, .34, .05), (s_ * 3.6, 5.4, -.47), (20, 0, 0), 0)
        m.box('concrete', '#d9b23c', (.5, .9, .5), (s_ * 4.3, .42, -1.6), bevel=.05); [m.box('metal', '#1f2326', (.52, .16, .52), (s_ * 4.3, y, -1.6), bevel=0) for y in (.3, .62)]; m.solid((s_ * 4.3, .5, -1.6), (.5, 1, .5))
    m.box('metal', '#5f6a5a', (11, .3, .3), (0, 6.0, 0)); m.box('metal', '#5f6a5a', (11, .16, .16), (0, 5.2, 0)); [m.tube('metal', '#5f6a5a', (x, 5.2, 0), (x + 1.1, 6, 0), .05) for x in (-5, -2.8, 1.7, 3.9)]
    signboard(m, 'C', 'u', 5.6, -.25, 1.7); m.solid((0, 5.6, 0), (11, .9, .4))
@mod
def helipad(m): # concrete disc with a white ring and an H
    m.cyl('concrete', '#8d8c86', 6.4, .1, (0, .02, 0), seg=28); R = 5.5; N = 28
    for i in range(N): a = (i + .5) * 2 * math.pi / N; m.box('concrete', '#f2efe4', (2 * R * math.sin(math.pi / N) + .02, .02, .34), (R * math.cos(a), .082, R * math.sin(a)), (0, 90 - math.degrees(a), 0), 0)
    for x in (-1.35, 1.35): m.box('concrete', '#f2efe4', (.62, .02, 4.4), (x, .084, 0), bevel=0)
    m.box('concrete', '#f2efe4', (2.2, .02, .62), (0, .083, 0), bevel=0); [m.cyl('metal', '#ffc466', .12, .16, (6.1 * math.cos(a), .12, 6.1 * math.sin(a)), seg=8) for a in (0, 1.57, 3.14, 4.71)]
@mod
def command(m): # open command post: canvas roof on poles, map table, radio, screens
    for x in (-2.9, 2.9):
        for z in (-2.1, 2.1): m.tube('metal', '#4b5148', (x, 0, z), (x, 2.6, z), .06); m.tube('canvas', '#c9c2a4', (x, 2.6, z), (x * 1.35, 0, z * 1.5), .015, 4); m.solid((x, 1.2, z), (.2, 2.4, .2))
    m.prism('canvas', '#8d8f68', [(-2.6, 2.45), (-2.6, 2.55), (0, 3.5), (2.6, 2.55), (2.6, 2.45), (0, 3.4)], 6.6, bevel=0); m.box('canvas', '#7c7f59', (6.4, 2.4, .06), (0, 1.3, -2.15), bevel=0); m.solid((0, 1.3, -2.15), (6.2, 2.6, .15)); m.solid((0, 2.9, 0), (6.4, .5, 3.4))
    m.box('planks', '#8a6f4d', (2.6, .1, 1.4), (.3, .92, .1), solid=True); m.solid((.3, .5, .1), (2.4, .9, 1.2)); [m.box('planks', DARKW, (.1, .9, .1), (.3 + x, .45, .1 + z)) for x in (-1.1, 1.1) for z in (-.55, .55)]
    m.box('canvas', '#e6dcb8', (2.0, .02, 1.1), (.3, .98, .1), (0, 3, 0), 0); m.box('canvas', '#8fa873', (.9, .02, .6), (.1, .992, .2), (0, 20, 0), 0); m.box('canvas', '#6f9fb0', (.5, .02, .9), (.95, .991, .05), (0, 3, 0), 0); [m.cyl('metal', c, .05, .1, (x, 1.04, z), seg=6, rad2=.01) for x, z, c in ((-.3, .1, '#38c9c0'), (.1, .4, '#38c9c0'), (.7, -.1, '#ef6b3a'), (.4, .3, '#ef6b3a'))]
    for i, x in enumerate((-2.0, -1.2)): m.box('metal', '#3d4438', (.7, .6, .5), (x, 1.1, -1.8), bevel=.03); m.box('metal', ('#9fe6d0', '#ffd890')[i], (.5, .34, .02), (x, 1.16, -1.54), bevel=0)
    m.box('planks', '#7d8a5c', (2.0, .8, .7), (-1.6, .4, -1.8), solid=True); m.tube('metal', '#22262a', (-2.2, 1.4, -1.8), (-2.2, 5.2, -1.8), .025, 5)
    m.box('planks', '#6f5a40', (2.2, 1.4, .06), (1.7, 1.75, -2.06), bevel=0); m.box('canvas', '#e6dcb8', (1.9, 1.1, .02), (1.7, 1.75, -2.02), bevel=0); m.box('canvas', '#8fa873', (1.0, .7, .02), (1.6, 1.7, -2.0), (0, 0, 14), 0)
    m.solids.append(['g', 0, 2.5, 0, 0, -1, 0, 3.0]); m.box('metal', '#fff0c8', (.24, .12, .24), (0, 2.75, 0), bevel=.03)
def signboard(m, letter, way, y, z, k=1): # read from the base (looking along +z): dark letter and an arrow on a pale board
    m.box('metal', '#f3ead0', (1.7 * k, 1.0 * k, .07), (0, y, z), bevel=.03); m.box('metal', '#2a3b40', (1.82 * k, 1.12 * k, .05), (0, y, z + .02), bevel=.03); W = '#1d2b30'
    def bar(u, v, w, h, r=0): m.box('metal', W, (w * k, h * k, .02), (-u * k, y + v * k, z - .045), (0, 0, -r), 0)
    o = {'l': .38, 'r': -.38, 'u': -.38}[way]; t = .1; q = -o
    if letter == 'A': bar(o - .14, 0, t, .68, -17); bar(o + .14, 0, t, .68, 17); bar(o, -.1, .3, t)
    if letter == 'B': bar(o - .2, 0, t, .66); [bar(o - .02, v, .34, t) for v in (-.28, 0, .28)]; bar(o + .17, .14, t, .2); bar(o + .19, -.14, t, .2)
    if letter == 'C': bar(o - .2, 0, t, .5); [bar(o + .02, v, .36, t) for v in (-.28, .28)]
    if way == 'u': bar(q, -.06, .12, .5); bar(q - .13, .16, .36, .12, 45); bar(q + .13, .16, .36, .12, -45)
    else: d = -1 if way == 'l' else 1; bar(q - d * .04, 0, .52, .12); bar(q + d * .16, .11, .36, .12, -45 * d); bar(q + d * .16, -.11, .36, .12, 45 * d)
def signpost(m, letter, way): m.box('planks', DARKW, (.16, 2.5, .16), (0, 1.1, .06)); m.solid((0, 1.2, 0), (.2, 2.6, .2)); signboard(m, letter, way, 2.15, -.06, 1.25)
@mod
def sign_a(m): signpost(m, 'A', 'r')
@mod
def sign_b(m): signpost(m, 'B', 'l')
# ---- events in the middle of a battle (src/moments.ts)
@mod
def howitzer(m): # field gun on a split trail inside a ring of sandbags; barrel along +z
    C = '#5f6a4c'; D = '#2c2e2b'
    for x in (-1, 1):
        m.cyl('metal', '#1b1c1e', .72, .3, (x * 1.15, .72, .3), (0, 0, 90), 16); m.cyl('metal', C, .42, .34, (x * 1.15, .72, .3), (0, 0, 90), 12); m.cyl('metal', D, .12, .4, (x * 1.15, .72, .3), (0, 0, 90), 8)
        m.tube('metal', C, (x * .35, .62, 0), (x * 1.5, .22, -3.6), .13, 7); m.box('metal', D, (.55, .5, .12), (x * 1.55, .2, -3.75), (-20, 0, 0)); m.box('metal', C, (.12, .75, 1.0), (x * .42, 1.15, .1), bevel=.03)
        m.box('metal', C, (.95, 1.15, .07), (x * .78, 1.35, .62), (-12, x * 14, 0), .02)
    m.box('metal', C, (1.7, .26, .4), (0, .72, .3), bevel=.04); m.box('metal', D, (.62, .55, 1.3), (0, 1.5, -.25), (-24, 0, 0), .05)
    a = math.radians(24); f = lambda t, up=0: (0, 1.55 + math.sin(a) * t + up * math.cos(a), .1 + math.cos(a) * t - up * math.sin(a))
    m.tube('metal', C, f(-.9), f(1.6), .2, 10); m.tube('metal', C, f(1.5), f(4.1), .125, 10); m.tube('metal', D, f(4.0), f(4.65), .2, 10); m.tube('metal', D, f(-.2, .26), f(1.7, .26), .09, 7); m.tube('metal', D, f(-1.15), f(-.9), .23, 10)
    m.cyl('metal', '#b08a4a', .26, .05, (-.72, 1.25, -.2), (0, 0, 90), 12); m.solid((0, 1, 0), (2.7, 2, 1.4)); m.solid((0, .5, -2.2), (2.2, .9, 2.6))
    for i in range(5): m.cyl('metal', '#c9a14a', .1, .62, (2.0 + (i % 3) * .24, .31, -1.5 - (i // 3) * .26), seg=8, rad2=.1); m.loft('metal', '#6a6f52', [(0, 0, 0, .1, .1), (0, .22, 0, .07, .07), (0, .34, 0, .01, .01)], 8, (2.0 + (i % 3) * .24, .62, -1.5 - (i // 3) * .26))
    m.box('planks', '#7d6a4a', (1.0, .42, .6), (-2.1, .21, -1.7), (0, 15, 0), .02)
@mod
def dropcrate(m): # big supply crate that comes down under a parachute
    m.box('canvas', '#efe8d4', (1.9, 1.3, 1.5), (0, .75, 0), bevel=.02, solid=True)
    for y in (.16, 1.34): m.box('metal', '#4a5240', (2.0, .14, 1.6), (0, y, 0), bevel=.02)
    for x in (-.94, .94):
        for z in (-.74, .74): m.box('metal', '#4a5240', (.16, 1.34, .16), (x, .75, z), bevel=.02)
    for x in (-.45, .45): m.box('canvas', '#f0a030', (.3, 1.42, 1.62), (x, .75, 0), bevel=0)
    m.box('canvas', '#d99a35', (1.0, .5, .02), (0, .8, .76), bevel=0); m.box('canvas', '#d99a35', (1.0, .5, .02), (0, .8, -.76), bevel=0)
@mod
def chute(m): # parachute with lines meeting at y = 0
    N = 12; R = 2.7
    for i in range(N):
        a0, a1 = 2 * math.pi * i / N, 2 * math.pi * (i + 1) / N; c = '#d99a35' if i % 2 else '#e9e0c8'; L = [(4.4, R), (5.3, R * .93), (6.0, R * .66), (6.4, .3)]
        for (y0, r0), (y1, r1) in zip(L, L[1:]):
            x, z = math.cos((a0 + a1) / 2), math.sin((a0 + a1) / 2); r = (r0 + r1) / 2; w = 2 * r * math.sin(math.pi / N) * 1.06; h = math.hypot(y1 - y0, r0 - r1) * 1.05
            m.box('canvas', c, (w, h, .05), (x * r, (y0 + y1) / 2, z * r), (-math.degrees(math.atan2(r0 - r1, y1 - y0)), 90 - math.degrees((a0 + a1) / 2), 0), 0)
        if i % 2 == 0: m.tube('metal', '#cfc6ac', (0, 0, 0), (math.cos(a0) * R, 4.4, math.sin(a0) * R), .018, 4)
# ---- winter + volcano
@mod
def cabin(m): # log cabin, snow on the roof
    w, d, h = 8, 6.4, 2.9; C = '#9a7350'
    for a, b, H in (((-w / 2, d / 2), (w / 2, d / 2), [(2.2, 1.7, 0, 2.3), (6, 1.2, 1, 2)]), ((-w / 2, -d / 2), (w / 2, -d / 2), [(5.8, 1.7, 0, 2.3), (2, 1.2, 1, 2)]), ((-w / 2, -d / 2), (-w / 2, d / 2), [(3.2, 1.2, 1, 2)]), ((w / 2, -d / 2), (w / 2, d / 2), [(3.2, 1.2, 1, 2)])):
        m.wall('planks', C, a, b, h, .22, holes=H); L = math.hypot(b[0] - a[0], b[1] - a[1]); hz = a[1] == b[1]
        for r in range(6):
            y = .25 + r * .48; u = -.35
            for c0, c1 in [(c - q / 2 - .12, c + q / 2 + .12) for c, q, y0, y1 in sorted(H) if y0 - .2 < y < y1 + .2] + [(L + .35, 0)]:
                if c0 - u > .3: uu = (u + c0) / 2; m.cyl('planks', '#a87f58', .25, c0 - u, (a[0] + uu, y, a[1]) if hz else (a[0], y + .2, a[1] + uu), (0, 0, 90) if hz else (90, 0, 0), 7, bevel=0)
                u = c1
    slab(m, 'planks', DARKW, -w / 2, w / 2, -d / 2, d / 2, .08, .4); a = 34; tn = math.tan(math.radians(a)); L = (d / 2 + .7) / math.cos(math.radians(a))
    for s in (-1, 1): yy = h + tn * d / 2 - tn * (d / 2 + .7) / 2 + .1; m.box('planks', '#6d4f38', (w + 1.4, .16, L), (0, yy, s * (d / 2 + .7) / 2), (s * a, 0, 0), .02); m.box('snow', '#f4f8ff', (w + 1.5, .3, L + .1), (0, yy + .24, s * (d / 2 + .72) / 2), (s * a, 0, 0), .12, seg=2); m.solid((0, h + tn * d / 4, s * d / 4), (w, tn * d / 2, d / 2), 0 if s < 0 else 180, 'r')
    for x in (-w / 2, w / 2): m.prism('planks', C, [(-d / 2, 0), (d / 2, 0), (0, tn * d / 2)], .22, (x, h, 0), bevel=0)
    m.box('stone', '#9b958c', (1, 6, .9), (-w / 2 - .4, 3, -1), solid=True); m.box('snow', '#f4f8ff', (1.2, .25, 1.1), (-w / 2 - .4, 6.05, -1), bevel=.1); m.box('planks', WOOD, (1.6, .8, .8), (2, .48, 0), solid=True)
@mod
def station(m): # cable-car station: raised concrete hall, big wheel, walk-through
    w, d, h = 15, 10, 5; C = '#a9b1b6'
    m.wall('concrete', C, (-w / 2, d / 2), (w / 2, d / 2), h, .4, holes=[(3, 2, 0, 2.5), (10, 4.6, .9, 3.4)], sill=False); m.wall('concrete', C, (-w / 2, -d / 2), (w / 2, -d / 2), h, .4, holes=[(12, 2, 0, 2.5), (5, 4.6, .9, 3.4)], sill=False)
    for x in (-1, 1): m.wall('concrete', C, (x * w / 2, -d / 2), (x * w / 2, d / 2), h, .4, holes=[(d / 2, 4.6, 0, 4)], sill=False)
    slab(m, 'concrete', C, -w / 2, w / 2, -d / 2, d / 2, .08, .5); slab(m, 'metal', '#b4452f', -w / 2 - .8, w / 2 + .8, -d / 2 - .8, d / 2 + .8, h + .35, .35); m.box('snow', '#f4f8ff', (w + 1.2, .35, d + 1.2), (0, h + .5, 0), bevel=.14, seg=2)
    slab(m, 'metal', '#8a9196', -w / 2 + .2, 0, -d / 2 + .2, -1.4, 2.6, .18); stairs(m, 4.1, -3, .08, 2.6, 4, 1.6, -90)
    m.cyl('metal', '#c0442f', 1.9, .3, (3.6, 4.1, 0), seg=16); m.cyl('metal', STEEL, .3, 4.2, (3.6, 2.1, 0), seg=8); m.solid((3.6, 2, 0), (.7, 4, .7)); m.box('metal', '#c79a35', (2.2, 1.2, 1.4), (4.8, .7, 3), solid=True)
@mod
def gondola(m): m.box('metal', '#b4452f', (2.2, 2, 3), (0, 1.15, 0), bevel=.25, seg=2, solid=True); m.box('metal', '#22343c', (2.26, .8, 2.5), (0, 1.45, 0), bevel=.05); m.box('snow', '#f4f8ff', (1.8, .2, 2.6), (0, 2.2, 0), bevel=.08); m.box('metal', STEEL, (.12, 1.2, .12), (.4, 2.6, 0), (0, 0, -20))
@mod
def pylon(m): # lift pylon
    m.cyl('metal', '#5b7480', .55, 15, (0, 7.5, 0), seg=10, rad2=.35); m.box('metal', '#5b7480', (6, .4, .5), (0, 14.6, 0)); [m.box('metal', '#c0442f', (.3, .5, 2), (x, 14.9, 0)) for x in (-2.8, 2.8)]; m.box('concrete', CONC, (2, 1.2, 2), (0, .3, 0), solid=True); m.solid((0, 4, 0), (.9, 8, .9))
@mod
def snowbank(m): m.loft('snow', '#f4f8ff', [(0, -2.4, -.1, .3, .4), (0, -1.4, 0, .85, .72, 2.4), (0, 1.3, 0, .9, .8, 2.4), (0, 2.4, -.1, .3, .4)], 9, (0, .35, 0), (0, 0, 90)); m.solid((0, .45, 0), (4, 1.2, 1.2))
@mod
def plant(m): # geothermal plant: hall with pipes and a cooling stack
    w, d, h = 16, 11, 5.6; C = '#8f8a84'
    m.wall('concrete', C, (-w / 2, d / 2), (w / 2, d / 2), h, .4, holes=[(3.4, 2, 0, 2.5), (11, 3.6, 0, 3.2)], sill=False); m.wall('concrete', C, (-w / 2, -d / 2), (w / 2, -d / 2), h, .4, holes=[(5, 3.6, 0, 3.2), (12.6, 2, 0, 2.5)], sill=False)
    for x in (-1, 1): m.wall('corrugated', '#a9673f', (x * w / 2, -d / 2), (x * w / 2, d / 2), h, .3, holes=[(3, 3, .9, 2.6), (8.5, 2, 0, 2.5)], sill=False)
    slab(m, 'metal', '#57534f', -w / 2 - .4, w / 2 + .4, -d / 2 - .4, d / 2 + .4, h + .3, .35); slab(m, 'concrete', '#9a948c', -w / 2, w / 2, -d / 2, d / 2, .08, .5)
    m.loft('metal', '#c27a3c', [(0, 0, 0, 1.5, 1.5), (0, 2.6, 0, 1.5, 1.5), (0, 3.3, 0, .9, .9)], 14, (-3.6, .08, -1)); m.solid((-3.6, 1.6, -1), (2.5, 3.2, 2.5)); m.box('metal', '#5d6a6e', (3.4, 1.5, 1.8), (3.4, .85, -1.4), solid=True); m.cyl('metal', '#c27a3c', .35, 9, (0, 4.6, -1), (0, 0, 90), 9)
    m.loft('concrete', C, [(0, 0, 0, 2.6, 2.6), (0, 4, 0, 2.0, 2.0), (0, 8, 0, 2.2, 2.2)], 16, (4.4, h + .2, 1.8)); m.solid((4.4, h + 3, 1.8), (3.6, 6, 3.6)); stairs(m, -w / 2 - 1.4, -d / 2 + .4, 0, h + .3, 8.2, 1.6, tex='metal', col='#6d6964'); slab(m, 'metal', '#57534f', -w / 2 - 2.3, -w / 2 - .4, d / 2 - 2.4, d / 2 + .4, h + .3, .3)
@mod
def pipes(m): # pipe run = waist-high cover, 6 m
    for y, r in ((.45, .33), (1.05, .24)): m.cyl('metal', '#c27a3c', r, 6, (0, y, 0), (0, 0, 90), 10); [m.cyl('metal', '#8d5a34', r + .07, .16, (x, y, 0), (0, 0, 90), 10) for x in (-2.9, 0, 2.9)]
    [m.box('metal', '#4a4642', (.16, 1.3, .8), (x, .6, 0)) for x in (-1.6, 1.6)]; m.solid((0, .62, 0), (6, 1.3, .66))
@mod
def catwalk(m): # steel walkway on legs, deck y=0, 12 m along z
    slab(m, 'metal', '#77706a', -1.5, 1.5, -6, 6, 0, .16)
    for x in (-1, 1): m.box('metal', '#c79a35', (.07, .07, 12), (x * 1.45, 1.05, 0), bevel=0); m.solid((x * 1.45, .5, 0), (.1, 1.1, 12)); [m.box('metal', '#c79a35', (.07, 1.05, .07), (x * 1.45, .52, -5.8 + i * 2.32), bevel=0) for i in range(6)]; [m.box('metal', '#4a4642', (.26, 8, .26), (x * 1.2, -4, z)) for z in (-5, 5)]; m.box('metal', '#4a4642', (.18, .4, 12), (x * 1.35, -.3, 0), bevel=0)
@mod
def dome(m): m.loft('metal', '#cfc9be', [(0, 0, 0, 4.4, 4.4), (0, 2.2, 0, 4.4, 4.4), (0, 4, 0, 3.4, 3.4), (0, 5, 0, 1.6, 1.6), (0, 5.2, 0, .3, .3)], 16); m.loft('metal', '#a9673f', [(0, 1.9, 0, 4.46, 4.46), (0, 2.3, 0, 4.46, 4.46)], 16, cap=False); m.solid((0, 2, 0), (8.2, 4, 3.4)); m.solid((0, 2, 0), (3.4, 4, 8.2)); m.solid((0, 2, 0), (6.2, 4, 6.2), 45)

@mod
def ropebridge(m): # hanging bridge, deck y=0 at the ends, 34 m along z, sags half a metre
    N = 28; Y = lambda z: -.55 * (1 - (z / 17) ** 2)
    for i in range(N * 2): z = -17 + (i + .5) * 34 / N / 2; m.box('planks', WOOD if i % 3 else '#97714a', (2.5, .08, .5), (0, Y(z) - .04, z), (0, (i * 37 % 7 - 3) * .6, 0), .01)
    for x in (-1.25, 1.25):
        P = [-17 + i * 34 / 14 for i in range(15)]
        for a, b in zip(P, P[1:]): m.tube('canvas', '#8a7452', (x, Y(a) - .1, a), (x, Y(b) - .1, b), .06, 5); m.tube('canvas', '#a08a62', (x * 1.12, Y(a) * .8 + 1.1 + .5 * (a / 17) ** 4, a), (x * 1.12, Y(b) * .8 + 1.1 + .5 * (b / 17) ** 4, b), .045, 5)
        for a in P[1:-1]: m.tube('canvas', '#8a7452', (x, Y(a), a), (x * 1.12, Y(a) * .8 + 1.1, a), .025, 4)
        m.solid((x * 1.08, .3, 0), (.08, 1.3, 33.4))
        for z in (-17, 17): m.box('planks', DARKW, (.34, 3, .34), (x * 1.2, .6, z), solid=True, bevel=.04)
    for z in (-17, 17): m.box('planks', DARKW, (3.4, .26, .26), (0, 2, z), bevel=.03)
    for i in range(7): z = -14.57 + i * 4.857; m.solid((0, Y(z) - .1, z), (2.5, .2, 4.9))
@mod
def headframe(m): # pit head tower over a shaft, wheel on top: landmark of the mine
    m.box('stone', STONE, (6, 1.1, 6), (0, .3, 0), bevel=.05, solid=True); m.box('planks', '#2a211a', (3, .1, 3), (0, .88, 0), bevel=0)
    L = [(-2.2, -2.2), (2.2, -2.2), (-2.2, 2.2), (2.2, 2.2)]
    for x, z in L: m.tube('planks', DARKW, (x, .8, z), (x * .5, 13, z * .5), .2, 6); m.solid((x * .95, 3, z * .95), (.45, 6, .45))
    for y in (3.6, 6.8, 10): k = 1 - .5 * (y - .8) / 12.2; [m.box('planks', WOOD, (4.4 * k, .24, .2), (0, y, z * 2.2 * k), bevel=.02) or m.box('planks', WOOD, (.2, .24, 4.4 * k), (z * 2.2 * k, y, 0), bevel=.02) for z in (-1, 1)]
    for z in (-1, 1): m.tube('planks', DARKW, (-2, 1, z * 2.1), (1.5, 6.8, z * 1.6), .1, 5); m.tube('planks', DARKW, (2, 1, z * 2.1), (-1.5, 6.8, z * 1.6), .1, 5)
    for x in (-1.1, 1.1): m.tube('planks', DARKW, (x, 13, 1), (x, .4, 8.5), .19, 6)
    m.solid((0, 1.6, 7.3), (2.6, 3.2, 1.2)); m.box('planks', WOOD, (3, .2, 3), (0, 13, 0)); W = 24
    for i in range(W // 2): a = i * 2 * math.pi / (W // 2); b = a + 2 * math.pi / (W // 2); p = lambda t: (0, 14.7 + 1.5 * math.sin(t), 1.5 * math.cos(t)); m.tube('metal', RUST, p(a), p(b), .1, 5); (i % 2 == 0) and m.tube('metal', RUST, (0, 14.7, 0), p(a), .05, 4)
    m.tube('metal', STEEL, (0, 14.7, -1.5), (0, .8, 0), .03, 4)
@mod
def saloon(m): # two-floor timber house with a false front and a porch you can shoot from
    w, d, h = 10, 8, 3.3; C = '#c08a58'
    F = lambda *H: [(u + w / 2, a, b, c) for u, a, b, c in H]
    m.wall('planks', C, (-w / 2, d / 2), (w / 2, d / 2), h, .2, holes=F((0, 1.9, 0, 2.5), (-3.1, 1.5, .9, 2.4), (3.1, 1.5, .9, 2.4))); m.wall('planks', C, (-w / 2, -d / 2), (w / 2, -d / 2), h, .2, holes=F((3.2, 1.6, 0, 2.4), (-1, 1.2, 1, 2.3)))
    m.wall('planks', '#ab7a4e', (-w / 2, -d / 2), (-w / 2, d / 2), h, .2, holes=[(5.4, 1.2, 1, 2.3)]); m.wall('planks', '#ab7a4e', (w / 2, -d / 2), (w / 2, d / 2), h, .2, holes=[(3, 1.2, 1, 2.3)])
    m.wall('planks', C, (-w / 2, d / 2), (w / 2, d / 2), 4.6, .2, h, F((0, 1.4, .05, 2.2), (-3.1, 1.2, .9, 2.2), (3.1, 1.2, .9, 2.2))); m.wall('planks', C, (-w / 2, -d / 2), (w / 2, -d / 2), 2.7, .2, h, F((-2, 1.2, .9, 2.1), (2.4, 1.2, .9, 2.1)))
    for x in (-1, 1): m.wall('planks', '#ab7a4e', (x * w / 2, -d / 2), (x * w / 2, d / 2), 2.8, .2, h, [(4, 1.2, .9, 2.1)])
    slab(m, 'planks', WOOD, -w / 2, w / 2, -d / 2, d / 2 + 2.4, h, .2, hole=(-4.8, -3.3, -3.6, 1)); slab(m, 'planks', DARKW, -w / 2, w / 2, -d / 2, d / 2 + 2.4, .16, .5); stairs(m, -4.05, -3.5, .16, h, 4.5, 1.35, rail=False)
    m.box('corrugated', '#a4604a', (w + .5, .14, d + .3), (0, h + 2.95, -.1), (-5, 0, 0), 0); m.solid((0, h + 2.85, 0), (w, .3, d)); m.box('planks', '#e8d3a2', (6.4, 1.1, .1), (0, h + 3.5, d / 2 + .16), bevel=.02); m.box('planks', DARKW, (w + .5, .3, .5), (0, h + 4.7, d / 2), bevel=.04)
    for x in (-4.8, -1.7, 1.7, 4.8): m.box('planks', DARKW, (.2, h, .2), (x, h / 2, d / 2 + 2.25), bevel=.02, solid=True)
    for a, b in ((-4.9, 4.9),): m.box('planks', DARKW, (b - a, .1, .1), (0, h + 1, d / 2 + 2.3), bevel=.01); m.solid((0, h + .5, d / 2 + 2.3), (b - a, 1, .1)); [m.box('planks', WOOD, (.06, 1, .06), (a + .4 + i * .62, h + .5, d / 2 + 2.3), bevel=0) for i in range(15)]
    m.box('planks', DARKW, (3.4, 1.05, .7), (2.4, .7, -1.2), solid=True); m.box('planks', WOOD, (1.4, .9, .8), (3.6, h + .45, -2.6), solid=True)
@mod
def shack(m): # one-room timber shed with a tin roof
    w, d, h = 6.4, 5, 2.8; C = '#a77a50'
    m.wall('planks', C, (-w / 2, d / 2), (w / 2, d / 2), h, .16, holes=[(1.7, 1.5, 0, 2.3), (4.6, 1.2, 1, 2.1)]); m.wall('planks', C, (-w / 2, -d / 2), (w / 2, -d / 2), h, .16, holes=[(4.7, 1.5, 0, 2.3), (1.9, 1.2, 1, 2.1)])
    for x in (-1, 1): m.wall('planks', '#93683f', (x * w / 2, -d / 2), (x * w / 2, d / 2), h, .16, holes=[(2.5, 1.1, 1, 2.1)])
    slab(m, 'planks', DARKW, -w / 2, w / 2, -d / 2, d / 2, .08, .4); m.box('corrugated', '#9a7f6a', (w + 1, .12, d + 1.2), (0, h + .28, 0), (6, 0, 0), 0); m.solid((0, h + .22, 0), (w + .6, .3, d + .8)); m.box('planks', WOOD, (1.3, .85, .7), (-2.2, .5, -1.4), solid=True)
@mod
def watertower(m):
    for x in (-1.5, 1.5):
        for z in (-1.5, 1.5): m.tube('planks', DARKW, (x * 1.15, 0, z * 1.15), (x, 6, z), .17, 6); m.solid((x * 1.1, 3, z * 1.1), (.4, 6, .4))
    for y in (2, 4): [m.box('planks', WOOD, (3.3, .16, .14), (0, y, z * 1.6), bevel=.01) or m.box('planks', WOOD, (.14, .16, 3.3), (z * 1.6, y, 0), bevel=.01) for z in (-1, 1)]
    m.box('planks', WOOD, (4.4, .22, 4.4), (0, 6.1, 0)); m.cyl('planks', '#a5764c', 1.95, 3, (0, 7.7, 0), seg=14, rad2=1.85); [m.cyl('metal', '#4a4642', 1.99, .1, (0, y, 0), seg=14, bevel=0) for y in (6.7, 7.8, 8.8)]; m.loft('corrugated', '#a4604a', [(0, 9.2, 0, 2.2, 2.2), (0, 10.5, 0, .1, .1)], 14); m.solid((0, 7.7, 0), (3.2, 3.2, 3.2)); m.tube('metal', RUST, (1.4, 6.2, 0), (2.6, 4.4, 0), .12, 6)
@mod
def wagon(m): # ore wagon on a piece of track
    for x in (-.75, .75): m.box('metal', RUST, (.1, .14, 7), (x, .16, 0), bevel=.01)
    [m.box('planks', DARKW, (2.3, .12, .28), (0, .05, -3.2 + i * .8), bevel=.01) for i in range(9)]
    for z in (-1.1, 1.1): [m.cyl('metal', '#4a4642', .36, .14, (x * .78, .52, z), (0, 0, 90), 10) for x in (-1, 1)]
    m.box('metal', '#4a4642', (1.5, .2, 3.4), (0, .72, 0)); m.box('metal', '#8a5a3c', (2, 1.15, 3.5), (0, 1.4, 0), bevel=.05, taper=1.12); m.solid((0, 1, 0), (2.1, 2, 3.6)); [m.box('metal', '#5b3f2e', (2.3, 1.2, .1), (0, 1.4, z), bevel=0) for z in (-1, 0, 1)]
    m.loft('rock', '#b98a68', [(0, 1.9, 0, 1, 1.65), (0, 2.25, .2, .6, 1), (0, 2.4, .2, .1, .2)], 8, smooth=20)
@mod
def logs(m): # stacked logs, chest-high cover
    for r, n in ((0, 4), (1, 3), (2, 2)): [m.cyl('planks', '#93704d' if (r + i) % 2 else '#7e5e41', .3, 4.6 + .2 * ((i * 7 + r) % 3), (0, .3 + r * .52, (i - (n - 1) / 2) * .61), (0, 0, 90), 9, bevel=0) for i in range(n)]
    m.solid((0, .55, 0), (4.7, 1.1, 2.2)); m.solid((0, 1.25, 0), (4.7, .5, 1.1))
@mod
def deck(m): # steel platform on legs, 13 x 13 m, deck y=0, open in the middle of every side
    slab(m, 'metal', '#77706a', -6.5, 6.5, -6.5, 6.5, 0, .22)
    for x in (-1, 1):
        for z in (-1, 1):
            m.box('concrete', CONC, (1.3, 9, 1.3), (x * 5, -4.7, z * 5), bevel=.05); m.box('metal', '#c79a35', (4.6, .07, .07), (x * 4.1, 1.05, z * 6.4), bevel=0); m.box('metal', '#c79a35', (.07, .07, 4.6), (x * 6.4, 1.05, z * 4.1), bevel=0)
            m.box('corrugated', '#a9673f', (4.6, .95, .08), (x * 4.1, .5, z * 6.4), solid=True, bevel=0); m.box('corrugated', '#a9673f', (.08, .95, 4.6), (x * 6.4, .5, z * 4.1), solid=True, bevel=0)
            m.box('metal', '#5d6a6e', (1.7, 1.25, 1), (x * 3.3, .63, z * 3.6), (0, x * z * 20, 0), solid=True)
    for x in (-1, 1): m.box('metal', '#4a4642', (.3, .5, 13), (x * 5, -.45, 0), bevel=0); m.box('metal', '#4a4642', (13, .5, .3), (0, -.46, x * 5), bevel=0)

import hotel; hotel.register(mod, stairs)
import ferry; ferry.register(mod, stairs)
import silo; silo.register(mod, stairs)

if __name__ == '__main__':
    out, js = sys.argv[1], sys.argv[2]; prev = sys.argv[3] if len(sys.argv) > 3 else None; only = sys.argv[4].split(',') if len(sys.argv) > 4 else None; data = {}; stat = {}
    if prev: lib.load_textures()
    obs = []
    for k, f in K.items():
        if only and k not in only: continue
        m = Model(k); f(m); data[k] = m.solids; lo = m.join(lo=True, keep=True, rays=16); hi = m.join(rays=20); obs += [hi, lo]
        t = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons); stat[k] = (t(hi), t(lo), len(m.solids)); assert t(lo) > 0 or k in ('pole', 'd_fence', 'd_barrel'), k
    print(stat)
    if not only:
        os.makedirs(os.path.dirname(out) or '.', exist_ok=True); json.dump(data, open(js, 'w'), separators=(',', ':'))
        bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_yup=True, export_materials='EXPORT', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False)
    if prev:
        sc = bpy.context.scene; hi = [o for o in obs if not o.name.endswith('_lo')]; [o.hide_set(True) or setattr(o, 'hide_render', True) for o in obs if o.name.endswith('_lo')]; x = z = row = 0; X1 = 0
        for o in hi:
            d = o.dimensions
            if x + d.x > 78: x = 0; z += row + 4; row = 0
            o.location = (x + d.x / 2, z + d.y / 2, 0); x += d.x + 3; row = max(row, d.y); X1 = max(X1, x)
        z += row; bpy.ops.mesh.primitive_plane_add(size=400, location=(40, 40, -.12)); wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; wd.node_tree.nodes['Background'].inputs[0].default_value = (.5, .65, .9, 1)
        sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sc.collection.objects.link(sun); sun.data.energy = 5; sun.data.color = (1, .85, .65); sun.rotation_euler = (math.radians(48), 0, math.radians(-35 + 180))
        cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(X1, z * 1.1) * 1.02; cx, cy = X1 / 2, z / 2; cam.location = (cx, cy + 90, 90); cam.rotation_euler = (math.radians(45), 0, math.radians(180))
        sc.render.engine = 'CYCLES'; sc.cycles.samples = 12; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 2; sc.render.resolution_x, sc.render.resolution_y = 1600, 1200; sc.render.filepath = prev; bpy.ops.render.render(write_still=True)
