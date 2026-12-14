# Boltfront sound effects, rendered offline with Spotify's Pedalboard (studio audio plugins: saturation, compressor,
# EQ, reverb, limiter; it can also host VST3/AU plugins) into one small audio sprite.
#
#   python tools/audio/sfx.py            -> public/audio/sfx.mp3 + src/sfxmap.ts   (pip install pedalboard numpy scipy; ffmpeg)
#
# Every sound is still built from synthesis (noise, impulses, modal "metal" resonators), the same recipe as the in-game
# procedural engine, but layered the way real recordings are: muzzle blast, supersonic crack, low body, the action
# cycling, ground/terrain reflections and an outdoor tail, then pushed through a Pedalboard mastering chain.
# The game plays these through its own voice chain (distance lowpass, panning, speed-of-sound delay, reverb send),
# so the mix and the spatial design stay the same; without the file it falls back to the old procedural voices.
import json, os, subprocess, sys, tempfile, wave, zlib
import numpy as np
from scipy import signal
from pedalboard import (Pedalboard, Compressor, Distortion, HighpassFilter, HighShelfFilter, Limiter, LowShelfFilter,
                        LowpassFilter, PeakFilter, Reverb, Delay, Gain)

SR = 48000
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

def t_(dur): return np.arange(int(dur * SR)) / SR
def silence(dur): return np.zeros(int(dur * SR), np.float32)

def filt(x, kind, f, order=2):
    sos = signal.butter(order, f, btype=kind, fs=SR, output='sos')
    return signal.sosfilt(sos, x).astype(np.float32)

def add(dst, src, at=0.0, gain=1.0):
    i = int(at * SR); n = min(len(src), len(dst) - i)
    if n > 0: dst[i:i + n] += src[:n] * gain
    return dst

def env(dur, attack, tau):
    t = t_(dur); a = np.minimum(1, t / max(attack, 1e-5)); return (a * np.exp(-t / tau)).astype(np.float32)

def noise(rng, dur): return rng.standard_normal(int(dur * SR)).astype(np.float32)

def modal(rng, freqs, decays, amps, dur, strike=0.0008):
    """struck metal / plastic: damped sinusoids excited by a short noise click"""
    t = t_(dur); out = np.zeros_like(t, dtype=np.float32)
    for f, d, a in zip(freqs, decays, amps):
        f2 = f * (1 + rng.uniform(-0.03, 0.03))
        out += (a * np.sin(2 * np.pi * f2 * t + rng.uniform(0, 6.28)) * np.exp(-t / d)).astype(np.float32)
    click = noise(rng, strike) * np.linspace(1, 0, int(strike * SR)) * 0.6
    out[:len(click)] += click
    return out

def friedlander(pos, neg, dur, neg_amp=0.35):
    """blast pressure wave: sharp positive peak, then a longer negative phase"""
    t = t_(dur); x = np.zeros_like(t, dtype=np.float32)
    p = t < pos; x[p] = (1 - t[p] / pos) * np.exp(-2.5 * t[p] / pos)
    q = (t >= pos) & (t < pos + neg); u = (t[q] - pos) / neg; x[q] = -neg_amp * np.sin(np.pi * u) * (1 - u) ** 0.5
    return x

def master(x, chain, peak=0.89):
    y = chain(x[None, :].astype(np.float32), SR)[0]
    m = np.max(np.abs(y)) or 1; return (y / m * peak).astype(np.float32)

def fade_tail(x, ms=30):
    n = int(ms / 1000 * SR); x[-n:] *= np.linspace(1, 0, n); return x

