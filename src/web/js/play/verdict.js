/**
 * How a move compares with the best one, in points (the score lead the
 * engine expected before the move, against the one it sees after it), and
 * the word for it: good, slack or a mistake, said quietly after every move
 * of the player when the balance is shown. A teaching game pauses only on
 * a move that changes the game (`teachingPause`); slack moves and smaller
 * mistakes are left to the review after the game, so the play flows.
 */

/** Below this many points a move is as good as the best one. */
export const SLACK_FROM = 1.5;

/**
 * From this many points a move is a mistake: the teaching warning's
 * threshold — wider from 10 kyu up (`playerRank` ≤ 10; dan ranks are 0 and
 * below), where a few points are a matter of judgement rather than a blunder.
 */
export function mistakeFrom(playerRank) {
  return playerRank != null && playerRank <= 10 ? 6 : 4;
}

/**
 * Points lost by the move that led from `before` to `after` (engine
 * analyses: `before.moves[0]` is the best move, `scoreLead` is from Black's
 * side), for the player of `color` (1 Black, -1 White). Null when either
 * search is missing its numbers.
 */
export function moveLoss(before, after, color) {
  const best = before?.moves?.[0];
  if (!best || !Number.isFinite(best.scoreLead) || !Number.isFinite(after?.scoreLead)) return null;
  return color * (best.scoreLead - after.scoreLead);
}

/**
 * How many of the moves on `line` (the game's main line, its nodes) were
 * good, slack or mistakes, from `verdicts` (node id → points lost). A move
 * taken back keeps its entry in `verdicts` but is not on the line, so it is
 * not counted.
 */
export function tallyVerdicts(line, verdicts, playerRank) {
  const counts = { good: 0, slack: 0, mistake: 0 };
  for (const node of line) {
    const v = verdictOf(verdicts?.[node.id], playerRank);
    if (v) counts[v]++;
  }
  return counts;
}

/** "good" | "slack" | "mistake" for a loss in points (null: nothing to say). */
export function verdictOf(loss, playerRank) {
  if (loss == null || !Number.isFinite(loss)) return null;
  if (loss >= mistakeFrom(playerRank)) return "mistake";
  if (loss >= SLACK_FROM) return "slack";
  return "good";
}

/**
 * From this many points a mistake is a blunder: twice the mistake's
 * threshold (8 for newer players, 12 from 10 kyu up).
 */
export function blunderFrom(playerRank) {
  return 2 * mistakeFrom(playerRank);
}

/**
 * A lead smaller than this many points is an even game: neither side is
 * winning it, so losing it does not turn the game.
 */
export const EVEN = 3;

/**
 * Should a teaching game stop before the reply to say this move was
 * costly? Only for a move that really changes the game: a blunder
 * (`blunderFrom` points or more), or a mistake that turns a game the
 * player was clearly winning into one they are clearly losing
 * (`leadBefore`: the player's expected lead with the best move, in
 * points). Everything smaller is marked in the move list and waits for the
 * review.
 */
export function teachingPause(loss, playerRank, leadBefore = null) {
  if (verdictOf(loss, playerRank) !== "mistake") return false;
  if (loss >= blunderFrom(playerRank)) return true;
  return Number.isFinite(leadBefore) && leadBefore >= EVEN && leadBefore - loss <= -EVEN;
}

/** On a small board, the points a move must cost for a teaching game to stop. */
export const SMALL_BAR = 12;
/** On a small board, the player's own moves after a stop before the next one that is no worse. */
export const REST = 8;

/**
 * Whether this blunder is one to stop for, on a board where a new player
 * makes one every few moves: a 9×9 game that stops for each is hard to
 * finish. `stops` are the ones so far, { at: moves played before it, loss }.
 *
 * The first big one stops, and any that costs more than all before it, so
 * the worst of a game is among them; another only after a good few moves of
 * play. A move taken back and tried again is said once more (silence would
 * say that it is better), and then the player goes on: nobody is held at one
 * move until they find a good one. The rest is marked, and waits for the review.
 */
export function worthStopping(loss, { size, at, stops = [] }) {
  if (size >= 19) return true;
  const past = stops.filter((s) => s.at <= at);
  if (loss < SMALL_BAR) return false;
  const here = past.filter((s) => s.at === at).length;
  if (here || !past.length) return here < 2;
  return loss > Math.max(...past.map((s) => s.loss)) || at - Math.max(...past.map((s) => s.at)) >= 2 * REST;
}
