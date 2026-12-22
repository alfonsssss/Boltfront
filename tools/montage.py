# python3 tools/montage.py out.jpg cols width img... -> one picture of many
import sys
from PIL import Image
out, cols, w, files = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4:]
ims = [Image.open(f).convert('RGB') for f in files]; h = round(w * ims[0].height / ims[0].width)
m = Image.new('RGB', (cols * w, -(-len(ims) // cols) * h))
for i, im in enumerate(ims): m.paste(im.resize((w, h)), (i % cols * w, i // cols * h))
m.save(out, quality=88)