# ---------- guns ----------
# crack: supersonic snap level, blast: blast decay (s), body: low body level, bodyF: body lowpass (Hz), boom: low sine Hz,
# mech: action clack (0 = none), mechF: resonator pitch, mechT: when the action cycles (s), tail: outdoor tail decay (s),
# drive: saturation (dB), len: length (s)
GUNS = {
    'rifle':   dict(crack=0.55, blast=0.012, body=0.8, bodyF=900, boom=95, mech=0.35, mechF=1.0, mechT=0.024, tail=0.32, drive=10, len=0.75, zap=0.25),
    'smg':     dict(crack=0.35, blast=0.008, body=0.55, bodyF=1300, boom=120, mech=0.45, mechF=1.25, mechT=0.018, tail=0.2, drive=9, len=0.55),
    'carbine': dict(crack=0.55, blast=0.012, body=0.8, bodyF=850, boom=90, mech=0.35, mechF=1.05, mechT=0.024, tail=0.3, drive=10, len=0.7, zap=0.15),
    'lmg':     dict(crack=0.6, blast=0.016, body=1.0, bodyF=650, boom=75, mech=0.4, mechF=0.8, mechT=0.03, tail=0.4, drive=11, len=0.85),
    'scatter': dict(crack=0.15, blast=0.03, body=1.3, bodyF=420, boom=58, mech=0.0, mechF=0.7, mechT=0.05, tail=0.65, drive=12, len=1.2),
    'dmr':     dict(crack=0.75, blast=0.016, body=0.95, bodyF=700, boom=80, mech=0.3, mechF=0.95, mechT=0.03, tail=0.55, drive=11, len=1.0, zap=0.3),
    'rail':    dict(crack=1.0, blast=0.02, body=0.9, bodyF=500, boom=60, mech=0.0, mechF=1.4, mechT=0.05, tail=0.8, drive=12, len=1.3, rail=1.0),
    'mg':      dict(crack=0.5, blast=0.012, body=0.85, bodyF=800, boom=85, mech=0.3, mechF=0.85, mechT=0.024, tail=0.32, drive=10, len=0.65),
    'ak47':    dict(crack=0.65, blast=0.016, body=1.05, bodyF=720, boom=78, mech=0.5, mechF=0.82, mechT=0.028, tail=0.42, drive=12, len=0.85),
    'm4':      dict(crack=0.7, blast=0.011, body=0.8, bodyF=950, boom=95, mech=0.35, mechF=1.1, mechT=0.022, tail=0.34, drive=10, len=0.75),
    'mp5':     dict(crack=0.2, blast=0.009, body=0.6, bodyF=1100, boom=115, mech=0.5, mechF=1.2, mechT=0.018, tail=0.22, drive=9, len=0.55),
    'm249':    dict(crack=0.7, blast=0.014, body=1.0, bodyF=700, boom=80, mech=0.45, mechF=0.85, mechT=0.028, tail=0.4, drive=11, len=0.8),
    'm870':    dict(crack=0.12, blast=0.034, body=1.35, bodyF=380, boom=55, mech=0.0, mechF=0.7, mechT=0.05, tail=0.7, drive=12, len=1.3),
    'svd':     dict(crack=0.85, blast=0.018, body=1.0, bodyF=640, boom=72, mech=0.35, mechF=0.9, mechT=0.032, tail=0.6, drive=12, len=1.1),
    'm24':     dict(crack=1.0, blast=0.022, body=1.15, bodyF=560, boom=62, mech=0.0, mechF=0.9, mechT=0.05, tail=0.85, drive=12, len=1.4),
    'm1911':   dict(crack=0.1, blast=0.014, body=0.95, bodyF=800, boom=88, mech=0.45, mechF=1.15, mechT=0.02, tail=0.35, drive=11, len=0.7),
    'm9':      dict(crack=0.25, blast=0.01, body=0.75, bodyF=1100, boom=110, mech=0.45, mechF=1.3, mechT=0.017, tail=0.28, drive=10, len=0.6),
    'm93r':    dict(crack=0.25, blast=0.009, body=0.7, bodyF=1150, boom=115, mech=0.45, mechF=1.35, mechT=0.016, tail=0.24, drive=10, len=0.55),
    'revolver': dict(crack=0.45, blast=0.022, body=1.15, bodyF=600, boom=70, mech=0.0, mechF=1.0, mechT=0.05, tail=0.55, drive=12, len=1.0),
    'magnum':  dict(crack=0.55, blast=0.026, body=1.3, bodyF=520, boom=62, mech=0.5, mechF=0.8, mechT=0.03, tail=0.65, drive=13, len=1.1),
    'sup':     dict(crack=0.05, blast=0.004, body=0.35, bodyF=1700, boom=160, mech=0.9, mechF=1.25, mechT=0.012, tail=0.06, drive=4, len=0.3, sup=1),
}
METAL = [1180, 2470, 3890, 5320, 7740]

