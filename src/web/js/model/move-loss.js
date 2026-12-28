/**
 * The level from a game whose result says little: one with a hint, an
 * undo, or a move taken back after a teaching warning. What the player's
 * own moves gave away does not depend on who won, and the moves that were
 * helped are left out (docs/strength.md, "what your own moves cost").
 *
 *   ownMoves(losses, points, { color, aided })   the player's own moves of
 *                                        one game: { loss, n }
 *   applyOwnMoves(entry, own, size, at)  the estimate after such a game
 *
 * What tells players apart is how often a move gives something away, not
 * how much: a move counts for at most CAP points. One game still says
 * little (on 9×9 two players ten ranks apart can look alike), so each moves
 * the estimate a small part of the way, and several add up. Pure.
 */
import { rankToRating, thetaToGoR } from "./ladder.js";
import { MU_MAX, MU_MIN, SIGMA0, SIGMA_GAME, sigmaAt } from "./rating.js";
import { finite, obj, round } from "./util.js";

const CAP = 2;
/** Moves made with the game this far won or lost say little: both sides play safe, or wild. */
const DECIDED = 30;
/** Fewest own moves that are read. */
export const MIN_OWN = 10;

/**
 * By board: what a player of rank r (kyu positive) gives away a move,
 * `at` + `each` × r, and how far one game of `n` own moves is off it
 * (`spread`). Measured on games of KataGo's human-style profiles, 20 kyu to
 * 1 kyu, analysed as the app analyses a finished game.
 */
export const GIVEN_AWAY = {
  9: { at: 0.777, each: 0.0242, spread: 0.242, n: 25 },
  13: { at: 0.777, each: 0.0242, spread: 0.16, n: 50 },
  19: { at: 0.6, each: 0.03, spread: 0.12, n: 90 },
};
/** However many such games there are, the estimate is never surer than this (nats): only results are. */
export const SURE = 1;

export function normalizeOwn(v) {
  return obj(v) && finite(v.loss) && v.loss >= 0 && Number.isInteger(v.n) && v.n > 0 ? { loss: v.loss, n: v.n } : null;
}

/**
 * @param {{ index: number, loss: number, move: any }[]} losses   explain.js lossesOf
 * @param {any[]} points   the analysis they come from (points[i]: after move i)
 * @param {{ color: number, aided?: Record<string, number | null> }} of   move number → what the first move there cost, null when not known
 */
export function ownMoves(losses, points, { color, aided = {} }) {
  let sum = 0;
  let n = 0;
  for (const m of losses) {
    if (m.move.color !== color || m.move.pass || Math.abs(points[m.index - 1]?.scoreLead ?? 0) > DECIDED) continue;
    const loss = m.index in aided ? aided[m.index] : m.loss;
    if (!finite(loss)) continue;
    sum += Math.min(CAP, Math.max(0, loss));
    n++;
  }
  return n >= MIN_OWN ? { loss: round(sum / n), n } : null;
}

/** What a player at `mu` gives away a move. */
export function expectedLoss(mu, size) {
  const g = GIVEN_AWAY[size];
  return g.at + g.each * ((rankToRating(0) - thetaToGoR(mu)) / 100);
}

/** One step of a Kalman filter: the estimate moves by how far the game is from what it expected. */
export function applyOwnMoves(entry, own, size, at) {
  const o = normalizeOwn(own);
  if (!o || !entry || !finite(entry.mu)) return entry;
  const g = GIVEN_AWAY[size];
  const now = sigmaAt(entry, at);
  const v0 = Math.min(SIGMA0 ** 2, now ** 2 + SIGMA_GAME ** 2);
  const h = 0.01;
  const slope = (expectedLoss(entry.mu + h, size) - expectedLoss(entry.mu - h, size)) / (2 * h);
  const noise = g.spread ** 2 * (g.n / o.n);
  const gain = (v0 * slope) / (slope * slope * v0 + noise);
  const mu = entry.mu + gain * (o.loss - expectedLoss(entry.mu, size));
  const sigma = Math.max(Math.sqrt((1 - gain * slope) * v0), Math.min(now, SURE));
  return { mu: round(Math.min(MU_MAX, Math.max(MU_MIN, mu))), sigma: round(sigma), games: (entry.games || 0) + 1, at };
}
