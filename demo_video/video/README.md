# MODA demo film (HyperFrames)

The demo video for the AI Retail Assistant, made from the plan in [`../README.md`](../README.md)
(revision of 2026-12-04: dataset numbers, a pipeline name in every part, all nine Part 7 cases).
Every screen in it is a still of the real storefront (`apps/storefront`) answering the real AI
backend (FastAPI + Qdrant + Ollama `qwen3:1.7b`), captured with Playwright on 2026-12-06. The
voice is VoxCPM2, run locally. Part 8, the RFID kiosk, is a separate project in
[`../video-rfid`](../video-rfid), joined after this one's outro.

Rendered: parts 0–7, 4:23, 1920×1080, 30 fps, English voice + subtitles. They are the first 4:23 of
[`../output/moda_demo.mp4`](../output/moda_demo.mp4), joined there with part 8 from [`../video-rfid`](../video-rfid).
The voice was replaced on 2026-12-06 by one the user picked by ear (sample 2 of 12, "warm, expressive
female narrator"). Every line was cloned from that sample. Scenes, words and visuals are unchanged, but
the new voice reads faster, so the scenes start earlier (4:30 → 4:23).

## What is where

| Path | What |
| --- | --- |
| `narration.json` | The script: 14 scenes, one entry per spoken line. Edit words here. |
| `tools/build.mjs` | Writes `index.html`, `compositions/s01…s14.html` and `compositions/captions.html` from the script, the voice lengths and the captures. Scene timing (`TIMING`) and every beat are in it. |
| `tools/capture/` | The capture run: `capture-v2.mjs` (every case through the UI, stills + DOM boxes), `extra-v2.mjs` (header icons, a product page), `direct.sh` (the same requests sent straight to the backend). |
| `tools/captures-from-meta.mjs` | Turns a capture run into `data/captures.json` and `data/live_backend.json`. |
| `data/captures.json` | What the storefront showed in each case (reply text, card SKUs, boxes). Its `live` block holds the backend facts the film states (route, fusion mode, α, ranks). |
| `data/live_backend.json` | What the backend returned for the same requests: plans, sources, fusion mode, α, detection box, top-12 ids. |
| `tools/gen_voice.py` | VoxCPM2 batch: clones every line from the picked voice sample (`--ref-wav`), or designs one voice first (`assets/voice/*.wav`, `voice.json`). |
| `assets/voice/ref/` | The picked voice: sample 2 of 12, chosen by ear on 2026-12-06 (`narration.json → voice`). |
| `tools/make_audio.sh` | Voice clean-up (gentle tempo for slow lines, loudness −16 LUFS) → `assets/voice/final/`; music bed → `assets/music/bed.mp3`. |
| `assets/ui/` | The captured screens (2880×1620, a 1440×810 viewport at 2×). |
| `assets/samples/` | The case inputs from `../assets` (query and expected photos). |
| `assets/mosaic/` | 48 YODY studio/model photos for the opening wall. |

## Rebuild

```bash
# 0. capture (storefront on :3000, backend on :8000, warmed up; a placeholder account)
cd /path/to/scratch && npm i playwright && npx playwright install chromium   # once, outside the repo
DEMO_PASS=… node tools/capture/capture-v2.mjs <out> ../assets && node tools/capture/extra-v2.mjs <out>
bash tools/capture/direct.sh <direct>
node tools/captures-from-meta.mjs <out>/meta.json <direct>      # then convert <out>/*.png to assets/ui/*.jpg

# 1. voice (≈ 1–3 min a line on an M1 Pro CPU; MPS was far slower)
uv venv --python 3.11 .venv && uv pip install --python .venv/bin/python voxcpm soundfile
.venv/bin/python tools/gen_voice.py narration.json assets/voice --device cpu \
  --ref-wav assets/voice/ref/picked_v1_female_warm_story.wav \
  --ref-text "Part eight: the RFID self-scan kiosk. Place a jacket on the tray, and the screen already knows which one it is."
PAUSE_MAX=0.4 PAUSE_PY=.venv/bin/python MAX_TEMPO=1.12 bash tools/make_audio.sh voice

# 2. composition + music bed (the bed follows the film's length)
node tools/build.mjs
MUSIC_A=assets/music/happy-beats-business-moves-vol-1-by-ende-dot-app.mp3 \
MUSIC_B=assets/music/happy-beats-business-moves-vol-12-by-ende-dot-app.mp3 bash tools/make_audio.sh music
node tools/build.mjs

# 3. check, look, render
npx hyperframes check
npx hyperframes snapshot --at 10,60,120
npx hyperframes render -o renders/moda_part1.mp4     # then ../video-rfid: render part 8 and tools/join.sh
```

Change one line of the script: edit `narration.json`, regenerate that line with
`gen_voice.py … --only s07_b`, then steps 1 (make_audio voice), 2 and 3.

## Honest notes from the capture run (2026-12-06)

- **Part 7, all nine cases, run live in the UI.** The target is in the UI's top 4 for M2_002 (card 2), M3_010 (card 3), M4_018 (card 2) and DiffColor (AKM7021, card 2). It is **not** for M1_ATN7020 (red tops come back; ATN7020 is not in the backend's top 12 either) or M4_014 (windbreakers come back; AKM7018 is not in the backend's top 12). The film labels both as misses.
- **Limitation cases.** KCPJ25F038_f060: the backend ranks the target #11 of 12. The UI's top 4 is MCPJ26F011, WCPJ26F011, PHN4000 and MCPJ26F008; the plan's PHK5001 did not appear. M1_003: the backend ranks APM7440 #4, behind three look-alike polos, but APM7440 is **sold out** in the shop's data, and the storefront drops unavailable products from photo-search cards, so the UI shows MCPO25S045 in its place. M1_010: BTN7006 is not in the backend's top 12; its sibling BTN7005 ranks #5. The UI shows four other lounge sets.
- **Auto router.** The mode matches the plan: `rrf` for M1_ATN7020, KCPJ25F038, M1_003 and M1_010; `blend` for M2, M3, both M4 cases and DiffColor. Qwen3 chose α = 0.7 for every blend case, so the film states only that value.
- **UI label bug.** The notice in every multimodal reply reads "Multimodal search (auto)". The storefront reads `mode_used`/`alpha_used` (`apps/storefront/lib/assistant.ts`, `imageAnswer`), but the backend returns `mode`/`alpha`. The film takes the router's choice from the backend's response to the same request (`data/live_backend.json`), and it is labelled that way.
- **Part 5.** RM03 still gets the `policy` route. The planner splits it into two sub-questions and one reply answers both, with a policy link but no product cards. The film says so on screen.
- **Part 6.** The live Grounding DINO box covers the whole figure (generic prompt, confidence 0.56), and the film draws that box. The matched view for BCSP25F020 is the khaki studio photo (`SK002_01`), which is why the card is khaki.
- **Part 2.** The answers follow the MODA handbook from #26. Q2: exchange only, within 14 days. Q3: no change-of-mind return, and the 90-day fault warranty still applies. Q1's top chunks were §2.4, §2.6, §2.6 and §2.1; §2.1 (return window) holds the 30-day rule and is the one highlighted. The first cut's "hit@5 = 95%" badge was dropped, because it was not re-measured.
- **Part 3.** The budget is applied as a hard filter (all four cards are ≤ 350,000₫). Size and colour are ranked, not filtered. The picnic's three planner queries (multi-query translation) come from a direct `/chat` call, and the planner is an LLM, so the UI's own call may have worded them differently.
- **Part 4, turn 2.** The first card is a men's fleece jacket at 289,500₫. Cards 2–3 are women's windbreakers, because gender is not hard-filtered. The film highlights only the first card.
- **Part 0.** The assistant opens from the floating chat bubble at the bottom left, not from a header icon, and the script says "chat bubble".

## Credits

Music: "Happy Beats / Business Moves" Vol. 1 and 12 by Sascha Ende, [ende.app](https://ende.app/en) (CC BY 4.0).
Sound effects: Kenney (CC0), via the `brag` skill. Voice: [VoxCPM2](https://github.com/OpenBMB/VoxCPM) (Apache-2.0).
Video: [HyperFrames](https://github.com/heygen-com/hyperframes) (Apache-2.0). Product photos: the YODY dataset.
