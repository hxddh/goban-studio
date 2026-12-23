/**
 * What the board is made of (docs/design.md §5): the stones and their
 * shadows, computed once for each size they are drawn at, and the wood, one
 * picture baked by scripts/make-assets.mjs. The board, the thumbnails and the
 * exported review image all draw from here, so a stone is the same stone
 * everywhere.
 *
 *   stoneSet(d)                 the sprites of a stone `d` device pixels across:
 *                               { black: [...], white: [...], pad } or null (no canvas)
 *   stoneVariant(x, y, color, count)   which of them lies on a point
 *   shadowSprite(d, rgb)        the shadow of such a stone
 *   shadeStone(...)             pure: the pixels of one stone
 *   loadWood()                  the picture of the wood, or null
 *   drawWood(g, w, h, theme, wood, scale)
 *
 * The stones are biconvex, slate and shell, under one large soft light at the
 * upper left. A sprite is made at the size it is drawn, never scaled down
 * from a large one, which is what blurred the shell's lines into noise.
 */

const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** A small deterministic generator (mulberry32). */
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

/** Room around the disc in a sprite, for its soft edge (device px). */
const PAD = 1;
const VARIANTS = { black: 2, white: 6 };

/**
 * The pixels of one stone, `d` device pixels across: RGBA, row by row, in a
 * square of `d + 2 × PAD`. The seed turns the shell's growth lines.
 */
export function shadeStone(black, d, seed) {
  const R = d / 2;
  const n = Math.ceil(d) + PAD * 2;
  const out = new Uint8ClampedArray(n * n * 4);
  const rnd = seeded(seed);
  const turn = rnd() * Math.PI * 2;
  const ca = Math.cos(turn);
  const sa = Math.sin(turn);
  const bend = (rnd() - 0.5) * 0.5;
  const step = 0.085 + rnd() * 0.05;
  const off = rnd();
  // The shell's lines fade out where they would be thinner than a pixel can show.
  const lines = (0.35 + rnd() * 0.65) * smooth(24, 60, d);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5 - n / 2) / R;
      const v = (y + 0.5 - n / 2) / R;
      const rr = Math.hypot(u, v);
      const a = clamp((1 - rr) * R + 0.5);
      if (a <= 0) continue;
      // The normal of a lens 0.4 as thick as it is wide.
      const nz = Math.sqrt(Math.max(0, 1 - Math.min(rr, 0.999) ** 2)) / 0.4;
      const l = Math.hypot(u, v, nz);
      const diffuse = Math.max(0, ((-0.42 * u - 0.56 * v + 0.714 * nz) / l + 0.35) / 1.35);
      const half = Math.max(0, (-0.227 * u - 0.303 * v + 0.926 * nz) / l);
      // Light the wood throws back on the far side.
      const bounce = smooth(0.72, 1, rr) * Math.max(0, (u + v) * 0.707) * 0.9;
      const o = (y * n + x) * 4;
      if (black) {
        const b = 0.07 + 0.05 * diffuse + 0.115 * half ** 9 + 0.1 * half ** 60;
        out[o] = b * 255 + bounce * 16;
        out[o + 1] = b * 254 + bounce * 11;
        out[o + 2] = b * 250 + bounce * 5;
      } else {
        const t = u * ca + v * sa + bend * (v * ca - u * sa) ** 2;
        const line = 0.011 * lines * smooth(0.2, 1, Math.sin((t / step + off) * 6.283)) * (1 - smooth(0.7, 1, rr));
        const b = 0.735 + 0.265 * diffuse + 0.055 * half ** 40 - line - 0.1 * smooth(0.86, 1, rr);
        out[o] = b * 252 + bounce * 9;
        out[o + 1] = b * 249 + bounce * 4;
        out[o + 2] = b * 240 - bounce * 6;
      }
      out[o + 3] = a * 255;
    }
  }
  return { n, data: out };
}

const canDraw = () => typeof document !== "undefined" && typeof ImageData === "function";

/** Kept by size: a board, its neighbour while the window is resized, and the thumbnails' few sizes. */
const SETS_MAX = 12;
const sets = new Map();
function keep(map, key, max, make) {
  const hit = map.get(key);
  if (hit) {
    map.delete(key);
    map.set(key, hit);
    return hit;
  }
  const value = make();
  map.set(key, value);
  if (map.size > max) map.delete(map.keys().next().value);
  return value;
}

function canvasOf(n, paint) {
  const c = document.createElement("canvas");
  c.width = n;
  c.height = n;
  paint(c.getContext("2d"));
  return c;
}

