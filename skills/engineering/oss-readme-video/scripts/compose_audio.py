#!/usr/bin/env python3
"""
Zero-dependency 48kHz stereo non-canned bespoke audio engine for product demo videos.
Styles:
  - felt-piano     : Nils Frahm / Kyoto muted felt piano + warm sub-pulse + slate/wood clicks
  - analog-rhodes  : Warm Fender Rhodes + swung 92 BPM indie wood-percussion groove + tile/wood clicks
  - foley-only     : Clean architectural room air + crisp tactile clicks/clacks only
  - --music <file> : Mix a user-supplied MP3/WAV bed with synced tactile clicks and -14 LUFS mastering

Requires only Python 3 stdlib + ffmpeg on PATH.
"""
import argparse
import math
import os
import random
import struct
import subprocess
import wave

SR = 48000


def midi_to_hz(m):
    return 440.0 * (2.0 ** ((m - 69.0) / 12.0))


def soft_clip(x, drive=1.0):
    return math.tanh(x * drive) / math.tanh(drive) if drive > 0.01 else x


def make_buf(duration):
    n = int(round(duration * SR))
    return [0.0] * n, [0.0] * n


def parse_times(spec):
    if not spec:
        return []
    return [float(x.strip()) for x in spec.split(",") if x.strip()]


def add_felt_piano_note(L, R, start_s, midi, dur_s, vel=0.20, pan=0.0):
    freq = midi_to_hz(midi)
    i0 = int(start_s * SR)
    n = min(int(dur_s * SR), len(L) - i0)
    if i0 < 0 or n <= 0:
        return
    fL, fR = freq * 0.9992, freq * 1.0008
    gL = vel * math.cos((pan + 1.0) * math.pi * 0.25)
    gR = vel * math.sin((pan + 1.0) * math.pi * 0.25)
    two_pi = 2.0 * math.pi
    tau1 = max(0.9, dur_s * 0.65)
    tau2 = max(0.35, dur_s * 0.28)
    tau3 = max(0.14, dur_s * 0.11)
    rng = random.Random(int(midi * 1000 + start_s * 100))
    lp = 0.0
    for k in range(n):
        t = k / SR
        atk = 1.0 - math.exp(-t / 0.008)
        rel = 1.0 if t < dur_s - 0.18 else max(0.0, (dur_s - t) / 0.18)
        e1 = math.exp(-t / tau1)
        e2 = math.exp(-t / tau2)
        e3 = math.exp(-t / tau3)
        thump = 0.0
        if t < 0.03:
            raw = rng.uniform(-1.0, 1.0)
            lp = lp * 0.88 + raw * 0.12
            thump = lp * math.exp(-t / 0.007) * 0.35
        sL = (
            1.00 * e1 * math.sin(two_pi * fL * t)
            + 0.34 * e2 * math.sin(two_pi * 2.0 * fL * t + 0.1)
            + 0.10 * e3 * math.sin(two_pi * 3.0 * fL * t + 0.3)
            + thump
        ) * atk * rel
        sR = (
            1.00 * e1 * math.sin(two_pi * fR * t + 0.05)
            + 0.34 * e2 * math.sin(two_pi * 2.0 * fR * t + 0.2)
            + 0.10 * e3 * math.sin(two_pi * 3.0 * fR * t + 0.4)
            + thump
        ) * atk * rel
        L[i0 + k] += sL * gL
        R[i0 + k] += sR * gR


