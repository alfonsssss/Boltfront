"""Builds the recorded sound effects in public/audio, and the versions Alfons listens to before choosing.

  python3 -I tools/audio/build.py <fps-asset-kit> <fastmotion-sfx package> [folder for the versions to choose from]

Sources, both CC0 1.0 (free for commercial games, no credit needed):
  guns    The Free Firearm Sound Library, github.com/petroulacl/fps-asset-kit, sfx/firearm_sfx
  impacts npm package @fastmotion/sfx, sounds/ (LICENSE-SOUNDS)
Needs numpy, scipy and ffmpeg. Measure the result in the game with tools/sounds.cjs.
"""
import glob, os, subprocess, sys, tempfile
import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

SR = 44100
rng = np.random.default_rng(7)
GUNS = os.path.join(sys.argv[1], 'sfx/firearm_sfx/Prepared SFX Library')
FX = {os.path.basename(f)[:-5]: f for f in glob.glob(os.path.join(sys.argv[2], 'sounds/*/*.flac'))}
GAME = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/audio')


def load(f):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)


def flt(x, kind, f): return sosfilt(butter(2, np.array(f) / (SR / 2), kind, output='sos'), x)
def env(n, d, a=.0005): t = np.arange(n) / SR; return np.minimum(1, t / a) * np.exp(-t / d)
def pitch(x, r): n = int(len(x) / r); return np.interp(np.arange(n) * r, np.arange(len(x)), x)
def sat(x, k): return np.tanh(x * k) / np.tanh(k)


def fx(name):
    x = load(FX[name]); i = np.argmax(np.abs(x) > np.abs(x).max() * .05); x = x[max(0, i - 20):]
    return x / np.abs(x).max()


def mix(dur, *layers):
    y = np.zeros(int(dur * SR))
    for x, gain, at in layers:
        i = int(at * SR); n = min(len(x), len(y) - i); y[i:i + n] += x[:n] * gain
    return y


def sine(f0, f1, dur, tau):
    t = np.arange(int(dur * SR)) / SR; f = f1 + (f0 - f1) * np.exp(-t / (tau * .5))
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(len(t), tau, .002)


def noise(dur, tau, kind, f):
    n = int(dur * SR); x = flt(rng.standard_normal(n), kind, f); return x / np.abs(x).max() * env(n, tau)


def shot(f, at):
    """one shot out of a recording: from the crack at about `at` seconds and 1.6 s on"""
    x = load(os.path.join(GUNS, f)); i = int(at * SR); a = max(0, i - 3000); w = np.abs(x[a:i + 3000])
    j = a + np.argmax(w > w.max() * .25); s = x[max(0, j - 60):j + int(1.6 * SR)].copy(); s[:40] *= np.linspace(0, 1, 40)
    return s / np.abs(s).max()


def write(x, folder, name, loud=.2):
    """same loudness for every sound (60 ms window, bass left out), soft-limited; the game sets the volume"""
    x = x.copy(); n = int(.02 * SR); x[-n:] *= np.linspace(1, 0, n); w = int(.06 * SR); h = flt(x, 'highpass', 120)
    x *= loud / np.sqrt(np.convolve(h * h, np.ones(w) / w).max())
    x = np.where(np.abs(x) > .7, np.sign(x) * (.7 + .28 * np.tanh((np.abs(x) - .7) / .28)), x)
    os.makedirs(folder, exist_ok=True)
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '96k', os.path.join(folder, name + '.mp3')], input=x.astype(np.float32).tobytes(), check=True)


def natural(s, d):
    """close to the recording: a little more air, a faded tail"""
    a = flt(s, 'highpass', 35) + flt(s, 'highpass', 2500); fade = env(len(a), d * .8); fade[:int(.06 * SR)] = 1
    return mix(d + .35, (a * fade, 1, 0), (noise(.02, .004, 'highpass', 3500), .25, 0))


def heavy(s, d):
    """more bass and pressure"""
    b = sat(flt(s, 'highpass', 35) + flt(s, 'lowpass', 180) * .8 + flt(s, 'highpass', 2500) * .8, 3.2); big = d > .7
    return mix(d + .6, (b * env(len(b), d * .55), 1, 0), (sine(120 if big else 150, 48, .35, .11 if big else .06), .75, 0), (noise(.025, .005, 'highpass', 3000), .4, 0))


def outdoors(s, dur, amount, dark=1800):
    """the shot rolling away over open ground"""
    n = int(dur * SR); t = np.arange(n) / SR; ir = flt(rng.standard_normal(n), 'lowpass', dark) * np.exp(-t / (dur * .28)) * np.minimum(1, t / .05)
    for at in (.11, .23, .38): i = int(at * SR); m = min(700, n - i); ir[i:i + m] += rng.standard_normal(m) * np.exp(-np.arange(m) / 150) * 2 * (1 - at)
    w = fftconvolve(s[:int(.25 * SR)], ir)[:n]; w /= np.abs(w).max(); return mix(dur, (s, 1, 0), (w, amount, .02))


