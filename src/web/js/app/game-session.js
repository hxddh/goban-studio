/**
 * The game on the board (state.game): its state, saving it as it goes, the
 * Library record of a finished game, and the unfinished game that is parked
 * and resumed.
 */
import { BLACK, WHITE } from "../rules.js";
import * as Engine from "../engine.js";
import * as Games from "../data/games.js";
import { t } from "../i18n.js";
import { state, update, toast } from "./store.js";
import { saveEdits } from "./review-analysis.js";
import { visitsFor } from "../play/analysis.js";

/* ------------------------------------------------------------ state */

/** Cache a strong-enough KataGo search from play so post-game review opens with it ready. */
export function cacheEval(g, node, a) {
  if (!g || !node || !a?.moves?.length) return;
  if (a.engine && a.engine !== "standard" && a.engine !== "strong") return;
  const top = a.moves[0];
  if (!Number.isFinite(top?.winrate) || !Number.isFinite(top?.scoreLead)) return;
  const need = Engine.scaledVisits(visitsFor(g.game.size), a.engine || "standard");
  if ((a.visits || 0) < need) return;
  (g.evals ||= {})[node.id] = {
    source: "katago",
    winrate: top.winrate,
    scoreLead: top.scoreLead,
    best: top.pass ? { pass: true } : { x: top.x, y: top.y },
    pv: top.pv || [],
    moves: a.moves,
    ownership: a.ownership,
  };
}

/** The signal of everything a game queued (cancelled when it is replaced). */
export const gameSignal = (g) => Engine.sched.ownerSignal(g?.owner);

/**
 * The opponent of a game from its meta: the implementation it was
 * played with (`impl`) when the app still knows it, else what plays its
 * `rank` now (the New game choice, or the `opponentRank` setting).
 */
export function opponentOf(meta = {}) {
  if (meta.impl && Engine.impl(meta.impl)) return { rank: Engine.implLabel(meta.impl), impl: meta.impl };
  const o = Engine.opponentFor(meta.rank ?? state.settings.opponentRank);
  return { rank: o.label, impl: o.impl };
}

/**
 * Play went on after a count ("Keep playing"), which the moves alone do not
 * say: they still have two passes in a row. Those before `at` end nothing.
 */
export function goOnFrom(game, at) {
  if (!Number.isInteger(at) || game.current.result) return;
  let passes = 0;
  for (let n = game.current; n?.move?.pass; n = n.parent) passes++;
  game.current.passes = Math.min(passes, Math.max(0, game.moveNumber - at));
  game.current.phase = game.current.passes >= 2 ? "scoring" : "playing";
}

export function freshGameState(game, meta = {}) {
  if (meta.from > 0) game.from = meta.from;
  goOnFrom(game, meta.resumedAt);
  // A new game ends whatever the last one still had queued (its
  // pondering); the last game's analysis carries on in the background
  // (play/analysis.js).
  if (state.game?.owner) Engine.sched.cancelOwner(state.game.owner);
  return {
    owner: Engine.sched.newOwner("game"),
    game,
    recordId: meta.recordId || null,
    name: meta.name || "",
    opponent: meta.opponent === "human" ? "human" : "ai",
    humanColor: meta.humanColor === WHITE ? WHITE : BLACK,
    // The opponent is a rank; `impl` is what plays it (opponents.js),
    // `rank` the measured rank of that implementation, as shown.
    ...opponentOf(meta),
    playStyle: meta.playStyle === "classical" ? "classical" : "modern",
    thinking: false,
    engineFailed: false, // The computer could not move; the panel offers Retry
    pondering: false,
    paused: false,
    gen: 0,
    hint: null,
    scoring: null,
    undos: meta.undos || 0,
    hints: meta.hints || 0,
    taught: meta.taught || 0, // moves taken back after a teaching warning
    aided: { ...meta.aided }, // move number → what the player's own first move there cost, or null (noteAided)
    reviewed: meta.reviewed === true, // opened review mid-game: never rated
    early: meta.early === true, // counted before the game was decided: not rated
    saved: !!meta.recordId,
    clock: meta.clock || null,
    eval: null, // latest analysis of the position on the board
    evals: {}, // node.id → KataGo review point cached during play
    before: null, // analysis of the position before the player's move (teaching)
    pending: null, // teaching warning waiting for the player's choice
    proposalDead: null, // the stones it takes for dead, when there are many
    proposal: false, // "the game looks finished — count?"
    proposalSeen: Number.isInteger(meta.proposalSeen) ? meta.proposalSeen : -1, // The move number of the last "keep playing"
    settledAt: -1, // the move at which the engine last said a count would come out right
    resumedAt: Number.isInteger(meta.resumedAt) ? meta.resumedAt : -1, // the move at which play went on after a count
    aiLow: 0,
    ghost: null, // two-click placement
    redo: [], // moves taken back that Redo can play again: one list of moves per undo
    ask: null, // the question under the players: "first" | "ends" | "early" | "resign" (game-ask.js)
    assistSaid: false, // "this game will not be rated" was said
    captureFx: null,
    analysis: null, // whole-game analysis, shared with review
    rated: !!meta.rated,
  };
}

