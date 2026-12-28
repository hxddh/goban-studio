/**
 * The level from a game whose result says little: one with a hint, an
 * undo, or a move taken back after a teaching warning. What the player's
 * own moves gave away does not depend on who won, and the moves that were
 * helped are left out (docs/strength.md, "what your own moves cost").
 *
 *   ownMoves(losses, { color, aided })   the player's own moves of one game:
 *                                        { loss, n }, points a move
 *   applyOwnMoves(entry, own, size, at)  the estimate after such a game
 *
 * One game says little (on 9×9 hardly more than "a beginner"), so each
 * moves the estimate a part of the way. Pure.
 */
import { gorToTheta, rankToRating } from "./ladder.js";
import { MU_MAX, MU_MIN, SIGMA_GAME, sigmaAt } from "./rating.js";
import { finite, obj, round } from "./util.js";

/** One blunder counts as at most this many points: the size of a disaster says nothing of the level. */
const CAP = 12;
/** Fewest own moves that are read. */
export const MIN_OWN = 10;

/**
 * By board: the rank of players who lose `at` points a move, the ranks for
 * each time that doubles, and the spread of one game's reading in nats.
 * Measured on games of KataGo's human-style profiles, 20 kyu to 1 kyu,
 * read as the app reads a finished game.
 */
export const LEVELS_BY_LOSS = {
  9: { at: 2.8, rank: 14, double: 8, sigma: 4 },
  13: { at: 2.8, rank: 12, double: 8, sigma: 3 },
  19: { at: 2.8, rank: 9, double: 8, sigma: 2 },
};
/** The weakest and strongest players measured: a reading is never beyond them. */
const WEAKEST = 20;
const STRONGEST = 1;
/** However many such games there are, the estimate is never surer than this (nats): only results are. */
export const SURE = 1.2;

export function normalizeOwn(v) {
  return obj(v) && finite(v.loss) && v.loss >= 0 && Number.isInteger(v.n) && v.n > 0 ? { loss: v.loss, n: v.n } : null;
}

/**
 * @param {{ index: number, loss: number, move: any }[]} losses   explain.js lossesOf
 * @param {{ color: number, aided?: Record<string, number | null> }} of   move number → what the first move there cost, null when not known
 */
export function ownMoves(losses, { color, aided = {} }) {
  let sum = 0;
  let n = 0;
  for (const m of losses) {
    if (m.move.color !== color || m.move.pass) continue;
    const loss = m.index in aided ? aided[m.index] : m.loss;
    if (!finite(loss)) continue;
    sum += Math.min(CAP, Math.max(0, loss));
    n++;
  }
  return n >= MIN_OWN ? { loss: round(sum / n), n } : null;
}

/** The rank such moves are typical of (kyu positive), between the weakest and the strongest measured. */
export function rankOfOwn({ loss }, size) {
  const l = LEVELS_BY_LOSS[size] || LEVELS_BY_LOSS[19];
  return Math.min(WEAKEST, Math.max(STRONGEST, l.rank + l.double * Math.log2(Math.max(0.05, loss) / l.at)));
}

export function applyOwnMoves(entry, own, size, at) {
  const o = normalizeOwn(own);
  if (!o || !entry || !finite(entry.mu)) return entry;
  const rank = rankOfOwn(o, size);
  const read = gorToTheta(rankToRating(rank));
  const now = sigmaAt(entry, at);
  const counted = { ...entry, games: (entry.games || 0) + 1, at };
  // "As weak as the weakest measured, or weaker" is no news of someone below them.
  if (rank >= WEAKEST && entry.mu <= read) return counted;
  const before = Math.sqrt(now * now + SIGMA_GAME * SIGMA_GAME);
  const v = 1 / (1 / (before * before) + 1 / LEVELS_BY_LOSS[size].sigma ** 2);
  const mu = entry.mu + (v / LEVELS_BY_LOSS[size].sigma ** 2) * (read - entry.mu);
  return { ...counted, mu: round(Math.min(MU_MAX, Math.max(MU_MIN, mu))), sigma: round(Math.max(Math.sqrt(v), Math.min(now, SURE))) };
}