def gunshot(p, seed):
    rng = np.random.default_rng(seed); L = p['len']; x = silence(L)
    sup = p.get('sup', 0)
    # 1. supersonic crack: an N-wave a fraction of a millisecond long
    if p['crack'] > 0:
        n = int(0.00035 * SR); nw = np.linspace(1, -1, n).astype(np.float32)
        add(x, filt(np.concatenate([nw, np.zeros(200, np.float32)]), 'highpass', 1500), 0.0, p['crack'] * 2.2)
    # 2. muzzle blast: pressure wave + broadband burst
    add(x, friedlander(0.0009 + p['blast'] * 0.05, p['blast'] * 0.6, 0.12), 0.0, 1.6 * (0.35 if sup else 1))
    add(x, filt(noise(rng, 0.3) * env(0.3, 0.0004, p['blast']), 'bandpass', [250, 9000]), 0.0, 1.0 * (0.25 if sup else 1))
    # 3. body: low punch + a falling sine (the chest thump)
    add(x, filt(noise(rng, 0.5) * env(0.5, 0.001, p['blast'] * 1.8), 'lowpass', p['bodyF']), 0.0, p['body'] * 1.1)
    tt = t_(0.35); f = p['boom'] * (1 + 1.6 * np.exp(-tt / 0.012))
    add(x, (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt / (p['blast'] * 1.5 + 0.015))).astype(np.float32), 0.0, p['body'] * 0.55)
    # 4. the action cycling: bolt carrier / slide slamming home (struck steel), only on self-loaders
    if p['mech'] > 0:
        m = modal(rng, [f * p['mechF'] for f in METAL], [0.012, 0.009, 0.007, 0.005, 0.004], [1, 0.7, 0.5, 0.35, 0.2], 0.08)
        add(x, m, p['mechT'] + rng.uniform(0, 0.004), p['mech'] * 0.5)
        add(x, modal(rng, [f * p['mechF'] * 1.07 for f in METAL[:3]], [0.008, 0.006, 0.005], [0.8, 0.5, 0.3], 0.05), p['mechT'] + 0.022, p['mech'] * 0.3)
    # 5. reflections: the ground right away, then trees, rocks and hills
    direct = x.copy()
    add(x, filt(direct, 'lowpass', 5000), 0.006 + rng.uniform(0, 0.003), 0.35)
    for i in range(4):
        d = rng.uniform(0.05, 0.28); add(x, filt(direct, 'lowpass', 1800 - i * 250), d, rng.uniform(0.05, 0.12) * (p['tail'] / 0.5))
    # 6. outdoor tail: rolling low noise
    add(x, filt(noise(rng, L) * env(L, 0.03, p['tail'] * 0.4), 'lowpass', 900), 0.012, 0.07 * (0.2 if sup else 1))
    # weapon colour: energy guns get a short electric zap, the rail lance a falling whine
    if p.get('zap'):
        tt = t_(0.12); add(x, (signal.sawtooth(2 * np.pi * np.cumsum(1900 * np.exp(-tt / 0.05) + 260) / SR) * np.exp(-tt / 0.03)).astype(np.float32), 0.0, p['zap'] * 0.35)
    if p.get('rail'):
        tt = t_(0.45); fr = 3200 * np.exp(-tt / 0.08) + 120
        add(x, (signal.sawtooth(2 * np.pi * np.cumsum(fr) / SR) * np.exp(-tt / 0.13)).astype(np.float32), 0.0, 0.3)
        add(x, filt(noise(rng, 0.6) * env(0.6, 0.002, 0.18), 'bandpass', [2000, 7000]), 0.01, 0.25)
    x /= np.max(np.abs(x)) or 1
    chain = Pedalboard([
        HighpassFilter(30), Distortion(drive_db=p['drive'] * 0.45), LowShelfFilter(cutoff_frequency_hz=120, gain_db=3 if not sup else 0),
        PeakFilter(cutoff_frequency_hz=2600, gain_db=2.0, q=0.9), HighShelfFilter(cutoff_frequency_hz=9000, gain_db=-3),
        Compressor(threshold_db=-14, ratio=2, attack_ms=3, release_ms=50),  # slow attack: the transient stays sharp
        Reverb(room_size=0.22, damping=0.65, wet_level=0.05, dry_level=0.95, width=0.0),
        Limiter(threshold_db=-1.0, release_ms=40)])
    return fade_tail(master(x, chain))

