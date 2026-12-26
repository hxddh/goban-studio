/**
 * Opening a game for review and closing it, and what a click on the
 * review's board means in the mode it is in.
 */
import * as Games from "../data/games.js";
import { t } from "../i18n.js";
import * as Audio from "../audio.js";
import { state, update, toast, announce } from "./store.js";
import { back, canGoBack, remember, isRestoring, resumeLive } from "./ctl-core.js";
import { reviewFits } from "../play/review-model.js";
import { isOwnGame, knownPoints, looksDone, notePoints, queueAnalysis, storedAnalysis, storedCloser, takeOver } from "../play/analysis.js";
import { attach, detach, dropDraft, leaveModes, recordIdOf, startLive, stopLive } from "./review-position.js";
import { analyzeReview, editTarget, edited, jumpToFirst, keyMovesOf as keyMistakes, persist, refineKeyMoves, refreshModel, saveEdits, settle, stopReviewWork } from "./review-analysis.js";
import { recountToggle, tryMove } from "./review-try.js";
import { record, toggleMark } from "./review-edit.js";
import { gotoNode } from "./review-nav.js";
import { replyInDraft } from "./review-reply.js";

/* ------------------------------------------------------------- open */

/**
 * A classic's balance as KataGo counted it for the app (docs/classics-katago.json):
 * a lead for each position of the main line, or null when it does not cover the game.
 */
function classicLeads(classic, line) {
  const leads = classic?.leads?.split(" ").map(Number);
  if (!leads?.length || !leads.every(Number.isFinite) || line.filter((n) => n.move).length !== leads.length) return null;
  let i = 0;
  let last = leads[0];
  return line.map((n) => ({ scoreLead: n.move ? (last = leads[i++]) : last, source: "katago" }));
}

/**
 * Open the review of a game. meta: { source: "current" | "record" |
 * "classic", recordId, classic, classicId, name, humanColor, space, back,
 * startAt, autoJump, points, existing, inPlace }. A saved game brings its stored
 * analysis (or the positions a stopped pass had); `inPlace` (the game just
 * ended) turns the board into its review without a history step.
 */
