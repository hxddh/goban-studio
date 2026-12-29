/**
 * Which game to offer (the suggested opponent, the first-run offer) and
 * starting one: New game, the game restored at launch, Continue, an
 * unfinished game resumed, play on from a review position.
 */
import { BLACK, WHITE, Game, defaultKomi, normalizeRules } from "../rules.js";
import { loadSGF } from "../sgf.js";
import * as Engine from "../engine.js";
import * as Games from "../data/games.js";
import { focus } from "../model/focus.js";
import { handicapAgainst, suggestedGame } from "../model/level.js";
import { t } from "../i18n.js";
import { state, update, toast, announce } from "./store.js";
import { defaultRules, openSheet, playerRankNow, remember, setGameHooks, setSetting, syncMenus } from "./ctl-core.js";
import { clockTime, newClock, timeWord } from "../model/clock.js";
import * as M from "../models.js";
import { levelFor } from "../opponents.js";
import { downloadModel } from "./models-ctl.js";
import { dropReview } from "./review-session.js";
import { saveEdits } from "./review-analysis.js";
import { gameAt } from "./review-try.js";
import { FIRST_STEPS, finishedBySize, firstOffer, otherSize, suggestedSize } from "./first-run.js";
import { freshGameState, parkCurrent, persistCurrent, unfinishedGame } from "./game-session.js";
import { showFinished, startScoring } from "./game-end.js";
import { maybeComputerMove, ponder } from "./game-turn.js";

export function restoreCurrent() {
  const saved = Games.loadCurrent();
  if (saved?.sgf) {
    try {
      const { game } = loadSGF(saved.sgf);
      state.game = freshGameState(game, saved);
      restoreOffer(state.game, saved.settled);
      // Its Library record (game files are read when needed) is read now, for the review and the result.
      if (saved.recordId && !Games.isLoaded(saved.recordId)) Games.loadGame(saved.recordId);
      // A game saved during the count (both passed) counts again;
      // otherwise it would have neither a count nor its play controls.
      if (game.phase === "scoring" && !game.current.result) startScoring();
      return;
    } catch (_) {
      /* fall through */
    }
  }
  // Nothing saved, nothing on the board: Play shows its home (the
  // suggested game, with its handicap, and New game) until a game starts.
  state.game = null;
}

/** The offer to count a game was left with stands again, unless it had been declined. */
function restoreOffer(g, settled) {
  if (!settled || settled.at !== g.game.moveNumber || g.game.phase !== "playing") return;
  g.settledAt = settled.at;
  g.proposalDead = settled.dead || null;
  g.proposal = g.proposalSeen < 0 || g.game.moveNumber >= g.proposalSeen + 6;
}

/**
 * Continue an unfinished game from the Library: it becomes the game on the
 * board, with its opponent, colour, clock and rating as they were (the
 * game it replaces is parked first). Its record stays the same record, so
 * finishing it updates that entry.
 */
export async function resumeRecord(id) {
  // A note just written on it in the review is in its file before the file is read.
  if (state.review) saveEdits(state.review);
  if (!Games.isLoaded(id) && !(await Games.loadGame(id))) return toast(t("store.readFailed"), "error", 5000, { key: "store" });
  const rec = Games.getGame(id);
  if (!rec?.sgf) return;
  if (state.game?.recordId === id && unfinishedGame(state.game)) return continueCurrent();
  let game;
  try {
    game = loadSGF(rec.sgf).game;
  } catch (_) {
    return toast(t("library.importError"), "error");
  }
  parkCurrent();
  Engine.cancel();
  remember();
  if (state.review) dropReview();
  if (state.game) state.game.gen++;
  update((s) => {
    s.game = freshGameState(game, {
      recordId: rec.id,
      name: rec.name,
      opponent: rec.opponent,
      humanColor: rec.humanColor,
      rank: rec.rank,
      impl: rec.impl,
      undos: rec.undos,
      hints: rec.hints,
      taught: rec.taught,
      aided: rec.aided,
      playStyle: rec.playStyle,
      reviewed: rec.reviewed,
      early: rec.early,
      from: rec.from,
      resumedAt: rec.resumedAt,
      clock: rec.clock || null,
      rated: rec.rated === true,
    });
    s.space = "play";
    s.play = { ...s.play, view: "game", explorer: null };
    s.sheet = null;
    s.review = null;
  });
  if (game.phase === "scoring" && !game.current.result) startScoring();
  persistCurrent();
  syncMenus();
  maybeComputerMove();
  ponder();
}

