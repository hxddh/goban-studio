/**
 * How a game ends: the clock, the count and its dead stones, the result,
 * the rating, the post-game review, and the game as a file.
 */
import { BLACK } from "../rules.js";
import * as Engine from "../engine.js";
import * as Games from "../data/games.js";
import { estimate, ratingChange } from "../model/level.js";
import { implOpponent } from "../model/ladder.js";
import { recordGame } from "../model/record.js";
import { rateBase } from "../model/rerate.js";
import { t } from "../i18n.js";
import * as Audio from "../audio.js";
import { hasFileDialogs, hasNative, normalizePaths, revealPath, saveFileDialog } from "../host.js";
import { writeFilePieces, writeTextFile } from "../host-files.js";
import { state, update, toast, dismissToastKey, announce, clockChanged } from "./store.js";
import { changeProfile, resultText, resumeLive, setSetting } from "./ctl-core.js";
import { tick } from "../model/clock.js";
import { openBoundaries } from "../play/scoring-check.js";
import { dropReview, openReview } from "./review-session.js";
import { recordIdOf } from "./review-position.js";
import { boardShown, gameOver, gameSignal, noteAssisted, persistCurrent, saveToLibrary } from "./game-session.js";

/* ------------------------------------------------------------ clock */

let lastTick = 0;
export function clockTick() {
  const now = performance.now();
  const dt = lastTick ? (now - lastTick) / 1000 : 0;
  lastTick = now;
  const g = state.game;
  if (!g?.clock || g.paused || dt <= 0 || dt > 2) return;
  // Only while the game is on screen: not on Play's home, in the explorer or in Practice.
  if (!boardShown() || (typeof document !== "undefined" && document.hidden)) return;
  if (gameOver(g) || g.scoring || g.pending || g.ask || g.proposal || g.game.phase !== "playing" || state.sheet) return;
  const color = g.game.turn;
  // The computer's own thinking is not charged; only the person's clock runs.
  if (g.opponent === "ai" && color !== g.humanColor) return;
  const r = tick(g.clock, color, dt);
  g.clock = r.clock;
  if (r.flagged) {
    Engine.cancel();
    g.gen++;
    g.game.setResult((color === BLACK ? "W" : "B") + "+T");
    toast(t("play.timeUp"));
    finishGame();
    return;
  }
  if (r.enteredByo) Audio.byoEnter();
  else if (r.tickSecond) Audio.byoTick(r.tickSecond <= 3);
  // Only the clocks re-render (store.js clockChanged), not the app.
  clockChanged();
}

/** Pause or resume a timed game. Rated games veil the board while paused. */
export function togglePause() {
  const g = state.game;
  if (!g?.clock || gameOver(g) || g.scoring || g.game.phase !== "playing") return;
  g.paused = !g.paused;
  if (g.paused) {
    Engine.cancel();
    g.gen++;
    g.thinking = false;
    g.pondering = false;
    g.ghost = null;
    update();
  } else {
    lastTick = performance.now();
    update();
    resumeLive();
  }
}

/* ---------------------------------------------------------- scoring */

export async function startScoring() {
  const g = state.game;
  // This count's own token: after Resume and a second count, the
  // first count's late answer is not this one's.
  const token = {};
  const node = g.game.current;
  // What to do after the pass is done: its notice goes.
  dismissToastKey("passed");
  g.ask = null;
  g.scoring = { dead: [], score: g.game.score([]), open: null, source: "pending", at: performance.now(), token };
  update();
  let dead = { stones: [], source: "manual" };
  try {
    dead = await Engine.deadStones(g.game, { node, signal: gameSignal(g) });
  } catch (_) {}
  if (state.game !== g || g.scoring?.token !== token || g.game.current !== node) return;
  const score = g.game.score(dead.stones);
  const open = openBoundaries(node.board, dead.stones, score.seki);
  g.scoring = { dead: dead.stones, score, open, source: dead.source, at: performance.now(), token };
  update();
}

export function toggleDead(x, y) {
  const g = state.game;
  // Not while KataGo is still marking (its answer would undo the click).
  if (!g?.scoring || g.scoring.source === "pending") return;
  const v = g.game.board.get([x, y]);
  if (!v) return;
  const chain = g.game.board.getChain([x, y]).map(([cx, cy]) => ({ x: cx, y: cy }));
  const isDead = g.scoring.dead.some((d) => d.x === x && d.y === y);
  let dead = g.scoring.dead.filter((d) => !chain.some((c) => c.x === d.x && c.y === d.y));
  if (!isDead) dead = dead.concat(chain);
  const score = g.game.score(dead);
  const open = openBoundaries(g.game.current.board, dead, score.seki);
  g.scoring = { ...g.scoring, dead, score, open };
  update();
}

