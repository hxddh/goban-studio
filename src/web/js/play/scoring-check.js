/**
 * End-of-game scoring guardrail: detect unsealed territory boundaries (empty
 * neutral regions touching both surviving Black and White stones outside seki)
 * so the player sees why an area is uncounted instead of losing points silently.
 * And whether a count offered now would come out right, and what it would
 * take for dead (game-turn.js asks before it offers one).
 * Pure: no DOM, no engine, no app state.
 */
import { BLACK, EMPTY, WHITE } from "../rules.js";
import { areaOf, deadFromOwnership } from "../engine.js";

const DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

/**
 * Find neutral empty regions (outside seki) of at least `minPoints` empty
 * intersections that touch both living Black and living White stones.
 * Returns { points, area, count, wide } for the largest such region, or
 * null. `wide`: it holds a square of four empty points, so it is open
 * ground and not a seam of neutral points between two walls.
 */
export function openBoundaries(board, deadStones = [], seki = [], { minPoints = 3 } = {}) {
  if (!board) return null;
  const size = board.width;
  const clean = board.clone();
  for (const d of deadStones || []) {
    if (clean.get([d.x, d.y]) !== EMPTY) clean.set([d.x, d.y], EMPTY);
  }
  let stones = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (clean.get([x, y]) !== EMPTY) stones++;
  // A nearly empty board (early count) is already guarded by early-count confirmation.
  if (stones < size) return null;
  const sekiSet = new Set((seki || []).map((p) => p.y * size + p.x));
  const seen = new Set();
  let worst = null;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const k = y * size + x;
      if (clean.get([x, y]) !== EMPTY || seen.has(k) || sekiSet.has(k)) continue;
      const region = [];
      let touchesBlack = false;
      let touchesWhite = false;
      let touchesSeki = false;
      const stack = [[x, y]];
      seen.add(k);
      while (stack.length) {
        const [cx, cy] = stack.pop();
        region.push({ x: cx, y: cy });
        for (const [dx, dy] of DIRS) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
          const v = clean.get([nx, ny]);
          if (v === BLACK) touchesBlack = true;
          else if (v === WHITE) touchesWhite = true;
          else {
            const nk = ny * size + nx;
            if (sekiSet.has(nk)) touchesSeki = true;
            else if (!seen.has(nk)) {
              seen.add(nk);
              stack.push([nx, ny]);
            }
          }
        }
      }
      if (!touchesBlack || !touchesWhite || touchesSeki || region.length < minPoints) continue;
      if (!worst || region.length > worst.length) worst = region;
    }
  }
  if (!worst) return null;
  const mx = worst.reduce((s, p) => s + p.x, 0) / worst.length;
  const my = worst.reduce((s, p) => s + p.y, 0) / worst.length;
  const at = new Set(worst.map((p) => p.y * size + p.x));
  const wide = worst.some((p) => p.x + 1 < size && [1, size, size + 1].every((d) => at.has(p.y * size + p.x + d)));
  return { points: worst, area: areaOf(mx, my, size), count: worst.length, wide };
}

/** A count this many points from what KataGo expects is taken too early (an odd neutral point is less). */
const COUNT_OFF = 3;

/**
 * Would counting now give what KataGo expects? It can be sure who will own a
 * side long before anybody has fenced it, and the count then gives it to
 * nobody: a new player who was asked "shall we count?" would win by 7 where
 * they led by 30. Open ground for both sides can cancel out in the points, so
 * the borders are looked at too. Returns the stones it takes for dead, or
 * null when it is too early.
 */
export function countFits(game, a) {
  const dead = deadFromOwnership(game.board, a.ownership);
  const score = game.score(dead);
  if (openBoundaries(game.board, dead, score.seki)?.wide) return null;
  return Math.abs(score.diff - a.moves[0].scoreLead) < COUNT_OFF ? dead : null;
}

/** From this many stones called dead on one side the offer to count says so: a player may not see that they are. */
const DEAD_SAID = 4;

/** The side with more dead stones, when there are enough to say: { color, count, all } (`all`: it has no others). */
export function deadSide(board, dead) {
  const of = (color) => dead.filter((d) => board.get([d.x, d.y]) === color).length;
  const color = of(BLACK) > of(WHITE) ? BLACK : WHITE;
  const count = of(color);
  if (count < DEAD_SAID) return null;
  return { color, count, all: count === board.signMap.flat().filter((v) => v === color).length };
}