export function stoneSet(d) {
  if (!canDraw()) return null;
  const size = Math.max(2, Math.round(d * 2) / 2);
  return keep(sets, size, SETS_MAX, () => {
    const make = (black, i) => {
      const { n, data } = shadeStone(black, size, (black ? 100 : 200) + i);
      return canvasOf(n, (g) => g.putImageData(new ImageData(data, n, n), 0, 0));
    };
    return {
      black: Array.from({ length: VARIANTS.black }, (_, i) => make(true, i)),
      white: Array.from({ length: VARIANTS.white }, (_, i) => make(false, i)),
    };
  });
}

function hash(x, y, salt) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) ^ 0x27d4eb2f;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return (h ^ (h >>> 15)) >>> 0;
}

/** The same point and colour (1 black, -1 white) always give the same stone. */
export function stoneVariant(x, y, color, count) {
  return hash(x | 0, y | 0, color === -1 ? 2 : 1) % Math.max(1, count);
}

/* ------------------------------------------------------------ shadows */

/**
 * How dark a stone's shadow is at `q` stone radii from its centre: a soft
 * one thrown to the lower right (`cast`), and a tight one under the rim.
 */
export function shadowAt(q, soft) {
  return 1 - smooth(1 - soft, 1 + soft, q);
}
const CAST = { dx: 0.17, dy: 0.25, soft: 0.36, alpha: 0.34 };
const CONTACT = { dx: 0.05, dy: 0.08, soft: 0.14, alpha: 0.42 };
/** Room for the shadow in its sprite, in stone radii from the centre. */
const REACH = 1.75;

const shadows = new Map();
/** The shadow of a stone `d` device pixels across in the colour "r, g, b": { canvas, n }, centred on the stone. */
export function shadowSprite(d, rgb) {
  if (!canDraw()) return null;
  const size = Math.max(2, Math.round(d * 2) / 2);
  return keep(shadows, `${size}|${rgb}`, SETS_MAX, () => {
    const R = size / 2;
    const n = Math.ceil(size * REACH);
    const [r, g, b] = rgb.split(",").map(Number);
    const img = new ImageData(n, n);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const u = (x + 0.5 - n / 2) / R;
        const v = (y + 0.5 - n / 2) / R;
        const cast = CAST.alpha * shadowAt(Math.hypot(u - CAST.dx, v - CAST.dy), CAST.soft);
        const contact = CONTACT.alpha * shadowAt(Math.hypot(u - CONTACT.dx, v - CONTACT.dy), CONTACT.soft);
        const o = (y * n + x) * 4;
        img.data[o] = r;
        img.data[o + 1] = g;
        img.data[o + 2] = b;
        img.data[o + 3] = (1 - (1 - cast) * (1 - contact)) * 255;
      }
    }
    return canvasOf(n, (c) => c.putImageData(img, 0, 0));
  });
}

/* --------------------------------------------------------------- wood */

let wood = null;
/** The wood (assets/wood.webp), once. Resolves null when it cannot be read: the board is then its plain colour. */
export function loadWood() {
  wood ||= new Promise((resolve) => {
    if (typeof Image === "undefined") return resolve(null);
    const img = new Image();
    img.decoding = "async";
    img.onload = () => img.decode().then(() => resolve(img), () => resolve(img));
    img.onerror = () => resolve(null);
    img.src = "assets/wood.webp";
  });
  return wood;
}

/**
 * The wood on a surface of w × h device pixels, `scale` of them to a css
 * pixel. The picture is made for two to a css pixel, so the grain has the
 * same width on every screen; a board larger than it stretches it.
 * At night it is the same board in less light: the palette's `woodTint`
 * multiplies it.
 */
export function drawWood(g, w, h, theme, picture, scale) {
  if (picture) {
    const k = Math.max(scale / 2, w / picture.width, h / picture.height);
    g.imageSmoothingQuality = "high";
    g.drawImage(picture, 0, 0, w / k, h / k, 0, 0, w, h);
    if (theme.woodTint) {
      g.globalCompositeOperation = "multiply";
      g.fillStyle = theme.woodTint;
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = "source-over";
    }
  }
  // One broad light from the upper left.
  const light = g.createRadialGradient(0, 0, 0, 0, 0, Math.hypot(w, h));
  light.addColorStop(0, "rgba(255, 246, 224, 0.10)");
  light.addColorStop(0.45, "rgba(255, 246, 224, 0)");
  light.addColorStop(1, "rgba(60, 32, 6, 0.07)");
  g.fillStyle = light;
  g.fillRect(0, 0, w, h);
}
