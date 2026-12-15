import sys, glob
from PIL import Image
d, out = sys.argv[1], sys.argv[2]; c = int(sys.argv[3]) if len(sys.argv) > 3 else 4
fs = sorted(glob.glob(d + '/f*.jpg')); im0 = Image.open(fs[0]); W, H = im0.size
r = (len(fs) + c - 1) // c; im = Image.new('RGB', (W * c, H * r))
for i, f in enumerate(fs): im.paste(Image.open(f), ((i % c) * W, (i // c) * H))
im.save(out, quality=85)
