#!/bin/sh
# Compila libdeflate 1.23 (Eric Biggers, MIT) para WebAssembly e gera js/deflate_wasm.js (wasm em base64).
# Requer: clang (alvo wasm32), wasm-ld, git, python3.  Uso: tools/deflate-wasm/build.sh
set -e
HERE=$(cd "$(dirname "$0")" && pwd); OUT="$HERE/../../js/deflate_wasm.js"
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
git clone -q --depth 1 --branch v1.23 https://github.com/ebiggers/libdeflate.git "$W/ld"
L="$W/ld"
clang --target=wasm32 -O2 -ffreestanding -nostdlib -fno-builtin -mbulk-memory -w \
  -I"$HERE/../vorbis-wasm/include" -I"$L" -I"$L/lib" \
  -Wl,--no-entry -Wl,--allow-undefined -Wl,--strip-all -Wl,-z,stack-size=1048576 -Wl,--initial-memory=16777216 -Wl,--max-memory=2147483648 -Wl,--export-memory \
  "$L/lib/deflate_compress.c" "$L/lib/zlib_compress.c" "$L/lib/adler32.c" "$L/lib/utils.c" "$HERE/deflate_wrap.c" -o "$W/deflate.wasm"
python3 - "$W/deflate.wasm" "$OUT" <<'PY'
import base64, sys
b = open(sys.argv[1], 'rb').read()
open(sys.argv[2], 'w').write("/* GERADO por tools/deflate-wasm/build.sh — libdeflate 1.23 (Eric Biggers, MIT) compilado para WebAssembly. Não edite. */\n"
  "'use strict';\n(function (root) { (root.FNF = root.FNF || {}).DEFLATE_WASM_B64 = '" + base64.b64encode(b).decode() + "'; })(typeof self !== 'undefined' ? self : globalThis);\n")
print('wasm', len(b), 'bytes')
PY
