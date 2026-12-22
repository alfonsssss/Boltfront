# Hotel Miramar: the indoor map. Every wing is one module, written in the hotel's own coordinates (0, 0 = the middle of the
# atrium, floors at y = 0 and 4.2) and moved to its own centre by At. The north wing and the east wing are placed twice in
# maps.ts (turned half a turn), so both teams get the same rooms; what stands in the rooms differs.
import math
CREAM, STONE, WOOD, DARKW, CONC = '#f3e6cc', '#d9ccb0', '#a8784e', '#6b4f3a', '#c9c6bd'
GREEN, RED, BRASS, TEAL, TERRA = '#5f8a7a', '#8e3230', '#c39a4e', '#3f7f86', '#c98a68'
BLUE, SAND, OCHRE, WHITE, ROSE, WINE, MOSS = '#4f7f8c', '#e0cba2', '#c99a5c', '#dfe4dc', '#b9705c', '#8f3f3a', '#6f8757'
F2, ROOF, T = 4.2, 8.3, .3   # upper floor, roof, wall thickness
WAIN = 'planks'              # what the lower part of the walls is covered with

class At:
    """a model seen from a point of the hotel"""
    def __init__(s, m, cx=0, cz=0): s.m, s.cx, s.cz = m, cx, cz
    def box(s, tex, col, size, p, r=(0, 0, 0), bevel=.0, solid=False, **k): return s.m.box(tex, col, size, (p[0] - s.cx, p[1], p[2] - s.cz), r, bevel, solid, **k)
    def solid(s, p, size, ry=0): s.m.solid((p[0] - s.cx, p[1], p[2] - s.cz), size, ry)
    def wall(s, a, b, y, h, holes=(), wains=(1, -1), col=CREAM, low=GREEN, shut=None, tex='concrete', paper=None):
        """straight wall from (x, z) to (x, z); holes: (x or z of the middle, width, bottom, top) - bottom 0 = door. wains: sides with panelling"""
        al = 0 if a[1] == b[1] else 1; u0, u1 = a[al], b[al]; H = [(c - u0, w, y0, y1) for c, w, y0, y1 in holes]
        s.m.wall(tex, col, (a[0] - s.cx, a[1] - s.cz), (b[0] - s.cx, b[1] - s.cz), h, T, y, holes=H, frame=DARKW, shut=shut, sill=True)
        cuts = sorted((c - w / 2 - .06, c + w / 2 + .06) for c, w, y0, y1 in holes if y0 < 1.0); u = u0
        for c0, c1 in cuts + [(u1, None)]:
            if c0 - u > .3:
                for sd in wains:
                    q = (T / 2 + .02) * sd; mid = (u + c0) / 2; ln = c0 - u - .02
                    for tex, cc, hh, yy, th in ((WAIN, low, .95, .5, .04), (WAIN, DARKW, .09, 1.0, .09), (WAIN, DARKW, .16, .09, .07)):
                        s.box(tex, cc, (ln, hh, th) if al == 0 else (th, hh, ln), (mid, y + yy, a[1] + q) if al == 0 else (a[0] + q, y + yy, mid))
            u = c1
        for sd, pc in zip((1, -1), paper or ()):  # wallpaper: one colour per side (+ = toward +z or +x)
            if not pc: continue
            q = (T / 2 + .006) * sd
            def pan(c0, c1, a0, a1):
                if c1 - c0 > .04 and a1 - a0 > .04: s.box('canvas', pc, (c1 - c0, a1 - a0, .012) if al == 0 else (.012, a1 - a0, c1 - c0), ((c0 + c1) / 2, y + (a0 + a1) / 2, a[1] + q) if al == 0 else (a[0] + q, y + (a0 + a1) / 2, (c0 + c1) / 2))
            u = u0
            for c, w, b0, b1 in sorted(holes) + [(u1 + .5, 1, 0, 0)]:
                pan(u, min(u1, c - w / 2), 1.0, h - .01); u = c + w / 2
                if b1: pan(c - w / 2, u, b1 + .2, h - .01)
            s.box(WAIN, DARKW, (u1 - u0, .14, .08) if al == 0 else (.08, .14, u1 - u0), ((u0 + u1) / 2, y + h - .07, a[1] + q) if al == 0 else (a[0] + q, y + h - .07, (u0 + u1) / 2))
    def check(s, x0, x1, z0, z1, y, a, b, k=1.5):
        """checkered stone floor"""
        nx, nz = round((x1 - x0) / k), round((z1 - z0) / k); dx, dz = (x1 - x0) / nx, (z1 - z0) / nz; s.box('concrete', a, (x1 - x0, .02, z1 - z0), ((x0 + x1) / 2, y - .006, (z0 + z1) / 2))
        for i in range(nx):
            for j in range(nz):
                if (i + j) % 2: s.box('concrete', b, (dx - .02, .02, dz - .02), (x0 + (i + .5) * dx, y - .002, z0 + (j + .5) * dz))
    def floor(s, x0, x1, z0, z1, y, tex, col, holes=(), t=.3, solid=True, under=None):
        xs = sorted({x0, x1, *[v for h in holes for v in h[:2] if x0 < v < x1]})
        for a, b in zip(xs, xs[1:]):
            cut = sorted((max(z0, h[2]), min(z1, h[3])) for h in holes if h[0] < b - .01 and h[1] > a + .01); z = z0
            for c0, c1 in cut + [(z1, None)]:
                if c0 - z > .05:
                    s.box(tex, col, (b - a, .06, c0 - z), ((a + b) / 2, y - .03, (z + c0) / 2)); s.box('canvas', under or '#fbf4e4', (b - a, t - .06, c0 - z), ((a + b) / 2, y - .06 - (t - .06) / 2, (z + c0) / 2))
                    if solid: s.solid(((a + b) / 2, y - t / 2, (z + c0) / 2), (b - a, t, c0 - z))
                z = c1
    def rail(s, a, b, y):
        """balustrade: posts, brass handrail, dark panels to hide behind"""
        L = math.hypot(b[0] - a[0], b[1] - a[1]); al = a[1] == b[1]; mx, mz = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2; sz = lambda w, h, d: (w, h, d) if al else (d, h, w)
        s.box('planks', DARKW, sz(L, .82, .07), (mx, y + .47, mz)); s.box('metal', BRASS, sz(L + .06, .08, .14), (mx, y + 1.0, mz)); s.solid((mx, y + .5, mz), sz(L, 1.05, .16)); n = max(1, round(L / 1.6))
        for i in range(n + 1): s.box('planks', '#4a3527', (.13, 1.0, .13), (a[0] + (b[0] - a[0]) * i / n, y + .5, a[1] + (b[1] - a[1]) * i / n))
    def column(s, x, z, y0, y1, r=.34, col=CREAM):
        s.m.loft('concrete', col, [(0, y0, 0, r * 1.05, r * 1.05), (0, y1, 0, r * .9, r * .9)], 10, (x - s.cx, 0, z - s.cz), cap=False)
        for y in (y0 + .18, y1 - .18): s.box('stone', STONE, (r * 2.7, .36, r * 2.7), (x, y, z), bevel=.03)
        s.solid((x, (y0 + y1) / 2, z), (r * 1.9, y1 - y0, r * 1.9))
    def beams(s, x0, x1, zs, y, d=.3):
        for z in zs: s.box('planks', DARKW, (x1 - x0, d, .22), ((x0 + x1) / 2, y - d / 2, z))
    def carpet(s, x0, x1, z0, z1, y, col=RED, edge=BRASS):
        s.box('canvas', edge, (x1 - x0, .02, z1 - z0), ((x0 + x1) / 2, y + .012, (z0 + z1) / 2)); s.box('canvas', col, (x1 - x0 - .3, .02, z1 - z0 - .3), ((x0 + x1) / 2, y + .02, (z0 + z1) / 2))
    def sconce(s, x, z, y, dx, dz):
        s.m.solids.append(['g', round(x + dx * .12 - s.cx, 3), y + .3, round(z + dz * .12 - s.cz, 3), dx, 0, dz, 2.1])
        s.box('metal', BRASS, (.1 + .1 * abs(dz), .26, .1 + .1 * abs(dx)), (x, y, z)); s.m.loft('canvas', '#fff0c8', [(0, 0, 0, .1, .1), (0, .26, 0, .17, .17)], 8, (x + dx * .18 - s.cx, y, z + dz * .18 - s.cz))