FAR = {  # distant shots: what's left after 100+ m of air and terrain: a dull thump and rolling echoes
    'far_light': dict(boom=110, lp=1200, len=1.6), 'far_rifle': dict(boom=80, lp=900, len=2.0),
    'far_heavy': dict(boom=60, lp=650, len=2.4), 'far_shotgun': dict(boom=52, lp=520, len=2.2),
}
def farshot(p, seed):
    rng = np.random.default_rng(seed); L = p['len']; x = silence(L)
    add(x, filt(noise(rng, 0.4) * env(0.4, 0.002, 0.05), 'lowpass', p['lp']), 0.0, 1.2)
    tt = t_(0.4); add(x, (np.sin(2 * np.pi * p['boom'] * tt) * env(0.4, 0.004, 0.07)).astype(np.float32), 0.0, 0.9)
    direct = x.copy()
    for i in range(7):  # echoes off hills, each duller and later
        add(x, filt(direct, 'lowpass', max(250, p['lp'] * 0.7 - i * 80)), rng.uniform(0.12, 1.1) * (1 + i * 0.1), rng.uniform(0.15, 0.35) * 0.85 ** i)
    add(x, filt(noise(rng, L) * env(L, 0.08, 0.5), 'lowpass', 350), 0.03, 0.25)
    chain = Pedalboard([HighpassFilter(35), Distortion(drive_db=6), Compressor(threshold_db=-22, ratio=3, attack_ms=5, release_ms=200),
                        Reverb(room_size=0.85, damping=0.8, wet_level=0.3, dry_level=0.8, width=0.0), LowpassFilter(p['lp'] * 1.5), Limiter(-2)])
    return fade_tail(master(x, chain, 0.8), 200)

# ---------- explosions ----------
def explosion(seed, L=3.2):
    rng = np.random.default_rng(seed); x = silence(L)
    add(x, friedlander(0.008, 0.06, 0.2, 0.5), 0.0, 1.4)
    add(x, filt(noise(rng, 0.6) * env(0.6, 0.001, 0.05), 'bandpass', [150, 6000]), 0.0, 1.2)
    tt = t_(1.4); add(x, (np.sin(2 * np.pi * np.cumsum(38 + 50 * np.exp(-tt / 0.1)) / SR) * env(1.4, 0.004, 0.45)).astype(np.float32), 0.0, 1.1)
    add(x, filt(noise(rng, L) * env(L, 0.01, 0.6), 'lowpass', 180), 0.0, 1.6)  # rumble
    add(x, filt(noise(rng, 1.2) * env(1.2, 0.004, 0.22), 'bandpass', [200, 1600]), 0.0, 1.0)  # fireball body
    for i in range(46):  # debris: stones and bits landing
        at = 0.25 + rng.uniform(0, 1.9) ** 1.3
        f0 = rng.uniform(900, 4200)
        add(x, modal(rng, [f0, f0 * 1.7, f0 * 2.6], [0.01, 0.007, 0.004], [1, 0.5, 0.3], 0.04), at, rng.uniform(0.04, 0.16) * np.exp(-at / 1.2))
    add(x, filt(noise(rng, L) * env(L, 0.5, 0.8), 'bandpass', [1500, 6000]), 0.3, 0.12)  # dirt shower
    x /= np.max(np.abs(x)) or 1
    chain = Pedalboard([HighpassFilter(22), Distortion(drive_db=5), LowShelfFilter(cutoff_frequency_hz=90, gain_db=4),
                        Compressor(threshold_db=-14, ratio=2.5, attack_ms=6, release_ms=200),
                        Reverb(room_size=0.75, damping=0.7, wet_level=0.18, dry_level=0.9, width=0.0), Limiter(-1)])
    return fade_tail(master(x, chain), 300)

