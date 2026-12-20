/**
 * Stone sprites, shaded per pixel in linear light.
 *
 * Geometry: a Go stone seen from above is a flattened, double-convex lens.
 * We use an oblate ellipsoid (height 0.42 of the radius) for the normal, which
 * gives a broad, almost flat top that rolls off quickly at the rim.
 * Light: one key from the top-left and slightly above, plus a dim sky term.
 * No drop shadow is baked in; the renderer draws its own contact shadow.
 *
 * Each sprite fills its square edge to edge: the disc's diameter equals the
 * sprite width, with a 3x3 supersampled anti-aliased rim and alpha.
 */
import { clamp, makeNoise, mix, rng, toSrgb } from "./lib.mjs";

const LIGHT = (() => {
  const v = [-0.45, -0.58, 0.68];
  const l = Math.hypot(...v);
  return v.map((c) => c / l);
})();
const HALF = (() => {
  const v = [LIGHT[0], LIGHT[1], LIGHT[2] + 1];
  const l = Math.hypot(...v);
  return v.map((c) => c / l);
})();

function normalAt(nx, ny, flat = 0.42) {
  const rho2 = nx * nx + ny * ny;
  const z = Math.sqrt(Math.max(0, 1 - rho2)) / flat;
  const l = Math.hypot(nx, ny, z);
  return [nx / l, ny / l, z / l];
}

function render(size, shade) {
  const out = new Uint8Array(size * size * 4);
  const R = size / 2;
  const SS = 3;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let cover = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = (px + (sx + 0.5) / SS - R) / R;
          const y = (py + (sy + 0.5) / SS - R) / R;
          if (x * x + y * y >= 1) continue;
          const c = shade(x, y);
          r += c[0];
          g += c[1];
          b += c[2];
          cover++;
        }
      }
      const p = (py * size + px) * 4;
      if (!cover) continue;
      // Average in linear light, then encode; alpha is coverage (straight).
      out[p] = Math.round(toSrgb(r / cover) * 255);
      out[p + 1] = Math.round(toSrgb(g / cover) * 255);
      out[p + 2] = Math.round(toSrgb(b / cover) * 255);
      out[p + 3] = Math.round((cover / (SS * SS)) * 255);
    }
  }
  return out;
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const BOUNCE = (() => {
  const v = [0.52, 0.64, 0.26];
  const l = Math.hypot(...v);
  return v.map((c) => c / l);
})();

/**
 * White clam-shell stone (Hyuga hamaguri): creamy ivory translucency with
 * curved organic growth bands, warm kaya wood bounce light along the lower
 * rim, crisp pinpoint catchlight, and a gentle edge roll-off so it parts
 * cleanly from pale wood without a drawn outline.
 */
