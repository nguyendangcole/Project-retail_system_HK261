#!/bin/bash
# Join the two renders into the delivered film, without re-encoding either:
#   ../video       parts 0–7 (the 4:30 film)      → ../video/renders/moda_part1.mp4
#   ../video-rfid  part 8, the RFID kiosk (≤ 1:30) → renders/moda_rfid.mp4
# The RFID part starts on the outro card that ends part 1, so the join shows no cut.
# Both are rendered by the same HyperFrames version and quality (h264 High yuv420p 1920×1080
# 30 fps, AAC 48 kHz stereo), so the concat demuxer can copy the streams. The script checks that
# every decoded frame of the first part in the joined file is identical to its own render.
#
#   bash tools/join.sh [part1.mp4] [rfid.mp4] [out.mp4]      (run from demo_video/video-rfid)
set -euo pipefail
cd "$(dirname "$0")/.."
P1=${1:-../video/renders/moda_part1.mp4}
P2=${2:-renders/moda_rfid.mp4}
OUT=${3:-../output/moda_demo.mp4}
FP=${FP:-ffprobe}
FF=${FF:-ffmpeg}

sig() { $FP -v error -show_entries stream=codec_name,profile,width,height,pix_fmt,r_frame_rate,time_base,sample_rate,channels -of csv=p=0 "$1"; }
if [[ "$(sig "$P1")" != "$(sig "$P2")" ]]; then
  echo "stream parameters differ:"; echo "  $P1: $(sig "$P1" | tr '\n' ' ')"; echo "  $P2: $(sig "$P2" | tr '\n' ' ')"; exit 1
fi

list=$(mktemp -t joinlist).txt
printf "file '%s'\nfile '%s'\n" "$(cd "$(dirname "$P1")" && pwd)/$(basename "$P1")" "$(cd "$(dirname "$P2")" && pwd)/$(basename "$P2")" > "$list"
mkdir -p "$(dirname "$OUT")"
$FF -v error -y -f concat -safe 0 -i "$list" -map 0 -c copy -movflags +faststart "$OUT"
rm -f "$list"

d1=$($FP -v error -show_entries format=duration -of csv=p=0 "$P1")
d2=$($FP -v error -show_entries format=duration -of csv=p=0 "$P2")
d=$($FP -v error -show_entries format=duration -of csv=p=0 "$OUT")
n1=$($FP -v error -select_streams v -count_packets -show_entries stream=nb_read_packets -of csv=p=0 "$P1" | tr -d ' ')
n2=$($FP -v error -select_streams v -count_packets -show_entries stream=nb_read_packets -of csv=p=0 "$P2" | tr -d ' ')
n=$($FP -v error -select_streams v -count_packets -show_entries stream=nb_read_packets -of csv=p=0 "$OUT" | tr -d ' ')
# part 1, unchanged: compare the decoded frames (the concat copies the packets, but adds the
# second file's SPS/PPS to the first keyframe, so its packet bytes differ while the picture does not)
a=$($FF -v error -i "$P1" -map 0:v -f framemd5 - | grep -v '^#' | awk -F, '{print $NF}' | md5)
b=$($FF -v error -i "$OUT" -map 0:v -frames:v "$n1" -f framemd5 - | grep -v '^#' | awk -F, '{print $NF}' | md5)
echo "part 1 ${d1}s + part 8 ${d2}s → $OUT ${d}s ($(du -h "$OUT" | cut -f1)), frames $n1 + $n2 = $n"
[[ "$n" == "$((n1 + n2))" ]] || { echo "frame count differs"; exit 1; }
if [[ "$a" == "$b" ]]; then echo "part 1 in the joined film: every decoded frame identical to its render ($n1 frames)"; else echo "part 1 frames differ from its render"; exit 1; fi
