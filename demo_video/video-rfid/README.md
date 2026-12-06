# MODA demo film, part 8: the RFID self-scan kiosk (HyperFrames)

The last part of the demo film (1:22), added after parts 0–7 in [`../video`](../video). It is its own
HyperFrames project so that the earlier parts stay as they are. The two renders are joined
without re-encoding (`tools/join.sh`), and the RFID part opens on the outro card that closes
part 7, so the cut between them does not show.

Delivered film: [`../output/moda_demo.mp4`](../output/moda_demo.mp4) (5:45): parts 0–7 (4:23), then this part.
`tools/join.sh` checks the join: frame counts add up (7881 + 2469), and every decoded frame of parts 0–7
in the joined file matches their own render. The last frame of part 7 and the first frame of part 8 are
the same card (SSIM 0.9998).

## What it shows

| Scene | What | Source |
| --- | --- | --- |
| s15 | How a tag is read: the tray's reader sends out radio, the tag answers with its EPC, the kiosk looks it up | Animation. The EPC on screen is the real tag registered to the Women's tweed jacket (AKN7029, Light Blue, XL). |
| s16 | The kiosk screen after the jacket is set down (price, other colours, sizes in this store), the simulator sheet, then "What goes with this?" | Stills of the real `/kiosk` page |
| s17 | When a read counts: rests on the tray ≥ 0.5 s and signal > −55 dBm. Set down → accepted; swiped past → ignored; stock on a rail → ignored | Animation. The times and the dBm value are read from the reader log of the capture run. |
| s18 | The real reader log, a second piece set down (the screen switches, both stay on the tray), a piece lifted | Stills of the real `/kiosk` page |
| s19 | Outro | |

## What is where

| Path | What |
| --- | --- |
| `narration.json` | The script: 5 scenes, 14 lines. Same voice as `../video`. |
| `tools/build.mjs` | Writes `index.html`, `compositions/s15…s19.html` and `compositions/captions.html` from the script, the voice lengths and `data/kiosk.json`. Scene timing (`TIMING`) and every beat are in it. |
| `tools/capture/cap-kiosk.mjs` | The capture run: drives `/kiosk` (1180×820, iPad landscape, at 2×) through its simulator and writes stills + `meta.json` (DOM boxes, reader log rows, the chat reply). |
| `data/kiosk.json` | That `meta.json`: what the kiosk showed at each step. |
| `tools/join.sh` | Joins `../video`'s render and this one into `../output/moda_demo.mp4`, and checks that the first part's frames are unchanged. |
| `assets/ui/` | The kiosk stills (2360×1640). |
| `assets/img/` | The two tagged jackets, from the catalogue's own photos. |

## Rebuild

```bash
# 0. capture (storefront on :3000 with KIOSK_SIMULATOR on, the default in development)
node tools/capture/cap-kiosk.mjs <out>        # from a folder with playwright installed; then
                                               # convert <out>/k*.png to assets/ui/*.jpg, copy <out>/meta.json to data/kiosk.json

# 1. voice: clone every line from the picked sample (same as ../video)
../video/.venv/bin/python tools/gen_voice.py narration.json assets/voice --device cpu \
  --ref-wav assets/voice/ref/picked_v1_female_warm_story.wav \
  --ref-text "Part eight: the RFID self-scan kiosk. Place a jacket on the tray, and the screen already knows which one it is."
PAUSE_MAX=0.4 PAUSE_PY=../video/.venv/bin/python MAX_TEMPO=1.12 bash ../video/tools/make_audio.sh voice

# 2. composition + music bed
node tools/build.mjs
MUSIC_A=../video/assets/music/happy-beats-business-moves-vol-12-by-ende-dot-app.mp3 bash ../video/tools/make_audio.sh music
node tools/build.mjs

# 3. check, render, join
npx hyperframes check
npx hyperframes render -o renders/moda_rfid.mp4
(cd ../video && npx hyperframes render -o renders/moda_part1.mp4)
bash tools/join.sh
```

## Honest notes

- **The reader is simulated; the tags are real.** No reader was connected while filming (the
  kiosk's top bar says "Reader not connected"). The kiosk's own simulator (`/kiosk`, *Simulate
  scan*) fed the reads: it reads a piece on the tray strongly about 8 times a second, a piece on a
  rail about a metre away weakly, and a swipe as four strong reads in 0.3 s. Every read goes
  through the same filter as a real reader's (`apps/storefront/public/kiosk.js`, `feed` /
  `settle`). The two EPCs typed into it, `E28069150000502A18A4CD8D` and
  `E28069150000402A18A4818D`, are real tags (`source: real`, last updated 2026-12-03) registered to the
  Women's tweed jacket (XL, Light Blue) and the Women's sun-protective jacket (L, Grey).
- **"Sizes in this store" counts registered tags.** Once any tag is registered, the kiosk counts
  the registered pieces, not the catalogue stock (`KIOSK_STOCK` auto). Only these two tags are
  registered, so every other size shows "sold out" and the held size shows "last one".
- **Timing.** From typing the EPC to the product screen took 1.5–2.0 s in the capture runs (the
  0.5 s rest rule included, with the voice model running on the same laptop). The script says
  "a moment later" rather than a number.
- **The reader log values** (rested 0.6–0.7 s, swept 0.3 s, weak −69 to −71 dBm) change a little
  from run to run because the simulator adds jitter. The film uses the run in `data/kiosk.json`.
- **The assistant's answer** to "What goes with this?" comes from the kiosk's own rules in the
  storefront (`lib/kiosk.ts`, `kioskAnswer`), not from the AI backend.
- **The animation in s17** shows the two rules with the log's numbers. The signal bars for the
  set-down and swiped pieces are only marked "strong" because the log does not print their dBm.
