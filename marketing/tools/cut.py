# python3 marketing/tools/cut.py <framesRoot> <cover.png> <out.mp4> <W> <H>
# Builds the 30 fps preview: cover frame first, the scripted shots (colour graded like the covers), cover again at the end. No sound.
import sys, os, shutil, subprocess, tempfile
from PIL import Image, ImageEnhance
root, cover, out, W, H = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5])
CUTS = [('fpv', 25, 75), ('tank', 0, 72), ('air', 25, 70), ('swarm', 6, 64), ('heli', 0, 70), ('squad', 12, 75)]
tmp = tempfile.mkdtemp(); n = 0
def put(im):
    global n; im.convert('RGB').save(f'{tmp}/{n:05d}.jpg', quality=95); n += 1
cov = Image.open(cover).convert('RGB').resize((W, H), Image.LANCZOS)
for _ in range(12): put(cov)
for name, a, c in CUTS:
    for i in range(a, a + c):
        im = Image.open(f'{root}/{name}/f{i:04d}.jpg').convert('RGB')
        if im.size != (W, H): im = im.resize((W, H), Image.LANCZOS)
        im = ImageEnhance.Color(im).enhance(1.28); im = ImageEnhance.Contrast(im).enhance(1.1)
        put(im)
for k in range(36):  # slow push-in on the cover to end
    s = 1 + 0.04 * k / 35; w, h = int(W * s), int(H * s); z = cov.resize((w, h), Image.LANCZOS)
    put(z.crop(((w - W) // 2, (h - H) // 2, (w - W) // 2 + W, (h - H) // 2 + H)))
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', '30', '-i', f'{tmp}/%05d.jpg', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', out], check=True)
shutil.rmtree(tmp); print(out, n, 'frames', round(n / 30, 2), 's', round(os.path.getsize(out) / 1e6, 1), 'MB')
