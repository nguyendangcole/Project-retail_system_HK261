# MODA demo film (HyperFrames)

The demo video for the AI Retail Assistant, made from the plan in [`../README.md`](../README.md)
(revision of 2026-12-04: dataset numbers, a pipeline name in every part, all nine Part 7 cases; M1 prompt
updated in #29). Every screen in it is a still of the real storefront (`apps/storefront`) answering the
real AI backend (FastAPI + Qdrant + Ollama `qwen3:1.7b`), captured with Playwright on 2026-12-06; Part 7
was captured again on 2026-12-07 after #30 (the storefront now always sends `mode=blend`). Part 8 explains
how the in-store RFID kiosk reads a tag, as an animation; the kiosk itself is shown on the real device
in the talk. The voice is VoxCPM2, run locally.

Rendered film: [`../output/moda_demo.mp4`](../output/moda_demo.mp4) (4:13, 1920×1080, 30 fps, English voice + subtitles).
The narrator is the voice the user picked by ear on 2026-12-06 (sample 2 of 12, "warm, expressive female
narrator"; the default of the `project-demo-video` skill). Every line is cloned from that sample.

**Pacing (review of the 3:59 cut, 2026-12-07).** The camera and the red boxes move as one: the camera
reaches its framing and settles, then the box appears, and the box fades out before the camera moves
on or the screen changes (`placeHighlights` in `tools/build.mjs`). Every box stays at least
0.5 s + 0.22 s a word of its label (min 1.3 s). UI beats may trail the words a little rather than be
cut short, and `node tools/build.mjs` reports any box shown too briefly, any beat running behind its
line and any spare time, so `TIMING` can be tuned from numbers.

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
| `data/rfid.json` | Part 8's facts: the real tag's EPC and product, the kiosk's read rule (rest ≥ 0.5 s, signal > −55 dBm) and the values from its reader log. From `tools/capture/cap-kiosk.mjs` (the `/kiosk` page driven by its simulator with two real registered tags). |
| `assets/img/` | The two tagged jackets, from the catalogue's own photos (Part 8). |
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
PAUSE_MAX=0.4 PAUSE_KEEP=0.3 PAUSE_PY=.venv/bin/python MAX_TEMPO=1.12 bash tools/make_audio.sh voice

# 2. composition + music bed (the bed follows the film's length)
node tools/build.mjs
MUSIC_A=assets/music/happy-beats-business-moves-vol-1-by-ende-dot-app.mp3 \
MUSIC_B=assets/music/happy-beats-business-moves-vol-12-by-ende-dot-app.mp3 bash tools/make_audio.sh music
node tools/build.mjs

# 3. check, look, render
npx hyperframes check
npx hyperframes snapshot --at 10,60,120
npx hyperframes render -o ../output/moda_demo.mp4
```

Change one line of the script: edit `narration.json`, regenerate that line with
`gen_voice.py … --only s07_b`, then steps 1 (make_audio voice), 2 and 3.

## Honest notes from the capture run (2026-12-06)

- **Part 7 since #30: always `blend`.** The storefront now sends every photo + text search with `mode=blend` (it used `auto`, which picked `rrf` for plain descriptions). The plan's table still lists `rrf` for M1_ATN7020, KCPJ25F038, M1_003 and M1_010; the film shows what the shop does now, one blended search, and no longer explains rank fusion. Qwen3 sets α = 0.7 for all nine cases.
- **Part 7, all nine cases, run live in the UI (2026-12-07).** M1_ATN7020 was shot again with the prompt "find me the top wearing" (the user's choice; the plan's table still lists "Find the red top the model is wearing."). **ATN7020 is card 3 and backend rank 3**, and its card shows the black studio photo (`DEN_10`), the same view as the expected image. With the "red top" prompt it was card 4, shown in red. The target is also in the UI's top 4 for M2_002 (card 2), M3_010 (card 3), M4_018 (card 2) and DiffColor (AKM7021, card 2). It is **not** for M4_014 (windbreakers come back; AKM7018 is not in the backend's top 12). The film labels that as a miss.
- **Limitation cases.** KCPJ25F038_f060: a very close puffer, PHK5001 (the plan's expected look-alike), is card 1; KCPJ25F038 is not in the backend's top 12. M1_003: the backend ranks APM7440 #2, behind one look-alike polo, but APM7440 is **sold out** in the shop's data, and the storefront drops unavailable products from photo-search cards, so the UI shows other polos. M1_010: the sibling BTN7005 is card 1 (backend #1); BTN7006 is not in the backend's top 12.
- **UI label bug.** The notice in every multimodal reply still reads "Multimodal search (auto)", even though the shop sends `blend`. The storefront reads `mode_used`/`alpha_used` (`apps/storefront/lib/assistant.ts`, `imageAnswer`), but the backend returns `mode`/`alpha`. The film takes the mode and α from the backend's response to the same request (`data/live_backend.json`, `tools/capture/direct.sh`, now also `mode=blend`).
- **Part 8 (RFID) is an animation of the principle.** The EPC on screen is the real tag registered to the Women's tweed jacket (AKN7029, Light Blue, XL). The rule (rest ≥ 0.5 s, signal > −55 dBm) is the kiosk's own (`public/kiosk.js`), and the three values (set down 0.6 s, swiped past 0.3 s, stock 1 m away −69 dBm) come from its reader log. They were captured with the kiosk's built-in simulator, with no reader connected, and the film says "simulated reads" under them.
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
