# python3 marketing/film/cut.py <frames root/land|port> <cover.png> <out.mp4> <W> <H> [crf]
# The preview film: the cover as first picture, then the scenes of shots.js, then the cover again. 30 fps, no sound.
import sys, os, tempfile, subprocess, shutil
root, cover, out, W, H = sys.argv[1:6]; crf = sys.argv[6] if len(sys.argv) > 6 else '19'
CUTS = [('street', 0, 50), ('wallfp', 2, 50), ('wallcut', 8, 60), ('drone', 6, 32), ('drone', 50, 116), ('night', 12, 58), ('tank', 4, 48), ('heli', 6, 48),
        ('ferry', 4, 42), ('sniper', 10, 40), ('mech', 0, 34), ('air', 8, 46)]
tmp = tempfile.mkdtemp(); n = 0
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', cover, '-vf', f'scale={W}:{H}:flags=lanczos', '-q:v', '1', tmp + '/cover.jpg'], check=True)
def put(f):
    global n; assert os.path.exists(f), f; os.symlink(os.path.abspath(f), f'{tmp}/{n:05d}.jpg'); n += 1
for _ in range(12): put(tmp + '/cover.jpg')
for s, a, b in CUTS:
    for i in range(a, b): put(f'{root}/{s}/{i:04d}.jpg')
for _ in range(16): put(tmp + '/cover.jpg')
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', '30', '-i', tmp + '/%05d.jpg', '-vf', 'scale=in_range=pc:out_range=tv,eq=saturation=1.12:contrast=1.04:enable=\'between(n,12,%d)\',format=yuv420p' % (n - 17),
                '-c:v', 'libx264', '-preset', 'medium', '-crf', crf, '-maxrate', '20M', '-bufsize', '30M', '-movflags', '+faststart', '-an', out], check=True)
shutil.rmtree(tmp); print(out, n, 'frames', round(n / 30, 2), 's', round(os.path.getsize(out) / 1e6, 1), 'MB')