# ---------- handling ----------
def scrape(rng, dur, lo, hi, vol):
    e = np.sin(np.linspace(0, np.pi, int(dur * SR))) ** 1.5
    return filt(noise(rng, dur) * e * (0.6 + 0.4 * rng.random(int(dur * SR))), 'bandpass', [lo, hi]) * vol

def handling(name, seed):
    rng = np.random.default_rng(seed)
    if name == 'magout':
        x = silence(0.4); add(x, modal(rng, [2900, 4700, 7200], [0.008, 0.006, 0.004], [1, 0.6, 0.3], 0.05), 0.0, 0.5)
        add(x, scrape(rng, 0.12, 900, 4000, 0.5), 0.02); add(x, modal(rng, [700, 1500, 2600], [0.02, 0.012, 0.008], [1, 0.5, 0.3], 0.08), 0.15, 0.25)
    elif name == 'magin':
        x = silence(0.4); add(x, scrape(rng, 0.08, 800, 3500, 0.5), 0.0)
        add(x, modal(rng, [1900, 3300, 5600, 8100], [0.014, 0.01, 0.007, 0.004], [1, 0.8, 0.5, 0.3], 0.08), 0.075, 1.0)
        add(x, filt(noise(rng, 0.06) * env(0.06, 0.001, 0.012), 'lowpass', 400), 0.075, 0.9)
    elif name == 'bolt':
        x = silence(0.45); add(x, modal(rng, [2400, 4100], [0.006, 0.004], [1, 0.5], 0.03), 0.0, 0.4)
        add(x, scrape(rng, 0.11, 1200, 5000, 0.6), 0.01); add(x, modal(rng, [1500, 2600, 4300, 6900], [0.02, 0.014, 0.009, 0.005], [1, 0.8, 0.5, 0.3], 0.1), 0.19, 1.0)
        add(x, filt(noise(rng, 0.05) * env(0.05, 0.001, 0.01), 'lowpass', 600), 0.19, 0.6)
    elif name == 'pump':
        x = silence(0.5); add(x, scrape(rng, 0.1, 600, 3000, 0.7), 0.0); add(x, modal(rng, [1100, 2300, 3900], [0.02, 0.012, 0.008], [1, 0.7, 0.4], 0.08), 0.1, 0.8)
        add(x, scrape(rng, 0.09, 700, 3200, 0.6), 0.18); add(x, modal(rng, [1300, 2700, 4400], [0.022, 0.014, 0.008], [1, 0.7, 0.4], 0.08), 0.27, 1.0)
    elif name == 'shellin':
        x = silence(0.25); add(x, scrape(rng, 0.05, 500, 2500, 0.5), 0.0); add(x, modal(rng, [900, 1800, 3100], [0.015, 0.01, 0.006], [1, 0.5, 0.3], 0.06), 0.05, 0.8)
    elif name == 'dry':
        x = silence(0.15); add(x, modal(rng, [3600, 5900, 8800], [0.006, 0.004, 0.003], [1, 0.6, 0.4], 0.04), 0.0, 1.0)
        add(x, modal(rng, [2100, 4000], [0.004, 0.003], [0.6, 0.3], 0.03), 0.012, 0.6)
    elif name.startswith('casing'):  # brass on the ground: a few bounces
        x = silence(0.6); a, at = 1.0, 0.0
        base = rng.uniform(3600, 4400)
        for i in range(4):
            add(x, modal(rng, [base, base * 2.32, base * 3.1, base * 4.4], [0.035, 0.022, 0.015, 0.01], [1, 0.6, 0.4, 0.2], 0.2), at, a)
            at += rng.uniform(0.07, 0.13) * (0.8 ** i); a *= rng.uniform(0.35, 0.55)
    elif name.startswith('shell'):  # shotgun hull: dull plastic
        x = silence(0.5); a, at = 1.0, 0.0
        for i in range(3):
            add(x, modal(rng, [620, 1350, 2400], [0.02, 0.012, 0.008], [1, 0.5, 0.3], 0.08), at, a); at += rng.uniform(0.08, 0.14); a *= 0.45
    chain = Pedalboard([HighpassFilter(80), Compressor(threshold_db=-16, ratio=3, attack_ms=1, release_ms=60),
                        Reverb(room_size=0.12, damping=0.7, wet_level=0.05, dry_level=1.0, width=0.0), Limiter(-1)])
    return fade_tail(master(x, chain, 0.8))

