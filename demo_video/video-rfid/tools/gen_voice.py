"""Generate the narration with VoxCPM2 from narration.json.

One designed voice is made first (the reference line), then every other line is
cloned from it ("ultimate cloning": reference audio + its transcript) so the
whole film keeps one voice. Each clip is checked for a plausible speaking rate
and regenerated with another seed when it is off.

Usage: python gen_voice.py <narration.json> <out_dir> [--device cpu] [--only id,id]
       [--ref-wav sample.wav --ref-text "what the sample says"]
Writes <out_dir>/<line id>.wav (48 kHz mono) and <out_dir>/voice.json (durations).

--ref-wav: clone every line, the reference line too, from a sample the user picked by ear
(e.g. one of several designed voices). A fresh design run gives a different take from the
one they heard, so clone from the exact sample instead.
"""
import argparse
import json
import os
import re
import time

import numpy as np
import soundfile as sf
import torch
from voxcpm import VoxCPM

ap = argparse.ArgumentParser()
ap.add_argument("narration")
ap.add_argument("out")
ap.add_argument("--device", default="cpu")
ap.add_argument("--only", default="")
ap.add_argument("--ref-seeds", default="7,42,1234")
ap.add_argument("--ref-wav", default="")
ap.add_argument("--ref-text", default="")
args = ap.parse_args()

os.makedirs(args.out, exist_ok=True)
nar = json.load(open(args.narration))
lines = [l for s in nar["scenes"] for l in s["lines"]]
only = set(filter(None, args.only.split(",")))
ref_id = nar["voice"]["reference_line"]
design = nar["voice"]["design"]
meta_path = os.path.join(args.out, "voice.json")
meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}

t0 = time.time()
model = VoxCPM.from_pretrained("openbmb/VoxCPM2", load_denoiser=False, optimize=False, device=args.device)
SR = model.tts_model.sample_rate
print(f"model loaded in {time.time() - t0:.0f}s, sr={SR}", flush=True)


def words(text):
    return len(re.findall(r"[A-Za-z0-9']+", text))


def trim(wav, thr=0.006, pad=0.06):
    """Trim leading/trailing near-silence, keep a short pad."""
    a = np.abs(wav)
    idx = np.where(a > thr)[0]
    if len(idx) == 0:
        return wav
    s = max(0, idx[0] - int(pad * SR))
    e = min(len(wav), idx[-1] + int(pad * SR))
    return wav[s:e]


def plausible(text, wav):
    dur = len(wav) / SR
    rate = words(text) / max(dur, 0.1)
    peak = float(np.max(np.abs(wav))) if len(wav) else 0
    return 1.6 <= rate <= 4.0 and peak > 0.05, dur, rate


def gen(text, seed, **kw):
    torch.manual_seed(seed)
    np.random.seed(seed)
    wav = model.generate(text=text, cfg_value=2.0, inference_timesteps=10, **kw)
    return trim(np.asarray(wav, dtype=np.float32))


ref_line = next(l for l in lines if l["id"] == ref_id)
ref_path = os.path.join(args.out, f"{ref_id}.wav")
prompt_text = ref_line["text"]
if args.ref_wav:
    # the picked sample is the voice: trim it and clone every line from it
    ref_path = os.path.join(args.out, "_ref_picked.wav")
    w, sr = sf.read(args.ref_wav, dtype="float32")
    sf.write(ref_path, trim(w if w.ndim == 1 else w.mean(axis=1)), sr)
    prompt_text = args.ref_text
    ref_id = None
elif not os.path.exists(ref_path) or (only and ref_id in only):
    best = None
    for seed in [int(s) for s in args.ref_seeds.split(",")]:
        t = time.time()
        wav = gen(design + ref_line["text"], seed)
        ok, dur, rate = plausible(ref_line["text"], wav)
        print(f"ref seed={seed} dur={dur:.2f}s rate={rate:.2f} w/s ok={ok} ({time.time() - t:.0f}s)", flush=True)
        sf.write(os.path.join(args.out, f"_ref_seed{seed}.wav"), wav, SR)
        # prefer a rate near 2.5 words/s (clear narration)
        score = abs(rate - 2.4) + (0 if ok else 10)
        if best is None or score < best[0]:
            best = (score, seed, wav, dur)
    sf.write(ref_path, best[2], SR)
    meta[ref_id] = {"file": f"{ref_id}.wav", "duration": round(best[3], 3), "seed": best[1], "text": ref_line["text"]}
    json.dump(meta, open(meta_path, "w"), indent=2)
    print(f"reference voice: seed {best[1]}", flush=True)

for line in lines:
    lid, text = line["id"], line["text"]
    if lid == ref_id:
        continue
    if only and lid not in only:
        continue
    if not only and lid in meta and os.path.exists(os.path.join(args.out, f"{lid}.wav")):
        continue
    t = time.time()
    chosen = None
    for attempt, seed in enumerate([11, 23, 37]):
        wav = gen(text, seed, prompt_wav_path=ref_path, prompt_text=prompt_text)
        ok, dur, rate = plausible(text, wav)
        print(f"{lid} seed={seed} dur={dur:.2f}s rate={rate:.2f} ok={ok}", flush=True)
        if chosen is None or (ok and not chosen[0]) or (ok == chosen[0] and abs(rate - 2.5) < abs(chosen[3] - 2.5)):
            chosen = (ok, wav, dur, rate, seed)
        if ok:
            break
    ok, wav, dur, rate, seed = chosen
    sf.write(os.path.join(args.out, f"{lid}.wav"), wav, SR)
    meta[lid] = {"file": f"{lid}.wav", "duration": round(dur, 3), "seed": seed, "rate": round(rate, 2), "ok": ok, "text": text}
    json.dump(meta, open(meta_path, "w"), indent=2)
    print(f"✓ {lid} {dur:.2f}s in {time.time() - t:.0f}s", flush=True)

print(f"all done in {time.time() - t0:.0f}s", flush=True)
