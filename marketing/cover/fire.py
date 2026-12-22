# Fireballs for the cover: noise volumes marched straight through (orthographic, so no ray lookups). python3 marketing/cover/fire.py <out.png> <seed> [hot]
import sys, numpy as np
from PIL import Image
out, seed = sys.argv[1], int(sys.argv[2]); hot = float(sys.argv[3]) if len(sys.argv) > 3 else 0
rng = np.random.default_rng(seed); N, D = 512, 160
def up(n, m):  # n samples -> m, smooth interpolation as a matrix
    M = np.zeros((m, n), np.float32); u = np.linspace(0, n - 1.001, m); i = u.astype(int); f = u - i; f = f * f * (3 - 2 * f); M[np.arange(m), i] = 1 - f; M[np.arange(m), i + 1] = f; return M
def fbm(base, octs, gain=.55, billow=False):
    a = np.zeros((D, N, N), np.float32); w = 1; tot = 0
    for o in range(octs):
        f = int(base * 2 ** o); g = rng.standard_normal((max(3, f * D // N + 2), f + 2, f + 2)).astype(np.float32)
        z = np.tensordot(up(g.shape[0], D), g, 1); z = up(g.shape[1], N) @ z; z = z @ up(g.shape[2], N).T
        a += w * (np.abs(z) if billow else z); tot += w; w *= gain
    return a / tot
y, x = np.mgrid[-1:1:N * 1j, -1:1:N * 1j].astype(np.float32); zz = np.linspace(-1, 1, D, dtype=np.float32)[:, None, None] * (D / N) * 2.2
r = np.sqrt(x * x + y * y + zz * zz)
puff = fbm(5, 6, .52, True)          # billows: round lumps with sharp creases
body = .74 - r + (.62 - puff) * .62 * 1.0
dens = np.clip(body * 9, 0, 1)
hn = fbm(4, 5, .6)
heat = np.clip(body * 1.9 + hn * 1.15 + hot - .22 - np.clip(y * -.35, -.3, .3), 0, 1) * (dens > 0)
k = dens * 11.0 / D * 2.6
light = np.exp(-np.cumsum(dens, 1) * .035)      # daylight from above through the smoke
T = np.exp(-np.cumsum(k, 0)); T0 = np.concatenate([np.ones((1, N, N), np.float32), T[:-1]]); a = T0 - T
stops = np.array([0, .2, .42, .62, .82, 1]); C = [np.interp(heat, stops, c).astype(np.float32) for c in ([0, .5, 1.5, 2.6, 3.6, 4.6], [0, .03, .2, .62, 1.5, 2.9], [0, .003, .01, .035, .2, .9])]
amb = np.array([.055, .05, .06]); sun = np.array([.36, .27, .22])
rgb = np.stack([(a * (C[i] * 1.15 + amb[i] + sun[i] * light)).sum(0) for i in range(3)], -1); al = 1 - T[-1]
rgb = rgb / np.maximum(al, 1e-3)[..., None]; rgb = 1 - np.exp(-rgb * 1.15); rgb = rgb ** (1 / 2.2)
Image.fromarray((np.dstack([np.clip(rgb, 0, 1), np.clip(al, 0, 1)]) * 255).astype(np.uint8)).save(out)
