# Aurora Ferry: the second indoor map, tighter than the hotel. A double-ended car ferry, the same from both ends, so one half is modelled and placed
# twice (turned half a turn). Written in the ship's own coordinates: 0, 0 = the middle of the car deck, lower deck at y = 0.1, upper deck at 3.5.
# Lower deck: car deck in the middle, crew corridor + mess on one side, engine room on the other. Upper deck: cabins, cafe, lounge around the open well.
import math, contextlib
import hotel; from hotel import At, D, W
WHITE, CREAM, NAVY, REDK, TEAL, TRIM, ORANGE, YELLOW, STEEL, DECK = '#eef0ea', '#f1eee2', '#2b4560', '#8e3a30', '#2f7078', '#33535c', '#d2622c', '#d9a53a', '#8b9699', '#6f8078'
F2, ROOF, G, G2 = 3.5, 6.75, 3.25, 3.1   # upper deck, roof, height of the lower and the upper walls
HX, UX = 15, 11                          # half width of the hull and of the deckhouse on top

@contextlib.contextmanager
def ship():
    """the hotel's wall builder with thin bulkheads and painted trim instead of wood"""
    old = hotel.T, hotel.DARKW, hotel.BRASS; hotel.T, hotel.DARKW, hotel.BRASS = .16, TRIM, STEEL
    try: yield
    finally: hotel.T, hotel.DARKW, hotel.BRASS = old
def poly(m, tex, col, pts, y0, y1):
    """flat plate with an outline of (x, z) points"""
    import bmesh
    bm = bmesh.new(); a = [bm.verts.new((x, y0, z)) for x, z in pts]; b = [bm.verts.new((x, y1, z)) for x, z in pts]; n = len(pts); bm.faces.new(a); bm.faces.new(b[::-1])
    for i in range(n): bm.faces.new((a[i], b[i], b[(i + 1) % n], a[(i + 1) % n]))
    return m._add(bm, tex, col, 0, m.tr())
def rail(a, p, q, y, col=WHITE):
    """ship's railing: a white plate to hide behind and a handrail"""
    L = math.hypot(q[0] - p[0], q[1] - p[1]); al = p[1] == q[1]; mx, mz = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2; sz = lambda w, h, d: (w, h, d) if al else (d, h, w)
    a.box('metal', col, sz(L, .86, .06), (mx, y + .47, mz)); a.box('planks', '#a9784a', sz(L + .06, .07, .14), (mx, y + 1.0, mz)); a.solid((mx, y + .5, mz), sz(L, 1.05, .14))
    for i in range(max(1, round(L / 2)) + 1): n = max(1, round(L / 2)); a.box('metal', STEEL, (.08, 1.0, .08), (p[0] + (q[0] - p[0]) * i / n, y + .5, p[1] + (q[1] - p[1]) * i / n))
def lamp(a, x, z, y):
    """flat ceiling light"""
    a.box('metal', '#fff3d2', (1.2, .06, .3), (x, y - .05, z)); a.box('metal', STEEL, (1.3, .04, .4), (x, y - .01, z)); a.m.solids.append(['g', round(x - a.cx, 3), y - .3, round(z - a.cz, 3), 0, -1, 0, 2.6])
def wall(a, p, q, y, holes=(), paper=(CREAM, CREAM), low=TEAL, h=None, wains=(1, -1), tex='plaster', col=CREAM): a.wall(p, q, y, h or (G if y < 1 else G2), holes, wains, col=col, low=low, tex=tex, paper=paper)
def hull(a, z0, z1):
    """steel sides of the lower deck with portholes, and the ship below it down into the water"""
    for s in (-1, 1):
        n = round((z1 - z0) / 6); wall(a, (s * HX, z0), (s * HX, z1), 0, [W(z0 + 3 + i * 6, 1.1, 1.15, 2.1) for i in range(n)], (None, WHITE) if s > 0 else (WHITE, None), STEEL, tex='metal', col=NAVY, wains=(-s,))
        c, L = (z0 + z1) / 2, z1 - z0; a.box('metal', NAVY, (.3, 6.2, L), (s * (HX + .06), -3.0, c)); a.box('metal', REDK, (.34, 1.9, L), (s * (HX + .08), -4.4, c)); a.box('metal', WHITE, (.34, .22, L), (s * (HX + .08), -3.35, c)); a.box('metal', '#1d3246', (.5, .3, L), (s * (HX + .12), 3.3, c)); a.box('metal', '#1d3246', (.46, .26, L), (s * (HX + .1), -.2, c))
