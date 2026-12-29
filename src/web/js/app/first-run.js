/**
 * The first days: what a new player is offered, and which board comes next.
 * Pure — the callers (play-ctl.js recommendedGame, the Today hero) pass in
 * what they know.
 *
 *   firstOffer({ experience, games, lessonsDone, stepsDone })
 *     What onboarding promised, until it has been taken up:
 *       "lesson"  never played → the first lessons (FIRST_STEPS), one by one
 *       "small"   knows the rules → the gentle 9×9 game
 *       "full"    plays → the 19×19 game
 *     null once a game was started or finished (or, for "lesson", the
 *     first lessons are done), and for
 *     a profile that never went through onboarding.
 *
 *   suggestedSize({ beginner, player, finished })
 *     The board of the suggested game. Someone who came in as a player
 *     plays 19×19. Everyone else comes up through the small boards: 9×9
 *     for SMALL_GAMES finished games, then 13×13 (MIDDLE_GAMES games, a
 *     beginner BEGINNER_MIDDLE), then 19×19. The full board, once reached,
 *     stays the suggestion: a lost game changes the opponent, not the board.
 *
 *   otherSize(size)
 *     The quieter second offer beside it: the next board up (9 → 13 →
 *     19), and a quick 9×9 beside the full board.
 *
 *   finishedBySize(games)
 *     { 9, 13, 19 } from the games index: finished games of the player's
 *     own against the computer (imports and two-player games do not count).
 */

/** Finished 9×9 games before 13×13 is suggested. */
export const SMALL_GAMES = 3;
/** Finished 13×13 games before 19×19 is suggested to someone who started on the small boards. */
export const MIDDLE_GAMES = 2;
/** The same for a player still at the beginner ranks. */
export const BEGINNER_MIDDLE = 6;

export function finishedBySize(games = []) {
  const out = { 9: 0, 13: 0, 19: 0 };
  for (const g of games) {
    if (!g || g.source === "import" || !g.result || g.opponent !== "ai") continue;
    if (out[g.size] !== undefined) out[g.size] += 1;
  }
  return out;
}

export function suggestedSize({ beginner = false, player = true, finished = {} } = {}) {
  const n9 = finished[9] || 0;
  const n13 = finished[13] || 0;
  const n19 = finished[19] || 0;
  // One look at the full board is no decision for a beginner who has not been offered it yet.
  if (n19 > 0 && (player || !beginner || n13 >= MIDDLE_GAMES || n19 >= MIDDLE_GAMES)) return 19;
  if (n13 >= (beginner ? BEGINNER_MIDDLE : MIDDLE_GAMES)) return 19;
  if (player && !beginner) return n9 >= SMALL_GAMES ? 13 : 19;
  return n9 + n13 < SMALL_GAMES ? 9 : 13;
}

export function otherSize(size) {
  return size === 9 ? 13 : size === 13 ? 19 : 9;
}

/**
 * The first lessons a new player is led through from Today before anything
 * else is offered: the board, liberties, capturing (course.js, unit
 * "stones"). Problems start after the last of them (model/plan.js).
 */
export const FIRST_STEPS = ["stones-board", "stones-liberties", "stones-capture"];

export function firstOffer({ experience = null, games = 0, lessonsDone = 0, stepsDone = null, gameStarted = false } = {}) {
  if (games > 0 || gameStarted) return null;
  // Until capturing is taught, Today's hero is the next of the first lessons.
  if (experience === "new") return (stepsDone ?? Math.min(lessonsDone, FIRST_STEPS.length)) >= FIRST_STEPS.length ? null : "lesson";
  if (experience === "rules") return "small";
  if (experience === "player") return "full";
  return null;
}
