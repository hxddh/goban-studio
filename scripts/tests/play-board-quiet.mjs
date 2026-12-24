/**
 * Play: the board stays quiet (docs/design.md §5). The grain runs the way
 * half the lines do, so what it adds to a cell is bounded, and no corner of
 * the board is lighter than another. Loaded by scripts/test.mjs.
 */
import { woodPixels } from "../assets/wood.mjs";

const lightness = (r, g, b) => {
  const lin = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  return 116 * Math.cbrt(0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)) - 16;
};
const sd = (a) => {
  const m = a.reduce((s, v) => s + v, 0) / a.length;
  return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length);
};

export default async function ({ test, assert }) {
  await test("play board quiet: the grain is faint beside the lines, and the whole board is one shade", async () => {
    // A 19×19 cell is about 64 of the picture's pixels across; the board, about 1330.
    const n = 1330;
    const cell = 64;
    const { data } = woodPixels(n);
    const means = [];
    const stripes = [];
    for (let cy = 0; cy + cell <= n; cy += cell * 2) {
      for (let cx = 0; cx + cell <= n; cx += cell * 2) {
        const cols = Array.from({ length: cell }, (_, x) => {
          let s = 0;
          for (let y = 0; y < cell; y++) {
            const o = ((cy + y) * n + cx + x) * 4;
            s += lightness(data[o], data[o + 1], data[o + 2]);
          }
          return s / cell;
        });
        stripes.push(sd(cols));
        means.push(cols.reduce((s, v) => s + v, 0) / cell);
      }
    }
    const stripe = stripes.reduce((s, v) => s + v, 0) / stripes.length;
    const spread = Math.max(...means) - Math.min(...means);
    assert(stripe > 0.05 && stripe < 0.35, `the grain within a cell: ${stripe.toFixed(2)} of lightness (v22 had about 0.8)`);
    assert(spread < 1.6, `lightest to darkest cell: ${spread.toFixed(2)} (v22 had about 5)`);
  });
}
