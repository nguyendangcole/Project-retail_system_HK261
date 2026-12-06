#!/bin/bash
# The same requests the storefront sends (multimodal: mode=blend since #30), made straight to the AI backend, to record what it
# decided (route/plan, fusion mode, α, detection box, top-12 ids) for each case in the film.
#   bash tools/capture/direct.sh <out dir>     (run from demo_video/, backend on localhost:8000)
set -euo pipefail
OUT=${1:?out dir}; mkdir -p "$OUT"; B=${BACKEND:-http://localhost:8000}
cd "$(dirname "$0")/../../.."   # demo_video/
mm() { curl -s -m 300 -X POST "$B/api/v1/search/multimodal" -F file=@"assets/$2" -F "query=$3" -F mode=blend -F top_k=12 -F use_detection=true > "$OUT/$1.json"; echo "✓ $1"; }
img() { curl -s -m 300 -X POST "$B/api/v1/search/image" -F file=@"assets/$2" -F top_k=12 -F use_detection=true > "$OUT/$1.json"; echo "✓ $1"; }
chat() { python3 -c 'import json,sys;print(json.dumps({"query":sys.argv[1]}))' "$2" | curl -s -m 300 -X POST "$B/api/v1/chat" -H 'content-type: application/json' -d @- > "$OUT/chat_$1.json"; echo "✓ chat $1"; }
img img007 image_search/query/M1_007_query_BCSP25F020_SV012_01.jpg
mm m1 multimodal/query/M1_ATN7020_DDO_01.jpg "Find the red top the model is wearing."
mm m2 multimodal/query/M2_002_query_ACN6010_GXM_01.jpg "Find a similar women's sun protection jacket but in blue color."
mm m3 multimodal/query/M3_010_query_AKM7018_DEN_10.jpg "Same black style and polyester fabric, but as a jacket."
mm m4a multimodal/query/M4_014_query_AKM5037_XTH_01.jpg "Find a similar item but in black color, designed as a bomber jacket."
mm m4b multimodal/query/M4_018_query_AKM7015_TIT_12.jpg "Find a similar item but in black color, designed as a jacket, tailored for kids."
mm diff multimodal/query/DiffColor_query_AKM7018_DEN_10.jpg "Find me a similar product but in a different color"
mm limit multimodal/query/KCPJ25F038_f060.jpg "Find a similar black hooded puffer jacket for kids."
mm m1003 multimodal/query/M1_003_query_APM7440.jpg "Find the black polo shirt the model is wearing."
mm m1010 multimodal/query/M1_010_query_BTN7006.jpg "Find the dark blue lounge set the model is wearing."
chat RC01 "Hello! Can you help me?"
chat Q01 "How many days do I have to return or exchange full-price items?"
chat C9 "Find me a Black Men's polo shirt in size L under 350,000 VND"
chat B1a "What should I wear to a job interview?"
chat B1b "What should I wear for the picnic"
chat CL1 "I want to look better, recommend me something."
chat RM03 "Do you have men's polo shirts, and how many days do I have to return full-price items?"
