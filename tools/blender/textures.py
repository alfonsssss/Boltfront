# Surface textures for the map kit, drawn with numpy (no downloaded images): 16 tileable 512x512 layers stacked in one strip.
#   python tools/blender/textures.py public/textures/surfaces.webp
# Layers are close to neutral so the vertex colour of each part can tint them. Index order = LAYERS (src/kit.ts uses the same list).
import numpy as np, sys, os
from PIL import Image, ImageDraw, ImageFilter
N = 512
LAYERS = ['plaster', 'stone', 'concrete', 'rooftile', 'planks', 'corrugated', 'metal', 'paving', 'grass', 'dirt', 'sand', 'rock', 'snow', 'ash', 'canvas', 'louver']
fx = np.fft.fftfreq(N)[:, None]; fy = np.fft.fftfreq(N)[None, :]
def noise(seed, scale=8.0, beta=1.0, sx=1.0, sy=1.0):
    """tileable filtered noise, 0..1; scale = smallest feature in px, sx/sy stretch"""
    r = np.random.default_rng(seed); f = np.sqrt((fx * sy) ** 2 + (fy * sx) ** 2); f[0, 0] = 1
    a = np.fft.fft2(r.standard_normal((N, N))) * f ** -beta * np.exp(-(f * scale) ** 2); a[0, 0] = 0
    v = np.real(np.fft.ifft2(a)); v = (v - v.mean()) / v.std(); return np.clip(v * 0.22 + 0.5, 0, 1)
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def rgb(h): return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255
def mix(a, b, t): return a + (b - a) * (t[..., None] if getattr(t, 'ndim', 0) == 2 else t)
def flat(h): return np.broadcast_to(rgb(h), (N, N, 3)).copy()
def shade(c, k): return c * k[..., None]
def emboss(h, k): # light from the top-left on a height map
    return 1 + k * ((h - np.roll(h, 1, 0)) + (h - np.roll(h, 1, 1)))
