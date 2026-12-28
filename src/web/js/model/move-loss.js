/**
 * The level from a game whose result says little: one with a hint, an
 * undo, or a move taken back after a teaching warning. What counts there is
 * how much less the player's own moves gave away than the computer's, whose
 * strength is measured. The moves that were helped are left out
 * (docs/strength.md, "what your own moves give away").
 *
 *   ownMoves(losses, { color, aided })   the player's own moves of one
 *                                        game: { less, n }
 *   applyOwnMoves(entry, own, size, at)  the estimate after such a game
 *
 * What a player gives away alone says little: against a weak opponent, or
 * in a wild game, everybody gives away more. The difference between the
 * two sides leaves the kind of game out. Pure.
 */
import { onBoard } from "./ladder.js";
import { MU_MAX, MU_MIN, SIGMA0, SIGMA_GAME, SIGMA_LEVEL, sigmaAt } from "./rating.js";
import { finite, obj, round } from "./util.js";

/** The points one move counts for at most: one disaster is not the whole game. */
const CAP = 12;
/** Fewest own moves that are read. */
export const MIN_OWN = 10;

/**
 * By board: how much less a move a player gives away for each nat of θ
 * they are stronger (`each`), and how far one game of `n` own moves is off
 * it (`spread`). Measured on games between opponents of known strength,
 * analysed as the app analyses a finished game.
 */
export const LESS = {
  9: { each: 0.26, spread: 0.753, n: 25 },
  13: { each: 0.137, spread: 0.59, n: 55 },
  19: { each: 0.119, spread: 0.445, n: 100 },
};
/** However many such games there are, the estimate is never surer than this (nats): only results are. */
export const SURE = 1;

export function normalizeOwn(v) {
  return obj(v) && finite(v.less) && finite(v.opponent) && Number.isInteger(v.n) && v.n > 0 ? { less: v.less, n: v.n, opponent: v.opponent } : null;
}

/**
 * @param {{ index: number, loss: number, move: any }[]} losses   explain.js lossesOf
 * @param {{ color: number, aided?: Record<string, number | null> }} of   move number → what the first move there cost, null when not known
 */
export function ownMoves(losses, { color, aided = {} }) {
  const mean = (l) => l.reduce((s, v) => s + Math.min(CAP, Math.max(0, v)), 0) / l.length;
  const mine = [];
  const theirs = [];
  for (const m of losses) {
    if (m.move.pass) continue;
    const own = m.move.color === color;
    const loss = own && m.index in aided ? aided[m.index] : m.loss;
    if (finite(loss)) (own ? mine : theirs).push(loss);
  }
  return mine.length >= MIN_OWN && theirs.length >= MIN_OWN ? { less: round(mean(theirs) - mean(mine)), n: mine.length } : null;
}

/** How much less a move a player at `mu` (19×19 θ) gives away than an opponent of θ `opponent` on that board. */
export function expectedLess(mu, opponent, size) {
  return LESS[size].each * (onBoard(mu, size) - opponent);
}

/** One step of a Kalman filter: the estimate moves by how far the game is from what it expected. */
export function applyOwnMoves(entry, own, size, at) {
  const o = normalizeOwn(own);
  if (!o || !entry || !finite(entry.mu)) return entry;
  const { each, spread, n } = LESS[size];
  const now = sigmaAt(entry, at);
  const v0 = Math.min(SIGMA0 ** 2, now ** 2 + SIGMA_GAME ** 2);
  const h = 0.01;
  const slope = (expectedLess(entry.mu + h, 0, size) - expectedLess(entry.mu - h, 0, size)) / (2 * h);
  const noise = spread ** 2 * (n / o.n) + (each * SIGMA_LEVEL) ** 2;
  const gain = (v0 * slope) / (slope * slope * v0 + noise);
  const mu = entry.mu + gain * (o.less - expectedLess(entry.mu, o.opponent, size));
  const sigma = Math.max(Math.sqrt((1 - gain * slope) * v0), Math.min(now, SURE));
  return { mu: round(Math.min(MU_MAX, Math.max(MU_MIN, mu))), sigma: round(sigma), games: (entry.games || 0) + 1, at };
}