export function openReview(game, meta = {}) {
  // The review open before is closed for good first, as leaving it
  // would: its tried moves dropped (settleLive), its pass handed over, its
  // edits saved, and the game in play back on its last move. Before, only
  // its searches stopped, and a live game left one move back took the next
  // move as a branch.
  if (state.review) dropReview(state.review, { resume: false });
  stopLive();
  if (!isRestoring() && !meta.inPlace) remember();
  const line = game.mainLine();
  // A game still going (in play, or left unfinished in the Library): where it stands, so that moves tried
  // in the review never become the game's own moves (settleLive).
  const end = line[line.length - 1];
  const source = meta.source || "current";
  const unfinished = (source === "current" && state.game?.game === game) || (source === "record" && Games.isUnfinished(Games.getGame(meta.recordId)));
  const live = unfinished && !end.result ? { end, kids: end.children.slice() } : null;
  const startAt = meta.startAt ?? line.length - 1;
  game.goto(line[Math.max(0, Math.min(line.length - 1, startAt))].id);
  const review = {
    live0: live,
    game,
    source,
    meta,
    points: new Array(line.length).fill(null),
    leads: classicLeads(meta.classic, line),
    analyzing: false,
    analyzed: 0,
    engine: null,
    keyMoves: [],
    ownership: false,
    variation: null,
    focus: null, // highlighted key move
    live: null,
    hover: null,
    // Interactive AI replies inside a trial variation (review-reply.js).
    aiReply: false,
    aiThinking: false,
    aiCtl: null,
    // The review owns its searches; leaving it aborts this (scheduler.js).
    ctl: new AbortController(),
    // Deeper analyses after the top mistakes (index → analysis), and
    // whether that pass is running. See refineKeyMoves.
    refined: {},
    refining: false,
    // All of them are done, and stored with the game.
    closer: false,
    // The key moves are final and may be shown: never before, so that none shown is taken back (review-analysis.js settle).
    settled: false,
    // The review model (play/review-model.js buildReview), the board-click
    // mark tool (null | a MARK_KINDS entry) and the state of record edits.
    model: null,
    markTool: null,
    edits: { dirty: false, savedAt: 0, target: null },
    // A key moment tried again (tryAgain), or null.
    trial: null,
    // A line being tried on the board: { from, head } (the position it left, its first move), or null.
    draft: null,
    // The edits made in this review, for undo and redo.
    history: { undo: [], redo: [] },
    // A finished game counted again: { dead, score, source, token }, or null.
    recount: null,
    // Records open on the final position and move to the first key
    // moment once the analysis is there, unless the player has moved.
    autoJump: !!meta.autoJump,
  };
  review.edits.target = editTarget(review);
  // What is known of this game's analysis: what the caller has, what its
  // file holds, or the positions a stopped pass had.
  const id = recordIdOf(review);
  const rec = id ? Games.getGame(id) : null;
  let points = meta.points && meta.points.length === line.length && meta.points.every(Boolean) ? meta.points : null;
  if (!points && rec) points = storedAnalysis(rec, game);
  if (points && rec?.closer) {
    review.refined = storedCloser(rec, game);
    review.closer = true;
  }
  let existing = null;
  if (!points && id) {
    takeOver(id);
    existing = knownPoints(id, game);
  }
  if (!points && Array.isArray(meta.existing) && meta.existing.length === line.length && meta.existing.some(Boolean)) {
    existing = line.map((_, i) => existing?.[i] || meta.existing[i] || null);
  }
  if (points) {
    review.points = points.slice();
    review.analyzed = line.length;
    review.engine = points[0]?.source || null;
    if (review.engine !== "katago" || !state.engine.available || (review.closer && looksDone(keyMistakes(review), review.refined))) settle(review);
    else refreshModel(review);
  }
  update((s) => {
    s.review = review;
    s.space = meta.space || "play";
    s.sheet = null;
    s.menu = null;
    if (meta.autoJump) s.ui.reviewTab = "analysis";
  });
  // A free board has no game to analyse: the position on it is looked at live.
  if (meta.free && !points) review.autoJump = false;
  // A classic's own curve is better than the offline estimate: only KataGo adds to it.
  else if (!points && review.leads && !state.engine.available) review.autoJump = false;
  else if (!points) analyzeReview(review, { existing });
  else {
    if (review.settled && review.autoJump) jumpToFirst(review);
    // A stored review older than this model, or none: write it again.
    if (id && !reviewFits(rec?.report, game)) persist(review);
    refineKeyMoves(review);
  }
  startLive();
}

/**
 * Leaving a review of the game in play: moves tried from its last
 * position are dropped, and its own line is the main line again, before
 * anything is saved or the game carries on.
 */
function settleLive(r) {
  const at = r?.live0;
  if (!at) return;
  at.end.children = at.end.children.filter((c) => at.kids.includes(c));
  if (!r.game.isMainLine(at.end)) {
    r.game.promoteVariation(at.end);
    // A variation was made the main line and saved that way while the
    // review was open: the game's own line is back, so it is saved again.
    if (r.edits) r.edits = { ...r.edits, dirty: true };
  }
}

/**
 * Leaving a free board that was not saved: its stones are kept in the
 * Library, said with an Undo that drops them.
 */
function keepFreeBoard(r) {
  if (!r?.meta.free || r.meta.recordId || !r.game.root.children.length) return;
  const rec = Games.saveGame(r.game, { source: "board" });
  r.source = "record";
  r.meta = { ...r.meta, recordId: rec.id };
  toast(t("board.kept"), "success", 6000, { key: "board-kept", action: { label: t("common.undoAction"), run: () => (Games.deleteGame(rec.id), update()) } });
}