D = lambda c, w=2.0, h=2.7: (c, w, 0, h)          # doorway
W = lambda c, w=1.5, a=.95, b=2.7: (c, w, a, b)    # window

def register(mod, stairs):
    @mod
    def h_north(m):  # lobby, ballroom (west), restaurant and kitchen (east); lounge, gallery and guest rooms above
        a = At(m, 0, -24.5); x0, x1, z0, z1 = -26, 26, -36, -13; g = 3.9
        # outer walls
        a.wall((x0, z0), (x1, z0), 0, g, [W(-22.5, 2), D(-16, 2.4), W(-10.5, 2), D(0, 4.2, 3.1), W(10.5, 1.6), D(17, 1.9), W(22, 1.6)], (1,), shut=(TEAL, -1), tex='plaster', paper=(OCHRE, None))
        a.wall((x0, z0), (x1, z0), F2, 3.9, [W(u) for u in (-23, -18, -13, -8.8, -3.6, 0, 3.6, 8.8)] + [D(13.3, 1.7), W(18), W(23)], (1,), shut=(TEAL, -1), tex='plaster', paper=(ROSE, None))
        for x, sd in ((x0, 1), (x1, -1)):
            for y in (0, F2): a.wall((x, z0), (x, z1), y, 3.9, [W(-32, 1.8), W(-25, 1.8), W(-18, 1.8)], (sd,), shut=(TEAL, -sd), tex='plaster', paper=(BLUE if y == 0 else SAND, None) if sd > 0 else (None, OCHRE if y == 0 else ROSE))
        a.box('stone', STONE, (53, .5, .5), (0, .1, z0 - .1)); a.box('stone', STONE, (53, .3, .55), (0, F2 - .1, z0 - .05)); a.box('stone', STONE, (53, .9, .5), (0, ROOF + .3, z0)); a.solid((0, ROOF + .4, z0), (53, 1, .5))
        for x in (x0, x1): a.box('stone', STONE, (.5, .5, 23.4), (x, .1, -24.5)); a.box('stone', STONE, (.5, .9, 23.4), (x, ROOF + .3, -24.5)); a.solid((x, ROOF + .4, -24.5), (.5, 1, 23.4))
        # portico and name board
        for x in (-3.2, 3.2): a.column(x, -39.4, 0, 3.8, .3, '#f3e8d2')
        a.box('plaster', '#f3e8d2', (8, .5, 4.2), (0, 4.0, -38.1), bevel=.03, solid=True); a.box('planks', TEAL, (7, 1.0, .16), (0, 4.8, -40.0), bevel=.02); 
        for i, w_ in enumerate((.5, .34, .5, .4, .5, .4, .5)): a.box('metal', '#f2e2b4', (w_, .55, .08), (-2.6 + i * .87, 4.8, -40.12))
        a.floor(-4.5, 4.5, -41, z0, .1, 'paving', STONE, t=.4)
        # ground floor rooms
        a.wall((-7, z0), (-7, z1), 0, g, [D(-30.5), D(-18.5, 3.2, 3)], paper=(SAND, BLUE)); a.wall((7, z0), (7, z1), 0, g, [D(-29.5), D(-19, 2.4)], paper=(OCHRE, SAND))
        a.wall((7, -25), (x1, -25), 0, g, [D(12, 1.8), W(16.5, 2.6, 1.05, 2.3), D(22.5, 1.7)], paper=(OCHRE, WHITE))
        a.wall((x0, z1), (x1, z1), 0, g, [D(-19, 2.3), D(-9.8, 1.9), D(0, 6.4, 3.3), D(9.8, 1.9), D(19, 2.3)], paper=(SAND, SAND))
        a.floor(x0, -7, z0, z1, .1, 'planks', '#b98a5c', t=.4); a.floor(-7, 7, z0, z1, .08, 'concrete', '#efe4cc', t=.38); a.check(-7, 7, z0, z1, .1, '#efe4cc', '#7d8f86'); a.floor(7, x1, z0, -25, .08, 'concrete', '#dfe4dc', t=.38); a.check(7, x1, z0, -25, .1, '#e6e9e2', '#8f5a4c', 1.2); a.floor(7, x1, -25, z1, .1, 'planks', '#a87c56', t=.4)
        a.carpet(-1.9, 1.9, -35.6, -13.2, .1)
        for x in (-21.5, -10.5):
            for z in (-30, -18.6): a.column(x, z, .1, g)
        for x in (-5.2, 5.2): a.column(x, -24.5, .1, g, .3)
        # upper floor: the ballroom is open to the roof, a service stair in the kitchen
        VOID, WELL = (-20.6, -11.4, -29.2, -19.4), (23.6, 25.7, -34.6, -28.2)
        a.floor(x0, -7, z0, z1, F2, 'planks', '#a87c56', [VOID]); a.floor(-7, x1, z0, z1, F2, 'canvas', '#8d5148', [WELL])
        vx0, vx1, vz0, vz1 = VOID
        for p, q in (((vx0, vz0), (vx1, vz0)), ((vx0, vz1), (vx1, vz1)), ((vx0, vz0), (vx0, vz1)), ((vx1, vz0), (vx1, vz1))): a.rail(p, q, F2)
        a.rail((23.55, -34.6), (23.55, -28.2), F2); a.rail((23.55, -34.6), (25.8, -34.6), F2)
        stairs(m, 24.65, -34.4 + 24.5, .1, F2, 6.2, 1.8)
        a.wall((-7, z0), (-7, z1), F2, 3.9, [D(-31.5), D(-16.2, 3, 2.9)], paper=(SAND, SAND)); a.wall((7, z0), (7, z1), F2, 3.9, [D(-31, 1.7), D(-15.4, 2.2)], paper=(ROSE, SAND))
        a.wall((x0, z1), (x1, z1), F2, 3.9, [D(-19, 2.2), W(-10.3, 2), D(0, 6.4, 3), W(10.3, 2), D(19, 2.2)], paper=(SAND, ROSE))
        a.wall((7, -18), (x1, -18), F2, 3.9, [D(11, 1.6), D(21, 1.6)], paper=(ROSE, MOSS)); a.wall((16.2, z0), (16.2, -18), F2, 3.9, [D(-22, 1.6)], paper=(MOSS, BLUE))
        a.carpet(8, 25.4, -16.4, -14.7, F2, '#7a2d2c')
        # roof with skylights over the ballroom and the lounge
        SKY = [(-19.5, -12.5, -28, -20.6), (-3.5, 3.5, -30, -19), (9, 14.5, -30, -24)]
        a.floor(x0, x1, z0, z1, ROOF, 'concrete', CONC, SKY, .25, solid=False); a.solid((0, ROOF + .1, -24.5), (52, .35, 23))
        for hx0, hx1, hz0, hz1 in SKY:
            n = round((hx1 - hx0) / 1.4)
            for i in range(n + 1): a.box('metal', '#48585c', (.09, .16, hz1 - hz0), (hx0 + (hx1 - hx0) * i / n, ROOF, (hz0 + hz1) / 2))
            for i in range(4): a.box('metal', '#48585c', (hx1 - hx0, .12, .09), ((hx0 + hx1) / 2, ROOF, hz0 + (hz1 - hz0) * i / 3))
        a.beams(-26, -7, (-32.5, -16), g); a.beams(7, 26, (-22, -18.5), g); a.beams(-7, 7, (-32, -28, -21, -17), g)
        for x, z, dx in ((-6.8, -27.5, 1), (6.8, -26, -1), (-6.8, -15, 1), (6.8, -15.5, -1), (-7.2, -25, -1), (-25.8, -28.5, 1), (-25.8, -21.5, 1), (7.2, -22.4, 1)): a.sconce(x, z, 2.1, dx, 0)
        # outside stair to the upper floor
        stairs(m, 4.9, -37.3 + 24.5, 0, F2, 7.0, 1.6, 90, 'stone', STONE); a.box('stone', STONE, (3.4, .3, 1.9), (13.6, F2 - .15, -37.3), solid=True); a.box('stone', STONE, (.4, 4, 1.7), (15, 2, -37.3), solid=True)
        a.rail((12, -38.15), (15.2, -38.15), F2); a.rail((15.2, -38.15), (15.2, -36.4), F2)
    @mod
    def h_side(m):  # bar or library beside the atrium, two suites above
        a = At(m, 19, 0); x0, x1 = 12, 26; g = 3.9
        for y in (0, F2): a.wall((x1, -13), (x1, 13), y, 3.9, [W(z, 1.8) for z in (-9, -3, 3, 9)], (-1,), shut=(TEAL, 1), tex='plaster', paper=(None, WINE if y == 0 else SAND))
        a.box('stone', STONE, (.5, .5, 26), (x1, .1, 0)); a.box('stone', STONE, (.5, .9, 26), (x1, ROOF + .3, 0)); a.solid((x1, ROOF + .4, 0), (.5, 1, 26))
        a.wall((x0, -13), (x0, 13), 0, g, [D(-8.6, 2.2), (0, 5, 1.05, 2.8), D(8.6, 2.2)], paper=(WINE, SAND)); a.wall((x0, -13), (x0, 13), F2, 3.9, [D(-6.5, 1.8), W(0, 2.4), D(6.5, 1.8)], paper=(SAND, SAND))
        a.floor(x0, x1, -13, 13, .1, 'planks', '#94694a', t=.4); a.floor(x0, x1, -13, 13, F2, 'canvas', '#5d6f62')
        a.wall((x0, 0), (x1, 0), F2, 3.9, [D(17, 1.7), (23, 1.8, 0, 2.2)], paper=(MOSS, BLUE))
        for z in (-6.5, 6.5): a.column(19, z, .1, g, .3)
        a.beams(12, 26, (-10, -3.3, 3.3, 10), g); SKY = [(16.5, 21.5, -9, -4), (16.5, 21.5, 4, 9)]
        a.floor(x0, x1, -13, 13, ROOF, 'concrete', CONC, SKY, .25, solid=False); a.solid((19, ROOF + .1, 0), (14, .35, 26))
        for hx0, hx1, hz0, hz1 in SKY:
            for i in range(5): a.box('metal', '#48585c', (.09, .16, 5), (hx0 + i * 1.25, ROOF, (hz0 + hz1) / 2))
        for z in (-5.6, 5.6): a.sconce(12.2, z, 2.1, 1, 0); a.sconce(25.8, z, 2.1, -1, 0)
    @mod
    def h_atrium(m):  # two-storey hall: gallery all around, two stairs, glass roof on steel trusses
        a = At(m); G = 8.8; Z = 10.4
        a.floor(-12, 12, -13, 13, .08, 'concrete', '#efe4cc', t=.38); a.check(-12, 12, -13, 13, .1, '#efe4cc', '#7d8f86', 2)
        for r, c in ((5.4, '#9c4a3c'), (4.9, '#ead9b6'), (3.6, '#4d7a74'), (3.2, '#ead9b6')): m.cyl('concrete', c, r, .012, (0, .106 + (6 - r) * .004, 0), seg=28, bevel=0)
        for s in (-1, 1):
            x = sorted((s * G, s * 12)); a.floor(x[0], x[1], -13, 13, F2, 'canvas', '#8d5148'); a.floor(-G, G, *sorted((s * Z, s * 13)), F2, 'canvas', '#8d5148')
            a.rail((s * G, -Z), (s * G, Z), F2)
            # the stair rises toward +z on the east side (and the other way on the west side)
            stairs(m, s * 7.5, s * 3.4, .1, F2, 7.0, 2.1, 0 if s > 0 else 180, 'planks', '#8d5148'); r0, r1 = sorted((s * 6.4, -s * G)); a.rail((r0, s * Z), (r1, s * Z), F2); a.rail(*sorted(((s * 8.55, s * Z), (s * G, s * Z))), F2)
            for k in range(6): zz = s * (3.4 + (k + .5) * 7 / 6); yy = .1 + (k + .5) * 4.1 / 6; m.box('metal', BRASS, (.05, .95, .05), (s * 6.42, yy + .45, zz), bevel=0)
            L = math.hypot(7, 4.1); m.box('metal', BRASS, (.09, .08, L), (s * 6.42, 2.15 + .95, s * 6.9), (-math.degrees(math.atan2(4.1, 7)) * s, 0, 0), 0)
            for z in (-Z, -3.4, 3.4, Z):
                a.column(s * G, z, .1, F2 - .3, .3); a.column(s * G, z, F2, ROOF, .24)
            for z in (-7, 0, 7): a.sconce(s * 11.8, z, F2 + 2.1, -s, 0)
            a.box('plaster', CREAM, (.4, 1.0, 26), (s * 11.95, ROOF + .3, 0)); a.box('plaster', CREAM, (24, 1.0, .4), (0, ROOF + .3, s * 12.95))
        for i in range(9): # trusses
            z = -12 + i * 3
            for s in (-1, 1): L = math.hypot(12, 2.6); m.box('metal', '#48585c', (L, .2, .12), (s * 6, ROOF + 2.0, z), (0, 0, -s * math.degrees(math.atan2(2.6, 12))), 0)
            m.box('metal', '#48585c', (24, .12, .1), (0, ROOF + .7, z), bevel=0); m.box('metal', '#48585c', (.1, 2.5, .1), (0, ROOF + 1.95, z), bevel=0)
        for x in (-9, -6, -3, 0, 3, 6, 9): m.box('metal', '#48585c', (.07, .1, 25), (x, ROOF + 3.3 - abs(x) * 2.6 / 12, 0), bevel=0)
        m.solid((0, ROOF + 1.6, 0), (24, .4, 26))
        # planter with the flag, low enough to step on
        m.loft('stone', STONE, [(0, .1, 0, 1.9, 1.9), (0, .5, 0, 1.9, 1.9), (0, .55, 0, 2.0, 2.0), (0, .6, 0, 2.0, 2.0)], 16); m.cyl('grass', '#8fa05a', 1.7, .05, (0, .62, 0), seg=16, bevel=0)
        for r in (0, 45): m.solid((0, .32, 0), (3.6, .56, 1.6), r); m.solid((0, .32, 0), (1.6, .56, 3.6), r)
    @mod
    def h_bar(m):  # long counter with a back shelf full of bottles
        m.box('planks', DARKW, (7, 1.05, .7), (0, .52, 0), solid=True); m.box('planks', '#8a5a3a', (7.2, .08, .95), (0, 1.09, 0), bevel=.02); m.tube('metal', BRASS, (-3.4, .2, .5), (3.4, .2, .5), .03)
        m.box('planks', DARKW, (6, 2.7, .4), (0, 1.35, -2.1), solid=True)
        for y in (1.1, 1.65, 2.2):
            m.box('planks', '#c08a56', (5.6, .05, .2), (0, y, -1.82), bevel=0)
            for i in range(15): m.cyl('metal', ('#4a7a4a', '#b5762e', '#7a2f2a', '#d8d2b0', '#2f5a6a')[(i * 7 + int(y * 10)) % 5], .055, .3, (-2.6 + i * .37, y + .17, -1.8), seg=6, rad2=.03, bevel=0)
        for i in range(5): m.cyl('metal', '#4a4440', .05, .7, (-2.8 + i * 1.4, .35, 1.1), seg=6, bevel=0); m.cyl('canvas', RED, .22, .12, (-2.8 + i * 1.4, .74, 1.1), seg=10)
    @mod
    def h_billiard(m):
        m.box('planks', DARKW, (3, .22, 1.7), (0, .8, 0), bevel=.03); m.box('canvas', '#2f6f4f', (2.7, .04, 1.4), (0, .9, 0), bevel=0); m.solid((0, .47, 0), (3, .94, 1.7))
        for x in (-1.25, 1.25):
            for z in (-.65, .65): m.box('planks', '#4a3527', (.2, .75, .2), (x, .38, z), bevel=.03)
        for i in range(9): m.loft('metal', ('#e8d9a0', '#a8322a', '#2f4f8a', '#e0862f')[i % 4], [(0, -.05, 0, .02, .02), (0, 0, 0, .05, .05), (0, .05, 0, .02, .02)], 6, (math.cos(i * 2.4) * .3 * (1 + i % 3), .97, math.sin(i * 2.4) * .5))
        m.box('metal', '#2f5a4f', (1.8, .22, .5), (0, 2.6, 0), taper=.6); m.box('metal', '#fff0c8', (1.6, .04, .4), (0, 2.48, 0), bevel=0); m.solids.append(['g', 0, .94, 0, 0, 1, 0, 1.6]); [m.tube('metal', BRASS, (x, 2.7, 0), (x, 3.8, 0), .015) for x in (-.6, .6)]
    @mod
    def h_shelf(m):  # bookcase, tall enough to hide behind
        m.box('planks', DARKW, (3.2, 2.5, .5), (0, 1.25, 0), bevel=.02, solid=True); m.box('planks', '#4a3527', (3.35, .14, .62), (0, 2.55, 0), bevel=.02)
        for r in range(5):
            y = .3 + r * .45
            for sd in (-1, 1):
                x = -1.45; i = 0
                while x < 1.4: w = .12 + (i * 37 + r * 11) % 5 * .05; h = .27 + (i * 13 + r) % 3 * .04; m.box('canvas', ('#8e3230', '#3f6358', '#b08a4a', '#2f4a6a', '#d8cba8', '#6a4030')[(i * 5 + r * 3) % 6], (w - .015, h, .08), (x + w / 2, y + h / 2, sd * .25), bevel=0); x += w + (.25 if (i + r) % 9 == 5 else 0); i += 1
    @mod
    def h_table(m):  # set table with chairs
        m.cyl('canvas', '#efe6d2', .85, .05, (0, .8, 0), seg=14); m.loft('canvas', '#e4d9c0', [(0, .45, 0, .95, .95), (0, .8, 0, .85, .85)], 14, cap=False); m.cyl('planks', DARKW, .09, .75, (0, .38, 0), seg=7); m.solid((0, .45, 0), (1.5, .84, 1.5))
        for a in (20, 140, 255):
            c, s = math.cos(math.radians(a)), math.sin(math.radians(a)); x, z = c * 1.25, s * 1.25; ry = -a + 90
            m.box('planks', '#7a5236', (.46, .06, .46), (x, .46, z), (0, ry, 0)); m.box('planks', '#7a5236', (.46, .55, .06), (x + c * .22, .76, z + s * .22), (0, ry, 0)); [m.box('planks', '#7a5236', (.05, .45, .05), (x + q * .18 * s + p * .18 * c, .23, z - q * .18 * c + p * .18 * s), bevel=0) for q in (-1, 1) for p in (-1, 1)]
    @mod
    def h_over(m):  # overturned table: cover
        m.cyl('planks', '#8a5a3a', .95, .09, (0, .82, 0), (78, 0, 0), 14); m.cyl('planks', DARKW, .08, .7, (0, .72, -.4), (78, 0, 0), 7); m.solid((0, .8, 0), (1.7, 1.6, .3)); m.box('planks', '#7a5236', (.46, .06, .46), (1.3, .25, -.5), (70, 30, 0)); m.box('planks', '#7a5236', (.46, .55, .06), (1.3, .1, -.3), (80, 30, 0))
    @mod
    def h_sofa(m):
        C = '#3f7f86'; m.box('canvas', C, (2.3, .42, .95), (0, .32, 0), bevel=.07); m.box('canvas', C, (2.3, .62, .28), (0, .72, -.38), (-8, 0, 0), .08); [m.box('canvas', C, (.28, .62, .95), (x, .42, 0), bevel=.08) for x in (-1.12, 1.12)]
        for x in (-.5, .5): m.box('canvas', '#5a979c', (.95, .16, .72), (x, .58, .08), bevel=.05)
        m.solid((0, .5, 0), (2.5, 1.0, 1.0))
    @mod
    def h_desk(m):  # reception
        m.box('planks', DARKW, (5, 1.1, .7), (0, .55, 0), solid=True); m.box('stone', '#efe4cc', (5.2, .08, .9), (0, 1.14, 0), bevel=.02); m.box('planks', DARKW, (.7, 1.1, 1.8), (2.15, .55, -1.2), solid=True); m.box('stone', '#efe4cc', (.9, .08, 1.9), (2.15, 1.14, -1.2), bevel=.02)
        for i in range(5): m.box('planks', '#7a5236', (.82, .8, .05), (-2 + i, .55, .37), bevel=.01)
        m.box('planks', DARKW, (3.6, 1.7, .22), (-.4, 1.7, -2.6)); [m.box('metal', BRASS, (.12, .16, .05), (-1.9 + i * .33, 1.15 + r * .32, -2.46), bevel=0) for i in range(10) for r in range(4)]; m.cyl('metal', BRASS, .09, .07, (-1.2, 1.22, .1), seg=8)
    @mod
    def h_piano(m):
        m.prism('planks', '#1f1a1a', [(-1.4, .72), (.7, .72), (.7, 1.08), (-1.4, 1.08)], 1.6, bevel=.05); m.box('planks', '#1f1a1a', (1.6, .2, .4), (0, .74, .85)); m.box('planks', '#f3ecda', (1.4, .04, .24), (0, .86, .88), bevel=0); m.box('planks', '#2a2222', (1.55, .05, 1.9), (-.35, 1.65, -.4), (0, 0, 38), .01)
        [m.cyl('planks', '#1f1a1a', .08, .7, p, seg=7) for p in ((-.6, .35, .5), (.6, .35, .5), (0, .35, -1.1))]; m.solid((0, .55, -.15), (1.6, 1.1, 2.3)); m.box('planks', '#1f1a1a', (.9, .1, .4), (0, .5, 1.6)); [m.box('planks', '#1f1a1a', (.07, .45, .07), (x, .23, 1.6), bevel=0) for x in (-.38, .38)]
    @mod
    def h_chandelier(m):  # hangs from y = 0
        m.tube('metal', BRASS, (0, 0, 0), (0, -1.4, 0), .03); 
        for r, y, n in ((1.15, -1.5, 10), (.65, -1.15, 6)):
            for i in range(n): a = 2 * math.pi * i / n; b = 2 * math.pi * (i + 1) / n; m.tube('metal', BRASS, (r * math.cos(a), y, r * math.sin(a)), (r * math.cos(b), y, r * math.sin(b)), .03, 5); m.tube('metal', BRASS, (0, y + .25, 0), (r * math.cos(a), y, r * math.sin(a)), .018, 4); m.cyl('canvas', '#fff0c8', .05, .22, (r * math.cos(a), y + .14, r * math.sin(a)), seg=6, bevel=0)
        m.solids.append(['g', 0, -1.2, 0, 0, 1, 0, 4.2])
        m.loft('metal', BRASS, [(0, -1.9, 0, .04, .04), (0, -1.6, 0, .22, .22), (0, -1.3, 0, .1, .1)], 8)
    @mod
    def h_kitchen(m):  # steel island with a hood
        m.box('metal', '#a9b1b2', (4.4, .9, 1.2), (0, .45, 0), bevel=.02, solid=True); m.box('metal', '#d3d8d6', (4.6, .06, 1.35), (0, .93, 0), bevel=.02); [m.cyl('metal', '#26282a', .2, .04, (-1.6 + i * .55, .97, z), seg=9, bevel=0) for i in range(3) for z in (-.3, .3)]
        m.box('metal', '#8f9899', (4.2, .6, 1.4), (0, 2.75, 0), taper=.6); m.box('metal', '#8f9899', (.7, 1.0, .7), (0, 3.4, 0)); [m.cyl('metal', '#c07a4a', .15, .2, (.6 + i * .45, 1.06, .1 * (i % 2)), seg=9) for i in range(3)]
        [m.tube('metal', '#6a7072', (x, 2.4, .6), (x, 2.05, .6), .02) for x in (-1.2, -.6, 0, .6, 1.2)]
    @mod
    def h_bed(m):
        m.box('planks', DARKW, (1.9, .35, 2.2), (0, .22, 0)); m.box('canvas', '#efe6d6', (1.8, .3, 2.1), (0, .52, 0), bevel=.07); m.box('canvas', '#a8492f', (1.86, .1, 1.3), (0, .66, .35), bevel=.04); m.box('planks', DARKW, (2.0, 1.2, .12), (0, .6, -1.12), bevel=.03); [m.box('canvas', '#ffffff', (.7, .16, .45), (x, .74, -.75), (-12, 0, 0), .05) for x in (-.42, .42)]
        m.solid((0, .38, 0), (1.9, .74, 2.3)); m.solid((0, .6, -1.12), (2, 1.2, .14)); m.box('planks', '#7a5236', (.5, .55, .45), (1.35, .28, -.9), solid=True); m.loft('canvas', '#fff0c8', [(0, .85, 0, .2, .2), (0, 1.15, 0, .12, .12)], 8, (1.35, 0, -.9)); m.cyl('metal', BRASS, .04, .3, (1.35, .7, -.9), seg=6)
    @mod
    def h_wardrobe(m): m.box('planks', '#7a5236', (1.7, 2.3, .65), (0, 1.15, 0), bevel=.02, solid=True); m.box('planks', DARKW, (1.85, .14, .78), (0, 2.35, 0)); [m.box('planks', '#8f6546', (.76, 1.9, .04), (x, 1.2, .34), bevel=.01) for x in (-.4, .4)]; [m.cyl('metal', BRASS, .03, .05, (x, 1.2, .38), (90, 0, 0), 6) for x in (-.07, .07)]
    @mod
    def h_plant(m):  # potted palm
        m.loft('stone', '#b9674a', [(0, 0, 0, .3, .3), (0, .55, 0, .42, .42), (0, .62, 0, .46, .46)], 10); m.solid((0, .4, 0), (.7, .8, .7)); m.tube('planks', '#7e6a48', (0, .5, 0), (.05, 1.5, 0), .05)
        for i in range(9):
            a = i * 2.4; l = .9 + (i % 3) * .18; c, s = math.cos(a), math.sin(a); up = 1.75 + (i % 4) * .14
            m.box('canvas', ('#5f7a3a', '#7a9048', '#4f6a34')[i % 3], (.2, .03, l), (.05 + c * l * .38, up, s * l * .38), (18, math.degrees(math.atan2(c, s)), 0), 0)
    @mod
    def h_luggage(m):  # trolley with suitcases
        m.box('planks', RED, (1.5, .1, .8), (0, .28, 0), bevel=.02); [m.tube('metal', BRASS, (x, .3, z), (x, 1.75, z), .03) for x in (-.7, .7) for z in (-.35, .35)]; [m.tube('metal', BRASS, (x, 1.75, -.35), (x, 1.75, .35), .03) for x in (-.7, .7)]; m.tube('metal', BRASS, (-.7, 1.75, 0), (.7, 1.75, 0), .03); [m.cyl('metal', '#222222', .11, .07, (x, .11, z), (0, 0, 90), 8) for x in (-.6, .6) for z in (-.3, .3)]
        for s, p, c in (((.8, .5, .3), (-.2, .6, .1), '#8a5a3a'), ((.6, .7, .25), (.35, .7, -.2), '#3f6358'), ((.6, .3, .4), (-.15, 1.0, .05), '#b08a4a')): m.box('canvas', c, s, p, (0, p[0] * 40, 0), .04)
        m.solid((0, .65, 0), (1.5, 1.3, .85))