def add_rhodes_note(L, R, start_s, midi, dur_s, vel=0.16, pan=0.0):
    freq = midi_to_hz(midi)
    i0 = int(start_s * SR)
    n = min(int(dur_s * SR), len(L) - i0)
    if i0 < 0 or n <= 0:
        return
    two_pi = 2.0 * math.pi
    tau1 = max(1.1, dur_s * 0.8)
    baseL = math.cos((pan + 1.0) * math.pi * 0.25)
    baseR = math.sin((pan + 1.0) * math.pi * 0.25)
    for k in range(n):
        t = k / SR
        atk = 1.0 - math.exp(-t / 0.004)
        rel = 1.0 if t < dur_s - 0.14 else max(0.0, (dur_s - t) / 0.14)
        e1 = math.exp(-t / tau1)
        et = math.exp(-t / 0.095)
        tine = 0.14 * et * math.sin(two_pi * min(freq * 7.0, 9000.0) * t) if freq * 7.0 < 12000 else 0.0
        sig = (
            1.00 * e1 * math.sin(two_pi * freq * t)
            + 0.22 * math.exp(-t / (tau1 * 0.45)) * math.sin(two_pi * 2.0 * freq * t)
            + 0.06 * math.exp(-t / 0.25) * math.sin(two_pi * 3.0 * freq * t)
            + tine
        ) * atk * rel
        trem = 0.12 * math.sin(two_pi * 3.1 * (start_s + t))
        L[i0 + k] += sig * vel * baseL * (1.0 + trem)
        R[i0 + k] += sig * vel * baseR * (1.0 - trem)


def add_warm_sub(L, R, start_s, midi, dur_s, vel=0.20):
    freq = midi_to_hz(midi)
    i0 = int(start_s * SR)
    n = min(int(dur_s * SR), len(L) - i0)
    if i0 < 0 or n <= 0:
        return
    two_pi = 2.0 * math.pi
    for k in range(n):
        t = k / SR
        atk = 1.0 - math.exp(-t / 0.025)
        rel = 1.0 if t < dur_s - 0.12 else max(0.0, (dur_s - t) / 0.12)
        env = atk * rel * math.exp(-t / max(1.2, dur_s * 1.4))
        s = (math.sin(two_pi * freq * t) + 0.14 * math.sin(two_pi * 2.0 * freq * t)) * env * vel
        L[i0 + k] += s
        R[i0 + k] += s


def add_felt_kick(L, R, start_s, vel=0.28):
    i0 = int(start_s * SR)
    n = min(int(0.18 * SR), len(L) - i0)
    if i0 < 0 or n <= 0:
        return
    phase = 0.0
    two_pi = 2.0 * math.pi
    for k in range(n):
        t = k / SR
        f = 48.0 + 78.0 * math.exp(-t / 0.022)
        phase += two_pi * f / SR
        env = (1.0 - math.exp(-t / 0.002)) * math.exp(-t / 0.055)
        s = soft_clip(math.sin(phase) * env, 1.4) * vel
        L[i0 + k] += s
        R[i0 + k] += s


def add_wood_rim(L, R, start_s, vel=0.17, pan=0.12):
    i0 = int(start_s * SR)
    n = min(int(0.075 * SR), len(L) - i0)
    if i0 < 0 or n <= 0:
        return
    rng = random.Random(int(start_s * 10000))
    two_pi = 2.0 * math.pi
    gL = vel * (0.5 - pan * 0.3)
    gR = vel * (0.5 + pan * 0.3)
    bp = 0.0
    for k in range(n):
        t = k / SR
        env = math.exp(-t / 0.011)
        body = (
            0.70 * math.sin(two_pi * 780.0 * t)
            + 0.45 * math.sin(two_pi * 1640.0 * t)
            + 0.25 * math.sin(two_pi * 2890.0 * t)
        ) * env
        nz = rng.uniform(-1.0, 1.0)
        bp = bp * 0.65 + nz * 0.35
        s = body + bp * math.exp(-t / 0.004) * 0.45
        L[i0 + k] += s * gL
        R[i0 + k] += s * gR