/* --------------------------------------------------------- new game */

/**
 * The opponent to suggest on one board (model/level.js suggestedGame): of
 * the ranks that play here, the one you are expected to score about even
 * against, with stones for what remains. With autoStrength off, the rank
 * last chosen. { size, opponentRank, label, handicap }.
 */
export function suggestedOpponent(size = 19) {
  const installed = Engine.installed();
  const s = state.settings;
  if (s.autoStrength === false) {
    const pick = Engine.nearest(s.opponentRank, installed);
    return { size, opponentRank: pick.rank, label: pick.label, handicap: handicapAgainst(state.profile, pick.impl, { size, installed }) };
  }
  const { opponentRank, label, handicap } = suggestedGame(state.profile, { size, installed });
  return { size, opponentRank, label, handicap };
}

/** Players around 20 kyu and weaker start on 9×9 (about ten minutes a game). */
export const BEGINNER_RANK = 20;

/**
 * What onboarding promised and the player has not taken up yet
 * (first-run.js firstOffer): "lesson" (lesson one), "small" (the gentle
 * 9×9 game), "full" (the 19×19 game), or null.
 */
export function firstRunOffer() {
  const p = state.profile;
  return firstOffer({
    experience: state.settings.experience,
    games: Games.listGames().length + (p?.games?.length || 0),
    lessonsDone: Object.values(p?.lessons || {}).filter((l) => l.done).length,
    stepsDone: FIRST_STEPS.filter((id) => p?.lessons?.[id]?.done).length,
    gameStarted: unfinishedGame(),
  });
}

/**
 * What to play next (Play's suggested game), and why: the week's first
 * focus (model/player.js focus) or the player's level. A beginner is
 * offered 9×9, then 13×13 after a few games there, before the standard
 * board (first-run.js suggestedSize); the quieter second offer is the next
 * board up, or a quick 9×9 beside the standard board. Right after
 * onboarding the game is the one it promised (`first`): the gentlest level
 * on 9×9 for someone who knows the rules, an even 19×19 for a player.
 * { size, opponentRank, label, handicap, rank, weak: { theme } | null, quick, first }.
 */
export function recommendedGame() {
  const rank = playerRankNow();
  const beginner = rank == null || rank >= BEGINNER_RANK;
  const first = firstRunOffer();
  const size = first === "full" ? 19 : first ? 9 : suggestedSize({ beginner, player: !["new", "rules"].includes(state.settings.experience), finished: finishedBySize(Games.listGames()) });
  let main = suggestedOpponent(size);
  if (first === "full") main = { ...main, handicap: 0 };
  else if (first) {
    const gentle = Engine.nearest(30, Engine.installed());
    main = { ...main, opponentRank: gentle.rank, label: gentle.label, handicap: 0 };
  }
  const view = focus(state.profile, Date.now());
  const key = view.focus?.[0]?.key || null;
  return { ...main, rank, weak: key ? { theme: key } : null, quick: suggestedOpponent(otherSize(size)), first };
}

/** The most handicap stones a board takes: one on each of its star points. */
export const maxHandicap = (size) => (size === 9 ? 5 : 9);

/**
 * Before a game against a level the human-style model would play, whether
 * to download it is asked once; the game starts at once either way. Not
 * where it cannot be downloaded, nor once it is there, on its way or was
 * declined.
 */