# ---------- body / world ----------
def step(seed, heavy=1.0):
    """boot on dirt and grass: heel thump + crunch of grit"""
    rng = np.random.default_rng(seed); x = silence(0.28)
    add(x, filt(noise(rng, 0.1) * env(0.1, 0.002, 0.018), 'lowpass', 260), 0.0, 1.0 * heavy)
    grains = np.zeros(int(0.2 * SR), np.float32)
    for i in range(int(60 * heavy)):
        k = int(rng.uniform(0, 0.11) ** 1.3 * SR); grains[k] += rng.uniform(-1, 1)
    add(x, filt(grains, 'bandpass', [900, 6500]) * 4, 0.006, 0.5)
    add(x, filt(noise(rng, 0.16) * env(0.16, 0.01, 0.035), 'bandpass', [600, 3000]), 0.02, 0.25)
    chain = Pedalboard([HighpassFilter(50), Compressor(threshold_db=-18, ratio=3, attack_ms=1, release_ms=40), Limiter(-1)])
    return fade_tail(master(x, chain, 0.8))

def land(seed):
    rng = np.random.default_rng(seed); x = silence(0.5)
    add(x, filt(noise(rng, 0.2) * env(0.2, 0.002, 0.05), 'lowpass', 220), 0.0, 1.2)
    add(x, step(seed + 9, 1.6), 0.004, 0.7)
    add(x, modal(rng, [800, 1700, 2900], [0.03, 0.02, 0.01], [0.4, 0.3, 0.2], 0.1), 0.03, 0.25)  # gear rattle
    return fade_tail(master(x, Pedalboard([Compressor(threshold_db=-16, ratio=3), Limiter(-1)]), 0.85))

def whizz(seed):
    """bullet passing close: supersonic snap, then a falling hiss"""
    rng = np.random.default_rng(seed); L = 0.4; x = silence(L)
    n = int(0.0003 * SR); add(x, filt(np.linspace(1, -1, n).astype(np.float32), 'highpass', 2000), 0.0, 1.2)
    nz = noise(rng, L); out = np.zeros_like(nz)
    fc = 5200 * np.exp(-t_(L) / 0.12) + 900  # sweep the band down
    for i in range(0, len(nz), 480):
        seg = nz[i:i + 960]
        if len(seg) < 64: break
        f = fc[i]; sos = signal.butter(2, [f * 0.6, min(f * 1.5, 20000)], btype='bandpass', fs=SR, output='sos')
        y = signal.sosfilt(sos, seg); w = np.hanning(len(y)); out[i:i + len(y)] += (y * w).astype(np.float32)
    add(x, out * env(L, 0.015, 0.09), 0.0, 0.9)
    return fade_tail(master(x, Pedalboard([Compressor(threshold_db=-14, ratio=3), Limiter(-1)]), 0.8))

