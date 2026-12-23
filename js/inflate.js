/* inflate.js — descompressor Deflate em JS puro, usado só como reserva quando o navegador não tem DecompressionStream
 * (Safari/iOS antigos). FNF.inflateJS(bytes, raw) → Uint8Array. raw=false espera o cabeçalho zlib (PNG); raw=true, deflate bruto (ZIP). */
'use strict';
(function (root) {
  const FNF = (root.FNF = root.FNF || {});
  const LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  const LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  const DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  const CLORD = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

  function build(lengths) { // tabela de Huffman canônica: contagem por tamanho + símbolos ordenados
    const count = new Uint16Array(16), syms = new Uint16Array(lengths.length);
    for (const l of lengths) count[l]++;
    count[0] = 0;
    const offs = new Uint16Array(16);
    for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1];
    for (let s = 0; s < lengths.length; s++) if (lengths[s]) syms[offs[lengths[s]]++] = s;
    return { count, syms };
  }
  let FIXED = null;
  function fixed() {
    if (!FIXED) {
      const l = new Uint8Array(288); l.fill(8, 0, 144); l.fill(9, 144, 256); l.fill(7, 256, 280); l.fill(8, 280, 288);
      FIXED = [build(l), build(new Uint8Array(30).fill(5))];
    }
    return FIXED;
  }

  function inflateJS(src, raw) {
    let pos = 0;
    if (!raw) { if (src.length < 6 || (src[0] & 15) !== 8 || ((src[0] << 8) | src[1]) % 31) throw new Error('zlib inválido'); pos = 2; }
    let bitBuf = 0, bitCnt = 0;
    const bits = (n) => {
      while (bitCnt < n) { if (pos >= src.length) throw new Error('fim inesperado dos dados'); bitBuf |= src[pos++] << bitCnt; bitCnt += 8; }
      const v = bitBuf & ((1 << n) - 1); bitBuf >>>= n; bitCnt -= n; return v;
    };
    const decode = (h) => {
      let code = 0, first = 0, index = 0;
      for (let len = 1; len < 16; len++) {
        code |= bits(1);
        const c = h.count[len];
        if (code - c < first) return h.syms[index + (code - first)];
        index += c; first += c; first <<= 1; code <<= 1;
      }
      throw new Error('código Huffman inválido');
    };
    let out = new Uint8Array(Math.max(1024, src.length * 4)), o = 0;
    const ensure = (n) => { if (o + n > out.length) { const nb = new Uint8Array(Math.max(out.length * 2, o + n)); nb.set(out.subarray(0, o)); out = nb; } };
    for (let last = 0; !last;) {
      last = bits(1);
      const type = bits(2);
      if (type === 0) {
        bitBuf = 0; bitCnt = 0;
        if (pos + 4 > src.length) throw new Error('bloco inválido');
        const len = src[pos] | (src[pos + 1] << 8);
        if ((len ^ 0xffff) !== (src[pos + 2] | (src[pos + 3] << 8))) throw new Error('bloco stored corrompido');
        pos += 4;
        if (pos + len > src.length) throw new Error('fim inesperado dos dados');
        ensure(len); out.set(src.subarray(pos, pos + len), o); o += len; pos += len;
      } else if (type === 1 || type === 2) {
        let lt, dt;
        if (type === 1) [lt, dt] = fixed();
        else {
          const nlen = bits(5) + 257, ndist = bits(5) + 1, ncode = bits(4) + 4;
          const cl = new Uint8Array(19);
          for (let i = 0; i < ncode; i++) cl[CLORD[i]] = bits(3);
          const ch = build(cl), lens = new Uint8Array(nlen + ndist);
          for (let i = 0; i < nlen + ndist;) {
            const sym = decode(ch);
            if (sym < 16) lens[i++] = sym;
            else {
              let prev = 0, rep;
              if (sym === 16) { if (!i) throw new Error('repetição inválida'); prev = lens[i - 1]; rep = 3 + bits(2); }
              else if (sym === 17) rep = 3 + bits(3); else rep = 11 + bits(7);
              if (i + rep > nlen + ndist) throw new Error('repetição inválida');
              while (rep--) lens[i++] = prev;
            }
          }
          lt = build(lens.subarray(0, nlen)); dt = build(lens.subarray(nlen));
        }
        for (;;) {
          const sym = decode(lt);
          if (sym < 256) { ensure(1); out[o++] = sym; }
          else if (sym === 256) break;
          else {
            const li = sym - 257; if (li >= 29) throw new Error('símbolo inválido');
            const len = LBASE[li] + bits(LEXT[li]);
            const di = decode(dt); if (di >= 30) throw new Error('distância inválida');
            const dist = DBASE[di] + bits(DEXT[di]);
            if (dist > o) throw new Error('distância além do início');
            ensure(len);
            for (let k = 0; k < len; k++, o++) out[o] = out[o - dist];
          }
        }
      } else throw new Error('tipo de bloco inválido');
    }
    return out.slice(0, o);
  }
  FNF.inflateJS = inflateJS;
})(typeof self !== 'undefined' ? self : globalThis);