def add_soft_shaker(L, R, start_s, vel=0.04, pan=-0.18):
    i0 = int(start_s * SR)
    n = min(int(0.045 * SR), len(L) - i0)
    if i0 < 0 or n <= 0:
        return
    rng = random.Random(int(start_s * 99991))
    prev = 0.0
    gL = vel * (0.5 - pan * 0.35)
    gR = vel * (0.5 + pan * 0.35)
    for k in range(n):
        t = k / SR
        nz = rng.uniform(-1.0, 1.0)
        hp = nz - prev * 0.82
        prev = nz
        env = (1.0 - math.exp(-t / 0.003)) * math.exp(-t / 0.014)
        L[i0 + k] += hp * env * gL
        R[i0 + k] += hp * env * gR


def add_tactile_hit(L, R, start_s, vel=0.30, pitch_var=1.0, pan=0.0, mode="stone"):
    i0 = int(start_s * SR)
    n = min(int(0.09 * SR), len(L) - i0)
    if i0 < 0 or n <= 0:
        return
    rng = random.Random(int(start_s * 54321))
    two_pi = 2.0 * math.pi
    gL = vel * math.cos((pan + 1.0) * math.pi * 0.25)
    gR = vel * math.sin((pan + 1.0) * math.pi * 0.25)
    lp = 0.0
    for k in range(n):
        t = k / SR
        if mode == "wood":
            s = (
                0.75 * math.sin(two_pi * 490.0 * pitch_var * t) * math.exp(-t / 0.020)
                + 0.60 * math.sin(two_pi * 1120.0 * pitch_var * t) * math.exp(-t / 0.011)
                + 0.30 * math.sin(two_pi * 2350.0 * pitch_var * t) * math.exp(-t / 0.004)
                + rng.uniform(-1.0, 1.0) * math.exp(-t / 0.0025) * 0.45
            )
        elif mode == "tile":
            s = (
                0.55 * math.sin(two_pi * 890.0 * pitch_var * t) * math.exp(-t / 0.010)
                + 0.75 * math.sin(two_pi * 2150.0 * pitch_var * t) * math.exp(-t / 0.006)
                + 0.45 * math.sin(two_pi * 3900.0 * pitch_var * t) * math.exp(-t / 0.003)
                + rng.uniform(-1.0, 1.0) * math.exp(-t / 0.0015) * 0.55
            )
        else:
            raw = rng.uniform(-1.0, 1.0)
            lp = lp * 0.55 + raw * 0.45
            s = (
                0.55 * math.sin(two_pi * 340.0 * pitch_var * t) * math.exp(-t / 0.022)
                + 0.70 * math.sin(two_pi * 1320.0 * pitch_var * t) * math.exp(-t / 0.009)
                + 0.50 * math.sin(two_pi * 2780.0 * pitch_var * t) * math.exp(-t / 0.005)
                + 0.28 * math.sin(two_pi * 4450.0 * pitch_var * t) * math.exp(-t / 0.0025)
                + lp * math.exp(-t / 0.0018) * 0.85
            )
        val = soft_clip(s, 1.25)
        L[i0 + k] += val * gL
        R[i0 + k] += val * gR


def add_room_reverb(L, R, wet=0.28):
    n = len(L)
    taps_L = [(int(0.0293 * SR), 0.36), (int(0.0471 * SR), 0.28), (int(0.0737 * SR), 0.21), (int(0.1183 * SR), 0.15), (int(0.1791 * SR), 0.10)]
    taps_R = [(int(0.0317 * SR), 0.36), (int(0.0523 * SR), 0.28), (int(0.0797 * SR), 0.21), (int(0.1249 * SR), 0.15), (int(0.1877 * SR), 0.10)]
    wL = [0.0] * n
    wR = [0.0] * n
    for d, g in taps_L:
        for i in range(d, n):
            wL[i] += (L[i - d] * 0.72 + R[i - d] * 0.28) * g
    for d, g in taps_R:
        for i in range(d, n):
            wR[i] += (R[i - d] * 0.72 + L[i - d] * 0.28) * g
    lpL = lpR = 0.0
    for i in range(n):
        lpL = lpL * 0.74 + wL[i] * 0.26
        lpR = lpR * 0.74 + wR[i] * 0.26
        L[i] = L[i] * (1.0 - wet * 0.3) + lpL * wet
        R[i] = R[i] * (1.0 - wet * 0.3) + lpR * wet