def well_rail(a, x0, x1, z0, z1, open_side):
    for k, (p, q) in {'l': ((x0, z0), (x0, z1)), 'r': ((x1, z0), (x1, z1)), 'b': ((x0, z0), (x1, z0)), 'f': ((x0, z1), (x1, z1))}.items():
        if k not in open_side: rail(a, p, q, F2)

def register(mod, stairs):
    @mod
    def f_end(m):  # one end of the ship: z -36 .. -12
        with ship():
            m.trim = ('metal', '#c9d2cf'); a = At(m, 0, -24); z0, z1 = -36, -12; hull(a, z0, z1)
            # ---- lower deck
            wall(a, (-HX, z0), (HX, z0), 0, [D(-7, 1.6, 2.3), W(-11.6, 1.6, 1.1, 2.2), D(0, 4.6, 2.8), D(11.2, 1.7, 2.3)], (WHITE, None), STEEL, wains=(1,), tex='metal', col=WHITE)
            wall(a, (-HX, z1), (HX, z1), 0, [D(-12.5, 1.5, 2.3), D(-7, 1.6, 2.3), D(-3, 1.9, 2.5), D(3, 1.9, 2.5), D(9.4, 1.8, 2.4)], (WHITE, WHITE), YELLOW, tex='metal', col=WHITE)
            wall(a, (-6, -24), (6, -24), 0, [D(-3.8, 2.4, 2.5), D(2.5, 1.8, 2.4)], (WHITE, WHITE), YELLOW, tex='metal', col=WHITE)
            wall(a, (-6, z0), (-6, z1), 0, [D(-33, 1.7, 2.3), D(-20, 2, 2.4), W(-26, 2.4, 1.1, 2.2)], (WHITE, CREAM), YELLOW)
            wall(a, (6, z0), (6, z1), 0, [D(-27.5, 2.2, 2.4), D(-15.4, 1.8, 2.4), W(-32.6, 2, 1.1, 2.2), W(-20.6, 2.4, 1.1, 2.2)], ('#cfd8cf', WHITE), YELLOW)
            wall(a, (-8, z0), (-8, z1), 0, [D(-32.5, 1.5, 2.3), D(-27.5, 1.5, 2.3), D(-20.5, 1.5, 2.3), D(-13.5, 1.5, 2.3)])
            wall(a, (-HX, -30), (-8, -30), 0, [D(-12.5, 1.5, 2.3)]); wall(a, (-HX, -18), (-8, -18), 0, [D(-10.5, 1.5, 2.3), W(-13, 1.6, 1.05, 2.1)])
            wall(a, (6, -24), (HX, -24), 0, [D(8.6, 1.8, 2.4), W(12.4, 2, 1.1, 2.2)], ('#cfd8cf', '#cfd8cf'), '#4f7a5e')
            a.floor(-6, 6, z0, z1, .1, 'concrete', DECK, t=.4); a.floor(-8, -6, z0, z1, .1, 'canvas', '#3b6672', t=.4); a.floor(-HX, -8, z0, z1, .1, 'planks', '#a9825c', t=.4); a.floor(6, HX, z0, z1, .1, 'metal', '#7a8280', t=.4)
            for x in (-3.9, 0, 3.9): a.box('concrete', YELLOW, (.14, .012, 23), (x, .106, -24))
            for z in (-34.6, -13.4):
                for i in range(6): a.box('concrete', (YELLOW, '#2c2f30')[i % 2], (1.9, .012, .5), (-4.9 + i * 1.96, .107, z))
            for x in (-5.7, 5.7):
                for z in (-30, -18): a.box('metal', WHITE, (.35, G, .4), (x, G / 2, z), solid=True); a.box('metal', YELLOW, (.37, .9, .42), (x, .6, z))
            for z in (-33, -28.5, -19.5, -15): a.box('metal', STEEL, (11.8, .22, .16), (0, G - .12, z)) # deck beams
            for x in (-4.6, -4.2, 4.4): m.tube('metal', ('#c9ccc8', ORANGE, '#5f8f6e')[(-4.6, -4.2, 4.4).index(x)], (x, 2.98, -12), (x, 2.98, 12), .07)
            for x, z in ((-2, -32), (2.2, -26), (-2.2, -21), (2, -15), (-7, -31), (-7, -23), (-7, -15), (-11.5, -33), (-11.5, -26.5), (-11.5, -21), (-11.5, -15), (10.5, -33), (10.5, -27.4), (10.5, -20.6), (10.5, -14)): lamp(a, x, z, G)
            # ---- upper deck: cabins on one side, cafe on the other, promenade in the open air around them
            WELL = (13, 14.7, -22.6, -16.2)
            a.floor(-UX, UX, z0, z1, F2, 'canvas', '#4c6f78', t=.25, under=WHITE); a.floor(-HX, -UX, z0, z1, F2, 'planks', '#b08a5e', t=.25, under=WHITE); a.floor(UX, HX, z0, z1, F2, 'planks', '#b08a5e', [WELL], t=.25, under=WHITE)
            stairs(m, 13.85, -22.4 + 24, .1, F2, 6.2, 1.5, 0, 'planks', '#8b9699'); well_rail(a, *WELL, 'fr')
            for s in (-1, 1): rail(a, (s * (HX - .1), z0), (s * (HX - .1), z1), F2)
            hs = {-1: [D(-15, 1.6, 2.3), W(-20, 2.4, 1, 2.2), W(-27, 1.6, 1, 2.2), W(-33, 1.6, 1, 2.2)], 1: [D(-27, 1.6, 2.3), W(-33, 1.6, 1, 2.2), W(-21, 1.6, 1, 2.2), W(-15, 1.6, 1, 2.2)]}
            for s in (-1, 1): wall(a, (s * UX, z0), (s * UX, z1), F2, hs[s], (None, '#d8c39a') if s > 0 else ('#d8c39a', None), tex='metal', col=WHITE, wains=(-s,)); a.box('metal', ORANGE, (.06, .3, 24), (s * (UX + .1), F2 + 2.75, -24))
            wall(a, (-UX, z0), (UX, z0), F2, [W(-8.5, 2, 1, 2.2), W(-3.6, 2, 1, 2.2), W(0, 1.4, 1, 2.2), W(3.6, 2, 1, 2.2), W(8.5, 2, 1, 2.2)], ('#d8c39a', None), tex='metal', col=WHITE, wains=(1,))
            wall(a, (-UX, z1), (UX, z1), F2, [D(-7.6, 1.8, 2.4), D(0, 2.4, 2.4), D(7.6, 1.5, 2.3)], ('#d8c39a', CREAM))
            wall(a, (1.2, z0), (1.2, z1), F2, [D(-34.5, 1.5, 2.2), D(-26.5, 1.5, 2.2), D(-21.5, 1.5, 2.2), D(-14.5, 1.5, 2.2)], ('#dcc7a4', CREAM)); wall(a, (-1.2, z0), (-1.2, z1), F2, [D(-32.5, 1.5, 2.2), D(-25.5, 1.5, 2.2), D(-19.6, 2.4, 2.3), W(-15, 2, 1.05, 2.2)], (CREAM, '#cf9f86'))
            wall(a, (6, z0), (6, z1), F2, [D(-31.5, 1.5, 2.2), D(-25.5, 1.5, 2.2), D(-19.5, 1.5, 2.2), D(-16.5, 1.5, 2.2)], ('#9dbcb8', '#dcc7a4')); wall(a, (-6, z0), (-6, -24), F2, [D(-33.5, 1.5, 2.2), D(-27.5, 1.5, 2.2)], ('#9dbcb8', '#dcc7a4'))
            wall(a, (1.2, -30), (UX, -30), F2, [D(8.5, 1.5, 2.2)], ('#9dbcb8', '#dcc7a4')); wall(a, (1.2, -24), (UX, -24), F2, [D(3.5, 1.5, 2.2)], ('#dcc7a4', '#9dbcb8')); wall(a, (1.2, -18), (UX, -18), F2, [D(8.5, 1.5, 2.2)], ('#9dbcb8', '#dcc7a4'))
            wall(a, (-UX, -30), (-1.2, -30), F2, [D(-3.5, 1.5, 2.2)], ('#dcc7a4', '#9dbcb8')); wall(a, (-UX, -24), (-1.2, -24), F2, [D(-8.5, 1.5, 2.3)], ('#cf9f86', '#dcc7a4'))
            for x0, x1, z in ((-1.2, 0, -28), (0, 1.2, -20), (-1.2, 0, -13.4)): wall(a, (x0, z), (x1, z), F2, [], (CREAM, CREAM)) # fire screens: nobody sees from one end of the ship to the other
            a.carpet(-.8, .8, -35.6, -12.4, F2, '#7d3a34', YELLOW)
            SKY = [(-.8, .8, -34, -26), (-.8, .8, -22, -14), (-9, -3, -22, -14), (3, 9, -34, -32), (3, 9, -22, -20)]
            a.floor(-UX - .4, UX + .4, z0 - .3, z1, ROOF, 'metal', '#dfe3df', SKY, .2, solid=False, under=WHITE); a.solid((0, ROOF, -24.1), (2 * UX + .8, .35, 24.4))
            for hx0, hx1, hz0, hz1 in SKY:
                n = max(1, round((hx1 - hx0) / 1.5))
                for i in range(n + 1): a.box('metal', TRIM, (.08, .16, hz1 - hz0), (hx0 + (hx1 - hx0) * i / n, ROOF, (hz0 + hz1) / 2))
                for i in range(4): a.box('metal', TRIM, (hx1 - hx0, .12, .08), ((hx0 + hx1) / 2, ROOF, hz0 + (hz1 - hz0) * i / 3))
            for x, z in ((3.6, -27), (8.5, -27), (3.6, -15), (8.5, -15), (-3.6, -33), (-8.5, -33), (-3.6, -27), (-8.5, -27)): lamp(a, x, z, ROOF - .2)
            # on the roof: wheelhouse, funnel, mast
            a.box('metal', WHITE, (12, 2.5, 4.4), (0, ROOF + 1.3, -33.2), bevel=.08); a.box('metal', '#1f3440', (12.1, .95, 4.5), (0, ROOF + 1.7, -33.2), bevel=.02); a.box('metal', WHITE, (13, .2, 5.4), (0, ROOF + 2.65, -33.2), bevel=.04); a.solid((0, ROOF + 1.3, -33.2), (12, 2.7, 4.4))
            for i in range(9): a.box('metal', WHITE, (.14, 1.0, 4.54), (-5.6 + i * 1.4, ROOF + 1.7, -33.2))
            m.loft('metal', ORANGE, [(0, 0, 0, 1.3, 2.1), (0, 3.6, -.4, 1.1, 1.8)], 14, (6.4, ROOF, -24 + 24)); m.loft('metal', WHITE, [(0, 1.7, -.19, 1.24, 1.99), (0, 2.5, -.28, 1.2, 1.94)], 14, (6.4, ROOF, 0), cap=False); m.loft('metal', '#26282a', [(0, 3.5, -.4, 1.14, 1.84), (0, 4.1, -.45, 1.12, 1.8)], 14, (6.4, ROOF, 0)); a.solid((6.4, ROOF + 1.8, -24), (2.4, 3.8, 3.8))
            m.tube('metal', WHITE, (0, ROOF + 2.6, -9.2), (0, ROOF + 7, -9.2), .1); m.box('metal', WHITE, (3, .1, .1), (0, ROOF + 5.6, -9.2)); m.box('metal', ORANGE, (1.8, .2, .3), (0, ROOF + 4.4, -9.2))
            # lifeboats hang outside the railing
            for s in (-1, 1):
                for zb in (-31, -19.5) if s < 0 else (-31,):
                    m.loft('metal', ORANGE, [(0, 0, 0, .25, 1.9), (0, .5, 0, .85, 2.7), (0, 1.1, 0, 1.0, 2.9), (0, 1.5, 0, .85, 2.5), (0, 1.9, 0, .4, 1.4)], 14, (s * (HX + 1.15), F2 + .1, zb + 24)); a.box('metal', WHITE, (2.02, .14, 5.7), (s * (HX + 1.15), F2 + 1.15, zb))
                    for q in (-1.8, 1.8): m.tube('metal', WHITE, (s * (HX - .05), F2 + 1, zb + 24 + q), (s * (HX + .3), F2 + 2.9, zb + 24 + q), .08); m.tube('metal', WHITE, (s * (HX + .3), F2 + 2.9, zb + 24 + q), (s * (HX + 1.2), F2 + 2.9, zb + 24 + q), .08); m.tube('metal', '#3a4144', (s * (HX + 1.15), F2 + 2.9, zb + 24 + q), (s * (HX + 1.15), F2 + 1.7, zb + 24 + q), .025)
            # outside stair from the bow up to the promenade
            stairs(m, 5.4, -37.2 + 24, .1, F2, 6.2, 1.5, 90, 'planks', '#8b9699'); a.floor(11.7, HX, -38.1, z0, F2, 'planks', '#b08a5e', t=.25, under=WHITE); rail(a, (11.7, -38.05), (HX - .1, -38.05), F2); rail(a, (HX - .1, -38.05), (HX - .1, z0), F2); a.box('metal', WHITE, (.25, F2 - .2, .25), (14.6, F2 / 2, -37.8), solid=True)
    @mod
    def f_mid(m):  # z -12 .. 12, the same seen from both ends: car deck with the flag, a room on each side, lounge around the well above
        with ship():
            m.trim = ('metal', '#c9d2cf'); a = At(m); z0, z1 = -12, 12; hull(a, z0, z1); VOID = (-4, 4, -9, 9)
            a.floor(-6, 6, z0, z1, .1, 'concrete', DECK, t=.4)
            for s in (-1, 1):
                for q in (-1, 1): z = q * 5; wall(a, *sorted(((s * 4.2, z), (s * UX, z))), F2, [D(s * (6.5 if q * s > 0 else 9.5), 1.6, 2.4)], ('#cf9f86', '#cf9f86')) # small saloons around the well
                a.floor(*sorted((s * 6, s * HX)), z0, z1, .1, 'metal', '#7a8280', t=.4)
                wall(a, (s * 6, z0), (s * 6, z1), 0, [D(-8.4, 2, 2.4), (0, 4, 1.1, 2.4), D(8.4, 2, 2.4)], (WHITE, WHITE), YELLOW)
                for q in (-1, 1): wall(a, *sorted(((s * 6, q * 4.6), (s * HX, q * 4.6))), 0, [D(s * (8.4 if q * s < 0 else 12.6), 1.7, 2.4), W(s * (12.4 if q * s < 0 else 8.6), 1.8, 1.05, 2.1)], ('#cfd8cf', '#cfd8cf'), '#4f7a5e')
                for z in (-8.2, 0, 8.2): lamp(a, s * 10.5, z, G)
                # lounge and promenade
                a.floor(*sorted((s * UX, s * HX)), z0, z1, F2, 'planks', '#b08a5e', t=.25, under=WHITE); rail(a, (s * (HX - .1), z0), (s * (HX - .1), z1), F2)
                wall(a, (s * UX, z0), (s * UX, z1), F2, [W(-8, 2.6, .9, 2.3), D(0, 2, 2.4), W(8, 2.6, .9, 2.3)], (None, '#cf9f86') if s > 0 else ('#cf9f86', None), tex='metal', col=WHITE, wains=(-s,)); a.box('metal', ORANGE, (.06, .3, 24), (s * (UX + .1), F2 + 2.75, 0))
                stairs(m, s * 3.1, s * 2.8, .1, F2, 6.2, 1.5, 0 if s > 0 else 180, 'planks', '#8b9699')
                rail(a, (s * 4, -9), (s * 4, 9), F2); r0, r1 = sorted((s * 2.25, -s * 4)); rail(a, (r0, s * 9), (r1, s * 9), F2)
                a.box('metal', WHITE, (.35, G, .35), (s * 4.6, G / 2, 0), solid=True); a.box('metal', YELLOW, (.37, .9, .37), (s * 4.6, .6, 0))
                for z in (-9.6, 9.6): a.box('metal', WHITE, (.3, G2, .3), (s * 4.4, F2 + G2 / 2, z), solid=True)
            a.floor(-UX, UX, z0, z1, F2, 'canvas', '#7d4a3c', [VOID], t=.25, under=WHITE)
            for r, c in ((3.6, YELLOW), (3.3, DECK), (1.5, YELLOW), (1.25, '#4f625c')): m.cyl('concrete', c, r, .01, (0, .104 + (4 - r) * .004, 0), seg=28, bevel=0)
            # glass roof over the well
            a.floor(-UX - .4, UX + .4, z0, z1, ROOF, 'metal', '#dfe3df', [VOID], .2, solid=False, under=WHITE); m.solid((0, ROOF, 0), (2 * UX + .8, .35, 24))
            for i in range(7): a.box('metal', TRIM, (8, .22, .12), (0, ROOF, -9 + i * 3))
            for x in (-4, -2, 0, 2, 4): a.box('metal', TRIM, (.1, .18, 18), (x, ROOF + .05, 0))
            for x in (-7.6, 7.6):
                for z in (-7, 0, 7): lamp(a, x, z, ROOF - .2)
    @mod
    def f_bow(m):  # the open deck in front of the house: a team's start. z -51 .. -36
        a = At(m, 0, -43); P = [(HX, 7), (HX, 2), (12.6, -3.4), (8.6, -7.4), (-8.6, -7.4), (-12.6, -3.4), (-HX, 2), (-HX, 7)]
        poly(m, 'concrete', '#6b8a80', P, -.05, .1); poly(m, 'metal', NAVY, [(x * .985, z * .985 if z < 0 else z) for x, z in P], -6, -.05)
        for x0, z0, z1 in ((HX, 1, 7), (13.4, -3.2, 1), (10.6, -5.4, -3.2), (8.6, -7.4, -5.4)): m.solid((0, -.1, (z0 + z1) / 2), (2 * x0, .4, z1 - z0))
        for p, q in zip(P, P[1:]):
            if p[1] == q[1] == 7: continue
            m.wall('metal', WHITE, p, q, 1.25, .2, .1); L = math.hypot(q[0] - p[0], q[1] - p[1]); c = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2); ry = math.degrees(math.atan2(-(q[1] - p[1]), q[0] - p[0]))
            m.box('planks', '#a9784a', (L + .1, .08, .32), (c[0], 1.38, c[1]), (0, ry, 0)); m.box('metal', REDK, (L + .1, 1.9, .2), (c[0], -4.4, c[1]), (0, ry, 0)); m.box('metal', WHITE, (L + .1, .22, .22), (c[0], -3.35, c[1]), (0, ry, 0)); m.box('metal', '#1d3246', (L + .1, .3, .4), (c[0], 0, c[1]), (0, ry, 0))
        for s in (-1, 1): # winches and bollards
            m.box('metal', TRIM, (1.7, .5, 1.1), (s * 5.4, .35, -5.4), solid=True); m.cyl('metal', '#c9ccc8', .42, 1.1, (s * 5.4, .85, -5.4), (0, 0, 90), 12); [m.cyl('metal', '#26282a', .2, .55, (s * 9.6, .38, z), seg=9) for z in (-4.6, -3.8)]
        for i in range(8): m.box('concrete', YELLOW, (.16, .012, 1.2), (-2.6 if i % 2 else 2.6, .108, 6 - (i // 2) * 2.6))
        for x in (-1.6, 1.6): m.box('metal', YELLOW, (.3, 2.6, .3), (x * 4.4, 1.4, -7.1)); 
        m.box('metal', YELLOW, (14.3, .3, .3), (0, 2.8, -7.1)); m.box('metal', TRIM, (6, .9, .12), (0, 2.2, -7.1)); [m.box('metal', '#f2e2b4', (.42, .5, .06), (-2.1 + i * .7, 2.2, -7.02 + .0)) for i in range(7)]
    @mod
    def f_engine(m):  # big ship's diesel, taller than a man
        GR = '#5f8f6e'; m.box('metal', '#3c4644', (4.6, .35, 1.9), (0, .17, 0), solid=True); m.box('metal', GR, (4.2, 1.1, 1.35), (0, .85, 0), bevel=.05); m.box('metal', '#7aa886', (4.0, .5, 1.0), (0, 1.62, 0), bevel=.05); m.solid((0, 1.0, 0), (4.2, 1.9, 1.4))
        for i in range(6): m.cyl('metal', '#c9ccc8', .2, .35, (-1.65 + i * .66, 1.98, 0), seg=8); m.cyl('metal', '#26302c', .22, .06, (-1.65 + i * .66, .95, .7), (90, 0, 0), 8)
        m.tube('metal', '#b9bdb8', (-1.8, 1.75, -.55), (1.9, 1.75, -.55), .14, 8); m.tube('metal', '#b9bdb8', (1.9, 1.75, -.55), (1.9, 3.1, -.55), .14, 8); m.cyl('metal', TRIM, .62, .3, (2.3, .95, 0), (0, 0, 90), 14); m.tube('metal', ORANGE, (-1.9, .5, .72), (1.9, .5, .72), .04)
    @mod
    def f_bunk(m):  # two beds on top of each other
        for y, c in ((.45, '#a8492f'), (1.55, '#3f6f78')): m.box('metal', STEEL, (.95, .1, 2.1), (0, y - .1, 0), bevel=.01); m.box('canvas', '#efe9da', (.88, .16, 2.0), (0, y + .03, 0), bevel=.05); m.box('canvas', c, (.92, .07, 1.3), (0, y + .12, .3), bevel=.03); m.box('canvas', '#ffffff', (.6, .1, .35), (0, y + .15, -.78), bevel=.04)
        for x in (-.46, .46):
            for z in (-1.03, 1.03): m.box('metal', STEEL, (.07, 2.0, .07), (x, 1.0, z))
        m.solid((0, .35, 0), (.98, .7, 2.12)); m.solid((0, 1.56, 0), (.98, .3, 2.12))
    @mod
    def f_locker(m): # row of steel lockers
        m.box('metal', '#6f8f94', (2.1, 1.95, .5), (0, 1.0, 0), bevel=.02, solid=True); [m.box('metal', '#7fa0a4', (.46, 1.75, .03), (-.78 + i * .52, 1.02, .255), bevel=.01) for i in range(4)]; [m.box('metal', TRIM, (.26, .03, .02), (-.78 + i * .52, 1.6 + k * .07, .275), bevel=0) for i in range(4) for k in range(3)]
    @mod
    def f_mess(m): # table and two benches bolted to the deck
        m.box('planks', '#c49a66', (2.2, .07, .85), (0, .8, 0), bevel=.02); [m.box('metal', STEEL, (.12, .76, .5), (x, .42, 0)) for x in (-.7, .7)]; m.solid((0, .42, 0), (2.2, .84, .85))
        for z in (-.85, .85): m.box('canvas', '#a8492f', (2.1, .12, .42), (0, .48, z), bevel=.04); m.box('metal', STEEL, (1.8, .4, .08), (0, .22, z)); m.solid((0, .27, z), (2.1, .54, .42))
        m.cyl('metal', '#d8d2b0', .06, .2, (.3, .93, .1), seg=8); m.cyl('metal', '#efe9da', .13, .03, (-.4, .85, -.15), seg=10)
    @mod
    def f_counter(m): # cafe counter with a glass case and a menu board
        m.box('planks', TEAL, (4.6, 1.0, .7), (0, .5, 0), bevel=.02, solid=True); m.box('stone', '#efe4cc', (4.8, .07, .9), (0, 1.04, 0), bevel=.02); m.box('metal', '#c9d6d4', (1.5, .45, .5), (-1.2, 1.3, 0), bevel=.03); m.box('metal', '#6a4030', (.6, .55, .45), (1.3, 1.35, 0), bevel=.03); m.box('metal', STEEL, (.3, .3, .3), (.5, 1.22, 0), bevel=.02)
        m.box('planks', '#26302f', (4.2, .7, .08), (0, 2.5, -.2)); [m.box('metal', '#e8dcc0', (.9, .05, .02), (-1.5 + i * 1.0, 2.68 - k * .15, -.15), bevel=0) for i in range(4) for k in range(3)]; [m.tube('metal', STEEL, (x, 2.8, -.2), (x, 3.05, -.2), .02) for x in (-1.8, 1.8)]
