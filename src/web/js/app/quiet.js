/**
 * The quiet game (docs/design.md §7): while a game is being played the
 * screen keeps the board, the two players and the few things a player does.
 * The places, Settings, the game's facts and its last moves are still there,
 * unseen (styles.css `.app.quiet`); they come back when the pointer moves
 * over the column, when the keyboard reaches them, or with ⌘/Ctrl+. (then
 * they stay). Only an attribute on the page changes: nothing is laid out
 * again, and nothing moves.
 */
import { state } from "./store.js";
import { boardShown, playReviewing } from "./game-session.js";

/** How long they stay after the pointer's last move over the column. */
export const AWAKE_MS = 2500;

/** A game is on the board and going on: not counted, not over, not paused. */
export function quietGame(s = state) {
  const g = s.game;
  return !!g && boardShown() && !playReviewing() && !g.scoring && !g.paused && !g.game.current.result && g.game.phase === "playing";
}

let timer = 0;
let pinned = false;

const root = () => document.documentElement;
function show(on) {
  clearTimeout(timer);
  if (on || pinned) root().dataset.awake = "";
  else delete root().dataset.awake;
}

/** ⌘/Ctrl+. : show them until asked again. */
export function toggleAwake() {
  pinned = !pinned;
  show(false);
}

function onPointer(e) {
  if (pinned || !(e.target instanceof Element)) return;
  if (!e.target.closest(".panel, .topnav, .toolbar")) {
    if (root().dataset.awake !== undefined) show(false);
    return;
  }
  show(true);
  timer = window.setTimeout(() => show(false), AWAKE_MS);
}

/** Follow the pointer (once, when the app starts). */
export function watchPointer() {
  addEventListener("pointermove", onPointer, { passive: true });
  addEventListener("pointerdown", onPointer, { passive: true });
}
