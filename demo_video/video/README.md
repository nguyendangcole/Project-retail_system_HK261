# MODA demo film (HyperFrames)

The demo video for the AI Retail Assistant, made from the plan in [`../README.md`](../README.md).
Every screen in it is a still of the real storefront (`apps/storefront`) answering the real
AI backend (FastAPI + Qdrant Cloud + Ollama `qwen3:1.7b`), captured with Playwright. The
voice is VoxCPM2, run locally. RFID is left for a later cut (the outro teases it).

Rendered film: [`../output/moda_demo.mp4`](../output/moda_demo.mp4) (1920×1080, 30 fps, English voice + subtitles).

## What is where

| Path | What |
| --- | --- |
| `narration.json` | The script: 12 scenes, one entry per spoken line. Edit words here. |
| `tools/build.mjs` | Writes `index.html`, `compositions/s01…s12.html` and `compositions/captions.html` from the script, the voice lengths and the captures. Scene timing (`TIMING`) and every beat are in it. |
| `tools/gen_voice.py` | VoxCPM2 batch: designs one voice, clones it for every line (`assets/voice/*.wav`, `voice.json`). |
| `tools/make_audio.sh` | Voice clean-up (gentle tempo for slow lines, loudness −16 LUFS) → `assets/voice/final/`; music bed → `assets/music/bed.mp3`. |
| `data/captures.json` | What the storefront returned in each case (reply text, card titles and boxes) — the highlights are placed from it. |
| `assets/ui/` | The captured screens (2880×1620, a 1440×810 viewport at 2×). |
| `assets/samples/` | The case inputs from `../assets` (query and expected photos). |
| `assets/mosaic/` | 48 YODY studio/model photos for the opening wall. |

## Rebuild

```bash
# 1. voice (≈ 25 min on an M1 Pro CPU; MPS was far slower)
uv venv --python 3.11 .venv && uv pip install --python .venv/bin/python voxcpm soundfile
.venv/bin/python tools/gen_voice.py narration.json assets/voice --device cpu
bash tools/make_audio.sh voice

# 2. composition + music bed (the bed follows the film's length)
node tools/build.mjs
bash tools/make_audio.sh music

# 3. check, look, render
npx hyperframes check
npx hyperframes snapshot --at 10,60,120
npx hyperframes render -o ../output/moda_demo.mp4
```

Change one line of the script: edit `narration.json`, regenerate that line with
`gen_voice.py … --only s07_b`, then steps 1 (make_audio voice), 2 and 3.

## Honest notes from the capture run (2026-12-04)

- **Part 5 (mixed intent):** the live planner routes `RM03` to `policy`, not `mixed`. It does
  split the message into two sub-questions and answers both, but shows no product cards. The film
  says exactly that.
- **Part 7:** `M1_ATN7020` and `M4_014` did not return their target SKU in the live top-10, so the
  film uses M2, M3, M4 (kids), DiffColor and the limitation case, which did.
- **Part 3:** the budget is applied as a hard filter; size and colour are read from the sentence and
  ranked, so a few cards miss size L. The film only claims the price filter.

## Credits

Music: "Happy Beats / Business Moves" Vol. 1 and 12 by Sascha Ende, [ende.app](https://ende.app/en) (CC BY 4.0).
Sound effects: Kenney (CC0), via the `brag` skill. Voice: [VoxCPM2](https://github.com/OpenBMB/VoxCPM) (Apache-2.0).
Video: [HyperFrames](https://github.com/heygen-com/hyperframes) (Apache-2.0). Product photos: the YODY dataset.
