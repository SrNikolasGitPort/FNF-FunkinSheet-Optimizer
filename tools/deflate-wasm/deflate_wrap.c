/* deflate_wrap.c — libc mínima + API de compressão Deflate (zlib / raw) sobre libdeflate (Eric Biggers, MIT) para o FunkinSheet Optimizer. */
#include <stddef.h>
#include <stdint.h>
#include "libdeflate.h"
#define EXPORT(n) __attribute__((export_name(n)))
/* ---------------------------------------------------------------- mini libc */
void *memcpy(void *d, const void *s, size_t n) { return __builtin_memcpy(d, s, n); }
void *memmove(void *d, const void *s, size_t n) { return __builtin_memmove(d, s, n); }
void *memset(void *d, int c, size_t n) { return __builtin_memset(d, c, n); }
int memcmp(const void *a, const void *b, size_t n) {
  const unsigned char *x = a, *y = b;
  for (size_t i = 0; i < n; i++) if (x[i] != y[i]) return x[i] - y[i];
  return 0;
}
size_t strlen(const char *s) { size_t n = 0; while (s[n]) n++; return n; }
int strcmp(const char *a, const char *b) { while (*a && *a == *b) { a++; b++; } return (unsigned char)*a - (unsigned char)*b; }
int strncmp(const char *a, const char *b, size_t n) {
  for (size_t i = 0; i < n; i++) { if (a[i] != b[i]) return (unsigned char)a[i] - (unsigned char)b[i]; if (!a[i]) return 0; }
  return 0;
}
char *strcat(char *d, const char *s) { char *r = d; while (*d) d++; while ((*d++ = *s++)) {} return r; }
void *memchr(const void *p, int c, size_t n) { const unsigned char *x = p; for (size_t i = 0; i < n; i++) if (x[i] == (unsigned char)c) return (void *)(x + i); return 0; }
void exit(int c) { (void)c; __builtin_trap(); }
char *strcpy(char *d, const char *s) { char *r = d; while ((*d++ = *s++)) {} return r; }

/* alocador por classes de tamanho (potências de 2) com listas livres */
extern unsigned char __heap_base;
static size_t heap_ptr = 0, heap_end = 0;
static void *freelist[48];
static void *bump(size_t n) {
  if (!heap_ptr) { heap_ptr = ((size_t)&__heap_base + 15) & ~(size_t)15; heap_end = (size_t)__builtin_wasm_memory_size(0) * 65536; }
  if (heap_ptr + n > heap_end) {
    size_t pages = (heap_ptr + n - heap_end + 65535) / 65536;
    if (__builtin_wasm_memory_grow(0, pages) == (size_t)-1) return 0;
    heap_end += pages * 65536;
  }
  void *p = (void *)heap_ptr; heap_ptr += n; return p;
}
EXPORT("malloc") void *malloc(size_t n) {
  if (!n) n = 1;
  size_t total = n + 16; int cls = 5;
  while (((size_t)1 << cls) < total) cls++;
  char *p;
  if (freelist[cls]) { p = freelist[cls]; freelist[cls] = *(void **)(p + 16); }
  else { p = bump((size_t)1 << cls); if (!p) return 0; }
  *(size_t *)p = (size_t)cls;
  return p + 16;
}
EXPORT("free") void free(void *q) {
  if (!q) return;
  char *p = (char *)q - 16; size_t cls = *(size_t *)p;
  *(void **)q = freelist[cls]; freelist[cls] = p;
}
void *calloc(size_t a, size_t b) { size_t n = a * b; void *p = malloc(n); if (p) memset(p, 0, n); return p; }
void *realloc(void *q, size_t n) {
  if (!q) return malloc(n);
  size_t cap = ((size_t)1 << *(size_t *)((char *)q - 16)) - 16;
  if (n <= cap) return q;
  void *r = malloc(n); if (!r) return 0;
  memcpy(r, q, cap); free(q); return r;
}

/* fmt: 0 = zlib (PNG), 1 = deflate bruto (ZIP). Retorna bytes escritos ou 0 se não coube. */
EXPORT("df_compress") size_t df_compress(int level, int fmt, const void *in, size_t n, void *out, size_t cap) {
  struct libdeflate_compressor *c = libdeflate_alloc_compressor(level);
  if (!c) return 0;
  size_t r = fmt ? libdeflate_deflate_compress(c, in, n, out, cap) : libdeflate_zlib_compress(c, in, n, out, cap);
  libdeflate_free_compressor(c);
  return r;
}
EXPORT("df_bound") size_t df_bound(int fmt, size_t n) {
  struct libdeflate_compressor *c = libdeflate_alloc_compressor(1);
  size_t r = fmt ? libdeflate_deflate_compress_bound(c, n) : libdeflate_zlib_compress_bound(c, n);
  libdeflate_free_compressor(c); return r;
}