def add_room_air(L, R, level=0.0022):
    rng = random.Random(2026)
    lpL = lpR = 0.0
    for i in range(len(L)):
        lpL = lpL * 0.92 + rng.uniform(-1.0, 1.0) * 0.08
        lpR = lpR * 0.92 + rng.uniform(-1.0, 1.0) * 0.08
        L[i] += lpL * level
        R[i] += lpR * level


def render_felt_piano(L, R, duration):
    chords = [
        ([50, 57, 62, 66, 69, 73], 38),
        ([47, 54, 59, 62, 66, 69], 35),
        ([43, 50, 55, 59, 62, 66], 31),
        ([45, 52, 57, 62, 64], 33),
    ]
    step = 4.1
    t = 0.08
    ci = 0
    while t < duration - 0.8:
        notes, bass = chords[ci % len(chords)]
        dur = min(step + 0.3, duration - t)
        for idx, m in enumerate(notes):
            pan = -0.35 + (idx / max(1, len(notes) - 1)) * 0.70
            add_felt_piano_note(L, R, t + idx * 0.024, m, dur, vel=0.20, pan=pan)
        add_warm_sub(L, R, t + 0.02, bass, min(step, duration - t), vel=0.18)
        t += step
        ci += 1
    beat = 60.0 / 84.0
    pt = min(5.0, duration * 0.28)
    while pt < max(0.0, duration - 3.6):
        add_felt_kick(L, R, pt, vel=0.16)
        add_soft_shaker(L, R, pt + beat * 0.5, vel=0.024, pan=0.2)
        pt += beat
    add_room_reverb(L, R, wet=0.33)


def render_analog_rhodes(L, R, duration):
    beat = 60.0 / 92.0
    bar = beat * 4.0
    prog = [
        ([53, 60, 64, 67, 69], 41),
        ([52, 59, 62, 66, 67], 40),
        ([50, 57, 60, 64, 65], 38),
        ([55, 60, 62, 65, 69], 43),
        ([48, 55, 59, 62, 64], 36),
        ([45, 52, 55, 59, 60], 33),
    ]
    t = 0.0
    ci = 0
    while t < duration - 0.5:
        notes, bass = prog[ci % len(prog)]
        dur = min(bar * 1.02, duration - t)
        for idx, m in enumerate(notes):
            pan = -0.32 + (idx / max(1, len(notes) - 1)) * 0.64
            add_rhodes_note(L, R, t + idx * 0.018, m, dur, vel=0.155, pan=pan)
        add_warm_sub(L, R, t + 0.01, bass, min(dur * 0.92, duration - t), vel=0.22)
        if t + beat * 2.5 < duration - 2.4:
            for idx, m in enumerate(notes[1:]):
                add_rhodes_note(L, R, t + beat * 2.5 + idx * 0.012, m, beat * 0.9, vel=0.075, pan=0.22 - idx * 0.14)
        t += bar
        ci += 1

    step_idx = 0
    gt = bar
    groove_end = max(bar, duration - 2.3)
    while gt < groove_end:
        pos = step_idx % 8
        ts = gt + (0.022 if pos % 2 == 1 else 0.0)
        if pos in (0, 5):
            add_felt_kick(L, R, ts, vel=0.27 if pos == 0 else 0.21)
        if pos in (2, 6):
            add_wood_rim(L, R, ts, vel=0.17, pan=0.15 if pos == 2 else -0.15)
        add_soft_shaker(L, R, ts, vel=0.042 if pos % 2 == 0 else 0.028, pan=-0.22 if pos % 2 == 0 else 0.22)
        gt += beat * 0.5
        step_idx += 1
    add_felt_kick(L, R, 0.05, vel=0.18)
    add_room_reverb(L, R, wet=0.25)