function asksHuman(opts) {
  const s = state.settings;
  if (opts.opponent === "human" || s.humanAsked || s.humanHintDismissed || !M.offerHuman(state.models) || M.isBusy(state.models.human)) return false;
  return /^C?HL?:/.test(levelFor(opts.opponentRank ?? s.opponentRank, { ...Engine.installed(), human: true }).impl);
}

/** The answer to that question, and the game it waited for. */
export function answerHumanAsk(yes, opts) {
  setSetting("humanAsked", true);
  if (yes) downloadModel("human");
  else setSetting("humanHintDismissed", true);
  update({ sheet: null });
  newGame(opts);
}

export function newGame(opts = {}) {
  if (asksHuman(opts)) return openSheet("humanAsk", { opts });
  const size = [9, 13, 19].includes(Number(opts.size)) ? Number(opts.size) : state.settings.boardSize || 19;
  if (opts.rememberSize && size !== state.settings.boardSize) setSetting("boardSize", size);
  const handicap = Math.max(0, Math.min(maxHandicap(size), Number(opts.handicap) || 0));
  // The sheet's choice, else the rules for new games (Settings, or those of the interface language).
  const rules = normalizeRules(opts.rules ?? defaultRules());
  if (opts.rememberRules && opts.rules && rules !== defaultRules()) setSetting("defaultRules", rules);
  // Komi: the sheet's, else the ruleset's (6.5 / 7.5 / 6.5; 0.5 with
  // handicap stones, plus N points at the count under Chinese rules).
  const komi = opts.komi !== undefined && opts.komi !== null && Number.isFinite(Number(opts.komi)) ? Number(opts.komi) : defaultKomi(rules, handicap > 0 ? Math.max(2, handicap) : 0);
  const game = new Game({ size, rules, komi, handicap });
  let humanColor = opts.color === WHITE ? WHITE : BLACK;
  if (opts.color === "random") humanColor = Math.random() < 0.5 ? BLACK : WHITE;
  const opponent = opts.opponent === "human" ? "human" : "ai";
  if (opponent === "ai") {
    game.playerBlack = humanColor === BLACK ? t("play.you") : "KataGo";
    game.playerWhite = humanColor === WHITE ? t("play.you") : "KataGo";
  }
  // The opponent is a rank of the ladder (opts.opponentRank).
  const opponentRank = opts.opponentRank ?? state.settings.opponentRank;
  if (opts.opponentRank != null) setSetting("opponentRank", opts.opponentRank);
  const tc = opts.timeControl ?? state.settings.timeControl;
  if (opts.timeControl) setSetting("timeControl", opts.timeControl);
  const playStyle = opts.playStyle === "classical" ? "classical" : "modern";
  // The game in progress is not lost (it goes to the Library as unfinished).
  parkCurrent();
  Engine.cancel();
  remember();
  // The last game's review: its analysis goes on in the background.
  if (state.review) dropReview();
  if (state.game) state.game.gen++;
  update((s) => {
    s.game = freshGameState(game, { opponent, humanColor, rank: opponentRank, playStyle, clock: newClock(tc, size), rated: opponent === "ai" });
    s.space = "play";
    s.play = { ...s.play, view: "game", explorer: null };
    s.sheet = null;
    s.review = null;
  });
  persistCurrent();
  announce(t("a11y.newGame", [size]));
  syncMenus();
  maybeComputerMove();
  ponder();
}

/**
 * Whether a finished game can be set up again as it was: it began on an
 * empty board or with the handicap stones, not from a position.
 */
export function canRematch(g) {
  // (Its review stands on an earlier move than the one that ended it.)
  if (!g?.game?.mainLine().at(-1).result) return false;
  let stones = 0;
  for (const row of g.game.root.board.signMap) for (const v of row) if (v) stones++;
  return stones === (g.game.handicap >= 2 ? g.game.handicap : 0);
}

/**
 * The same game again: its board, rules, komi, handicap, opponent, style
 * and clock. `swap` changes the colours; `opponentRank` and `handicap`
 * replace those of the game just played (nextOpponent).
 */
