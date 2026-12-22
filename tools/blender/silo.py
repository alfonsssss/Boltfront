# Silo 9: the mission map. One long building, entered from the yard at z -60 and ending at the rocket in the launch shaft at z 58.
# Every section is one module, written in the building's own coordinates (floor at y = 0.1) and moved to its own centre by At.
# Gatehouse -60..-44, offices and cells -44..-20, depot -20..8, laboratories 8..32, control rooms 32..42, launch shaft 42..72.
import math, contextlib
import hotel; from hotel import At, D, W
from ferry import lamp
CONC, PALE, DARK, STEEL, YELLOW, BLACK, RED, ORANGE = '#c4c2b8', '#dcdad0', '#3b4246', '#8b9396', '#d9a53a', '#26292a', '#a5402f', '#cc6a34'
SAGE, SLATE, CREAMY, TEAL, BLUE = '#7f9180', '#66767c', '#dfd6bf', '#3f7f86', '#4d6f8a'
X, H, HD, HS = 22, 3.3, 7.0, 15.0   # half width, normal ceiling, depot ceiling, shaft ceiling

@contextlib.contextmanager
def bunker():
    old = hotel.T, hotel.DARKW, hotel.BRASS, hotel.WAIN; hotel.T, hotel.DARKW, hotel.BRASS, hotel.WAIN = .22, DARK, STEEL, 'concrete'
    try: yield
    finally: hotel.T, hotel.DARKW, hotel.BRASS, hotel.WAIN = old
def wall(a, p, q, holes=(), paper=(PALE, PALE), low=SLATE, h=H, wains=(1, -1), y=0): a.wall(p, q, y, h, holes, wains, col=CONC, low=low, tex='concrete', paper=paper)
def hazard(a, x0, x1, z, d=.5, n=None):
    """yellow and black stripes on the floor in front of a way through"""
    n = n or max(2, round((x1 - x0) / .6)); w = (x1 - x0) / n
    for i in range(n): a.box('concrete', (YELLOW, BLACK)[i % 2], (w - .01, .012, d), (x0 + (i + .5) * w, .107, z))
def roof(a, x0, x1, z0, z1, y=H, beams=(), sky=()):
    a.floor(x0, x1, z0, z1, y + .3, 'concrete', CONC, sky, .3, under='#e4e1d6')
    for z in beams: a.box('concrete', CONC, (x1 - x0, .22, .4), ((x0 + x1) / 2, y - .1, z))
def shell(a, z0, z1, h, holes=(), paper=PALE, low=SLATE):
    """the two long outer walls"""
    wall(a, (-X, z0), (-X, z1), holes, (paper, None), low, h, (1,)); wall(a, (X, z0), (X, z1), holes, (None, paper), low, h, (-1,))
def pipes(m, a, x, y, z0, z1, cols=(ORANGE, STEEL, TEAL)):
    for i, c in enumerate(cols): m.tube('metal', c, (x + i * .24 - a.cx, y, z0 - a.cz), (x + i * .24 - a.cx, y, z1 - a.cz), .08, 6)
def bars(m, a, x, z0, z1, door):
    """cell front of steel bars with an open doorway (middle, width)"""
    d0, d1 = door[0] - door[1] / 2, door[0] + door[1] / 2
    for u0, u1 in ((z0, d0), (d1, z1)):
        n = round((u1 - u0) / .24)
        for i in range(n + 1): z = u0 + (u1 - u0) * i / n; a.box('metal', STEEL, (.045, H - .1, .045), (x, H / 2, z), bevel=0)
        for y in (.18, 1.15, 2.5): a.box('metal', DARK, (.08, .07, u1 - u0), (x, y, (u0 + u1) / 2), bevel=0)
        a.solid((x, H / 2, (u0 + u1) / 2), (.1, H, u1 - u0))
    a.box('metal', DARK, (.1, .14, d1 - d0), (x, 2.45, door[0]), bevel=0)
    for i in range(round((d1 - d0) / .24)): a.box('metal', STEEL, (.045, .7, .045), (x, 2.85, d0 + (i + .5) * .24), bevel=0)

