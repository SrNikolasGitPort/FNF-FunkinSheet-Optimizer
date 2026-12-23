/* deflate.js — compressão Deflate mais forte que a nativa do navegador (libdeflate 1.23, Eric Biggers, MIT, compilada para WebAssembly; ver deflate_wasm.js).
 * FNF.deflateBest(bytes, raw) → Uint8Array | null  (null = indisponível: quem chama usa a compressão nativa).
 * Gera zlib (PNG) ou deflate bruto (ZIP) 100% compatível; o conteúdo descomprimido é idêntico, só o arquivo fica menor. */
'use strict';
(function (root) {
  const FNF = (root.FNF = root.FNF || {});
  let inst = null;
  function b64ToBytes(b64) {
    if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
    const bin = atob(b64), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  async function getInst() {
    if (!inst) inst = (async () => {
      if (!FNF.DEFLATE_WASM_B64) return null;
      const m = await WebAssembly.compile(b64ToBytes(FNF.DEFLATE_WASM_B64));
      return (await WebAssembly.instantiate(m, {})).exports;
    })().catch(() => null);
    return inst;
  }
  async function deflateBest(bytes, raw, lvl) {
    const x = await getInst(); if (!x || !bytes.length) return null;
    try {
      const n = bytes.length, level = lvl || (n <= 6 * 1024 * 1024 ? 12 : n <= 24 * 1024 * 1024 ? 9 : 6);
      const fmt = raw ? 1 : 0, cap = x.df_bound(fmt, n);
      const pin = x.malloc(n), pout = x.malloc(cap);
      if (!pin || !pout) { if (pin) x.free(pin); if (pout) x.free(pout); return null; }
      new Uint8Array(x.memory.buffer, pin, n).set(bytes);
      const w = x.df_compress(level, fmt, pin, n, pout, cap);
      const out = w ? new Uint8Array(x.memory.buffer, pout, w).slice() : null;
      x.free(pin); x.free(pout);
      return out;
    } catch (e) { return null; }
  }
  FNF.deflateBest = deflateBest;
})(typeof self !== 'undefined' ? self : globalThis);
