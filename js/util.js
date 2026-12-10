'use strict';
// ---------- math / rng helpers ----------
const TAU = Math.PI * 2;
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
let RNG = Math.random;
const rand = (a = 0, b = 1) => a + (b - a) * RNG();
const randi = (a, b) => Math.floor(rand(a, b + 1));
const pick = arr => arr[Math.floor(RNG() * arr.length)];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function angDiff(a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
function gauss() { return (RNG() + RNG() + RNG() - 1.5) / 0.5; }

// 2D gradient noise
function makeNoise(seed) {
  const r = mulberry32(seed);
  const p = new Uint8Array(512);
  const base = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [base[i], base[j]] = [base[j], base[i]]; }
  for (let i = 0; i < 512; i++) p[i] = base[i & 255];
  const g = (h, x, y) => { switch (h & 7) { case 0: return x + y; case 1: return -x + y; case 2: return x - y; case 3: return -x - y; case 4: return x; case 5: return -x; case 6: return y; default: return -y; } };
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
  function n2(x, y) {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255;
    x -= Math.floor(x); y -= Math.floor(y);
    const u = fade(x), v = fade(y);
    const a = p[X] + Y, b = p[X + 1] + Y;
    return lerp(lerp(g(p[a], x, y), g(p[b], x - 1, y), u), lerp(g(p[a + 1], x, y - 1), g(p[b + 1], x - 1, y - 1), u), v) * 0.7 + 0.5;
  }
  n2.fbm = (x, y, oct = 4) => { let s = 0, a = 1, f = 1, t = 0; for (let i = 0; i < oct; i++) { s += n2(x * f, y * f) * a; t += a; a *= 0.5; f *= 2; } return s / t; };
  return n2;
}

// binary min-heap of ints keyed by external float array
class Heap {
  constructor(keys) { this.k = keys; this.a = []; }
  push(i) { const a = this.a, k = this.k; a.push(i); let n = a.length - 1; while (n > 0) { const p = (n - 1) >> 1; if (k[a[p]] <= k[a[n]]) break; [a[p], a[n]] = [a[n], a[p]]; n = p; } }
  pop() {
    const a = this.a, k = this.k; const top = a[0]; const last = a.pop();
    if (a.length) { a[0] = last; let n = 0; for (;;) { const l = 2 * n + 1, r = l + 1; let m = n; if (l < a.length && k[a[l]] < k[a[m]]) m = l; if (r < a.length && k[a[r]] < k[a[m]]) m = r; if (m === n) break; [a[m], a[n]] = [a[n], a[m]]; n = m; } }
    return top;
  }
  get size() { return this.a.length; }
}

// merge simple geometries (position, normal, uv) into one non-indexed geometry: one draw call for small props
function mergeSimple(geos) {
  const L = geos.map(g => g.index ? g.toNonIndexed() : g), n = L.reduce((a, g) => a + g.attributes.position.count, 0);
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2); let o = 0;
  for (const g of L) { const c = g.attributes.position.count; P.set(g.attributes.position.array, o * 3); if (g.attributes.normal) N.set(g.attributes.normal.array, o * 3); if (g.attributes.uv) U.set(g.attributes.uv.array, o * 2); o += c; }
  const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.BufferAttribute(P, 3)); m.setAttribute('normal', new THREE.BufferAttribute(N, 3)); m.setAttribute('uv', new THREE.BufferAttribute(U, 2)); return m;
}

// Serbo-Croatian Latin to Serbian Cyrillic, as both alphabets stood on every road sign of the federation
function toCyr(t) {
  const D = { 'Dž': 'Џ', 'DŽ': 'Џ', 'dž': 'џ', 'Lj': 'Љ', 'LJ': 'Љ', 'lj': 'љ', 'Nj': 'Њ', 'NJ': 'Њ', 'nj': 'њ' };
  const M = { A: 'А', B: 'Б', V: 'В', G: 'Г', D: 'Д', Đ: 'Ђ', E: 'Е', Ž: 'Ж', Z: 'З', I: 'И', J: 'Ј', K: 'К', L: 'Л', M: 'М', N: 'Н', O: 'О', P: 'П', R: 'Р', S: 'С', T: 'Т', Ć: 'Ћ', U: 'У', F: 'Ф', H: 'Х', C: 'Ц', Č: 'Ч', Š: 'Ш' };
  let o = ''; for (let i = 0; i < t.length; i++) { const two = t.slice(i, i + 2); if (D[two]) { o += D[two]; i++; continue; } const ch = t[i], up = ch.toUpperCase(), m = M[up]; o += m ? (ch === up ? m : m.toLowerCase()) : ch; }
  return o;
}