def ricochet(seed):
    """bullet hitting metal: hard tick, ringing plate and a short whine"""
    rng = np.random.default_rng(seed); L = 0.6; x = silence(L)
    f0 = rng.uniform(900, 1400)
    add(x, modal(rng, [f0, f0 * 2.76, f0 * 5.4, f0 * 8.9], [0.12, 0.06, 0.03, 0.015], [1, 0.6, 0.4, 0.25], L), 0.0, 0.8)
    tt = t_(0.35); fr = rng.uniform(2600, 3600) * np.exp(-tt / 0.4)
    add(x, (np.sin(2 * np.pi * np.cumsum(fr) / SR) * env(0.35, 0.02, 0.09)).astype(np.float32), 0.02, 0.25)
    return fade_tail(master(x, Pedalboard([HighpassFilter(200), Compressor(threshold_db=-16, ratio=3), Reverb(room_size=0.2, wet_level=0.08, dry_level=1, width=0), Limiter(-1)]), 0.8))

# ---------- render ----------
def sounds():
    out = {}
    for gid, p in GUNS.items():
        for v in range(3 if gid in ('rifle', 'm4', 'ak47', 'smg', 'mp5', 'lmg', 'm249', 'mg', 'carbine') else 2):
            out[f'shot_{gid}_{v}'] = gunshot(p, zlib.crc32(f'{gid}{v}'.encode()))
    for k, p in FAR.items():
        for v in range(2): out[f'{k}_{v}'] = farshot(p, 100 + v + len(k))
    for v in range(2): out[f'boom_{v}'] = explosion(7 + v)
    for n in ('magout', 'magin', 'bolt', 'pump', 'shellin', 'dry'): out[n] = handling(n, 3)
    for v in range(3): out[f'casing_{v}'] = handling(f'casing{v}', 20 + v)
    for v in range(2): out[f'shell_{v}'] = handling(f'shell{v}', 30 + v)
    for v in range(4): out[f'step_{v}'] = step(40 + v)
    out['land'] = land(50)
    for v in range(2): out[f'whizz_{v}'] = whizz(60 + v)
    for v in range(2): out[f'ric_{v}'] = ricochet(70 + v)
    return out

def envelope(x):
    db = lambda a, b: 20 * np.log10(np.sqrt(np.mean(x[int(a * SR):int(b * SR)] ** 2)) + 1e-9)
    return ' '.join(f'{db(a, a + 0.02):6.1f}' for a in (0, 0.03, 0.06, 0.1, 0.2, 0.4))

def main():
    snd = sounds(); gap = silence(0.12)
    if '-v' in sys.argv:
        for k, x in snd.items(): print(f'{k:16s} {envelope(x)}')
    pieces, offs, pos = [], {}, 0.0
    for k, x in snd.items():
        pieces += [x, gap]; offs[k] = [round(pos, 4), round(len(x) / SR, 4)]; pos += (len(x) + len(gap)) / SR
    data = np.concatenate(pieces); pcm = (np.clip(data, -1, 1) * 32767).astype('<i2')
    os.makedirs(os.path.join(ROOT, 'public', 'audio'), exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        wav = os.path.join(td, 'sfx.wav')
        with wave.open(wav, 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
        mp3 = os.path.join(ROOT, 'public', 'audio', 'sfx.mp3')
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '80k', mp3], check=True)
        if '--wav' in sys.argv: import shutil; shutil.copy(wav, os.path.join(ROOT, '.models', 'sfx.wav'))
    ts = ('// generated by tools/audio/sfx.py: [start, length] in seconds of each sound in public/audio/sfx.mp3\n'
          'export const SFX_MAP: Record<string, [number, number]> = ' + json.dumps(offs, separators=(',', ':')) + ';\n')
    open(os.path.join(ROOT, 'src', 'sfxmap.ts'), 'w').write(ts)
    print(f'{len(snd)} sounds, {pos:.1f} s, mp3 {os.path.getsize(mp3) // 1024} KB')

if __name__ == '__main__':
    main()
