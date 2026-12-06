#!/bin/bash
# Audio prep for a narrated demo film. Run from the video project folder:
#   bash make_audio.sh voice   # assets/voice/*.wav → assets/voice/final/<id>.mp3 + final.json
#   bash make_audio.sh music   # music bed the length of the film → assets/music/bed.mp3
#   bash make_audio.sh all
#
# voice: lines slower than TARGET_WPS words/s are sped up a little (pitch kept, at most
#        MAX_TEMPO), then two-pass loudnorm to -16 LUFS / -1.5 dBTP, mono mp3.
#        Needs assets/voice/voice.json (written by gen_voice.py) for each line's text.
# music: MUSIC_A then MUSIC_B (optional) crossfaded, cut to data/timeline.json "total",
#        held at BED_LEVEL under the voice and lifted to BED_LIFT after the last line
#        ("lastVoiceEnd"), faded in 0.4 s and out over the last 2.5 s.
#        BED_LEVEL 0.24 sat about 11 dB under a -16 LUFS voice with the ende.app tracks;
#        measure your own tracks (ebur128) and adjust.
#        PAUSE_MAX=0.4 first cuts every inner pause longer than that down to PAUSE_KEEP (0.3 s)
#        with compress_pauses.py (needs numpy + soundfile: PAUSE_PY=<voxcpm venv python>).
#        VoxCPM2 often pauses 0.6–0.7 s after a colon ("Part three: …").
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
cd "${PROJECT:-.}"
FF=${FF:-ffmpeg}
FP=${FP:-ffprobe}
PY=${PY:-python3}
TARGET_WPS=${TARGET_WPS:-2.9}
MAX_TEMPO=${MAX_TEMPO:-1.09}
BED_LEVEL=${BED_LEVEL:-0.24}
BED_LIFT=${BED_LIFT:-0.46}
PAUSE_MAX=${PAUSE_MAX:-}
PAUSE_KEEP=${PAUSE_KEEP:-0.3}
PAUSE_PY=${PAUSE_PY:-$PY}
what=${1:-all}

if [[ $what == voice || $what == all ]]; then
  mkdir -p assets/voice/final
  tmp=assets/voice/final.json.tmp
  echo "{" > "$tmp"
  first=1
  for f in assets/voice/*.wav; do
    id=$(basename "$f" .wav)
    [[ $id == _* ]] && continue   # reference takes (_ref_seed*.wav)
    out=assets/voice/final/$id.mp3
    src=assets/voice/.src_$id.wav
    cp "$f" "$src"
    if [[ -n $PAUSE_MAX ]]; then $PAUSE_PY "$HERE/compress_pauses.py" "$src" --max "$PAUSE_MAX" --keep "$PAUSE_KEEP" >/dev/null; fi
    dur=$($FP -v error -show_entries format=duration -of csv=p=0 "$src")
    tempo=$($PY -c "import json,re;v=json.load(open('assets/voice/voice.json'))['$id'];w=len(re.findall(r\"[A-Za-z0-9']+\",v['text']));r=w/$dur;print(round(min($MAX_TEMPO,$TARGET_WPS/r),3) if r<$TARGET_WPS else 1.0)")
    work=assets/voice/.work_$id.wav
    $FF -v error -y -i "$src" -af "atempo=$tempo" -ar 48000 "$work" 2>/dev/null || cp "$src" "$work"
    rm -f "$src"
    stats=$($FF -hide_banner -i "$work" -af "loudnorm=I=-16:TP=-1.5:LRA=7:print_format=json" -f null - 2>&1 | sed -n '/^{/,/^}/p')
    read -r I TP LRA TH OFF <<< "$(echo "$stats" | $PY -c 'import json,sys;d=json.load(sys.stdin);print(d["input_i"],d["input_tp"],d["input_lra"],d["input_thresh"],d["target_offset"])')"
    $FF -v error -y -i "$work" -af "loudnorm=I=-16:TP=-1.5:LRA=7:measured_I=$I:measured_TP=$TP:measured_LRA=$LRA:measured_thresh=$TH:offset=$OFF:linear=true,aresample=48000" -ac 1 -c:a libmp3lame -b:a 160k "$out"
    rm -f "$work"
    d=$($FP -v error -show_entries format=duration -of csv=p=0 "$out")
    [[ $first == 1 ]] || echo "," >> "$tmp"
    first=0
    printf '  "%s": {"file": "%s.mp3", "duration": %.3f, "tempo": %s}' "$id" "$id" "$d" "$tempo" >> "$tmp"
  done
  printf '\n}\n' >> "$tmp"
  mv "$tmp" assets/voice/final.json
  echo "voice: $(ls assets/voice/final/*.mp3 | wc -l | tr -d ' ') clips → assets/voice/final.json"
fi

if [[ $what == music || $what == all ]]; then
  : "${MUSIC_A:?set MUSIC_A to the main music file (e.g. assets/music/track-a.mp3)}"
  total=$($PY -c 'import json;print(json.load(open("data/timeline.json"))["total"])')
  lift=$($PY -c 'import json;print(json.load(open("data/timeline.json"))["lastVoiceEnd"])')
  fadeout=$($PY -c "print(max(0,$total-2.5))")
  env="volume='if(lt(t,${lift}),${BED_LEVEL},${BED_LEVEL}+(${BED_LIFT}-${BED_LEVEL})*min(1,(t-${lift})/0.9))':eval=frame,afade=t=in:st=0:d=0.4,afade=t=out:st=${fadeout}:d=2.5"
  if [[ -n "${MUSIC_B:-}" ]]; then
    lenA=$($FP -v error -show_entries format=duration -of csv=p=0 "$MUSIC_A")
    cutA=$($PY -c "print(max(1,$lenA-0.5))")
    $FF -v error -y -i "$MUSIC_A" -i "$MUSIC_B" -filter_complex "[0:a]aresample=48000,atrim=0:${cutA}[a];[1:a]aresample=48000[b];[a][b]acrossfade=d=4:c1=tri:c2=tri,atrim=0:${total},asetpts=N/SR/TB,${env}[m]" -map "[m]" -ac 2 -c:a libmp3lame -b:a 160k assets/music/bed.mp3
  else
    $FF -v error -y -stream_loop -1 -i "$MUSIC_A" -filter_complex "[0:a]aresample=48000,atrim=0:${total},asetpts=N/SR/TB,${env}[m]" -map "[m]" -ac 2 -c:a libmp3lame -b:a 160k assets/music/bed.mp3
  fi
  echo "music: bed $($FP -v error -show_entries format=duration -of csv=p=0 assets/music/bed.mp3)s (film ${total}s, lift at ${lift}s)"
fi
