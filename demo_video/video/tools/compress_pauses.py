"""Shorten long pauses inside narration clips (TTS often pauses ~0.6–0.7 s after a colon).

Every silent run longer than --max (default 0.40 s) is cut down to --keep (default 0.30 s),
with 10 ms fades at the cut so it does not click. Leading/trailing silence is left alone
(gen_voice.py already trims it). Writes the result over the input unless --out is given.

  python compress_pauses.py in.wav [--out out.wav] [--max 0.4] [--keep 0.3] [--db -38]
Needs numpy + soundfile (the VoxCPM venv has both).
"""
import argparse

import numpy as np
import soundfile as sf

ap = argparse.ArgumentParser()
ap.add_argument("wav")
ap.add_argument("--out")
ap.add_argument("--max", type=float, default=0.40)
ap.add_argument("--keep", type=float, default=0.30)
ap.add_argument("--db", type=float, default=-38.0)
a = ap.parse_args()

x, sr = sf.read(a.wav, dtype="float32")
mono = x if x.ndim == 1 else x.mean(axis=1)
hop = int(sr * 0.01)
n = len(mono) // hop
rms = np.sqrt(np.mean(mono[: n * hop].reshape(n, hop) ** 2, axis=1) + 1e-12)
silent = 20 * np.log10(rms) < a.db

# silent runs in hops, ignoring the head and tail of the clip
runs, i = [], 0
while i < n:
    if silent[i]:
        j = i
        while j < n and silent[j]:
            j += 1
        if i > 0 and j < n and (j - i) * 0.01 > a.max:
            runs.append((i * hop, j * hop))
        i = j
    else:
        i += 1

if not runs:
    sf.write(a.out or a.wav, x, sr)
    print(f"{a.wav}: no long pauses")
    raise SystemExit

keep = int(sr * a.keep)
fade = int(sr * 0.01)
parts, pos, cut = [], 0, 0
for s, e in runs:
    half = keep // 2
    left = x[pos : s + half].copy()
    right_start = e - (keep - half)
    left[-fade:] *= np.linspace(1, 0, fade)[:, None] if x.ndim > 1 else np.linspace(1, 0, fade)
    parts.append(left)
    pos = right_start
    cut += (e - s) - keep
tail = x[pos:].copy()
tail[:fade] *= np.linspace(0, 1, fade)[:, None] if x.ndim > 1 else np.linspace(0, 1, fade)
parts.append(tail)
y = np.concatenate(parts)
sf.write(a.out or a.wav, y, sr)
print(f"{a.wav}: {len(runs)} pauses shortened, -{cut / sr:.2f}s")