/**
 * A rated game stops being rated with its first undo, hint or mid-game review
 * (model/player.js: assisted). Said once per game, when it happens.
 */
export function noteAssisted(g, key = "play.unratedNow") {
  if (g.opponent !== "ai" || !g.rated || g.assistSaid || g.undos + g.hints > 0 || g.reviewed) return;
  g.assistSaid = true;
  toast(t(key), "info", { key: "unrated" });
}

/**
 * The player's next move is not only their own: a hint was asked for here,
 * or the move played here first was taken back. What that move cost is
 * kept when it is known, for the level (model/move-loss.js). The first
 * thing noted at a move stands; what was noted after it is of moves that
 * are gone.
 */
export function noteAided(g, loss = null) {
  if (g.opponent !== "ai") return;
  const n = g.game.moveNumber + 1;
  for (const k of Object.keys(g.aided)) if (Number(k) > n) delete g.aided[k];
  // (The first word stays: after a hint, null, a move taken back there is not the player's own either.)
  if (!(n in g.aided)) g.aided[n] = loss;
}

export function persistCurrent() {
  const g = state.game;
  if (!g) return;
  Games.saveCurrent(g.game, {
    recordId: g.recordId,
    humanColor: g.humanColor,
    opponent: g.opponent,
    rank: g.rank,
    impl: g.impl,
    playStyle: g.playStyle === "classical" ? "classical" : undefined,
    name: g.name,
    undos: g.undos,
    hints: g.hints,
    taught: g.taught || undefined,
    aided: Object.keys(g.aided).length ? g.aided : undefined,
    reviewed: g.reviewed || undefined,
    early: g.early || undefined,
    from: g.game.from || undefined,
    resumedAt: g.resumedAt >= 0 ? g.resumedAt : undefined,
    proposalSeen: g.proposalSeen >= 0 ? g.proposalSeen : undefined,
    // The offer to count, while it stands for the position on the board.
    settled: g.settledAt === g.game.moveNumber ? { at: g.settledAt, dead: g.proposalDead } : undefined,
    clock: g.clock,
    rated: g.rated,
  });
}

function recordMeta(g) {
  return {
    id: g.recordId,
    name: g.name,
    humanColor: g.humanColor,
    opponent: g.opponent,
    rank: g.opponent === "ai" ? g.rank : null,
    impl: g.opponent === "ai" ? g.impl : null,
    playStyle: g.playStyle === "classical" ? "classical" : undefined,
    undos: g.undos,
    hints: g.hints,
    taught: g.taught || undefined,
    aided: Object.keys(g.aided).length ? g.aided : undefined,
    reviewed: g.reviewed || undefined,
    early: g.early || undefined,
    from: g.game.from || undefined,
    resumedAt: g.resumedAt >= 0 ? g.resumedAt : undefined,
    source: "game",
  };
}