/**
 * Leaving a review whose pass is not done: its positions are kept, and a
 * game of your own carries on being analysed in the background.
 */
function handOver(r) {
  if (!r || !(r.analyzing || r.refining)) return;
  const id = recordIdOf(r);
  if (!id) return;
  if (r.analyzing) notePoints(id, r.game, r.points);
  if (isOwnGame(Games.getGame(id))) queueAnalysis(id);
}

/**
 * Leave the review (Esc, the crumb): Back to where it was opened from. The
 * review of the game that ended is that game's board, so leaving it goes
 * to Play's home (and Back returns to it).
 */
export function closeReview() {
  const r = state.review;
  if (!r) return;
  leaveModes(r);
  settleLive(r);
  keepFreeBoard(r);
  saveEdits(r);
  if (r.source === "current" && state.game?.game === r.game && r.game.mainLine().at(-1).result) {
    remember();
    dropReview(r);
    update((s) => {
      s.review = null;
      s.space = "play";
      s.play = { ...s.play, view: "home", explorer: null };
    });
    return;
  }
  if (canGoBack() && back()) return;
  dropReview(r);
  const target = r.meta?.back;
  update((s) => {
    s.review = null;
    if (target) s.space = target;
  });
}

/**
 * Leave a review without touching history (restore, a new game, another
 * review). `resume: false` (another review opens) leaves the game in play
 * waiting: the computer does not start its move under the new review.
 */
export function dropReview(r = state.review, { resume = true } = {}) {
  if (!r) return;
  leaveModes(r);
  settleLive(r);
  keepFreeBoard(r);
  saveEdits(r);
  stopReviewWork(r);
  stopLive();
  handOver(r);
  if (r.source === "current" && state.game && state.game.game === r.game) {
    const line = state.game.game.mainLine();
    state.game.game.goto(line[line.length - 1].id);
    if (resume) resumeLive();
  }
  if (state.review === r) state.review = null;
}

/**
 * A move on the review board opens (or follows) a variation from the
 * position on screen; while a key moment is tried again, it is the try.
 */
export function reviewPlay(x, y) {
  const r = state.review;
  if (!r || r.aiThinking) return;
  r.hover = null;
  if (r.recount) return recountToggle(x, y);
  if (r.trial) return tryMove(x, y);
  if (r.markTool) return toggleMark(r.markTool, x, y);
  const cur = r.game.current;
  const existing = cur.children.find((c) => c.move && !c.move.pass && c.move.x === x && c.move.y === y);
  if (existing) {
    gotoNode(existing);
    if (r.draft && r.aiReply && !r.meta.free && !r.draft.aiNodes?.has(existing) && !existing.children.length) replyInDraft(r);
    return;
  }
  const before = r.game.mainLine();
  // From the last move of a finished game too: what is tried there is a line of its own.
  const res = r.game.play(x, y, { after: true });
  if (!res.ok) {
    toast(t("error." + (res.reason || "illegal")), "warn");
    return;
  }
  Audio.stone(false);
  r.variation = null;
  r.autoJump = false;
  const node = r.game.current;
  if (r.meta.free) {
    // A free board: the stone is part of the record at once.
    const index = cur.children.indexOf(node);
    record(r, { kind: "move", at: cur, atRedo: node, undo: () => detach(r, cur, node), redo: () => attach(cur, node, index) });
    edited(r, { mainBefore: before });
  } else {
    // One line is tried at a time. Another first move, played from the
    // position the draft left, takes the place of the line tried before: left
    // in the tree, that one would be saved with the record.
    if (r.draft && cur === r.draft.from) dropDraft(r);
    if (!r.draft) {
      r.draft = { from: cur, head: node, aiNodes: new Set() };
      announce(t("review.draft"));
    }
    update();
    if (r.aiReply) {
      replyInDraft(r);
      return;
    }
  }
  startLive();
}
