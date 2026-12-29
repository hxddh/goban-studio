/**
 * What a game asks before it does it, in the column under the players
 * (play.jsx AskCard), so that no question covers the board: a pass, a count
 * before the game is over, a resignation. One question at a time,
 * `g.ask`:
 *
 *   "first"   the first pass of a game
 *   "ends"    a pass that answers a pass: the game ends and is counted
 *   "early"   a count while the game is not over yet
 *   "resign"  giving the game up
 */
import * as Engine from "../engine.js";
import { t } from "../i18n.js";
import * as Audio from "../audio.js";
import { state, update, announce } from "./store.js";
import { moveText } from "../a11y.js";
import { colorName } from "./game-view.js";
import { moveMade } from "../model/clock.js";
import { gameOver, persistCurrent } from "./game-session.js";
import { finishGame } from "./game-end.js";
import { afterMove, maybeComputerMove, ponder } from "./game-turn.js";

function ask(g, what) {
  g.ask = what;
  g.ghost = null;
  announce(askText(g));
  update({ menu: null });
}

/** What the question on screen says. */
export function askText(g = state.game) {
  if (g?.ask === "resign") return t("play.resignConfirm");
  if (g?.ask === "early") return t(g.opponent === "ai" ? "play.countEarlyBody" : "play.countEarlyBodyTwo");
  if (g?.ask !== "ends") return t("play.passAsk");
  return g.opponent === "ai" ? t("play.passAskEndsAi") : t("play.passAskEnds", [colorName(-g.game.turn)]);
}

/** The question answered with yes. */
export function answerAsk() {
  const g = state.game;
  if (g?.ask === "resign") return resignNow();
  if (g?.ask !== "early") return passNow();
  g.ask = null;
  if (g.paused || g.game.phase !== "playing" || gameOver(g)) return update();
  countNow(g, { early: !settled(g) });
}

/** The question answered with no (Cancel, Esc, a move on the board). */
export function cancelAsk() {
  const g = state.game;
  if (!g?.ask) return false;
  g.ask = null;
  update();
  return true;
}

/* ------------------------------------------------------------- pass */

/** The player has passed before in this game (both sides in a game between two people). */
function passedBefore(g) {
  return g.game.path.some((n) => n.move?.pass && (g.opponent === "human" || n.move.color === g.humanColor));
}

/**
 * Pass. The first pass of a game is asked about, and so is a pass that
 * answers a pass, which ends the game and starts the count; asking again
 * while it waits confirms it. Any other pass is played at once: the status
 * line says so, and Undo takes it back.
 */
export function requestPass() {
  const g = state.game;
  if (!g || g.paused || g.thinking || g.pending || g.game.phase !== "playing" || gameOver(g)) return;
  if (g.opponent === "ai" && g.game.turn !== g.humanColor) return;
  if (g.ask === "first" || g.ask === "ends") return passNow();
  // (After "Keep playing" from a count the passes before it end nothing.)
  const ends = g.game.current.passes > 0;
  if (!ends && passedBefore(g)) return passNow();
  ask(g, ends ? "ends" : "first");
}

/** The pass, confirmed or needing no confirmation. */
export function passNow() {
  const g = state.game;
  if (!g || g.paused || g.thinking || g.pending || g.game.phase !== "playing" || gameOver(g)) return;
  if (g.opponent === "ai" && g.game.turn !== g.humanColor) return;
  g.ask = null;
  g.redo = [];
  const color = g.game.turn;
  g.game.pass();
  g.clock = moveMade(g.clock, color);
  Audio.pass();
  announce(moveText({ color, pass: true }));
  afterMove({ human: true });
}

/* ------------------------------------------------------------ count */

/** The engine has said of this very position that a count would come out right (game-turn.js propose). */
const settled = (g) => g.proposal || g.settledAt === g.game.moveNumber;

/**
 * Count now (the proposal's button, or More → Count). When the engine has
 * said the position is settled, the count starts. Otherwise the game is not
 * over yet: borders may be open and stones still in atari, so a count would
 * not be a result. It asks first, and a game counted that way is not rated
 * (g.early, unratedReason).
 */
export function acceptCount() {
  const g = state.game;
  if (!g || g.paused || g.game.phase !== "playing" || gameOver(g)) return;
  if (settled(g)) return countNow(g, { early: false });
  ask(g, "early");
}

/** Both sides pass, and the count starts. */
function countNow(g, { early }) {
  if (early) g.early = true;
  g.proposal = false;
  g.ask = null;
  g.redo = [];
  Engine.cancel();
  g.gen++;
  g.thinking = false;
  const first = g.game.turn;
  g.game.pass({ color: first, force: true });
  g.game.pass({ color: -first, force: true });
  Audio.pass();
  afterMove();
}

/** "Keep playing" to the offer to count: not asked again for three moves each. */
export function dismissProposal() {
  const g = state.game;
  if (!g) return;
  g.proposal = false;
  g.proposalSeen = g.game.moveNumber;
  persistCurrent();
  update();
}

/** "Keep playing" from the count. */
export function resumePlay() {
  const g = state.game;
  if (!g?.scoring) return;
  // The count's search (dead stones) is stopped; its answer would belong to no count.
  Engine.cancel();
  g.game.resumePlay();
  g.scoring = null;
  // Played on: an early count no longer stands, the game can end properly. And
  // the offer to count is answered, as when it is declined.
  g.early = false;
  g.proposalSeen = g.game.moveNumber;
  // The record of the moves still ends with two passes; this says they did not end it.
  g.resumedAt = g.game.moveNumber;
  persistCurrent();
  update();
  maybeComputerMove();
  ponder();
}

/* ----------------------------------------------------------- resign */

export function requestResign() {
  const g = state.game;
  if (!g || g.game.phase !== "playing" || gameOver(g)) return;
  ask(g, "resign");
}

function resignNow() {
  const g = state.game;
  g.ask = null;
  // While it was asked the game may have moved on: the computer passed and
  // the count began, or it resigned. Resigning then would leave a result and
  // a count at once.
  if (g.game.phase !== "playing" || gameOver(g) || g.scoring) return update();
  const color = g.opponent === "ai" ? g.humanColor : g.game.turn;
  Engine.cancel();
  g.gen++;
  g.thinking = false;
  g.pending = null;
  g.game.resign(color);
  finishGame();
}
