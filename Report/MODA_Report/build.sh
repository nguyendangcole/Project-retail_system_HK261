#!/usr/bin/env bash
# Build main.pdf: XeLaTeX -> Biber -> makeglossaries -> XeLaTeX x2
# Usage: ./build.sh            (from any folder)
# On Overleaf: Menu -> Compiler: XeLaTeX (Overleaf runs biber/glossaries itself).
set -euo pipefail
cd "$(dirname "$0")"
export PATH="/Library/TeX/texbin:$PATH"

run_tex() {
  xelatex -interaction=nonstopmode -halt-on-error main.tex > /dev/null \
    || { grep -nA3 "^!" main.log | head -n 20; exit 1; }
}

run_biber() {
  biber main > /dev/null 2>&1 && return 0
  # TeX Live's universal macOS biber sometimes fails to unpack itself;
  # extract the slice for this CPU once and run it directly.
  local dir="${TMPDIR:-/tmp}/biber-thin"
  local bin="$dir/biber-$(uname -m)"
  if [ ! -x "$bin" ]; then
    mkdir -p "$dir"
    /usr/bin/lipo "$(command -v biber)" -thin "$(uname -m)" -output "$bin"
  fi
  TMPDIR="$dir" PAR_GLOBAL_TMPDIR="$dir" "$bin" main > /dev/null
}

run_tex
run_biber
makeglossaries main > /dev/null
run_tex
run_tex
echo "OK: $(pwd)/main.pdf ($(grep -o 'Output written on main.pdf ([0-9]* pages' main.log | grep -o '[0-9]* pages'))"