export function confirmScore() {
  const g = state.game;
  if (!g?.scoring) return;
  g.game.setResult(g.scoring.score.result);
  g.scoring = null;
  finishGame();
}

/* -------------------------------------------------------- game over */

function humanWon(g) {
  const r = g.game.current.result;
  if (!/^[BW]\+/.test(r || "")) return null;
  return r.startsWith("B") === (g.humanColor === BLACK);
}

export function finishGame() {
  const g = state.game;
  const result = g.game.current.result;
  g.pending = null;
  g.proposal = false;
  g.paused = false;
  if (state.settings.evalNote) setSetting("evalNote", false);
  // A finished game has no count in progress (one could be left by a race).
  g.scoring = null;
  const won = g.opponent === "ai" ? humanWon(g) : null;
  if (won === true) Audio.win();
  else if (won === false) Audio.lose();
  else Audio.gameEnd?.();
  saveToLibrary({ quiet: true });
  // Rating: games against the computer with enough moves to mean something
  // (model/player.js recordGame rates a game once, by its measured opponent).
  g.redo = [];
  g.ask = null;
  // A game counted before it was decided (acceptCount) or reviewed mid-game has no result to rate.
  if (g.opponent === "ai" && g.rated && !g.early && !g.reviewed && g.game.moveNumber >= 12) {
    const handicap = g.humanColor === BLACK ? g.game.handicap : -g.game.handicap;
    // Against the implementation that played, by its measured strength
    // (the offline engine counts as the standard level of the rank).
    const impl = g.played || Engine.resolveOpponent({ rank: g.rank, impl: g.impl }, {}).id;
    const size = g.game.size;
    const opponent = implOpponent(impl, { size, handicap });
    // What "Count again" needs to replace this game's rating step (model/rerate.js); `even`: the
    // computer's strength without the handicap, for a game read by its moves (model/move-loss.js).
    if (g.recordId) Games.patchGame(g.recordId, { rateBase: { ...rateBase(state.profile, size), opponent, handicap, even: implOpponent(impl, { size }), eligible: true } });
    if (won !== null) rate(g, { won, result, size, handicap, opponent });
  }
  if (g.ratingChange && g.recordId) Games.patchGame(g.recordId, { rating: g.ratingChange });
  announce(resultText(result));
  // The same board turns into the post-game review, in place: its analysis
  // is the game's one analysis (stored with it, play/analysis.js). Away
  // from the board (the computer resigned meanwhile), when it is back.
  showFinished();
}

/** Rate the finished game (once; one with undos, hints, moves taken back after a warning or mid-game review is recorded unrated). */
function rate(g, { won, result, size, handicap, opponent }) {
  const now = Date.now();
  const before = estimate(state.profile, { size, now });
  const id = g.recordId || String(now);
  changeProfile((p) => recordGame(p, { id, at: now, size, won, result, moves: g.game.moveNumber, color: g.humanColor, handicap, opponent, undos: g.undos, hints: g.hints, taught: g.taught, assisted: g.reviewed ? true : undefined }));
  const rec = state.profile.games.find((x) => x.id === id);
  g.rated = false;
  g.trendId = id;
  if (rec?.rating) {
    const after = estimate(state.profile, { size, now });
    g.ratingDelta = rec.rating.delta;
    // The estimate before and after, for the report ("≈ 12 kyu → ≈ 11 kyu (±1)").
    g.ratingChange = ratingChange(before, after);
  }
}

/**
 * Why the result of a game against the computer was not rated, in a phrase
 * ("You used hints: ..."), or "" when it was played without help. Takes the
 * game on the board or a Library record ({ opponent, undos, hints, taught, reviewed, early }).
 */
export function unratedReason(g) {
  if (!g || g.opponent !== "ai") return "";
  if (g.early) return t("play.unrated.early");
  if (g.reviewed) return t("play.unrated.reviewed");
  const undos = g.undos > 0;
  const hints = g.hints > 0;
  if (!undos && !hints) return g.taught > 0 ? t("play.unrated.taught") : "";
  return t(undos && hints ? "play.unrated.both" : undos ? "play.unrated.undos" : "play.unrated.hints");
}

/** Positions already evaluated by KataGo during play, aligned to the main line. */
function cachedLine(g) {
  const map = g?.evals;
  if (!map) return null;
  const line = g.game.mainLine();
  const pts = line.map((n) => map[n.id] || null);
  return pts.some(Boolean) ? pts : null;
}

