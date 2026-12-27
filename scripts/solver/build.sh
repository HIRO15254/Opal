#!/usr/bin/env bash
# Builds src/lib/review/tricks.wasm. Needs Docker; run it from anywhere.
#
# solver.cc and solver.h are from https://github.com/macroxue/bridge-solver (8297742), which may be
# used under the MIT license (LICENSE-MIT). Changed here:
# - Packer: the cards in play are moved together suit by suit in SIMD, once per trick.
# - What is remembered is bounded (MOST_PATTERNS), as a Worker has 128 MB.
# opal.cc is what the app calls; estimate.h and net.bin are ours too (net-deals.ts, net.py). The
# app's test compares the answers with bridge-dds.
set -euo pipefail

if [ -z "${EMSDK:-}" ]; then
  root="$(cd "$(dirname "$0")/../.." && (pwd -W 2>/dev/null || pwd))"
  MSYS_NO_PATHCONV=1 exec docker run --rm -v "$root:/opal" emscripten/emsdk:5.0.7 \
    bash /opal/scripts/solver/build.sh
fi

source="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
cd "$work"
flags=(-std=c++17 -O3 -msimd128 -msse4.2 -fno-exceptions -fno-rtti -Wno-everything)
emcc "${flags[@]}" -fprofile-instr-generate -sNODERAWFS=1 -sEXIT_RUNTIME=1 \
  -sALLOW_MEMORY_GROWTH -o train.js "$source/train.cc"
node train.js
"$EMSDK/upstream/bin/llvm-profdata" merge -o train.profdata default.profraw
emcc "${flags[@]}" -fprofile-instr-use=train.profdata -o tricks.wasm "$source/opal.cc" \
  --no-entry -sSTANDALONE_WASM -sALLOW_MEMORY_GROWTH -sINITIAL_MEMORY=16MB -sSTACK_SIZE=1MB \
  -sEXPORTED_FUNCTIONS=_hands_at,_trick_at,_tricks_at,_solve_cards,_solve_lead,_estimate_lead
cp tricks.wasm "$source/../../src/lib/review/tricks.wasm"