def write_wav(L, R, path):
    n = len(L)
    fi = int(0.06 * SR)
    fo = int(0.35 * SR)
    for i in range(min(fi, n)):
        g = i / fi
        L[i] *= g
        R[i] *= g
    for i in range(min(fo, n)):
        g = i / fo
        L[n - 1 - i] *= g
        R[n - 1 - i] *= g
    peak = max(max(abs(x) for x in L), max(abs(x) for x in R), 1e-6)
    scale = 0.88 / peak
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        frames = bytearray(n * 4)
        for i in range(n):
            lv = max(-32767, min(32767, int(soft_clip(L[i] * scale, 1.15) * 32767)))
            rv = max(-32767, min(32767, int(soft_clip(R[i] * scale, 1.15) * 32767)))
            struct.pack_into("<hh", frames, i * 4, lv, rv)
        wf.writeframes(frames)


def main():
    p = argparse.ArgumentParser(description="Synthesize bespoke non-canned demo video audio (-14 LUFS).")
    p.add_argument("--style", choices=["felt-piano", "analog-rhodes", "foley-only"], default="analog-rhodes")
    p.add_argument("--duration", type=float, default=18.0)
    p.add_argument("--hits", default="", help="Comma-separated seconds for primary clicks/stones/tiles")
    p.add_argument("--wood-hits", default="", help="Comma-separated seconds for warm wooden hits")
    p.add_argument("--hit-mode", choices=["stone", "tile", "wood"], default="tile")
    p.add_argument("--music", default="", help="Optional user-supplied music file to mix under synced foley")
    p.add_argument("--out", required=True, help="Output mastered 48kHz stereo WAV path")
    args = p.parse_args()

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    L, R = make_buf(args.duration)

    if not args.music:
        if args.style == "felt-piano":
            render_felt_piano(L, R, args.duration)
        elif args.style == "analog-rhodes":
            render_analog_rhodes(L, R, args.duration)
        add_room_air(L, R)

    for idx, t in enumerate(parse_times(args.hits)):
        pvar = 0.94 + (idx % 4) * 0.05
        pan = -0.20 + (idx % 3) * 0.20
        add_tactile_hit(L, R, t, vel=0.30, pitch_var=pvar, pan=pan, mode=args.hit_mode)

    for idx, t in enumerate(parse_times(args.wood_hits)):
        pvar = 0.95 + (idx % 3) * 0.05
        pan = -0.16 + (idx % 2) * 0.32
        add_tactile_hit(L, R, t, vel=0.32, pitch_var=pvar, pan=pan, mode="wood")

    raw_wav = args.out + ".raw.wav"
    write_wav(L, R, raw_wav)

    if args.music:
        subprocess.run([
            "ffmpeg", "-y", "-v", "error",
            "-stream_loop", "-1", "-i", args.music,
            "-i", raw_wav,
            "-filter_complex",
            f"[0:a]atrim=0:{args.duration},afade=t=in:st=0:d=0.15,afade=t=out:st={max(0.0, args.duration - 0.5)}:d=0.5,volume=0.55[bed];"
            f"[1:a]volume=0.85[sfx];[bed][sfx]amix=inputs=2:duration=first:normalize=0,highpass=f=28,lowpass=f=15500,loudnorm=I=-14:TP=-1.0:LRA=8[out]",
            "-map", "[out]", "-ar", str(SR), "-ac", "2", args.out,
        ], check=True)
    else:
        subprocess.run([
            "ffmpeg", "-y", "-v", "error", "-i", raw_wav,
            "-af", "highpass=f=28,lowpass=f=15500,loudnorm=I=-14:TP=-1.0:LRA=8",
            "-ar", str(SR), "-ac", "2", args.out,
        ], check=True)
    os.remove(raw_wav)
    print(f"Mastered audio: {args.out} ({args.duration:.1f}s, style={args.style})")


if __name__ == "__main__":
    main()