/** The finished game on the board as its review: the result, the balance, the key moments. */
export function openPostGame(g = state.game, { inPlace = true } = {}) {
  if (!g || !g.game.mainLine().at(-1).result || g.game.mainLine().length < 2) return;
  Engine.cancel();
  g.gen++;
  g.thinking = false;
  openReview(g.game, { source: "current", humanColor: g.opponent === "ai" ? g.humanColor : null, points: g.analysis || null, existing: cachedLine(g), inPlace, autoJump: true, space: "play" });
}

/**
 * The board of Play shows the game in play; a finished one is its review.
 * Called where Play's board comes back (history, its word over the column).
 */
export function showFinished() {
  const g = state.game;
  // A review left open in another space (a record or classic in the
  // Library) does not hold back this game's report; it is closed first.
  if (!boardShown()) return;
  if (g?.game.mainLine().at(-1).result && !g.scoring) {
    if (state.review) dropReview();
    openPostGame(g);
  }
}

/** unratedReason for the game a review is of (the game on the board, or its Library record). */
export function reviewUnrated(r = state.review) {
  if (!r || r.meta.classic) return "";
  const id = recordIdOf(r);
  const rec = id ? Games.getGame(id) : null;
  const g = r.source === "current" && state.game?.game === r.game ? state.game : rec;
  // Analysed, and the level stayed: too few moves of the player's own (model/move-loss.js), or a game from before they were read.
  if (rec?.learned && !rec.rating && g && !g.early && !g.reviewed && (g.undos > 0 || g.hints > 0 || g.taught > 0)) return t("play.unrated.none");
  return unratedReason(g);
}

/** Did the game go one way and the level (`change`: a record's rating step) the other? The review then says why. */
export function againstResult(change, won) {
  if (!change || won == null) return false;
  const moved = change.before.rank - change.after.rank; // kyu count down
  return moved !== 0 && moved > 0 !== won;
}

export function resultHeadline(g) {
  const r = g.game.current.result;
  if (!r) return "";
  if (g.opponent !== "ai") return resultText(r);
  const won = humanWon(g);
  return won === null ? resultText(r) : won ? t("result.youWon") : t("result.youLost");
}

/**
 * Open the review of the game on the board ("Review so far", the game that
 * ended, or with `look` the unfinished game looked at from the Library).
 */
export function reviewCurrentGame({ look = false } = {}) {
  const g = state.game;
  // (Not during the count either: its dead stones are marked on this very position.)
  if (!g || (g.paused && !look) || g.scoring || g.game.mainLine().length < 2) return;
  // Opening full engine review mid-game in a rated AI game ends its rating eligibility, like undo/hint.
  if (g.opponent === "ai" && g.rated && !gameOver(g)) {
    noteAssisted(g, "play.unratedNowReview");
    g.reviewed = true;
    g.rated = false;
    persistCurrent();
  }
  Engine.cancel();
  g.gen++;
  g.thinking = false;
  openReview(g.game, { source: "current", humanColor: g.opponent === "ai" ? g.humanColor : null, points: g.analysis || null, existing: cachedLine(g), ...(look ? { look: true, name: g.name, space: "library", back: "library", autoJump: true } : {}) });
}

export async function exportSGF(game = state.game?.game, name = state.game?.name) {
  if (!game) return;
  if (game === state.game?.game && state.game.paused && state.game.rated && state.game.opponent === "ai") return;
  update({ menu: null });
  await saveText((name || "goban-studio") + ".sgf", game.toSGF(), "application/x-go-sgf");
}

/**
 * Save text (a string, or its pieces: an async iterable, for a file that may
 * be large) through the native save dialog, or as a browser download.
 * Resolves true when it was saved. In the app a failed write is an
 * error, never a silent fallback to a download link (a WebView ignores
 * those); the link is the browser preview's only.
 */
export async function saveText(filename, text, mime = "text/plain", { done = t("toast.exported") } = {}) {
  if (hasNative()) {
    if (!hasFileDialogs()) {
      toast(t("data.exportFailed"), "error", 6000);
      return false;
    }
    const path = await saveFileDialog({ title: t("common.export"), defaultName: filename });
    if (path == null || (Array.isArray(path) && path.length === 0)) return false;
    const chosen = normalizePaths(path)[0];
    const write = typeof text === "string" ? writeTextFile(chosen, text) : writeFilePieces(chosen, text).then(() => true, () => false);
    if (chosen && (await write)) {
      revealPath(chosen);
      toast(done, "success");
      return true;
    }
    toast(t("data.exportFailed"), "error", 6000);
    return false;
  }
  const parts = [];
  if (typeof text === "string") parts.push(text);
  else for await (const piece of text) parts.push(piece);
  const blob = new Blob(parts, { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(done, "success");
  return true;
}
