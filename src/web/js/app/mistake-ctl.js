/**
 * Drills of your own mistakes: the position before a costly move of one of
 * your games, to find a better one for; which one Today starts with; and
 * problems like it afterwards.
 */
import * as Games from "../data/games.js";
import { lastOwnGame } from "../play/analysis.js";
import { loadSGF } from "../sgf.js";
import { recordMistake, removeMistake } from "../model/record.js";
import { t } from "../i18n.js";
import * as Audio from "../audio.js";
import { state, update, toast } from "./store.js";
import { changeProfile, isRestoring, remember, setSetting } from "./ctl-core.js";
import { openRecord } from "./library-ctl.js";
import { focusMistake } from "./review-insight.js";
import { reviewGoto } from "./review-nav.js";
import { judgeAt } from "./review-try.js";
import { flow, onFlow } from "../practice/flow.js";
import { practiceHome, practiseTheme, problemsOfTheme } from "./practice-ctl.js";

onFlow({ mistakePlay });

/**
 * The move of your last finished game to play again: the costliest one of
 * it that became a drill and has not been tried since. Null when there is
 * none, or the player had enough of that game (skipAgain).
 */
export function lastGameDrill() {
  const last = lastOwnGame();
  if (!last || state.settings.againSkipped === last.id) return null;
  return state.profile.mistakes.filter((m) => m.gameId === last.id && !m.tries && !m.retired).sort((a, b) => b.loss - a.loss)[0] || null;
}

/** The next one of that game after `id`, when the drill on the board was opened from Today; else null. */
export function moreOfLastGame() {
  const D = state.practice.mistake;
  const next = D?.from === "today" ? lastGameDrill() : null;
  return next && next.id !== D.m.id ? next : null;
}

/** Today no longer offers the last game's moves to play again; they stay among your mistakes. */
export function skipAgain() {
  const m = lastGameDrill();
  if (m) setSetting("againSkipped", m.gameId);
}

/**
 * Open one of your own mistakes as a "find the better move" drill. `from`:
 * where Continue leads back to ("today" | "mistakes"), else read off the
 * page it is opened from.
 */
export function openMistakeDrill(id, { daily = null, from = null } = {}) {
  const m = state.profile.mistakes.find((x) => x.id === id);
  if (!m) return;
  let game;
  try {
    game = loadSGF(m.sgf).game;
  } catch (_) {
    toast(t("library.importError"), "error");
    return;
  }
  const line = game.mainLine();
  game.goto(line[Math.max(0, Math.min(line.length - 1, m.index - 1))].id);
  const back = from || (state.space === "today" ? "today" : state.space === "practice" && state.practice.view === "mistakes" ? "mistakes" : null);
  if (!isRestoring() && !daily) remember();
  state.practice.mistake?.ctl?.abort();
  update((s) => {
    s.space = "practice";
    s.practice = { ...s.practice, view: "mistake", mistake: { m, game, status: "open", tries: 0, tried: [], last: null, revealed: false, from: daily ? null : back, ctl: new AbortController() }, problem: null, daily: daily || null };
  });
}

/** The point a drill calls right, and those as good (within 1.5 points by the closer look). */
const accepts = (m) => m.accept || [m.best];
const same = (p, x, y) => !!p && p.x === x && p.y === y;

/**
 * A stone on the drill's board. The points the closer look accepts are
 * right, the move of the game is not; anything else KataGo judges when it
 * is here, as in the review's Try again, so a good move nobody listed is
 * not called wrong. What a try costs is kept for the page (`tried`).
 */
