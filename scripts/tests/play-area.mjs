/**
 * Play: the outline round the part of the board a key move lost (board-area.js).
 */
import { test, assert } from "./helpers.mjs";
import { loopsOf, outlineArea, wholeArea } from "../../src/web/js/board-area.js";

const points = (rows) => rows.flatMap((r, y) => [...r].flatMap((c, x) => (c === "#" ? [{ x, y }] : [])));
const rows = (set, size) => Array.from({ length: size }, (_, y) => Array.from({ length: size }, (_, x) => (set.has(x + "," + y) ? "#" : ".")).join(""));

await test("area outline: notches are filled and hairs left out, so the line does not follow every stone", () => {
  assert.deepEqual(rows(wholeArea(points([".......", ".##.##.", ".#####.", ".###...", "...#...", "...#...", "......."]), 7), 7), [".......", ".#####.", ".#####.", ".###...", ".......", ".......", "......."]);
  // The edge of the board closes a notch.
  assert.deepEqual(rows(wholeArea(points(["##.##", "#####", ".....", ".....", "....."]), 5), 5).slice(0, 2), ["#####", "#####"]);
  // A line of stones is nothing but a hair: it is shown as it is.
  assert.equal(wholeArea(points([".....", ".###.", ".....", ".....", "....."]), 5).size, 3);
});

await test("area outline: one closed loop for each part, a hole its own, corners only where it turns", () => {
  assert.deepEqual(loopsOf(new Set(["1,1", "2,1"])), [[[1, 1], [5, 1], [5, 3], [1, 3]]]);
  assert.equal(loopsOf(new Set(["0,0", "1,1"])).length, 2, "two points that touch at a corner");
  const ring = new Set(["0,0", "1,0", "2,0", "0,1", "2,1", "0,2", "1,2", "2,2"]);
  assert.equal(loopsOf(ring).length, 2);
});

await test("area outline: it stays on the board, within half a point of the last line", () => {
  const seen = [];
  const ctx = new Proxy({}, { get: (_, k) => (["moveTo", "lineTo"].includes(k) ? (x, y) => seen.push(x, y) : k === "arcTo" ? (a, b, c, d) => seen.push(a, b, c, d) : () => {}), set: () => true });
  const all = Array.from({ length: 81 }, (_, i) => ({ x: i % 9, y: Math.floor(i / 9) }));
  outlineArea(ctx, { ox: 100, oy: 100, cell: 40, cellY: 40 }, all, "red", 9);
  assert.ok(seen.length && Math.min(...seen) >= 100 - 20 && Math.max(...seen) <= 100 + 8 * 40 + 20);
});
