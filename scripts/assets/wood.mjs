/**
 * The board's wood: straight-grained kaya, computed per pixel. The spacing of
 * the rings varies slowly across the board; each darkens slowly and ends
 * sharply, as a tree's do, and fine fibres run along them. The grain runs the
 * way half the board's lines do, so it is kept faint enough not to be read
 * with them (docs/design.md §5; scripts/tests/play-board-quiet.mjs). Two pixels to a
 * css pixel (board-material.js drawWood).
 */
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function noise1(seed, n) {
  const r = seeded(seed);
  const v = Array.from({ length: n + 2 }, () => r() * 2 - 1);
  return (x) => {
    const m = ((x % n) + n) % n;
    const i = Math.floor(m);
    const f = m - i;
    const u = f * f * (3 - 2 * f);
    return v[i] * (1 - u) + v[(i + 1) % n] * u;
  };
}
function noise2(seed, n) {
  const r = seeded(seed);
  const v = Float32Array.from({ length: n * n }, () => r() * 2 - 1);
  const at = (x, y) => v[(((y % n) + n) % n) * n + (((x % n) + n) % n)];
  return (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const u = smooth(0, 1, x - xi);
    const w = smooth(0, 1, y - yi);
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - w) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * w;
  };
}

/** Early wood and late wood. The mean of the picture is theme.js's `base`. */
const PALE = [246, 218, 166];
const DEEP = [203, 151, 84];

/** An RGBA buffer of n × n pixels, and its mean colour. */
export function woodPixels(n) {
  const px = 2;
  const wide = noise1(11, 64);
  const warp = noise2(12, 64);
  const fibre = noise2(13, 256);
  const cloud = noise2(14, 32);
  const strength = noise1(15, 512);
  const cols = Math.ceil(n * 1.1) + 200;
  const phase = new Float32Array(cols);
  let p = 0;
  for (let i = 0; i < cols; i++) {
    p += 1 / ((5.6 + 1.5 * wide(i / (px * 70))) * px);
    phase[i] = p;
  }
  const data = Buffer.alloc(n * n * 4);
  const sum = [0, 0, 0];
  for (let y = 0; y < n; y++) {
    const Y = y / px;
    for (let x = 0; x < n; x++) {
      const X = x / px;
      const wx = x + 100 + px * (5 * warp(X / 420, Y / 520) + 1.1 * warp(X / 90 + 9, Y / 260));
      const i = Math.floor(wx);
      const ph = phase[i] + (phase[i + 1] - phase[i]) * (wx - i);
      const k = Math.floor(ph);
      const f = ph - k;
      const ring = smooth(0, 0.86, f) * (1 - smooth(0.88, 1, f)) * (0.72 + 0.28 * strength(k * 1.7));
      const fine = fibre(X * 1.9, Y / 46) * 0.6 + fibre(X * 0.8 + 40, Y / 110) * 0.4;
      const v = 0.352 + 0.03 * ring + 0.02 * fine + 0.04 * cloud(X / 230, Y / 420);
      const o = (y * n + x) * 4;
      for (let j = 0; j < 3; j++) {
        const c = PALE[j] + (DEEP[j] - PALE[j]) * v;
        data[o + j] = Math.round(c);
        sum[j] += c;
      }
      data[o + 3] = 255;
    }
  }
  return { data, mean: sum.map((s) => Math.round(s / (n * n))) };
}