export async function mistakePlay(x, y) {
  const D = state.practice.mistake;
  if (!D || D.status === "right" || D.status === "revealed" || D.status === "judging") return;
  if (!D.game.canPlay(x, y).ok) {
    toast(t("error.illegal"), "warn");
    return;
  }
  D.tries++;
  D.last = { x, y };
  if (accepts(D.m).some((a) => same(a, x, y))) return found(D);
  if (same(D.m.played, x, y)) return missed(D, "same", D.m.loss);
  if (!state.engine.available) return missed(D, "wrong");
  D.status = "judging";
  Audio.stone(false);
  update();
  const verdict = await judgeAt(D.game, { x, y }, D.m.color, D.ctl.signal);
  if (state.practice.mistake !== D || D.status !== "judging") return;
  if (verdict?.good) found(D, verdict.loss);
  else missed(D, "wrong", verdict?.loss ?? null);
}

function found(D, loss = 0) {
  D.status = "right";
  if (!accepts(D.m).some((a) => same(a, D.last.x, D.last.y))) D.tried = [...D.tried, { ...D.last, loss }];
  Audio.stone(false);
  Audio.correct?.();
  changeProfile((p) => recordMistake(p, D.m.id, { solved: D.tries === 1 && !D.revealed }, Date.now()));
  flow.itemDone("mistake", D.m.id);
  update();
}

function missed(D, status, loss = null) {
  D.status = status;
  if (status === "wrong" && loss != null) D.tried = [...D.tried.filter((p) => !same(p, D.last.x, D.last.y)), { ...D.last, loss }];
  Audio.wrong?.();
  update();
}

export function revealMistake() {
  const D = state.practice.mistake;
  if (!D) return;
  D.ctl.abort();
  D.revealed = true;
  D.status = "revealed";
  changeProfile((p) => recordMistake(p, D.m.id, { solved: false }, Date.now()));
  flow.itemDone("mistake", D.m.id);
  update();
}

/** Problems like the mistake on the board (nothing when it has no theme with problems). */
export function practiseMistake() {
  const theme = state.practice.mistake?.m.theme;
  return theme ? practiseTheme(theme) : null;
}

/** Whether there are problems like this mistake: its theme has a few of them. */
export const mistakeHasProblems = (m) => !!m?.theme && problemsOfTheme(m.theme).length >= 3;

/** After a drill: today's session goes on; the last game's next move; else back to where it was opened. */
export function nextAfterMistake() {
  if (state.practice.daily) return flow.continuePath();
  const next = moreOfLastGame();
  if (next) return openMistakeDrill(next.id, { from: "today" });
  const from = state.practice.mistake?.from;
  if (from === "mistakes") return openMistakes();
  practiceHome();
}

/* ------------------------------------------------ all of your mistakes */

/** Every drill of your games, game by game (practice/mistakes.jsx). */
export function openMistakes() {
  if (!isRestoring()) remember();
  update((s) => {
    s.space = "practice";
    s.practice = { ...s.practice, view: "mistakes", lesson: null, problem: null, daily: null, topic: null, mistake: null, theme: null, shape: null };
  });
}

/** The game a drill came from, reviewed at that move. */
export async function openMistakeGame(id) {
  const m = state.profile.mistakes.find((x) => x.id === id);
  const rec = m && (await Games.loadGame(m.gameId));
  if (!rec) return toast(t("mistakes.noGame"), "warn");
  openRecord(m.gameId);
  const r = state.review;
  if (!r || r.meta.recordId !== m.gameId) return;
  r.autoJump = false;
  const km = r.keyMoves.find((k) => k.index === m.index);
  if (km) focusMistake(km);
  else reviewGoto(Math.min(m.index, r.game.mainLine().length - 1));
}

/** Take a drill away, with an Undo. */
export function dropMistake(id) {
  const before = state.profile.mistakes;
  const m = before.find((x) => x.id === id);
  if (!m) return;
  changeProfile((p) => removeMistake(p, id));
  toast(t("mistakes.removed", [m.index]), "info", 6000, {
    key: "mistake-removed",
    replace: true,
    action: {
      label: t("common.undoAction"),
      run: () => {
        const at = before.indexOf(m);
        changeProfile((p) => (p.mistakes.some((x) => x.id === id) ? p : { ...p, mistakes: [...p.mistakes.slice(0, at), m, ...p.mistakes.slice(at)] }));
        update();
      },
    },
  });
  update();
}