# ---------- in the game: his picks of 2026-12-22 (two to four takes each, so a burst does not sound like a machine) ----------
TAKES = {
    'rifle': [('AR-15/D_32P.wav', 5.64), ('AR-15/D_32P.wav', .70)],
    'ak': [('AK-47/C_31P.wav', 4.41), ('AK-47/C_31P.wav', .35)],
    'smg': [('Carl Gustav M45/G_31P.wav', 3.5), ('Carl Gustav M45/G_31P.wav', .31), ('Carl Gustav M45/G_31P.wav', 6.72)],
    'lmg': [('AK-47/C_28P.wav', 6.02), ('AK-47/C_28P.wav', .61), ('AK-47/C_28P.wav', 3.26), ('AK-47/C_28P.wav', 9.16)],
}
STYLE = {'rifle': (1, .45), 'ak': (.93, .5), 'smg': (1.06, .35), 'lmg': (1.04, .45)}
for g, takes in TAKES.items():
    r, d = STYLE[g]
    for i, (f, at) in enumerate(takes): write(natural(pitch(shot(f, at), r), d), GAME, f'{g}{i + 1}')
# not settled yet: he found these three the best of a weak bunch
write(heavy(shot('Walther PPQ/X_39P.wav', 6.44), .45), GAME, 'pistol1')
write(heavy(pitch(shot('Mossberg/N_30P.wav', 4.96), .9), .8), GAME, 'shotgun1')
write(heavy(shot('Tikka/W_29P.wav', 5.67), 1.3), GAME, 'sniper1')

grit = mix(.2, *[(noise(.03, .006, 'bandpass', [900, 3800]), .5 * rng.uniform(.5, 1), .012 + i * .013) for i in range(6)])
write(mix(.2, (fx('click-clip-firm'), .5, 0), (fx('impact-light-hard'), 1, 0), (sine(160, 80, .1, .025), .5, 0)), GAME, 'kill1', .14)
write(mix(.12, (noise(.05, .007, 'bandpass', [1500, 4200]), 1, 0), (fx('click-clip-medium'), .5, 0)), GAME, 'hit1', .1)
write(mix(.3, (fx('click-snap-firm'), .8, 0), (fx('impact-medium-hard'), 1, 0), (grit, .5, 0)), GAME, 'head1', .15)

# ---------- to choose from: pistol, shotgun and sniper rifle, second round ----------
if len(sys.argv) > 3:
    out = sys.argv[3]
    boom = lambda f, at, d: (lambda s: s * env(len(s), d))(flt(shot(f, at), 'lowpass', 900))
    c45, nine, bersa, rev = shot('1911/A_42P.wav', 5.0), shot('Walther PPQ/X_31P.wav', 5.24), shot('Bersa/F_47P.wav', 4.41), shot('1917/B_24P.wav', 1.31)
    write(natural(c45, .5), out, 'pistol_1')
    write(natural(nine, .45), out, 'pistol_2')
    write(outdoors(natural(bersa, .4), 1.1, .22, 2600), out, 'pistol_3')
    write(natural(rev, .7), out, 'pistol_4')
    write(outdoors(mix(.8, (natural(c45, .4), 1, 0), (boom('1917/B_24P.wav', 1.31, .12), .5, .002)), 1.3, .25), out, 'pistol_5')
    moss, nova, m12 = shot('Mossberg/N_30P.wav', 4.96), shot('Nova/O_21P.wav', .43), shot('Model 12/K_22P.wav', 7.44)
    write(natural(m12, .8), out, 'shotgun_1')
    write(natural(shot('Mossberg/N_26P.wav', .78)[:int(.19 * SR)], .8), out, 'shotgun_2')
    write(outdoors(natural(nova, .7), 1.7, .3), out, 'shotgun_3')
    write(outdoors(mix(1, (natural(moss, .6), 1, 0), (boom('Nova/O_17P.wav', 3.7, .1), .7, .002), (sine(95, 42, .4, .09), .35, 0)), 1.6, .3, 1400), out, 'shotgun_4')
    write(outdoors(natural(pitch(nova, .8), .8), 2, .45, 1300), out, 'shotgun_5')
    mosin, savage, tikka = shot('Mosin Nagant/M_21P.wav', 9.16), shot('Savage 10 .300 Blackout/T_27P.wav', 4.96), shot('Tikka/W_29P.wav', 5.67)
    write(natural(mosin, 1), out, 'sniper_1')
    write(outdoors(natural(mosin, .8), 2.4, .35), out, 'sniper_2')
    write(natural(shot('Arisaka/E_25P.wav', 4.03), 1), out, 'sniper_3')
    write(outdoors(mix(1, (natural(savage, .7), 1, 0), (boom('Tikka/W_29P.wav', 5.67, .16), .6, .002)), 2.6, .4, 1500), out, 'sniper_4')
    write(outdoors(mix(1, (natural(pitch(mosin, .85), .8), 1, 0), (boom('Arisaka/E_25P.wav', 4.03, .2), .5, .002), (sine(85, 38, .5, .12), .35, 0)), 3, .55, 1100), out, 'sniper_5')