Y, X = np.mgrid[0:N, 0:N]
def bricks(rows, cols, seed, gap=3, jitter=0, soft=3.0):
    """returns per-pixel (height 0..1, brick random value)"""
    r = np.random.default_rng(seed); bh = N / rows; bw = N / cols
    row = (Y // bh).astype(int); off = (row % 2) * bw / 2 + r.integers(-jitter, jitter + 1, rows)[row] if jitter else (row % 2) * bw / 2
    xx = (X + off) % N; col = (xx // bw).astype(int)
    dx = np.minimum(xx % bw, bw - xx % bw); dy = np.minimum(Y % bh, bh - Y % bh); d = np.minimum(dx, dy)
    return ss(gap * 0.4, gap + soft, d), r.random((rows, cols))[row, col % cols]
def make():
    T = {}
    big, mid, fine = noise(1, 6, 1.6), noise(2, 3, 1.1), noise(3, 1.0, 0.25)
    # plaster: trowel marks, stains running down, chipped patches showing brick
    c = shade(flat('#efe9dc'), 0.88 + 0.16 * big + 0.09 * (fine - .5)); run = noise(5, 3, 1.4, .5, 7)
    c = mix(c, flat('#a89c86'), ss(.58, .85, run) * .35)
    h, v = bricks(16, 6, 6); chip = ss(.80, .815, noise(7, 5, 1.7)); br = shade(mix(flat('#a5674a'), flat('#c08a66'), v), .55 + .5 * h)
    edge = ss(.77, .80, noise(7, 5, 1.7)) * (1 - chip); c = mix(c, br, chip); c = mix(c, flat('#fff8ea'), edge * .4); T['plaster'] = shade(c, emboss(mid, 1.4))
    # coursed stone
    h, v = bricks(8, 4, 11, 5, 24, 6); c = shade(mix(flat('#b9ad98'), flat('#94897a'), v), .5 + .55 * h); c = shade(c, .86 + .28 * mid)
    T['stone'] = shade(c, emboss(h + mid * .6, .5))
    # concrete slabs with form lines
    c = shade(flat('#bdbab2'), .82 + .24 * big + .1 * (fine - .5)); ln = np.minimum(np.minimum(X % 256, 256 - X % 256), np.minimum(Y % 256, 256 - Y % 256))
    c = shade(c, 1 - .3 * (1 - ss(0, 3, ln))); c = mix(c, flat('#7d776b'), ss(.62, .9, run) * .4)
    for ax in (64, 192, 320, 448):
        for ay in (64, 192, 320, 448): c = shade(c, 1 - .35 * (1 - ss(4, 7, np.hypot(X - ax, Y - ay))))
    T['concrete'] = c
    # barrel roof tiles: rounded columns, overlapping rows
    cw, rh = 64, 85.334; u = (X % cw) / cw; v0 = (Y % rh) / rh; hh = np.sin(np.pi * u); rid = np.random.default_rng(9).random((6, 8))[(Y // rh).astype(int) % 6, X // cw]
    c = mix(flat('#b9583a'), flat('#d98a5c'), rid); c = shade(c, (.5 + .6 * hh ** .7) * (.62 + .42 * ss(0, .16, v0)) * (.88 + .24 * mid)); T['rooftile'] = mix(c, flat('#6f6a4c'), ss(.62, .8, big) * .35)
    # planks
    pid = X // 64; pv = np.random.default_rng(12).random(8)[pid]; gr = noise(13, .8, .9, .35, 9); gx = np.minimum(X % 64, 64 - X % 64)
    c = shade(mix(flat('#b88c5c'), flat('#94683f'), pv), (.7 + .55 * gr) * (.35 + .65 * ss(0, 4, gx)))
    for i in range(8):
        for y0 in (30, 286): c = shade(c, 1 - .6 * (1 - ss(2, 4, np.hypot(X - (i * 64 + 14), Y - ((y0 + i * 90) % N)))))
    T['planks'] = c
    # corrugated steel, rust runs
    w = np.sin(X / N * 2 * np.pi * 16); c = shade(flat('#c9ccca'), .74 + .26 * w + .1 * (big - .5)); c = shade(c, 1 - .25 * (1 - ss(0, 3, np.minimum(Y % 256, 256 - Y % 256))))
    T['corrugated'] = mix(c, flat('#8a4b2a'), ss(.6, .82, noise(15, 3, 1.4, .5, 6)) * .75)
    # painted metal with worn edges and panel seams
    ln = np.minimum(np.minimum(X % 256, 256 - X % 256), np.minimum(Y % 256, 256 - Y % 256)); c = shade(flat('#d8d8d4'), .9 + .12 * big); c = shade(c, 1 - .35 * (1 - ss(0, 3, ln)))
    c = mix(c, flat('#6d5a4c'), ss(.76, .79, noise(17, 2.2, 1.2)) * .75); T['metal'] = mix(c, flat('#7a6a5a'), ss(.6, .9, noise(18, 3, 1.4, .5, 8)) * .3)
    # paving stones
    h, v = bricks(8, 8, 21, 5, 0, 7); c = shade(mix(flat('#b3a893'), flat('#8f8676'), v), .5 + .55 * h); T['paving'] = shade(shade(c, .85 + .3 * mid), emboss(h, .35))
    # ground
    bl = noise(31, .9, .35, 1.0, .35); T['grass'] = shade(mix(mix(flat('#5f7a35'), flat('#8c9a48'), big), flat('#3f5526'), ss(.5, .75, bl) * .7), .72 + .56 * bl)
    peb = ss(.68, .72, noise(33, 2.2, .5)); T['dirt'] = shade(mix(mix(flat('#8a6b4a'), flat('#a98a62'), big), flat('#c2ab88'), peb * .7), .8 + .35 * mid + .12 * (fine - .5))
    rip = noise(35, 5, 1.0, 2.6, .6); T['sand'] = shade(flat('#dcc096'), .86 + .2 * rip + .1 * (fine - .5))
    # rock: broken into angular plates with dark cracks, grain and pale worn edges (nothing that runs like wood)
    def plates(seed, n):
        r = np.random.default_rng(seed); P = r.random((n, 2)) * N; w1, w2 = (noise(seed + 1, 12, 1.5) - .5) * 60, (noise(seed + 2, 12, 1.5) - .5) * 60; d1 = np.full((N, N), 1e9); d2 = d1.copy(); idx = np.zeros((N, N), int)
        for k, (a, b) in enumerate(P):
            dx = np.abs((X + w1 - a) % N); dy = np.abs((Y + w2 - b) % N); dx = np.minimum(dx, N - dx); dy = np.minimum(dy, N - dy) * 1.35; d = np.sqrt(dx * dx + dy * dy); nn = d < d1; d2 = np.where(nn, d1, np.minimum(d2, d)); idx = np.where(nn, k, idx); d1 = np.where(nn, d, d1)
        return d2 - d1, r.random(n)[idx]
    e1, v1 = plates(37, 13); e2, v2 = plates(53, 60); gr = noise(38, 1.2, .5)
    c = shade(mix(flat('#a09688'), flat('#857c71'), v1), .8 + .22 * v2 + .3 * (gr - .5) + .22 * (big - .5)); c = shade(c, .72 + .28 * ss(0, 7, e1)); c = shade(c, .9 + .1 * ss(0, 4, e2)); c = mix(c, flat('#c9beab'), ss(5, 9, e1) * (1 - ss(9, 20, e1)) * .22)
    T['rock'] = shade(c, emboss(v2 * .25 * ss(0, 5, e2) + gr * .5, 1.1))
    T['snow'] = shade(mix(flat('#f3f6fa'), flat('#ccd9ea'), ss(.4, .8, big)), .93 + .1 * mid + .05 * (fine - .5))
    T['ash'] = shade(mix(flat('#4a4543'), flat('#6b625c'), big), .72 + .5 * mid + .16 * (fine - .5))
    wv = (np.sin(X * np.pi / 2) * np.sin(Y * np.pi / 2)); T['canvas'] = shade(flat('#d6ccb4'), .84 + .2 * big + .06 * wv + .06 * (fine - .5))
    v0 = (Y % 32) / 32; c = shade(flat('#e2ded2'), .45 + .6 * ss(0, .45, v0)); gx = np.minimum(X % 256, 256 - X % 256); fr = 1 - ss(14, 17, gx); T['louver'] = shade(mix(c, flat('#e2ded2'), fr), .9 + .15 * mid)
    return T
if __name__ == '__main__':
    out = sys.argv[1]; T = make(); a = np.concatenate([np.clip(T[k], 0, 1) for k in LAYERS]); im = Image.fromarray((a * 255 + .5).astype(np.uint8))
    os.makedirs(os.path.dirname(out) or '.', exist_ok=True); im.save(out, quality=82, method=4); print(im.size, os.path.getsize(out))
    if len(sys.argv) > 2:
        g = Image.new('RGB', (1024, 1024))
        for i in range(16): g.paste(Image.fromarray((np.clip(T[LAYERS[i]], 0, 1) * 255).astype(np.uint8)).resize((256, 256)), (i % 4 * 256, i // 4 * 256))
        g.save(sys.argv[2])
