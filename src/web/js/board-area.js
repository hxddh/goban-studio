/**
 * An area of the board by one quiet line round it: nothing on the board is
 * tinted or covered. The area is first made whole (notches a point wide are
 * filled, hairs a point wide are left out), so that the line says "here"
 * and does not follow every stone; its corners are round, and at the edge
 * of the board it runs just outside the last line.
 */

const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

/** The points without hairs and notches: a set of "x,y". */
export function wholeArea(points, size) {
  const key = (x, y) => x + "," + y;
  const set = new Set(points.map((p) => key(p.x, p.y)));
  const beside = (s, x, y) => DIRS.filter(([dx, dy]) => s.has(key(x + dx, y + dy))).length;
  for (let round = 0; round < 3; round++) {
    const add = [];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!set.has(key(x, y)) && beside(set, x, y) >= 3) add.push(key(x, y));
    // The edge of the board closes a notch as a point would.
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const edges = (x === 0 || x === size - 1 ? 1 : 0) + (y === 0 || y === size - 1 ? 1 : 0);
        if (edges && !set.has(key(x, y)) && beside(set, x, y) >= 2 && beside(set, x, y) + edges >= 3) add.push(key(x, y));
      }
    if (!add.length) break;
    for (const k of add) set.add(k);
  }
  const full = new Set(set);
  for (let round = 0; round < 2; round++) {
    const hairs = [...set].filter((k) => {
      const [x, y] = k.split(",").map(Number);
      return beside(set, x, y) <= 1;
    });
    for (const k of hairs) set.delete(k);
  }
  // Nothing but hairs (a line of stones): shown as it is.
  return set.size >= full.size / 2 ? set : full;
}

/** The outlines of a set of points as closed loops of corners, [x, y] in half points, clockwise. */
export function loopsOf(set) {
  const from = new Map();
  const edge = (a, b) => {
    const k = a.join();
    from.set(k, [...(from.get(k) || []), b]);
  };
  for (const k of set) {
    const [x, y] = k.split(",").map(Number);
    const has = (dx, dy) => set.has(x + dx + "," + (y + dy));
    const [l, r, t, b] = [2 * x - 1, 2 * x + 1, 2 * y - 1, 2 * y + 1];
    if (!has(0, -1)) edge([l, t], [r, t]);
    if (!has(1, 0)) edge([r, t], [r, b]);
    if (!has(0, 1)) edge([r, b], [l, b]);
    if (!has(-1, 0)) edge([l, b], [l, t]);
  }
  const loops = [];
  while (from.size) {
    const start = from.keys().next().value.split(",").map(Number);
    const loop = [start];
    let at = start;
    let dir = null;
    for (;;) {
      const outs = from.get(at.join());
      // Two points that touch at a corner stay two loops: turn right there.
      const turn = (b) => (dir ? dir[0] * (b[1] - at[1]) - dir[1] * (b[0] - at[0]) : 0);
      outs.sort((p, q) => turn(q) - turn(p));
      const next = outs.shift();
      if (!outs.length) from.delete(at.join());
      const d = [Math.sign(next[0] - at[0]), Math.sign(next[1] - at[1])];
      if (dir && d[0] === dir[0] && d[1] === dir[1]) loop.pop();
      loop.push(next);
      dir = d;
      at = next;
      if (at[0] === start[0] && at[1] === start[1]) break;
    }
    loop.pop();
    loops.push(loop);
  }
  return loops;
}

/** Draw it. `g`: the board's geometry (board.js). */
export function outlineArea(ctx, g, points, color, size) {
  const line = Math.max(1, g.cell * 0.04);
  // Half a point outside the last line would run over the coordinates: a third is enough to clear the stones' middle.
  const at = (v, o, cell) => o + Math.max(-0.36, Math.min(size - 1 + 0.36, v / 2)) * cell;
  const r = g.cell * 0.38;
  ctx.save();
  ctx.beginPath();
  for (const loop of loopsOf(wholeArea(points, size))) {
    const p = loop.map(([x, y]) => [at(x, g.ox, g.cell), at(y, g.oy, g.cellY)]);
    const n = p.length;
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const first = mid(p[n - 1], p[0]);
    ctx.moveTo(first[0], first[1]);
    for (let i = 0; i < n; i++) {
      const next = p[(i + 1) % n];
      const prev = p[(i + n - 1) % n];
      const room = Math.min(Math.hypot(p[i][0] - prev[0], p[i][1] - prev[1]), Math.hypot(next[0] - p[i][0], next[1] - p[i][1])) / 2;
      ctx.arcTo(p[i][0], p[i][1], next[0], next[1], Math.min(r, room));
      const m = mid(p[i], next);
      ctx.lineTo(m[0], m[1]);
    }
    ctx.closePath();
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = line;
  ctx.globalAlpha = 0.7;
  ctx.stroke();
  ctx.restore();
}