export function rematch({ swap = false, opponentRank = null, handicap = null } = {}) {
  const g = state.game;
  if (!canRematch(g)) return openNewGame();
  const { size, rules, komi } = g.game;
  const stones = handicap ?? g.game.handicap;
  // Stones suggested for the player (nextOpponent) are the player's: Black takes them.
  const color = handicap > 0 ? BLACK : swap ? -g.humanColor : g.humanColor;
  newGame({
    size,
    rules,
    komi: stones === (g.game.handicap || 0) ? komi : null,
    handicap: stones,
    opponent: g.opponent,
    color,
    opponentRank: g.opponent === "ai" ? (opponentRank ?? g.rank) : undefined,
    playStyle: g.playStyle,
    timeControl: timeWord(clockTime(g.clock)),
  });
}

/**
 * The opponent for the next game when the player's level now suggests
 * another than the one just played, or other stones (null: the same game, or
 * one without the computer, or suggestions are off). { opponentRank, label, handicap }.
 */
export function nextOpponent() {
  const g = state.game;
  if (g?.opponent !== "ai" || !canRematch(g) || state.settings.autoStrength === false) return null;
  const next = suggestedOpponent(g.game.size);
  const now = Engine.nearest(g.rank, Engine.installed());
  // The stones the player had: fewer than none when the computer had them.
  const had = g.humanColor === BLACK ? g.game.handicap || 0 : -(g.game.handicap || 0);
  return next.opponentRank === now.rank && next.handicap === had ? null : next;
}

export function continueCurrent() {
  remember();
  if (state.review) dropReview();
  update((s) => {
    s.space = "play";
    s.play = { ...s.play, view: "game", explorer: null };
    s.review = null;
  });
  showFinished();
  maybeComputerMove();
  ponder();
}

export function openNewGame(prefill = null) {
  openSheet("newGame", prefill ? { prefill } : {});
}

/* ---------------------------------------------------- play from here */

/** Open New game locked to the review's current position so colour, strength and clock can be chosen. */
export function openPlayFromHere() {
  const r = state.review;
  if (!r) return;
  openNewGame({ fromReview: true, size: r.game.size, color: r.game.current.turn, rules: r.game.rules });
}

/** A new game from the position on the review's board (defaults to playing the side to move vs AI). */
export function playFromHere(opts = {}) {
  const r = state.review;
  if (!r) return;
  // The record's rules and handicap carry over (the handicap is what
  // the Chinese count compensates); the root stones are set up.
  const game = gameAt(r.game, r.game.current);
  // The moves up to here are not this game's: none is held against the player (explain.js lossesOf).
  game.from = game.moveNumber;
  // The game in progress goes to the Library as unfinished first.
  parkCurrent();
  dropReview(r);
  if (state.game) state.game.gen++;
  remember();
  const opponent = opts.opponent === "human" ? "human" : "ai";
  let humanColor = opts.color === WHITE ? WHITE : opts.color === BLACK ? BLACK : game.turn;
  if (opts.color === "random") humanColor = Math.random() < 0.5 ? BLACK : WHITE;
  const opponentRank = opts.opponentRank ?? state.settings.opponentRank;
  const playStyle = opts.playStyle === "classical" ? "classical" : "modern";
  const clock = opts.timeControl ? newClock(opts.timeControl, game.size) : null;
  update((s) => {
    s.game = freshGameState(game, { opponent, humanColor, rank: opponentRank, playStyle, clock });
    s.review = null;
    s.sheet = null;
    s.space = "play";
    s.play = { ...s.play, view: "game", explorer: null };
  });
  persistCurrent();
  maybeComputerMove();
  ponder();
}

// The review controller reaches the game in play through these (ctl-core setGameHooks).
setGameHooks({
  persist: () => persistCurrent(),
  resume: () => {
    maybeComputerMove();
    ponder();
  },
});