export function whiteStone(size, seed, { angle, spacing, curve }) {
  const N = makeNoise(seed);
  const r = rng(seed);
  // Centre of the growth arcs, far outside the stone along -angle.
  const dist = curve;
  const cx = -Math.cos(angle) * dist;
  const cy = -Math.sin(angle) * dist;
  // Bright creamy ivory shell with warm subtle bands.
  const albedo = [0.972, 0.960, 0.928];
  const band = [0.896, 0.882, 0.848];
  const kayaBounce = [0.92, 0.74, 0.44];
  const phase = r() * 10;
  const spec = [0.96, 0.985, 1.0];
  return render(size, (x, y) => {
    const rho = Math.hypot(x, y);
    const n = normalAt(x, y);
    const q = Math.hypot(x - cx, y - cy) * (size / 2);
    // Irregular spacing: the growth coordinate is warped by smooth noise.
    const w = q / spacing + 1.5 * N.fbm(q / 88, phase, 2) + 0.22 * N.noise2(x * 3 + 7, y * 3);
    const s1 = 0.5 + 0.5 * Math.sin(w * Math.PI * 2);
    const s2 = 0.5 + 0.5 * Math.sin(w * Math.PI * 2 * 2.7 + 1.3);
    const broad = 0.5 + 0.5 * N.fbm(q / 42 + 3, 1.7, 2);
    let stripe = Math.pow(s1, 2) * 0.78 + Math.pow(s2, 3) * 0.22;
    stripe *= 0.5 + 0.85 * broad;
    const k = clamp(stripe * 0.46);
    const base = [mix(albedo[0], band[0], k), mix(albedo[1], band[1], k), mix(albedo[2], band[2], k)];
    // Shell is translucent: wrapped diffuse + sky + subtle warm rim scatter from the wood.
    const ndl = dot(n, LIGHT);
    const wrap = clamp((ndl + 0.48) / 1.48);
    const sky = 0.28 + 0.22 * n[2];
    const ndh = Math.max(0, dot(n, HALF));
    const gloss = 0.52 * Math.pow(ndh, 150) + 0.055 * Math.pow(ndh, 18);
    const rim = Math.pow(1 - n[2], 2.1);
    const edgeShade = 1 - 0.14 * Math.pow(clamp((rho - 0.82) / 0.18), 1.8);
    const ao = (1 - 0.2 * rim) * edgeShade;
    const bounce = Math.max(0, dot(n, BOUNCE)) * rim;
    return [0, 1, 2].map((c) => base[c] * (0.4 + wrap * 0.5 + sky * 0.3) * ao + gloss * spec[c] + 0.075 * bounce * kayaBounce[c] + 0.018 * rim * spec[c]);
  });
}

/**
 * Black slate stone (nachiguro): deep velvety matte-satin stone with fine
 * mineral micro-grain, restrained satin sheen (never a glossy plastic ball),
 * and a whisper of warm kaya wood bounce light on the lower-right rim.
 */
export function blackStone(size, seed, { tint, sheen }) {
  const N = makeNoise(seed);
  const albedo = [0.0085 + tint[0], 0.009 + tint[1], 0.0096 + tint[2]];
  const kayaBounce = [0.85, 0.65, 0.36];
  return render(size, (x, y) => {
    const n = normalAt(x, y);
    const gx = x * (size / 2);
    const gy = y * (size / 2);
    const grain = 1 + 0.1 * N.noise2(gx / 1.4, gy / 1.4) + 0.07 * N.fbm(gx / 9, gy / 9, 2);
    const ndl = Math.max(0, dot(n, LIGHT));
    const ndh = Math.max(0, dot(n, HALF));
    const sky = 0.2 + 0.18 * n[2];
    // Tighter satin highlight so large 9x9 stones keep deep obsidian body.
    const soft = sheen * (0.013 * Math.pow(ndh, 18) + 0.036 * Math.pow(ndh, 85)) * (1 + 0.18 * N.noise2(gx / 3, gy / 3));
    const rim = Math.pow(1 - n[2], 2.4);
    const coolRim = 0.036 * rim * (0.55 + 0.45 * Math.max(0, -n[0] * 0.6 - n[1] * 0.8));
    const warmBounce = 0.032 * rim * Math.max(0, dot(n, BOUNCE));
    return [0, 1, 2].map((c) => albedo[c] * grain * (ndl * 0.85 + sky) + soft + coolRim + warmBounce * kayaBounce[c]);
  });
}

export const WHITE_VARIANTS = [
  { angle: 0.35, spacing: 10, curve: 3.2 },
  { angle: 1.2, spacing: 8.5, curve: 4.5 },
  { angle: 2.1, spacing: 12, curve: 2.6 },
  { angle: 2.9, spacing: 9, curve: 6.0 },
  { angle: 3.9, spacing: 13, curve: 3.6 },
  { angle: 4.7, spacing: 9.5, curve: 2.4 },
  { angle: 5.5, spacing: 11, curve: 5.0 },
  { angle: 0.9, spacing: 7.5, curve: 3.0 },
];

export const BLACK_VARIANTS = [
  { tint: [0, 0, 0], sheen: 1 },
  { tint: [0.0012, 0.0006, 0], sheen: 0.85 },
  { tint: [0, 0.0005, 0.0018], sheen: 1.1 },
  { tint: [0.0006, 0.0006, 0.0006], sheen: 0.95 },
];