def register(mod, stairs):
    @mod
    def s_gate(m):  # front of the building with the roller gate, lobby, changing room, guard room
        with bunker():
            m.trim = ('metal', '#7d8a8d'); a = At(m, 0, -52); z0, z1 = -60, -44
            shell(a, z0, z1, H, (), CREAMY, ORANGE)
            wall(a, (-X, z0), (X, z0), [D(-14.5, 1.7, 2.4), D(0, 4.4, 2.9), W(-5, 1.6, 1.1, 2.1), W(5, 1.6, 1.1, 2.1), W(12.5, 2, 1.1, 2.1), W(18, 2, 1.1, 2.1), W(-19, 1.6, 1.1, 2.1)], (CREAMY, None), ORANGE, wains=(1,))
            wall(a, (-X, z1), (X, z1), [D(-14.5, 1.8, 2.4), D(1.5, 2.6, 2.6)], (PALE, CREAMY), ORANGE)
            wall(a, (-8, z0), (-8, z1), [D(-50.5, 1.8, 2.4), W(-55.5, 2.4, 1.1, 2.2)], (CREAMY, CREAMY), ORANGE); wall(a, (8, z0), (8, z1), [D(-47.5, 1.8, 2.4), W(-54.5, 2.6, 1.1, 2.2)], (CREAMY, CREAMY), ORANGE)
            wall(a, (-X, -52), (-8, -52), [D(-18.5, 1.7, 2.4), W(-12.5, 1.6, 1.1, 2.2)], (CREAMY, CREAMY), SLATE); wall(a, (8, -52), (X, -52), [D(14.5, 1.8, 2.4)], (CREAMY, CREAMY), SLATE)
            a.floor(-X, X, z0, z1, .1, 'concrete', '#a7a69c', t=.4); hazard(a, -2.2, 2.2, -59.3); hazard(a, .2, 2.8, -44.8)
            for x in (-1.6, 1.6): a.box('concrete', YELLOW, (.12, .012, 13), (x, .106, -52))
            roof(a, -X, X, z0, z1, H, (-56, -48)); pipes(m, a, -7.6, 2.95, z0, z1)
            for x, z in ((0, -56.5), (0, -50), (-15, -56), (-15, -48), (15, -56), (15, -48)): lamp(a, x, z, H)
            # the front: thick frame round the gate, raised roller door, parapet, lights and a big 9
            for s in (-1, 1): a.box('concrete', PALE, (.9, 5.2, 1.1), (s * 2.8, 2.6, -60.2), bevel=.05, solid=True); a.box('metal', '#fff3d2', (.5, .2, .3), (s * 2.8, 3.6, -60.85))
            a.box('concrete', PALE, (6.5, 1.9, 1.1), (0, 4.2, -60.2), bevel=.05, solid=True); a.box('metal', DARK, (4.4, .5, .3), (0, 2.95, -60.3)); a.box('concrete', CONC, (45, 1.7, .5), (0, 4.3, -60), bevel=.04, solid=True); a.box('metal', ORANGE, (44.6, .35, .1), (0, 4.6, -60.3))
            for x, y, w, h in ((0, 4.95, .9, .2), (0, 4.3, .9, .2), (0, 3.62, .9, .2), (.36, 4.62, .2, .8), (-.36, 4.3, .2, 1.5)): a.box('metal', RED, (w, h, .12), (x, y, -60.8), bevel=.01)
            for x in range(-20, 21, 5):
                if abs(x) > 4: a.box('concrete', PALE, (.6, 3.6, .5), (x, 1.8, -60.2), bevel=.04)
    @mod
    def s_cells(m):  # cell block (west), offices (east)
        with bunker():
            m.trim = ('metal', '#7d8a8d'); a = At(m, 0, -32); z0, z1 = -44, -20
            shell(a, z0, z1, H, (), PALE, SAGE)
            wall(a, (-X, z1), (X, z1), [D(-14.5, 1.8, 2.4), D(7.5, 2.6, 2.6), D(17.5, 1.8, 2.4)], (PALE, PALE), YELLOW, HD)
            for z in (-38, -32, -26): wall(a, (-X, z), (-16.6, z), [], (CREAMY, CREAMY), SAGE); wall(a, (-12.4, z), (-8, z), [], (CREAMY, CREAMY), SAGE)
            for z in (-44, -38, -32, -26): bars(m, a, -16.6, z + .1, z + 5.9, (z + 3.5, 1.8)); bars(m, a, -12.4, z + .1, z + 5.9, (z + 2.5, 1.8))
            wall(a, (-8, z0), (-8, z1), [(-28.5, 1.9, 0, 2.2), W(-41, 1.2, 1.3, 2.1)], (PALE, CREAMY), SAGE)  # a hole blown through the third cell
            for dy, dz, s in ((.2, -.7, .5), (.18, .6, .4), (.15, 0, .35)): a.box('concrete', CONC, (s * 1.5, s * .7, s), (-7.5, .1 + dy * .6, -28.5 + dz), (0, dz * 60, 8))
            wall(a, (4, z0), (4, z1), [D(-40.5, 1.8, 2.4), W(-36, 2.6, 1.1, 2.2), D(-26.5, 1.8, 2.4), W(-23, 1.8, 1.1, 2.2)], (PALE, PALE), BLUE)
            wall(a, (-8, -32), (X, -32), [D(-2.5, 1.9, 2.4), W(1.5, 1.8, 1.1, 2.2), D(16.5, 1.8, 2.4), W(9, 2.6, 1.1, 2.2)], (PALE, PALE), BLUE)
            a.floor(-X, -8, z0, z1, .1, 'concrete', '#93998f', t=.4); a.floor(-8, X, z0, z1, .1, 'canvas', '#6e7f86', t=.4); hazard(a, 6.2, 8.8, -20.8); hazard(a, -15.4, -13.6, -20.8)
            a.box('concrete', YELLOW, (.1, .012, 23), (-16, .106, -32)); a.box('concrete', YELLOW, (.1, .012, 23), (-13, .106, -32))
            roof(a, -X, X, z0, z1, H, (-38, -26)); pipes(m, a, -14.8, 3.0, z0, z1); pipes(m, a, 3.2, 2.95, z0, z1, (STEEL, TEAL))
            for x, z in ((-14.5, -41), (-14.5, -35), (-14.5, -29), (-14.5, -23), (-19.5, -35), (-19.5, -23), (-10, -41), (-2, -38), (-2, -26), (9, -38), (17, -38), (9, -26), (17, -26)): lamp(a, x, z, H)
    @mod
    def s_depot(m):  # tall store with a gallery at the back, side rooms (east)
        with bunker():
            m.trim = ('metal', '#7d8a8d'); a = At(m, 0, -6); z0, z1 = -20, 8; G = 3.5
            wall(a, (-X, z0), (-X, z1), [], (PALE, None), YELLOW, HD, (1,)); wall(a, (X, z0), (X, z1), [], (None, PALE), YELLOW, H, (-1,))
            wall(a, (12, z0), (12, z1), [D(-12.5, 1.9, 2.5), W(-6, 2.6, 1.1, 2.2), D(1.5, 1.9, 2.5)], (PALE, PALE), YELLOW, HD)
            wall(a, (12, -6), (X, -6), [D(18.5, 1.8, 2.4), W(15, 1.8, 1.1, 2.2)], (PALE, PALE), YELLOW)
            a.floor(-X, 12, z0, z1, .1, 'concrete', '#9da39f', t=.4); a.floor(12, X, z0, z1, .1, 'metal', '#7a8280', t=.4)
            for x in (-14, -2): a.box('concrete', YELLOW, (.14, .012, 26), (x, .106, -6))
            # gallery along the far wall with a stair at each end
            WEST, EAST = (-20.6, -19, 2, 4.2), (9, 10.6, 2, 4.2)
            a.floor(-X, 12, 4.2, 8, G, 'metal', '#8f979a', t=.2, under=STEEL)
            stairs(m, -19.8, -1.9 + 6, .1, G, 6.2, 1.5, 0, 'metal', STEEL); stairs(m, 9.6, -1.9 + 6, .1, G, 6.2, 1.5, 0, 'metal', STEEL)
            for p, q in (((-X, 4.2), (-20.7, 4.2)), ((-18.9, 4.2), (8.7, 4.2)), ((10.5, 4.2), (12, 4.2))): a.rail(p, q, G)
            for x in (-16, -10, -4, 2, 8): a.box('metal', YELLOW, (.24, G, .24), (x, G / 2, 4.4), solid=True)
            roof(a, -X, 12, z0, z1, HD, (-16, -10, -4, 2), [(-15, -9, -14, -4), (-3, 3, -14, -4)]); roof(a, 12, X, z0, z1, H, (-13, 1))
            for hx0, hx1 in ((-15, -9), (-3, 3)):
                for i in range(5): a.box('metal', DARK, (.1, .16, 10), (hx0 + i * 1.5, HD + .25, -9)); a.box('metal', DARK, (6, .12, .1), ((hx0 + hx1) / 2, HD + .25, -14 + i * 2.5))
            # travelling crane
            for x in (-21.6, 11.6): a.box('metal', YELLOW, (.3, .4, 27), (x, 5.8, -6))
            a.box('metal', YELLOW, (33.4, .6, .7), (-5, 6.1, -2)); a.box('metal', DARK, (1.4, .7, 1.2), (-7, 5.7, -2)); m.tube('metal', BLACK, (-7, 5.4, 4), (-7, 4.4, 4), .05); a.box('metal', ORANGE, (.5, .5, .3), (-7, 4.2, -2))
            pipes(m, a, 12.4, 2.95, z0, z1)
            for x, z in ((-18, -16), (-6, -16), (6, -16), (6, -4), (-18, -4), (-6, 0)): lamp(a, x, z, HD)
            for x, z in ((-16, 6), (-5, 6), (6, 6), (17, -16), (17, -10), (17, -2), (17, 5)): lamp(a, x, z, H + (.02 if x > 12 else 0))
    @mod
    def s_labs(m):  # servers (west), glass laboratories (middle), clean rooms (east); then the control rooms
        with bunker():
            m.trim = ('metal', '#c9d2cf'); a = At(m, 0, 25); z0, z1, z2 = 8, 32, 42
            shell(a, z0, z2, H, (), '#e6ece8', TEAL)
            wall(a, (-X, z0), (X, z0), [D(-10.5, 2.4, 2.5), D(17.5, 1.9, 2.4)], ('#e6ece8', PALE), TEAL, HD)
            wall(a, (-6, z0), (-6, z1), [D(14.5, 1.9, 2.4), W(10.5, 2.2, 1, 2.3), W(18, 2, 1, 2.3), D(27.5, 1.9, 2.4), W(23.4, 2.6, 1, 2.3)], ('#e6ece8', '#cfdadb'), TEAL)
            wall(a, (8, z0), (8, z1), [D(11.5, 1.9, 2.4), W(16, 3, 1, 2.3), D(24.5, 1.9, 2.4), W(29, 2.4, 1, 2.3)], ('#e6ece8', '#e6ece8'), TEAL)
            wall(a, (-X, 20), (X, 20), [D(-16.5, 1.9, 2.4), W(-10, 2.6, 1, 2.3), D(1.5, 1.9, 2.4), W(-3, 2.6, 1, 2.3), W(5.4, 2.6, 1, 2.3), D(18.5, 1.8, 2.4), W(13, 2.6, 1, 2.3)], ('#e6ece8', '#e6ece8'), TEAL)
            wall(a, (-X, z1), (X, z1), [D(-18.5, 1.8, 2.4), D(1.5, 3, 2.6)], (PALE, '#e6ece8'), RED)
            wall(a, (-10, z1), (-10, z2), [D(36.5, 1.8, 2.4)], (PALE, PALE), RED); wall(a, (10, z1), (10, z2), [D(38.5, 1.8, 2.4), W(34.6, 1.8, 1.1, 2.2)], (PALE, PALE), RED)
            a.floor(-X, -6, z0, z1, .1, 'metal', '#69767a', t=.4); a.floor(-6, X, z0, z1, .08, 'concrete', '#dfe4dc', t=.38); a.check(-6, 8, z0, z1, .1, '#e6e9e2', '#b4c4c2', 2); a.floor(8, X, z0, z1, .09, 'concrete', '#d5dcd4', t=.38); a.floor(-X, X, z1, z2, .1, 'concrete', '#8d938f', t=.4)
            hazard(a, 0, 3, 31.2); hazard(a, -19.4, -17.6, 31.2); hazard(a, -16.6, -14.4, 41.2); hazard(a, 14.4, 16.6, 41.2)
            roof(a, -X, X, z0, z2, H, (14, 26, 37)); pipes(m, a, -21.6, 2.95, z0, z2, (TEAL, STEEL, STEEL)); pipes(m, a, 7.1, 3.0, z0, z1, (STEEL, ORANGE))
            for x, z in ((-14, 11), (-14, 17), (-14, 23), (-14, 29), (1, 11), (1, 17), (1, 23), (1, 29), (15, 11), (15, 17), (15, 23), (15, 29), (-16, 37), (-4, 37), (4, 37), (16, 37)): lamp(a, x, z, H)
    @mod
    def s_shaft(m):  # the launch shaft: a hall as high as a house round the rocket
        with bunker():
            m.trim = ('metal', '#7d8a8d'); a = At(m, 0, 57); z0, z1, S = 42, 72, 18; G = 3.5
            wall(a, (-X, z0), (X, z0), [D(-15.5, 2, 2.5), (0, 11, 1.1, 2.7), D(15.5, 2, 2.5)], (PALE, PALE), RED, HS)
            wall(a, (-S, z0), (-S, z1), [], (PALE, None), RED, HS, (1,)); wall(a, (S, z0), (S, z1), [], (None, PALE), RED, HS, (-1,)); wall(a, (-S, z1), (S, z1), [], (None, PALE), RED, HS, (-1,))
            a.floor(-S, S, z0, z1, .1, 'concrete', '#878c88', t=.4)
            for r, c in ((9.2, YELLOW), (8.9, '#878c88')): m.cyl('concrete', c, r, .012, (0, .1 + (10 - r) * .006, 0), seg=40, bevel=0)
            for s in (-1, 1):
                for z in (46, 52, 58, 64, 70): a.box('concrete', CONC, (.7, HS, .9), (s * (S - .3), HS / 2, z), bevel=.05, solid=True)
                for y in (5.5, 9.5, 13): a.box('metal', ORANGE, (.3, .4, 29), (s * (S - .75), y, 57))
                a.box('metal', STEEL, (.5, .9, 28), (s * (S - .5), 7.4, 57))
            for x in (-12, -6, 0, 6, 12): a.box('concrete', CONC, (.9, HS, .7), (x, HS / 2, z1 - .3), bevel=.05, solid=True)
            # gallery on three sides
            a.floor(-S, S, 68, z1, G, 'metal', '#8f979a', t=.2, under=STEEL)
            for s in (-1, 1): a.floor(*sorted((s * 14.4, s * S)), 53, 68, G, 'metal', '#8f979a', t=.2, under=STEEL); a.rail((s * 14.4, 53), (s * 14.4, 68), G); stairs(m, s * 16, 47 - 57 + .1, .1, G, 6.0, 1.7, 0, 'metal', STEEL); a.box('metal', YELLOW, (.24, G, .24), (s * 14.5, G / 2, 60), solid=True)
            a.rail((-14.4, 68), (14.4, 68), G)
            for x in (-8, 8): a.box('metal', YELLOW, (.24, G, .24), (x, G / 2, 68.2), solid=True)
            # roof: a square hatch stands open over the rocket
            HOLE = (-6, 6, 51, 63); a.floor(-S, S, z0, z1, HS + .3, 'concrete', CONC, [HOLE], .4, under='#cfccc2')
            for s in (-1, 1): a.box('metal', YELLOW, (.4, .8, 12.8), (s * 6.2, HS + .2, 57)); a.box('metal', YELLOW, (12.8, .8, .4), (0, HS + .2, 57 + s * 6.2)); a.box('metal', STEEL, (6.4, .5, 12.4), (s * 9.6, HS + 1.6, 57), (0, 0, s * 24))
            # the rocket on its ring, a service tower beside it
            m.loft('concrete', CONC, [(0, 0, 0, 4.3, 4.3), (0, .8, 0, 4.0, 4.0)], 24); m.loft('metal', BLACK, [(0, .8, 0, 2.6, 2.6), (0, 1.0, 0, 2.2, 2.2)], 20); m.solid((0, .4, 0), (6.4, .8, 8.2)); m.solid((0, .4, 0), (8.2, .8, 6.4))
            m.loft('metal', BLACK, [(0, 1.0, 0, 1.1, 1.1), (0, 2.2, 0, .7, .7)], 16); m.loft('metal', '#e9e6dc', [(0, 2.2, 0, 1.75, 1.75), (0, 10.4, 0, 1.75, 1.75), (0, 12, 0, 1.45, 1.45), (0, 13.4, 0, .8, .8), (0, 14.3, 0, .12, .12)], 22); m.solid((0, 7, 0), (3.1, 12.4, 3.1))
            for y0, y1, c in ((3.6, 4.2, RED), (7.4, 7.7, DARK), (9.6, 10.4, RED)): m.loft('metal', c, [(0, y0, 0, 1.78, 1.78), (0, y1, 0, 1.78, 1.78)], 22, cap=False)
            for i in range(4):
                an = math.radians(45 + i * 90); m.prism('metal', RED, [(1.6, 2.0), (3.1, 1.3), (3.1, 2.4), (1.6, 5)], .14, (0, 0, 0), (0, 45 + i * 90, 0))
                m.box('metal', STEEL, (.3, 1.4, .3), (math.sin(an) * 2.2, 1.6, math.cos(an) * 2.2))
            for x in (-1, 1):
                for z in (4.6, 6.2): m.box('metal', ORANGE, (.2, 13, .2), (x, 6.6, z), solid=True)
            for y in range(1, 13, 2): m.box('metal', ORANGE, (2.2, .14, .14), (0, y + .4, 4.6)); m.box('metal', ORANGE, (.14, .14, 1.6), (-1, y + .4, 5.4)); m.box('metal', ORANGE, (.14, .14, 1.6), (1, y + .4, 5.4))
            for y in (5.4, 9): m.box('metal', STEEL, (1.4, .16, 3.2), (0, y, 3.2))
            m.tube('metal', BLACK, (.5, 8, 4.6), (.5, 6.4, 1.7), .1); m.tube('metal', BLACK, (-.5, 5, 4.6), (-.5, 3.4, 1.7), .1)
            for x, z in ((-11, 46), (11, 46), (-16, 60), (16, 60), (0, 46.5)): lamp(a, x, z, 6.4 if abs(x) < 14 else 3.3)
            for x in (-10, 0, 10): lamp(a, x, 70, 3.3); lamp(a, x, 66.6, 6.5)
    @mod
    def s_console(m): # the launch computer: a wide desk with three screens and a red lever
        m.box('metal', SLATE, (3.4, .95, .9), (0, .48, 0), bevel=.05, solid=True); m.box('metal', DARK, (3.2, .1, .7), (0, .98, -.05), (-14, 0, 0)); m.box('metal', SLATE, (3.4, 1.5, .3), (0, 1.75, .35), bevel=.05, solid=True)
        for x, c in ((-1.08, '#7fd0c4'), (0, '#ff9a5c'), (1.08, '#7fd0c4')): m.box('metal', BLACK, (1.0, .8, .06), (x, 1.85, .18), bevel=.01); m.box('metal', c, (.86, .66, .03), (x, 1.85, .145), bevel=0); [m.box('metal', DARK, (.6 - k * .12, .05, .01), (x - .06, 2.02 - k * .15, .125), bevel=0) for k in range(3)]
        for i in range(9): m.box('metal', (YELLOW, RED, '#dfe4dc')[i % 3], (.12, .05, .12), (-1.35 + i * .2, 1.06, -.1), (-14, 0, 0), bevel=.01)
        m.box('metal', YELLOW, (.5, .06, .4), (1.2, 1.05, -.1), (-14, 0, 0)); m.tube('metal', BLACK, (1.2, 1.05, -.1), (1.2, 1.4, -.25), .03); m.cyl('metal', RED, .08, .16, (1.2, 1.42, -.26), seg=8)
    @mod
    def s_desk(m): # desk with a screen and a chair pushed back
        m.box('planks', '#a9825c', (1.8, .07, .85), (0, .76, 0), bevel=.02); [m.box('metal', STEEL, (.06, .74, .75), (x, .38, 0)) for x in (-.85, .85)]; m.box('metal', SLATE, (.5, .6, .7), (.55, .42, 0), bevel=.02); m.solid((0, .4, 0), (1.8, .8, .85))
        m.box('metal', BLACK, (.65, .45, .05), (-.2, 1.1, .15), bevel=.01); m.box('metal', '#8fc4bf', (.57, .37, .02), (-.2, 1.1, .115), bevel=0); m.box('metal', BLACK, (.12, .2, .12), (-.2, .86, .18)); m.box('metal', DARK, (.5, .03, .18), (-.2, .81, -.18)); m.box('canvas', PALE, (.3, .03, .22), (.5, .81, -.05), (0, 20, 0))
        m.box('canvas', DARK, (.5, .1, .5), (-.25, .5, -.85), (0, 25, 0), bevel=.03); m.box('canvas', DARK, (.48, .55, .08), (-.36, .85, -1.08), (0, 25, 0), bevel=.03); m.cyl('metal', STEEL, .04, .45, (-.25, .25, -.85), seg=6)
    @mod
    def s_rack(m): # row of three server cabinets
        m.solid((0, 1.05, 0), (2.4, 2.1, .9))
        for i in range(3):
            x = -.8 + i * .8; m.box('metal', DARK, (.78, 2.1, .9), (x, 1.05, 0), bevel=.02)
            for s in (-1, 1):
                m.box('louver', '#56636a', (.64, 1.9, .02), (x, 1.05, s * .455), bevel=0)
                for k in range(5): m.box('metal', ('#7fe0b0', '#ffb45c', '#7fd0e4')[(i + k) % 3], (.3, .035, .02), (x - .1, .4 + k * .34, s * .47), bevel=0)
    @mod
    def s_shelf(m): # high store rack, loaded: hides a man, gaps to shoot through
        m.solid((0, .55, 0), (4, 1.1, 1.0)); m.solid((-.9, 1.95, 0), (2.0, .9, .95)); m.solid((0, 2.55, 0), (4, .1, 1.0)); m.solid((.8, 3.05, 0), (2.1, .9, .95))
        for x in (-1.96, 1.96):
            for z in (-.46, .46): m.box('metal', BLUE, (.09, 3.5, .09), (x, 1.75, z), bevel=0)
        for y in (.15, 1.35, 2.55): m.box('metal', ORANGE, (4, .12, .06), (0, y, .46), bevel=0); m.box('metal', ORANGE, (4, .12, .06), (0, y, -.46), bevel=0); m.box('planks', '#a9825c', (3.9, .05, .95), (0, y + .06, 0), bevel=0)
        for x, y, w, h, c in ((-1.2, .2, 1.3, .85, '#8a6a47'), (.2, .2, 1.2, .8, '#6f7f6a'), (1.4, .2, .95, .9, '#8a6a47'), (-1.35, 1.4, .95, .95, '#6f7f6a'), (-.4, 1.4, .8, .8, '#9c7b50'), (.4, 2.6, 1.1, .9, '#8a6a47'), (1.4, 2.6, .8, .7, '#6f7f6a')): m.box('planks', c, (w, h, .82), (x, y + h / 2 + .02, 0), bevel=.03)
    @mod
    def s_bench(m): # laboratory bench: white top, glassware, microscope, cupboard above
        m.box('metal', '#e4e9e5', (3.0, .9, .85), (0, .45, 0), bevel=.03, solid=True); m.box('stone', '#46565a', (3.1, .06, .92), (0, .93, 0), bevel=.01); [m.box('metal', STEEL, (.02, .7, .02), (-1 + i * 1.0, .45, .435), bevel=0) for i in range(3)]
        for x, r, h, c in ((-1.2, .09, .3, '#7fd0c4'), (-.95, .06, .4, '#e8b45c'), (-.75, .08, .22, '#c4574a'), (.4, .1, .26, '#7fd0c4'), (.62, .06, .36, '#9fb7d8')): m.cyl('metal', c, r, h, (x, .96 + h / 2, .1), seg=8, rad2=r * .6)
        m.box('metal', DARK, (.25, .06, .3), (1.1, .99, 0)); m.box('metal', PALE, (.08, .35, .08), (1.1, 1.16, .1)); m.tube('metal', PALE, (1.1, 1.38, .08), (1.1, 1.15, -.08), .045); m.box('metal', PALE, (.7, .4, .5), (-.2, 1.16, .05), bevel=.03); m.box('metal', '#2c5a58', (.4, .25, .02), (-.26, 1.18, -.21), bevel=0)
    @mod
    def s_tank(m): # upright glass-fronted reactor, taller than a man
        m.cyl('metal', SLATE, .85, .5, (0, .25, 0), seg=14); m.cyl('metal', '#7fc4b8', .68, 1.5, (0, 1.2, 0), seg=14); m.cyl('metal', SLATE, .85, .4, (0, 2.1, 0), seg=14); [m.box('metal', STEEL, (.1, 1.6, .1), (math.cos(i * 1.571 + .78) * .74, 1.2, math.sin(i * 1.571 + .78) * .74), (0, -i * 90 - 45, 0)) for i in range(4)]
        m.tube('metal', STEEL, (.3, 2.3, 0), (.3, 3.2, 0), .1); m.tube('metal', ORANGE, (-.3, 2.3, .1), (-.3, 3.2, .1), .07); m.solid((0, 1.15, 0), (1.35, 2.3, 1.35))
    @mod
    def s_part(m): # partition of painted steel sheet, higher than a man: hides him, does not stop a bullet
        m.box('metal', '#b9c2bf', (3.2, 1.95, .07), (0, 1.1, 0), bevel=.01, solid=True); m.box('metal', SLATE, (3.24, .5, .09), (0, .4, 0), bevel=0); m.box('metal', DARK, (3.3, .07, .12), (0, 2.09, 0), bevel=0)
        for x in (-1.6, 1.6): m.box('metal', DARK, (.08, 2.1, .12), (x, 1.05, 0), bevel=0); m.box('metal', DARK, (.12, .05, .6), (x, .025, 0), bevel=0)
