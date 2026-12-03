#!/bin/bash
# Audio prep for the MODA demo film.
#   1. voice: trims, loudness-normalises (-16 LUFS, -1.5 dBTP) and encodes every VoxCPM2 clip,
#      writing assets/voice/final/<id>.mp3 and assets/voice/final.json (real durations).
#   2. music: two "Happy Beats / Business Moves" tracks (Sascha Ende, ende.app, CC BY 4.0)
#      crossfaded into one bed the length of the film, sitting under the voice and lifting
#      for the end card (assets/music/bed.mp3).
# Run from the project folder: bash tools/make_audio.sh [voice|music|all]
set -euo pipefail
cd "$(dirname "$0")/.."
FF=${FF:-/opt/homebrew/bin/ffmpeg}
FP=${FP:-/opt/homebrew/bin/ffprobe}
what=${1:-all}

if [[ $what == voice || $what == all ]]; then
  mkdir -p assets/voice/final
  echo "{" > assets/voice/final.json.tmp
  first=1
  for f in assets/voice/s*_*.wav; do
    id=$(basename "$f" .wav)
    out=assets/voice/final/$id.mp3
    # slow lines (< 2.9 words/s) are sped up a little (pitch kept, at most 9%)
    tempo=$(/usr/bin/python3 -c "import json,re;v=json.load(open('assets/voice/voice.json'))['$id'];w=len(re.findall(r\"[A-Za-z0-9']+\",v['text']));r=w/v['duration'];print(round(min(1.09,2.9/r),3) if r<2.9 else 1.0)")
    $FF -v error -y -i "$f" -af "atempo=$tempo" -ar 48000 assets/voice/.work_$id.wav 2>/dev/null || cp "$f" assets/voice/.work_$id.wav
    f=assets/voice/.work_$id.wav
    # two-pass loudnorm for an even level across clips
    stats=$($FF -hide_banner -i "$f" -af "loudnorm=I=-16:TP=-1.5:LRA=7:print_format=json" -f null - 2>&1 | sed -n '/^{/,/^}/p')
    ii=$(echo "$stats" | /usr/bin/python3 -c 'import json,sys;d=json.load(sys.stdin);print(d["input_i"],d["input_tp"],d["input_lra"],d["input_thresh"],d["target_offset"])')
    read -r I TP LRA TH OFF <<< "$ii"
    $FF -v error -y -i "$f" -af "loudnorm=I=-16:TP=-1.5:LRA=7:measured_I=$I:measured_TP=$TP:measured_LRA=$LRA:measured_thresh=$TH:offset=$OFF:linear=true,aresample=48000" -ac 1 -c:a libmp3lame -b:a 160k "$out"
    d=$($FP -v error -show_entries format=duration -of csv=p=0 "$out")
    [[ $first == 1 ]] || echo "," >> assets/voice/final.json.tmp
    first=0
    printf '  "%s": {"file": "%s.mp3", "duration": %.3f, "tempo": %s}' "$id" "$id" "$d" "$tempo" >> assets/voice/final.json.tmp
    rm -f assets/voice/.work_$id.wav
  done
  echo "" >> assets/voice/final.json.tmp
  echo "}" >> assets/voice/final.json.tmp
  mv assets/voice/final.json.tmp assets/voice/final.json
  echo "voice: $(ls assets/voice/final/*.mp3 | wc -l | tr -d ' ') clips"
fi

if [[ $what == music || $what == all ]]; then
  total=$(/usr/bin/python3 -c 'import json;print(json.load(open("data/timeline.json"))["total"])')
  lift=$(/usr/bin/python3 -c 'import json;print(json.load(open("data/timeline.json"))["lastVoiceEnd"])')
  A=assets/music/happy-beats-business-moves-vol-1-by-ende-dot-app.mp3
  B=assets/music/happy-beats-business-moves-vol-12-by-ende-dot-app.mp3
  # bed level 0.24 under the voice, rising to 0.46 after the last line, fading out over the last 2.5 s
  $FF -v error -y -i "$A" -i "$B" -filter_complex "\
[0:a]aresample=48000,atrim=0:163.5[a];[1:a]aresample=48000[b];\
[a][b]acrossfade=d=4:c1=tri:c2=tri,atrim=0:${total},asetpts=N/SR/TB,\
volume='if(lt(t,${lift}),0.24,0.24+0.22*min(1,(t-${lift})/0.9))':eval=frame,\
afade=t=in:st=0:d=0.4,afade=t=out:st=$(/usr/bin/python3 -c "print(max(0,${total}-2.5))"):d=2.5[m]" \
    -map "[m]" -ac 2 -c:a libmp3lame -b:a 160k assets/music/bed.mp3
  echo "music: bed $(${FP} -v error -show_entries format=duration -of csv=p=0 assets/music/bed.mp3)s (film ${total}s, lift at ${lift}s)"
fi
