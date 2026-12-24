/**
 * Drills of your own mistakes: the position before a costly move of one of
 * your games, to find a better one for; which one Today starts with; and
 * problems like it afterwards.
 */
import * as Games from "../data/games.js";
import { loadSGF } from "../sgf.js";
import { recordMistake } from "../model/record.js";
import { t } from "../i18n.js";
import * as Audio from "../audio.js";
import { state, update, toast } from "./store.js";
import { changeProfile, isRestoring, remember } from "./ctl-core.js";
import { flow, onFlow } from "../practice/flow.js";
import { practiceHome, practiseTheme, problemsOfTheme } from "./practice-ctl.js";

onFlow({ mistakePlay });

/**
 * The move of your last finished game to play again: the costliest one of
 * it that became a drill and has not been tried since. Null when there is none.
 */
export function lastGameDrill() {
  const last = Games.listGames()
    .filter((g) => g.result && g.opponent === "ai" && g.source !== "import")
    .reduce((a, g) => (!a || (g.finishedAt || g.updatedAt || 0) > (a.finishedAt || a.updatedAt || 0) ? g : a), null);
  if (!last) return null;
  return state.profile.mistakes.filter((m) => m.gameId === last.id && !m.tries && !m.retired).sort((a, b) => b.loss - a.loss)[0] || null;
}

/** Open one of your own mistakes as a "find the better move" drill. */
export function openMistakeDrill(id, { daily = null } = {}) {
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
  if (!isRestoring() && !daily) remember();
  update((s) => {
    s.space = "practice";
    s.practice = { ...s.practice, view: "mistake", mistake: { m, game, status: "open", tries: 0, last: null, revealed: false }, problem: null, daily: daily || null };
  });
}

export function mistakePlay(x, y) {
  const D = state.practice.mistake;
  if (!D || D.status === "right") return;
  if (!D.game.canPlay(x, y).ok) {
    toast(t("error.illegal"), "warn");
    return;
  }
  D.tries++;
  D.last = { x, y };
  const ok = (D.m.accept || [D.m.best]).some((a) => a.x === x && a.y === y);
  if (ok) {
    D.status = "right";
    Audio.stone(false);
    Audio.correct?.();
    changeProfile((p) => recordMistake(p, D.m.id, { solved: D.tries === 1 && !D.revealed }, Date.now()));
    flow.itemDone("mistake", D.m.id);
  } else {
    D.status = x === D.m.played.x && y === D.m.played.y ? "same" : "wrong";
    Audio.wrong?.();
  }
  update();
}

export function revealMistake() {
  const D = state.practice.mistake;
  if (!D) return;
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

export function nextAfterMistake() {
  if (state.practice.daily) return flow.continuePath();
  practiceHome();
}