/**
 * Finished or explicitly saved games go to the history (data/games.js);
 * nothing else does. A write that fails is said once by the store's toast.
 */
export function saveToLibrary({ quiet = false } = {}) {
  const g = state.game;
  if (!g || g.game.moveNumber === 0) return null;
  // Saved unfinished, its record knows what it takes to continue it, and
  // that it is rated: looking at it there ends that (library-ctl openRecord).
  const rec = Games.saveGame(g.game, unfinishedGame(g) ? { ...recordMeta(g), clock: g.clock || null, rated: !!g.rated } : recordMeta(g));
  g.recordId = rec.id;
  g.saved = true;
  persistCurrent();
  update();
  if (!quiet) toast(t("toast.saved"), "success");
  return rec;
}

/* ------------------------------------------- Unfinished games */

/** Moves the player made in a game (both sides' in a game between two people). */
export function humanMoves(g = state.game) {
  if (!g) return 0;
  let n = 0;
  for (const node of g.game.mainLine()) if (node.move && (g.opponent === "human" || node.move.color === g.humanColor)) n++;
  return n;
}

/**
 * A game in progress that replacing it would lose: no result, and at least
 * one move of the player's. Also what "a game in progress" means on
 * Today and Play's home (play/home.jsx gameInProgress), and whether Play
 * opens on the board at launch: a board where only the computer moved is
 * not one yet.
 */
export function unfinishedGame(g = state.game) {
  return !!g && !g.game.mainLine().at(-1)?.result && !g.game.current.result && humanMoves(g) > 0;
}

/**
 * Before anything replaces the game on the board (New game, Play from
 * here, a game of the Library resumed, the explorer's Play from here): a
 * game in progress is saved to the Library as unfinished, with what it
 * takes to continue it (docs/design.md, "Unfinished games"). Opening it
 * there continues it (resumeRecord). It is not rated until it is finished.
 * A game with fewer than KEEP_MOVES moves of the player's is not kept (a
 * stray click does not make a row in the Library), unless it is already
 * there. Returns its record, or null when there was nothing to keep.
 */
const KEEP_MOVES = 2;

export function parkCurrent({ quiet = false } = {}) {
  const g = state.game;
  if (!unfinishedGame(g)) return null;
  if (humanMoves(g) < KEEP_MOVES && !(g.recordId && Games.getGame(g.recordId))) return null;
  // A review of this game open on top (Review so far) keeps its edits.
  if (state.review?.source === "current" && state.review.game === g.game) saveEdits(state.review);
  const rec = Games.saveGame(g.game, { ...recordMeta(g), clock: g.clock || null, rated: !!g.rated });
  g.recordId = rec.id;
  g.saved = true;
  if (!quiet) toast(t("data.parked"));
  return rec;
}

/** Play shows a review instead of the live game. */
export function playReviewing() {
  return !!state.review && (state.review.meta.space || "play") === "play";
}

/**
 * A rated game with a clock, seen from another page: its clock stands
 * still there, so its position is not shown (as when it is paused).
 */
export const hiddenAway = (g) => !!g && !!g.clock && !!g.rated && g.opponent === "ai" && !!g.game && unfinishedGame(g);

/**
 * The game's board is on screen — by the same rule Play draws it
 * (app.jsx PlaySpace): in Play, no review, and the game view or a game that
 * is not over. The clock, the report and the board's keys follow this.
 */
export function boardShown() {
  return state.space === "play" && !playReviewing() && playShowsBoard();
}

/**
 * Play shows the board (else its home): the game view, or a game in
 * progress (unfinishedGame). A game just started is in the game view; one
 * restored at launch with no move of the player's yet, or none at all,
 * leaves Play on its home with the suggested game.
 */
export function playShowsBoard() {
  return !!state.game && (state.play.view === "game" || unfinishedGame());
}

export function isComputerTurn() {
  const g = state.game;
  return !!g && g.opponent === "ai" && g.game.phase === "playing" && !g.game.current.result && g.game.turn !== g.humanColor;
}

export function gameOver(g = state.game) {
  return !!g.game.current.result;
}
