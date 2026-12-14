# Boltfront sound effects, rendered offline with Spotify's Pedalboard (studio audio plugins: saturation, compressor,
# EQ, reverb, limiter; it can also host VST3/AU plugins), one WAV per sound slot.
#
#   python tools/audio/sfx.py [slot ...]   -> .models/sfx-gen/<slot>_<variant>.wav   (pip install pedalboard numpy scipy)
#   node tools/build-sfx.mjs               -> public/sfx/*.mp3 + public/sfx/manifest.json (recordings win over these renders)
#
# These renders are the stand-in for real recordings: every slot in tools/audio/slots.json gets one, built from
# synthesis (noise, impulses, modal "metal" resonators, pulse trains) but layered the way real recordings are: muzzle
# blast, supersonic crack, low body, the action cycling, ground/terrain reflections and an outdoor tail, then pushed
# through a Pedalboard mastering chain. Drop real WAVs into ~/Boltfront/sfx-source and they replace these slot by slot.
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



# ================= per-slot renders (slots.json) =================
def pb(x, *plugins):
    return Pedalboard(list(plugins))(x[None, :].astype(np.float32), SR)[0].astype(np.float32)

def norm(x, peak=0.89):
    m = np.max(np.abs(x)) or 1; return (x / m * peak).astype(np.float32)

def grains(rng, dur, count, lo, hi, tau, shape=1.3):
    """granular texture: random clicks (grit, sand, snow crystals) with a decaying density"""
    g = np.zeros(int(dur * SR), np.float32)
    for _ in range(int(count)):
        k = int(min(dur * 0.98, rng.exponential(tau)) * SR); g[k] += rng.uniform(-1, 1)
    return filt(g, 'bandpass', [lo, min(hi, SR / 2 - 100)]) * 3

def sweep_noise(rng, dur, f0, f1, q=1.0, tau=None):
    """noise through a band that glides from f0 to f1 (whooshes, wind gusts)"""
    nz = noise(rng, dur); out = np.zeros_like(nz); hop = 480
    fc = np.geomspace(f0, f1, len(nz) // hop + 2)
    for j, i in enumerate(range(0, len(nz) - hop, hop)):
        seg = nz[i:i + 2 * hop]; f = fc[j]
        sos = signal.butter(2, [max(20, f / (1 + q)), min(f * (1 + q), SR / 2 - 100)], btype='bandpass', fs=SR, output='sos')
        y = signal.sosfilt(sos, seg) * np.hanning(len(seg)); out[i:i + len(y)] += y.astype(np.float32)
    if tau: out *= env(dur, 0.005, tau)
    return out

def loopify(x, L, xf=0.25, pre=0.0):
    """cut a seamless loop of length L out of x (mono or (2, n)), crossfading the overhang into the start"""
    n, m, p = int(L * SR), int(xf * SR), int(pre * SR)
    a = x[..., p:p + n + m].copy(); out = a[..., :n].copy()
    k = np.linspace(0, np.pi / 2, m); fin, fout = np.sin(k), np.cos(k)
    out[..., :m] = a[..., :m] * fin + a[..., n:n + m] * fout
    return out.astype(np.float32)

# ---- guns: one parameter set per weapon type (the game varies pitch/level per gun on top) ----
TYPES = {
    'pistol':  dict(crack=0.25, blast=0.012, body=0.85, bodyF=950, boom=100, mech=0.45, mechF=1.25, mechT=0.018, tail=0.3, drive=10, len=0.6, lpD=3000, rate=0),
    'rifle':   dict(crack=0.7, blast=0.014, body=0.95, bodyF=820, boom=85, mech=0.42, mechF=0.95, mechT=0.024, tail=0.34, drive=11, len=0.62, lpD=2600, rate=10.5),
    'smg':     dict(crack=0.2, blast=0.009, body=0.6, bodyF=1150, boom=115, mech=0.5, mechF=1.2, mechT=0.018, tail=0.2, drive=9, len=0.45, lpD=2800, rate=14),
    'carbine': dict(crack=0.6, blast=0.012, body=0.85, bodyF=900, boom=92, mech=0.35, mechF=1.05, mechT=0.022, tail=0.3, drive=10, len=0.55, lpD=2600, rate=15),
    'lmg':     dict(crack=0.7, blast=0.015, body=1.05, bodyF=680, boom=78, mech=0.45, mechF=0.85, mechT=0.028, tail=0.4, drive=11, len=0.7, lpD=2300, rate=12),
    'shotgun': dict(crack=0.12, blast=0.032, body=1.35, bodyF=400, boom=56, mech=0.0, mechF=0.7, mechT=0.05, tail=0.65, drive=12, len=1.1, lpD=1700, rate=0),
    'dmr':     dict(crack=0.85, blast=0.017, body=1.0, bodyF=660, boom=74, mech=0.33, mechF=0.92, mechT=0.03, tail=0.55, drive=12, len=0.95, lpD=2400, rate=0),
    'sniper':  dict(crack=1.0, blast=0.022, body=1.15, bodyF=560, boom=62, mech=0.0, mechF=0.9, mechT=0.05, tail=0.85, drive=12, len=1.25, lpD=2200, rate=0),
    'rail':    dict(GUNS['rail'], lpD=2200, rate=0),
    'suppressed': dict(GUNS['sup'], lpD=2000, rate=0),
}

def gun_close(T, seed):
    return gunshot(TYPES[T], seed)

def gun_mech(T, seed):
    """the gun's own mechanics, heard only up close: trigger, bolt carrier / slide cycling, the case leaving the port"""
    p = TYPES[T]; rng = np.random.default_rng(seed); x = silence(0.32)
    add(x, modal(rng, [5200, 7900, 10400], [0.003, 0.002, 0.0015], [1, 0.6, 0.3], 0.02), 0.0, 0.35)       # trigger sear
    if T in ('rifle', 'carbine', 'smg', 'lmg', 'dmr', 'pistol'):
        f = p['mechF'] * (1.15 if T == 'pistol' else 1)
        add(x, modal(rng, [m * f for m in METAL], [0.01, 0.008, 0.006, 0.004, 0.003], [1, 0.7, 0.5, 0.3, 0.2], 0.06), p['mechT'], 0.8)  # back
        add(x, scrape(rng, 0.03, 1500, 6000, 0.4), p['mechT'] + 0.004)
        add(x, modal(rng, [m * f * 0.92 for m in METAL[:4]], [0.014, 0.01, 0.007, 0.005], [1, 0.8, 0.5, 0.3], 0.08), p['mechT'] + 0.045, 1.0)  # home
        add(x, modal(rng, [1650 * f, 3100 * f], [0.05, 0.03], [0.3, 0.15], 0.15), p['mechT'] + 0.05, 0.25)  # buffer spring
        add(x, modal(rng, [4300, 9100, 12800], [0.02, 0.012, 0.008], [1, 0.5, 0.3], 0.05), 0.07 + rng.uniform(0, 0.01), 0.22)  # case out
    elif T == 'shotgun':
        add(x, modal(rng, [700, 1500, 2600], [0.02, 0.014, 0.008], [1, 0.6, 0.3], 0.08), 0.01, 0.6)  # receiver thunk
    else:  # bolt-action / energy: the striker and a ring of the receiver
        add(x, modal(rng, [1900, 3700, 6100], [0.03, 0.02, 0.012], [1, 0.5, 0.3], 0.1), 0.004, 0.5)
    return fade_tail(master(x, Pedalboard([HighpassFilter(150), Compressor(threshold_db=-18, ratio=3, attack_ms=1, release_ms=40), Limiter(-1)]), 0.8))

def gun_distant(T, seed):
    """30-150 m: the blast without its top end, the ground thump, and much more echo off trees, rocks and hills"""
    p = TYPES[T]; rng = np.random.default_rng(seed); L = 1.6; x = silence(L)
    add(x, friedlander(0.0015 + p['blast'] * 0.06, p['blast'] * 0.9, 0.15), 0.0, 1.4)
    add(x, filt(noise(rng, 0.4) * env(0.4, 0.0008, p['blast'] * 1.6), 'bandpass', [120, p['lpD']]), 0.0, 1.0)
    tt = t_(0.4); add(x, (np.sin(2 * np.pi * p['boom'] * 0.9 * tt) * env(0.4, 0.002, p['blast'] * 2.5 + 0.03)).astype(np.float32), 0.0, p['body'] * 0.7)
    if p['crack'] > 0.5:  # supersonic rounds keep a softened snap
        n = int(0.0005 * SR); add(x, filt(np.linspace(1, -1, n).astype(np.float32), 'bandpass', [900, 5000]), 0.0, p['crack'] * 0.8)
    direct = filt(x.copy(), 'lowpass', p['lpD'])
    x = direct.copy()
    for i in range(8):
        d = rng.uniform(0.07, 0.9) * (1 + 0.1 * i)
        add(x, filt(direct, 'lowpass', max(400, p['lpD'] * 0.6 - i * 120)), d, rng.uniform(0.18, 0.4) * 0.85 ** i)
    add(x, filt(noise(rng, L) * env(L, 0.04, 0.32 + p['tail'] * 0.4), 'lowpass', 700), 0.02, 0.18)
    x /= np.max(np.abs(x)) or 1
    chain = Pedalboard([HighpassFilter(40), Distortion(drive_db=4), Compressor(threshold_db=-18, ratio=2.5, attack_ms=4, release_ms=120),
                        Reverb(room_size=0.6, damping=0.75, wet_level=0.2, dry_level=0.85, width=0.0), LowpassFilter(p['lpD'] * 1.3), Limiter(-1.5)])
    return fade_tail(master(x, chain, 0.85), 150)

FAR_T = {'pistol': 'far_light', 'smg': 'far_light', 'suppressed': 'far_light', 'rifle': 'far_rifle', 'carbine': 'far_rifle',
         'lmg': 'far_heavy', 'dmr': 'far_heavy', 'sniper': 'far_heavy', 'rail': 'far_heavy', 'shotgun': 'far_shotgun'}
def gun_far(T, seed):
    p = dict(FAR[FAR_T[T]]); p['len'] = p['len'] + 0.4
    return farshot(p, seed)

def gun_tail(T, seed):
    """sustained fire: the rolling echo wash of many shots, as a seamless loop (faded out when the trigger is released)"""
    p = TYPES[T]; rng = np.random.default_rng(seed); L = 1.6; tot = 4.4; x = silence(tot)
    one = gun_distant(T, seed + 1)  # each shot's echo response, without the direct blast
    one[:int(0.06 * SR)] *= np.linspace(0, 1, int(0.06 * SR)) ** 2
    t = 0.0
    while t < tot - 0.1:
        add(x, one, t, rng.uniform(0.7, 1.0)); t += (1 / p['rate']) * rng.uniform(0.92, 1.08)
    x = pb(x, HighpassFilter(60), LowpassFilter(1500), Reverb(room_size=0.8, damping=0.8, wet_level=0.35, dry_level=0.6, width=0.0))
    x = loopify(x, L, 0.3, pre=2.0)
    return norm(x, 0.7)

def rocket_close(seed):
    rng = np.random.default_rng(seed); L = 1.6; x = silence(L)
    add(x, friedlander(0.002, 0.02, 0.1), 0.0, 1.2)                                                  # ignition pop
    add(x, filt(noise(rng, 0.25) * env(0.25, 0.001, 0.03), 'bandpass', [200, 7000]), 0.0, 1.0)
    tt = t_(0.5); add(x, (np.sin(2 * np.pi * np.cumsum(60 + 80 * np.exp(-tt / 0.05)) / SR) * env(0.5, 0.003, 0.12)).astype(np.float32), 0.0, 0.9)  # back-blast
    w = sweep_noise(rng, 1.3, 3800, 700, 0.8) * env(1.3, 0.02, 0.45)                                   # motor whoosh leaving
    add(x, w, 0.01, 1.4)
    add(x, filt(noise(rng, 1.2) * env(1.2, 0.01, 0.25), 'lowpass', 500), 0.0, 0.6)
    x /= np.max(np.abs(x)) or 1
    return fade_tail(master(x, Pedalboard([HighpassFilter(30), Distortion(drive_db=6), Compressor(threshold_db=-16, ratio=2.5, attack_ms=3, release_ms=80),
                                             Reverb(room_size=0.3, wet_level=0.08, dry_level=0.95, width=0.0), Limiter(-1)])), 120)

def rocket_distant(seed):
    rng = np.random.default_rng(seed); L = 1.8; x = silence(L)
    add(x, filt(noise(rng, 0.3) * env(0.3, 0.002, 0.05), 'lowpass', 1600), 0.0, 1.0)
    tt = t_(0.5); add(x, (np.sin(2 * np.pi * 55 * tt) * env(0.5, 0.004, 0.1)).astype(np.float32), 0.0, 0.8)
    add(x, filt(sweep_noise(rng, 1.4, 1800, 500, 0.8) * env(1.4, 0.03, 0.5), 'lowpass', 1800), 0.02, 0.9)
    direct = x.copy()
    for i in range(5): add(x, filt(direct, 'lowpass', 900), rng.uniform(0.1, 0.8), rng.uniform(0.15, 0.3) * 0.8 ** i)
    return fade_tail(master(x, Pedalboard([HighpassFilter(35), Reverb(room_size=0.6, damping=0.8, wet_level=0.2, dry_level=0.85, width=0.0), LowpassFilter(2200), Limiter(-1.5)]), 0.85), 150)

def grenade_close(seed):
    """pin pulled, spoon flicks off, the throw"""
    rng = np.random.default_rng(seed); x = silence(0.8)
    add(x, modal(rng, [3100, 5200, 7900], [0.05, 0.03, 0.02], [1, 0.6, 0.3], 0.15), 0.0, 0.5)       # pin ring
    add(x, scrape(rng, 0.06, 2000, 7000, 0.4), 0.01)
    add(x, modal(rng, [2300, 4100, 6600], [0.03, 0.02, 0.012], [1, 0.5, 0.3], 0.1), 0.2, 0.6)       # spoon
    add(x, sweep_noise(rng, 0.32, 600, 2400, 1.2) * env(0.32, 0.12, 0.08), 0.36, 0.9)               # arm swing
    add(x, filt(noise(rng, 0.2) * env(0.2, 0.004, 0.04), 'lowpass', 400), 0.38, 0.4)                 # cloth
    return fade_tail(master(x, Pedalboard([HighpassFilter(100), Compressor(threshold_db=-18, ratio=3), Limiter(-1)]), 0.8))

def crack(seed):
    """supersonic bullet passing within a few metres: a hard snap (the bow shock) and a short tearing hiss"""
    rng = np.random.default_rng(seed); L = 0.45; x = silence(L)
    n = int(rng.uniform(0.00025, 0.0004) * SR); nw = np.linspace(1, -1, n).astype(np.float32)
    add(x, filt(np.concatenate([nw, np.zeros(100, np.float32)]), 'highpass', 1200), 0.0, 2.0)
    add(x, filt(noise(rng, 0.08) * env(0.08, 0.0003, 0.008), 'highpass', 3000), 0.0, 0.6)
    add(x, sweep_noise(rng, 0.2, 7000, 2500, 0.6) * env(0.2, 0.003, 0.04), 0.002, 0.35)
    direct = x.copy()
    for i in range(3): add(x, filt(direct, 'lowpass', 3000 - i * 600), rng.uniform(0.03, 0.18), 0.12 * 0.7 ** i)  # slap off the ground and terrain
    return fade_tail(master(x, Pedalboard([Compressor(threshold_db=-14, ratio=3, attack_ms=1), Limiter(-1)]), 0.85))

# ---- impacts per surface ----
def impact(surface, seed):
    rng = np.random.default_rng(seed); L = 0.5; x = silence(L)
    thump = lambda f, tau, g: add(x, filt(noise(rng, 0.15) * env(0.15, 0.0006, tau), 'lowpass', f), 0.0, g)
    if surface in ('dirt', 'sand'):
        thump(320 if surface == 'dirt' else 240, 0.018, 1.0)
        add(x, grains(rng, 0.35, 90 if surface == 'dirt' else 160, 900 if surface == 'dirt' else 1800, 6500 if surface == 'dirt' else 9000, 0.06 if surface == 'dirt' else 0.09), 0.003, 0.5)
        add(x, filt(noise(rng, 0.2) * env(0.2, 0.002, 0.03 if surface == 'dirt' else 0.06), 'bandpass', [1500, 6000]), 0.002, 0.35 if surface == 'dirt' else 0.5)
    elif surface == 'stone':
        n = int(0.0004 * SR); add(x, filt(np.linspace(1, -1, n).astype(np.float32), 'highpass', 1500), 0.0, 1.4)
        for _ in range(5): f0 = rng.uniform(2200, 5200); add(x, modal(rng, [f0, f0 * 1.6, f0 * 2.4], [0.006, 0.004, 0.003], [1, 0.5, 0.3], 0.03), rng.uniform(0, 0.05), rng.uniform(0.15, 0.4))
        add(x, grains(rng, 0.3, 50, 2000, 9000, 0.05), 0.005, 0.4)
        thump(600, 0.008, 0.5)
    elif surface == 'metal':
        f0 = rng.uniform(650, 1250)
        add(x, modal(rng, [f0, f0 * 2.76, f0 * 5.4, f0 * 8.9], [0.18, 0.08, 0.04, 0.02], [1, 0.7, 0.45, 0.25], L), 0.0, 0.8)
        n = int(0.0003 * SR); add(x, filt(np.linspace(1, -1, n).astype(np.float32), 'highpass', 2500), 0.0, 1.0)
        thump(1200, 0.006, 0.3)
    elif surface == 'wood':
        f0 = rng.uniform(260, 420)
        add(x, modal(rng, [f0, f0 * 2.3, f0 * 3.9, f0 * 6.1], [0.04, 0.025, 0.012, 0.008], [1, 0.6, 0.35, 0.2], 0.2), 0.0, 1.0)
        add(x, grains(rng, 0.2, 40, 1500, 7000, 0.03), 0.004, 0.5)  # splinters
        thump(900, 0.01, 0.5)
    elif surface == 'water':
        tt = t_(0.06); add(x, (np.sin(2 * np.pi * np.cumsum(np.linspace(350, 1100, len(tt))) / SR) * env(0.06, 0.002, 0.02)).astype(np.float32), 0.0, 0.6)
        add(x, filt(noise(rng, 0.4) * env(0.4, 0.01, 0.09), 'bandpass', [800, 6500]), 0.004, 0.9)
        for _ in range(8): f = rng.uniform(900, 2600); tt = t_(0.03); add(x, (np.sin(2 * np.pi * np.cumsum(np.linspace(f, f * 1.6, len(tt))) / SR) * env(0.03, 0.001, 0.008)).astype(np.float32), rng.uniform(0.05, 0.35), rng.uniform(0.05, 0.15))
    elif surface == 'snow':
        thump(260, 0.02, 0.7)
        add(x, filt(grains(rng, 0.3, 220, 500, 4500, 0.05), 'lowpass', 4000), 0.003, 0.6)
    elif surface == 'body':  # a muffled thud through cloth and kit
        thump(220, 0.025, 1.2)
        add(x, filt(noise(rng, 0.05) * env(0.05, 0.0008, 0.006), 'bandpass', [900, 3000]), 0.0, 0.35)
        add(x, modal(rng, [620, 1300], [0.02, 0.012], [0.5, 0.25], 0.06), 0.004, 0.25)  # kit
    x /= np.max(np.abs(x)) or 1
    return fade_tail(master(x, Pedalboard([HighpassFilter(45), Compressor(threshold_db=-16, ratio=3, attack_ms=1, release_ms=50),
                                             Reverb(room_size=0.15, damping=0.7, wet_level=0.05, dry_level=1.0, width=0.0), Limiter(-1)]), 0.85), 60)

def debris(seed):
    """stones and dirt raining down after a blast"""
    rng = np.random.default_rng(seed); L = 1.8; x = silence(L)
    for i in range(70):
        at = rng.uniform(0, 1.5) ** 1.2; f0 = rng.uniform(700, 3800)
        add(x, modal(rng, [f0, f0 * 1.7, f0 * 2.6], [0.012, 0.008, 0.005], [1, 0.5, 0.3], 0.05), at, rng.uniform(0.05, 0.2) * np.exp(-at / 1.0))
    add(x, filt(noise(rng, L) * env(L, 0.15, 0.5), 'bandpass', [1200, 6000]), 0.05, 0.12)
    for i in range(6): add(x, filt(noise(rng, 0.1) * env(0.1, 0.001, 0.02), 'lowpass', 300), rng.uniform(0.1, 1.0), 0.3)  # clods
    return fade_tail(master(x, Pedalboard([HighpassFilter(60), Compressor(threshold_db=-18, ratio=2.5), Limiter(-1)]), 0.8), 200)

# ---- brass and hulls on different ground ----
def casing(surface, seed, shell=False):
    rng = np.random.default_rng(seed); x = silence(0.6); a, at = 1.0, 0.0
    base = rng.uniform(3600, 4400)
    for i in range(4 if surface != 'grass' else 2):
        if shell:
            add(x, modal(rng, [620, 1350, 2400], [0.02, 0.012, 0.008], [1, 0.5, 0.3], 0.08), at, a)
            if surface != 'grass': add(x, modal(rng, [3100, 5600], [0.01, 0.006], [0.4, 0.2], 0.04), at + 0.002, a * 0.5)  # brass base
        elif surface == 'metal':
            add(x, modal(rng, [base * 0.9, base * 2.1, base * 3.3, 900], [0.06, 0.035, 0.02, 0.05], [1, 0.6, 0.35, 0.4], 0.3), at, a)
        else:
            add(x, modal(rng, [base, base * 2.32, base * 3.1, base * 4.4], [0.035, 0.022, 0.015, 0.01], [1, 0.6, 0.4, 0.2], 0.2), at, a)
        at += rng.uniform(0.07, 0.13) * (0.8 ** i); a *= rng.uniform(0.35, 0.55)
    if surface == 'grass':
        x = filt(x, 'lowpass', 2600) * 0.8; add(x, filt(noise(rng, 0.15) * env(0.15, 0.01, 0.04), 'bandpass', [2000, 7000]), 0.0, 0.25)
    chain = Pedalboard([HighpassFilter(120), Compressor(threshold_db=-16, ratio=3, attack_ms=1, release_ms=60),
                        Reverb(room_size=0.12, damping=0.7, wet_level=0.05, dry_level=1.0, width=0.0), Limiter(-1)])
    return fade_tail(master(x, chain, 0.8))

# ---- reloads per weapon class ----
def reload_snd(name, seed):
    rng = np.random.default_rng(seed); x = silence(0.55)
    if name == 'rifle_out': return handling('magout', seed)
    if name == 'rifle_in': return handling('magin', seed)
    if name == 'rifle_charge': return handling('bolt', seed)
    if name == 'pump': return handling('pump', seed)
    if name == 'shell': return handling('shellin', seed)
    if name == 'pistol_out':
        add(x, modal(rng, [3600, 6100], [0.005, 0.003], [1, 0.5], 0.03), 0.0, 0.5); add(x, scrape(rng, 0.07, 1500, 6000, 0.4), 0.01)
    elif name == 'pistol_in':
        add(x, scrape(rng, 0.05, 1200, 5000, 0.4), 0.0); add(x, modal(rng, [2600, 4400, 7000], [0.01, 0.007, 0.005], [1, 0.7, 0.4], 0.06), 0.05, 1.0)
        add(x, filt(noise(rng, 0.05) * env(0.05, 0.001, 0.01), 'lowpass', 500), 0.05, 0.8)  # palm
    elif name == 'pistol_slide':
        add(x, scrape(rng, 0.07, 1500, 6000, 0.5), 0.0); add(x, modal(rng, [2900, 5100], [0.006, 0.004], [1, 0.5], 0.03), 0.07, 0.5)
        add(x, modal(rng, [2100, 3600, 5900, 8400], [0.012, 0.009, 0.006, 0.004], [1, 0.8, 0.5, 0.3], 0.08), 0.13, 1.0)
    elif name == 'lmg_open':
        add(x, modal(rng, [2400, 4300], [0.008, 0.005], [1, 0.5], 0.03), 0.0, 0.6)
        add(x, scrape(rng, 0.12, 600, 2500, 0.4), 0.03); add(x, modal(rng, [900, 1900, 3200], [0.03, 0.02, 0.01], [1, 0.6, 0.3], 0.1), 0.15, 0.7)
        for i in range(6): add(x, modal(rng, [3300 + i * 90, 5600], [0.006, 0.004], [1, 0.4], 0.03), 0.25 + i * 0.025, 0.25)  # belt links
    elif name == 'lmg_close':
        add(x, modal(rng, [800, 1700, 2900, 4600], [0.03, 0.02, 0.012, 0.008], [1, 0.8, 0.5, 0.3], 0.12), 0.0, 1.0)
        add(x, filt(noise(rng, 0.06) * env(0.06, 0.001, 0.015), 'lowpass', 500), 0.0, 0.8)
        add(x, handling('bolt', seed + 1)[:int(0.4 * SR)], 0.12, 0.7)
    elif name == 'bolt':  # bolt-action: up, back, forward, down
        add(x, modal(rng, [2600, 4500], [0.006, 0.004], [1, 0.5], 0.03), 0.0, 0.6)
        add(x, scrape(rng, 0.1, 1300, 5000, 0.6), 0.04); add(x, modal(rng, [1800, 3300], [0.01, 0.007], [1, 0.5], 0.04), 0.14, 0.7)
        add(x, scrape(rng, 0.09, 1500, 5500, 0.6), 0.24); add(x, modal(rng, [1500, 2700, 4400, 6800], [0.016, 0.012, 0.008, 0.005], [1, 0.8, 0.5, 0.3], 0.08), 0.33, 1.0)
        add(x, modal(rng, [2300, 3900], [0.006, 0.004], [0.8, 0.4], 0.03), 0.42, 0.6)
    elif name == 'rocket':
        add(x, scrape(rng, 0.15, 400, 2000, 0.6), 0.0); add(x, modal(rng, [420, 900, 1700], [0.04, 0.025, 0.015], [1, 0.6, 0.3], 0.12), 0.16, 1.0)
        add(x, modal(rng, [2700, 4800], [0.006, 0.004], [1, 0.5], 0.03), 0.3, 0.6)
    elif name.startswith('dry'):
        return handling('dry', seed)
    chain = Pedalboard([HighpassFilter(80), Compressor(threshold_db=-16, ratio=3, attack_ms=1, release_ms=60),
                        Reverb(room_size=0.12, damping=0.7, wet_level=0.05, dry_level=1.0, width=0.0), Limiter(-1)])
    return fade_tail(master(x, chain, 0.8))

# ---- explosions: close / mid / far ----
def explosion_at(kind, seed):
    if kind == 'close':
        rng = np.random.default_rng(seed); x = silence(3.6)
        add(x, explosion(seed, 3.2), 0.0, 1.0)
        n = int(0.0012 * SR); add(x, filt(np.linspace(1, -1, n).astype(np.float32), 'highpass', 600), 0.0, 1.6)   # shock front
        tt = t_(1.6); add(x, (np.sin(2 * np.pi * np.cumsum(30 + 40 * np.exp(-tt / 0.08)) / SR) * env(1.6, 0.003, 0.5)).astype(np.float32), 0.0, 0.9)  # sub
        add(x, debris(seed + 3), 0.35, 0.5)
        x /= np.max(np.abs(x)) or 1
        return fade_tail(master(x, Pedalboard([HighpassFilter(20), Compressor(threshold_db=-12, ratio=2, attack_ms=5, release_ms=200), Limiter(-1)])), 300)
    rng = np.random.default_rng(seed); L = 3.4 if kind == 'mid' else 4.0; x = silence(L)
    base = explosion(seed, 3.0)
    if kind == 'mid':
        add(x, filt(base, 'lowpass', 3200), 0.0, 1.0)
        direct = x.copy()
        for i in range(5): add(x, filt(direct, 'lowpass', 1400), rng.uniform(0.1, 0.9), rng.uniform(0.15, 0.3) * 0.8 ** i)
        chain = Pedalboard([HighpassFilter(25), Reverb(room_size=0.7, damping=0.75, wet_level=0.22, dry_level=0.85, width=0.0), Limiter(-1)])
    else:  # far: a dull rolling boom
        add(x, filt(base, 'lowpass', 600), 0.0, 1.0)
        tt = t_(2.0); add(x, (np.sin(2 * np.pi * 34 * tt) * env(2.0, 0.03, 0.6)).astype(np.float32), 0.0, 0.7)
        direct = x.copy()
        for i in range(8): add(x, filt(direct, 'lowpass', 400), rng.uniform(0.15, 1.6) * (1 + i * 0.1), rng.uniform(0.2, 0.4) * 0.85 ** i)
        chain = Pedalboard([HighpassFilter(22), Reverb(room_size=0.9, damping=0.85, wet_level=0.3, dry_level=0.8, width=0.0), LowpassFilter(900), Limiter(-1.5)])
    x /= np.max(np.abs(x)) or 1
    return fade_tail(master(x, chain, 0.89), 400)

# ---- boots on every surface ----
SURF = {  # heel lowpass, heel tau, texture
    'sand': dict(hf=230, ht=0.022, hg=0.7), 'grass': dict(hf=260, ht=0.018, hg=0.8), 'dirt': dict(hf=300, ht=0.016, hg=1.0),
    'stone': dict(hf=700, ht=0.008, hg=0.7), 'metal': dict(hf=900, ht=0.008, hg=0.6), 'wood': dict(hf=500, ht=0.012, hg=0.8),
    'snow': dict(hf=240, ht=0.025, hg=0.7), 'water': dict(hf=260, ht=0.02, hg=0.6),
}
def boot(surface, gait, seed):
    """heel strike + toe roll + the surface (grit, grass, crust, deck plate, boards, slush) + a little kit movement"""
    rng = np.random.default_rng(seed); s = SURF[surface]; L = 0.5 if gait == 'land' else 0.32; x = silence(L)
    run, land = gait == 'run', gait == 'land'
    hg = s['hg'] * (1.3 if run else 1.8 if land else 1.0)
    toe = 0.0 if land else (0.03 if run else 0.06) + rng.uniform(0, 0.015)
    def heel(at, g):
        add(x, filt(noise(rng, 0.12) * env(0.12, 0.0015, s['ht'] * (1.6 if land else 1)), 'lowpass', s['hf']), at, g)
    heel(0.0, hg); heel(toe, hg * 0.45)
    if surface == 'sand':
        for a in (0, toe): add(x, grains(rng, 0.25, 110, 1600, 8000, 0.05), a + 0.004, 0.45 * (1.4 if run else 1))
        add(x, filt(noise(rng, 0.2) * env(0.2, 0.01, 0.05), 'bandpass', [2500, 8000]), 0.01, 0.2)
    elif surface == 'grass':
        add(x, sweep_noise(rng, 0.18, 2500, 5000, 1.0) * env(0.18, 0.012, 0.05), 0.0, 0.5 * (1.4 if run else 1))
        for a in (0, toe): add(x, grains(rng, 0.2, 35, 1200, 6000, 0.04), a + 0.004, 0.3)
    elif surface == 'dirt':
        for a in (0, toe): add(x, grains(rng, 0.2, 60, 900, 6500, 0.04), a + 0.005, 0.45)
        add(x, filt(noise(rng, 0.16) * env(0.16, 0.01, 0.035), 'bandpass', [600, 3000]), 0.02, 0.22 * (1.5 if run else 1))
    elif surface == 'stone':
        for a, g in ((0, 1.0), (toe, 0.6)):
            add(x, filt(noise(rng, 0.03) * env(0.03, 0.0003, 0.003), 'highpass', 1500), a, 0.6 * g)
        add(x, filt(noise(rng, 0.08) * env(0.08, 0.008, 0.025), 'bandpass', [1200, 4500]), toe + 0.01, 0.3 * (2 if run else 1))  # scuff
        add(x, grains(rng, 0.12, 14, 2500, 9000, 0.02), 0.004, 0.2)
    elif surface == 'metal':
        f0 = rng.uniform(170, 260)
        for a, g in ((0, 1.0), (toe, 0.5)):
            add(x, modal(rng, [f0, f0 * 2.4, f0 * 4.1, f0 * 7.3], [0.08, 0.04, 0.02, 0.012], [1, 0.5, 0.3, 0.15], 0.25), a, 0.5 * g)
            add(x, filt(noise(rng, 0.02) * env(0.02, 0.0003, 0.003), 'highpass', 2500), a, 0.35 * g)
    elif surface == 'wood':
        f0 = rng.uniform(110, 170)
        for a, g in ((0, 1.0), (toe, 0.5)):
            add(x, modal(rng, [f0, f0 * 2.1, f0 * 3.7, 640], [0.05, 0.03, 0.015, 0.02], [1, 0.5, 0.3, 0.25], 0.2), a, 0.6 * g)
        if rng.random() < 0.4: tt = t_(0.12); add(x, (np.sin(2 * np.pi * np.cumsum(420 + 60 * np.sin(tt * 40)) / SR) * env(0.12, 0.03, 0.04)).astype(np.float32), toe + 0.02, 0.06)  # creak
    elif surface == 'snow':
        for a in (0, toe):
            add(x, filt(grains(rng, 0.25, 260, 600, 5000, 0.06), 'lowpass', 4200), a + 0.004, 0.55)
            tt = t_(0.07); add(x, (np.sin(2 * np.pi * np.cumsum(1300 + 400 * rng.random() + 300 * np.sin(tt * 90)) / SR) * env(0.07, 0.01, 0.025)).astype(np.float32), a + 0.01, 0.05)  # squeak
    elif surface == 'water':
        for a in (0, toe):
            add(x, filt(noise(rng, 0.3) * env(0.3, 0.01, 0.07), 'bandpass', [500, 4500]), a, 0.7)
            for _ in range(4): f = rng.uniform(700, 2000); tt = t_(0.03); add(x, (np.sin(2 * np.pi * np.cumsum(np.linspace(f, f * 1.5, len(tt))) / SR) * env(0.03, 0.001, 0.01)).astype(np.float32), a + rng.uniform(0.03, 0.2), 0.08)
    if run or land:  # kit: webbing, buckles, magazines in pouches
        for _ in range(3 if run else 5): f0 = rng.uniform(1800, 4200); add(x, modal(rng, [f0, f0 * 1.9], [0.008, 0.005], [1, 0.4], 0.03), rng.uniform(0.0, 0.09), rng.uniform(0.04, 0.1))
    x /= np.max(np.abs(x)) or 1
    return fade_tail(master(x, Pedalboard([HighpassFilter(45), Compressor(threshold_db=-18, ratio=3, attack_ms=1, release_ms=40),
                                             Reverb(room_size=0.1, damping=0.7, wet_level=0.04, dry_level=1.0, width=0.0), Limiter(-1)]), 0.8))

def gear(seed):
    rng = np.random.default_rng(seed); x = silence(0.35)
    add(x, filt(noise(rng, 0.3) * env(0.3, 0.03, 0.06), 'bandpass', [900, 4500]), 0.0, 0.35)  # fabric
    for _ in range(7): f0 = rng.uniform(1600, 5200); add(x, modal(rng, [f0, f0 * 1.8, f0 * 2.9], [0.01, 0.006, 0.004], [1, 0.5, 0.3], 0.04), rng.uniform(0, 0.22), rng.uniform(0.15, 0.5))
    return fade_tail(master(x, Pedalboard([HighpassFilter(300), Compressor(threshold_db=-18, ratio=3), Limiter(-1)]), 0.8))

def mech_step(seed):
    rng = np.random.default_rng(seed); L = 1.0; x = silence(L)
    tt = t_(0.6); add(x, (np.sin(2 * np.pi * np.cumsum(38 + 50 * np.exp(-tt / 0.04)) / SR) * env(0.6, 0.002, 0.12)).astype(np.float32), 0.0, 1.0)
    add(x, filt(noise(rng, 0.3) * env(0.3, 0.001, 0.04), 'lowpass', 400), 0.0, 1.0)
    add(x, modal(rng, [180, 410, 770, 1300], [0.12, 0.08, 0.05, 0.03], [1, 0.6, 0.4, 0.2], 0.6), 0.005, 0.5)  # armour clank
    add(x, filt(noise(rng, 0.5) * env(0.5, 0.05, 0.12), 'bandpass', [2500, 8000]), 0.08, 0.15)  # hydraulic hiss
    add(x, grains(rng, 0.6, 80, 700, 5000, 0.15), 0.01, 0.3)  # gravel
    return fade_tail(master(x, Pedalboard([HighpassFilter(25), Distortion(drive_db=4), Compressor(threshold_db=-14, ratio=2.5), Limiter(-1)])), 150)

# ---- vehicles: seamless loops, the game sets pitch from speed / revs ----
def engine(f0, harm, noise_lp, seed, L=2.0, rough=0.25, drive=10):
    """combustion engine: a firing pulse train (f0 = firing rate) rung through exhaust resonances, plus intake noise.
    f0 * L is a whole number so the harmonic part loops without a seam."""
    rng = np.random.default_rng(seed); tot = L + 0.4; n = int(tot * SR)
    period = SR / f0; x = np.zeros(n, np.float32); k = 0.0
    while k < n - 400:
        i = int(k); amp = 1 + rough * rng.uniform(-1, 1)
        x[i:i + 400] += amp * np.exp(-np.arange(400) / (period * 0.12)).astype(np.float32) * np.sin(np.arange(400) / 400 * np.pi * 2.0)
        k += period * (1 + rough * 0.03 * rng.uniform(-1, 1))
    y = np.zeros_like(x)
    for h in harm: y += filt(x, 'bandpass', [h * 0.8, h * 1.25])
    y += filt(x, 'lowpass', f0 * 6) * 1.5
    y += filt(noise(rng, tot), 'lowpass', noise_lp) * 0.08
    y = pb(y, HighpassFilter(25), Distortion(drive_db=drive), LowpassFilter(noise_lp * 2.5))
    return norm(loopify(y, L, 0.2, pre=0.1), 0.8)

def tank_tracks(seed, L=2.0):
    rng = np.random.default_rng(seed); tot = L + 0.4; x = silence(tot)
    t = 0.0
    while t < tot - 0.1:  # track links hitting the sprockets
        f0 = rng.uniform(260, 420); add(x, modal(rng, [f0, f0 * 2.3, f0 * 3.9, 1800], [0.03, 0.02, 0.01, 0.006], [1, 0.6, 0.3, 0.3], 0.1), t, rng.uniform(0.5, 1.0))
        t += 1 / 7.0
    sq = filt(noise(rng, tot), 'bandpass', [1150, 1700]) * (0.6 + 0.4 * np.sin(2 * np.pi * 0.5 * t_(tot)) ** 2)  # squeal
    add(x, sq.astype(np.float32), 0.0, 0.25)
    add(x, grains(rng, tot, 400, 500, 4000, tot), 0.0, 0.15)  # grit in the running gear
    add(x, filt(noise(rng, tot), 'lowpass', 200), 0.0, 0.3)
    y = pb(x, HighpassFilter(40), Compressor(threshold_db=-18, ratio=2.5), Limiter(-1))
    return norm(loopify(y, L, 0.2, pre=0.1), 0.8)

def heli(seed, L=2.0):
    rng = np.random.default_rng(seed); tot = L + 0.4; x = silence(tot); bpf = 12.0  # blade passes per second: 24 in the loop
    for i in range(int(tot * bpf)):
        t = i / bpf; add(x, filt(noise(rng, 0.09) * env(0.09, 0.006, 0.02), 'bandpass', [90, 1100]), t, 1.0 + 0.1 * rng.uniform(-1, 1))
        add(x, filt(noise(rng, 0.04) * env(0.04, 0.002, 0.01), 'bandpass', [1500, 4000]), t + 0.004, 0.25)  # blade-vortex slap
    tt = t_(tot)
    add(x, (0.12 * signal.sawtooth(2 * np.pi * 60 * tt) + 0.04 * np.sin(2 * np.pi * 3400 * tt)).astype(np.float32), 0.0, 1.0)  # tail rotor + turbine whine
    add(x, filt(noise(rng, tot), 'lowpass', 700), 0.0, 0.25)  # rotor wash
    y = pb(x, HighpassFilter(35), Compressor(threshold_db=-18, ratio=2.5), Limiter(-1))
    return norm(loopify(y, L, 0.2, pre=0.1), 0.8)

def jet(seed, L=2.0):
    """jet roar: broadband turbine/exhaust noise with a whine; the game moves it, pans it and bends it with Doppler"""
    rng = np.random.default_rng(seed); tot = L + 0.6; tt = t_(tot)
    x = filt(noise(rng, tot), 'bandpass', [80, 3000]) * 1.0 + filt(noise(rng, tot), 'bandpass', [3000, 9000]) * 0.25
    x = x.astype(np.float32) + (0.05 * np.sin(2 * np.pi * 2600 * tt) + 0.03 * np.sin(2 * np.pi * 5200 * tt)).astype(np.float32)
    x *= (1 + 0.15 * np.sin(2 * np.pi * 7 * tt)).astype(np.float32)  # rumble flutter
    y = pb(x, HighpassFilter(40), Distortion(drive_db=6), Compressor(threshold_db=-16, ratio=2.5), Limiter(-1))
    return norm(loopify(y, L, 0.3, pre=0.2), 0.8)

def servo(seed, L=2.0):
    rng = np.random.default_rng(seed); tot = L + 0.4; tt = t_(tot)
    x = (0.3 * np.sin(2 * np.pi * 100 * tt) + 0.2 * np.sin(2 * np.pi * 200 * tt) + 0.12 * signal.sawtooth(2 * np.pi * (420 + 15 * np.sin(2 * np.pi * 1.5 * tt)) * tt)).astype(np.float32)
    x += filt(noise(rng, tot), 'bandpass', [2000, 6000]) * 0.05
    y = pb(x, HighpassFilter(50), LowpassFilter(3000), Limiter(-1))
    return norm(loopify(y, L, 0.2, pre=0.1), 0.7)

def boat(seed): return engine(40, [80, 160, 320], 900, seed)

# ---- ambience: stereo loops ----
def stereo(l, r): return np.stack([l, r]).astype(np.float32)
def pb2(x, *plugins): return Pedalboard(list(plugins))(x.astype(np.float32), SR).astype(np.float32)

def amb_wind(seed, L=8.0):
    rng = np.random.default_rng(seed); tot = L + 1.5; tt = t_(tot)
    gust = 0.55 + 0.45 * np.sin(2 * np.pi * tt / 4.5 + 1) * np.sin(2 * np.pi * tt / 2.25) ** 2
    chans = []
    for c in range(2):
        f = sweep_noise(rng, tot, 350, 520, 0.6) + sweep_noise(rng, tot, 900, 600, 0.4) * 0.4
        chans.append((f * gust).astype(np.float32))
    x = pb2(stereo(*chans), HighpassFilter(80), LowpassFilter(2500), Reverb(room_size=0.5, wet_level=0.2, dry_level=0.9, width=1.0))
    return loopify(x / (np.max(np.abs(x)) or 1) * 0.7, L, 0.8, pre=0.5)

def amb_waves(seed, L=8.0):
    rng = np.random.default_rng(seed); tot = L + 1.5; tt = t_(tot); chans = []
    for c in range(2):
        sw = np.zeros(len(tt), np.float32)
        for t0 in (0.2 + c * 0.3, 4.3 + c * 0.2, 8.4):  # two waves per loop: swell, break, wash back
            e = np.clip((tt - t0) / 1.6, 0, None); sw += (np.where(e < 1, e ** 2, np.exp(-(e - 1) * 1.4))).astype(np.float32) * (tt > t0)
        low = filt(noise(rng, tot), 'lowpass', 500) * sw
        foam = filt(noise(rng, tot), 'bandpass', [1500, 7000]) * np.roll(sw, int(0.5 * SR)) ** 1.5
        chans.append((low * 1.0 + foam * 0.5).astype(np.float32))
    x = pb2(stereo(*chans), HighpassFilter(40), Reverb(room_size=0.6, wet_level=0.25, dry_level=0.85, width=1.0))
    return loopify(x / (np.max(np.abs(x)) or 1) * 0.7, L, 0.8, pre=0.6)

def amb_rain(seed, L=6.0):
    rng = np.random.default_rng(seed); tot = L + 1.2; chans = []
    for c in range(2):
        x = filt(noise(rng, tot), 'highpass', 3500) * 0.35 + filt(noise(rng, tot), 'bandpass', [600, 2500]) * 0.15
        d = np.zeros(int(tot * SR), np.float32)
        for _ in range(int(tot * 160)): k = rng.integers(0, len(d) - 200); d[k:k + 200] += rng.uniform(0.1, 0.5) * np.exp(-np.arange(200) / 25) * np.sin(np.arange(200) * rng.uniform(0.3, 0.9))
        chans.append((x + filt(d, 'bandpass', [1500, 9000])).astype(np.float32))
    x = pb2(stereo(*chans), Reverb(room_size=0.4, wet_level=0.15, dry_level=0.9, width=1.0))
    return loopify(x / (np.max(np.abs(x)) or 1) * 0.7, L, 0.6, pre=0.4)

def amb_battle(seed, L=8.0):
    """a battle somewhere else on the island: muffled bursts, single shots and booms rolling in from the hills"""
    rng = np.random.default_rng(seed); tot = L + 2.5; chans = [silence(tot), silence(tot)]
    far = farshot(FAR['far_rifle'], seed + 5); fh = farshot(FAR['far_heavy'], seed + 6); boom = explosion_at('far', seed + 7)
    t = 0.0
    while t < tot - 0.5:
        c = rng.integers(0, 2); g = rng.uniform(0.25, 0.6)
        if rng.random() < 0.6:  # a burst
            for i in range(rng.integers(3, 9)): add(chans[c], far, t + i * rng.uniform(0.08, 0.11), g); add(chans[1 - c], far, t + i * 0.1 + 0.02, g * 0.5)
        else: add(chans[c], fh, t, g); add(chans[1 - c], fh, t + 0.03, g * 0.6)
        t += rng.uniform(0.4, 1.4)
    for t0 in (1.3, 6.1): c = rng.integers(0, 2); add(chans[c], boom, t0, 0.7); add(chans[1 - c], boom, t0 + 0.04, 0.5)
    for c in range(2): chans[c] += filt(noise(rng, tot), 'lowpass', 120) * 0.04
    x = pb2(stereo(*chans), HighpassFilter(30), LowpassFilter(1400), Reverb(room_size=0.9, damping=0.85, wet_level=0.3, dry_level=0.8, width=1.0))
    return loopify(x / (np.max(np.abs(x)) or 1) * 0.7, L, 1.0, pre=1.2)

def amb_snow(seed, L=8.0):
    x = amb_wind(seed, L); rng = np.random.default_rng(seed)
    hiss = stereo(filt(noise(rng, L), 'highpass', 4000) * 0.12, filt(noise(rng, L), 'highpass', 4000) * 0.12)
    hiss = loopify(np.concatenate([hiss, hiss[:, :int(0.5 * SR)]], 1), L, 0.4)
    return (x * 0.9 + hiss).astype(np.float32)

def amb_lava(seed, L=6.0):
    rng = np.random.default_rng(seed); tot = L + 1.2; chans = []
    for c in range(2):
        x = filt(noise(rng, tot), 'lowpass', 160) * 0.5
        for _ in range(int(tot * 5)):
            at = rng.uniform(0, tot - 0.3); f = rng.uniform(80, 260); tt = t_(0.12)
            add(x, (np.sin(2 * np.pi * np.cumsum(np.linspace(f, f * 2.2, len(tt))) / SR) * env(0.12, 0.01, 0.04)).astype(np.float32), at, rng.uniform(0.2, 0.6))
        chans.append(x)
    x = pb2(stereo(*chans), Reverb(room_size=0.5, wet_level=0.2, dry_level=0.9, width=1.0))
    return loopify(x / (np.max(np.abs(x)) or 1) * 0.7, L, 0.6, pre=0.4)

def bird(seed):
    rng = np.random.default_rng(seed); x = silence(1.2); at = 0.0
    for i in range(rng.integers(3, 7)):
        f0 = rng.uniform(2400, 4200); d = rng.uniform(0.05, 0.12); tt = t_(d)
        fr = f0 * (1 + rng.uniform(-0.3, 0.4) * tt / d) * (1 + 0.04 * np.sin(2 * np.pi * rng.uniform(30, 70) * tt))
        add(x, (np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.sin(np.pi * tt / d) ** 2).astype(np.float32), at, 0.4)
        at += d + rng.uniform(0.03, 0.12)
    return fade_tail(master(x, Pedalboard([Reverb(room_size=0.5, wet_level=0.15, dry_level=0.9, width=0.0), Limiter(-1)]), 0.6))

def thunder(seed):
    rng = np.random.default_rng(seed); L = 4.5; x = silence(L)
    add(x, filt(noise(rng, 0.3) * env(0.3, 0.002, 0.05), 'highpass', 1500), 0.0, 0.4)
    for i in range(12): add(x, filt(noise(rng, 1.2) * env(1.2, 0.05, 0.35), 'lowpass', rng.uniform(150, 400)), rng.uniform(0, 2.6) ** 1.2, rng.uniform(0.4, 1.0))
    tt = t_(3.0); add(x, (np.sin(2 * np.pi * 42 * tt) * env(3.0, 0.2, 0.9)).astype(np.float32), 0.1, 0.4)
    return fade_tail(master(x, Pedalboard([HighpassFilter(25), Reverb(room_size=0.9, damping=0.8, wet_level=0.3, dry_level=0.8, width=0.0), Limiter(-1)])), 500)

# ---------- slot -> renderer ----------
GUN_T = ('pistol', 'rifle', 'smg', 'carbine', 'lmg', 'shotgun', 'dmr', 'sniper')
def render(slot, v):
    seed = zlib.crc32(f'{slot}{v}'.encode()) & 0xffffff
    parts = slot.split('_')
    if parts[0] in GUN_T and len(parts) == 2:
        return {'close': gun_close, 'mech': gun_mech, 'distant': gun_distant, 'far': gun_far, 'tail': gun_tail}[parts[1]](parts[0], seed)
    if slot == 'rail_close': return gun_close('rail', seed)
    if slot == 'suppressed_close': return gun_close('suppressed', seed)
    if slot == 'rocket_close': return rocket_close(seed)
    if slot == 'rocket_distant': return rocket_distant(seed)
    if slot == 'rocket_far': return farshot(dict(FAR['far_heavy'], len=2.6), seed)
    if slot == 'grenade_close': return grenade_close(seed)
    if slot == 'whizz': return whizz(seed)
    if slot == 'crack': return crack(seed)
    if slot == 'ricochet': return ricochet(seed)
    if parts[0] == 'impact': return impact(parts[1], seed)
    if slot == 'debris': return debris(seed)
    if parts[0] in ('casing', 'shell'): return casing(parts[1], seed, parts[0] == 'shell')
    if parts[0] == 'reload': return reload_snd('_'.join(parts[1:]), seed)
    if slot == 'dry_click': return handling('dry', seed)
    if parts[0] == 'explosion': return explosion_at(parts[1], seed)
    if parts[0] == 'step': return boot(parts[1], parts[2], seed)
    if parts[0] == 'land': return boot(parts[1], 'land', seed)
    if slot == 'gear': return gear(seed)
    if slot == 'mech_step': return mech_step(seed)
    if slot == 'veh_buggy': return engine(55, [110, 220, 330, 550], 1400, seed, rough=0.3, drive=12)
    if slot == 'veh_tank_engine': return engine(28, [56, 84, 140, 210], 700, seed, rough=0.2, drive=9)
    if slot == 'veh_tank_tracks': return tank_tracks(seed)
    if slot == 'veh_heli': return heli(seed)
    if slot == 'veh_mech_servo': return servo(seed)
    if slot == 'veh_jet': return jet(seed)
    if slot == 'veh_boat': return boat(seed)
    if slot.startswith('amb_') and slot != 'amb_bird': return globals()[slot](seed)
    if slot == 'amb_bird': return bird(seed)
    if slot == 'thunder': return thunder(seed)
    raise KeyError(slot)

def write_wav(path, x):
    x = np.clip(x, -1, 1); ch = 2 if x.ndim == 2 else 1
    pcm = ((x.T if ch == 2 else x) * 32767).astype('<i2')
    with wave.open(path, 'wb') as w: w.setnchannels(ch); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())

def envelope(x):
    x = x if x.ndim == 1 else x.mean(0)
    db = lambda a, b: 20 * np.log10(np.sqrt(np.mean(x[int(a * SR):int(b * SR)] ** 2)) + 1e-9)
    return ' '.join(f'{db(a, a + 0.02):6.1f}' for a in (0, 0.03, 0.06, 0.1, 0.2, 0.4))

def main():
    spec = json.load(open(os.path.join(ROOT, 'tools', 'audio', 'slots.json')))['slots']
    want = [a for a in sys.argv[1:] if not a.startswith('-')]
    out = os.path.join(ROOT, '.models', 'sfx-gen'); os.makedirs(out, exist_ok=True)
    total = 0.0
    for slot, s in spec.items():
        if want and not any(slot.startswith(w) for w in want): continue
        for v in range(s['n']):
            x = render(slot, v); total += x.shape[-1] / SR
            write_wav(os.path.join(out, f'{slot}_{v}.wav'), x)
            if '-v' in sys.argv: print(f'{slot}_{v:<3d} {x.shape[-1] / SR:5.2f}s {envelope(x)}')
    print(f'rendered to .models/sfx-gen ({total:.1f} s of audio)')

if __name__ == '__main__':
    main()
