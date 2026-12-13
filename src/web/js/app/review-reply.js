/**
 * Interactive review helpers: hovering a live candidate previews its
 * principal variation on the board, and toggling AI reply in a trial
 * variation lets KataGo answer each move in the branch.
 */
import { BLACK } from "../rules.js";
import * as Engine from "../engine.js";
import * as Audio from "../audio.js";
import { t } from "../i18n.js";
import { state, update, updateSlice, announce } from "./store.js";
import { simulate } from "./story.js";
import { startLive, stopLive } from "./review-position.js";

/** Maximum moves of a candidate's PV shown on hover. */
export const HOVER_PV_SHOWN = 6;

/** Live candidates drawn on the board (top five with at least 3% of visits). */
export function liveCandidates(r) {
  if (!r?.live || r.live.nodeId !== r.game.current.id) return [];
  const moves = r.live.moves || [];
  const total = moves.reduce((a, m) => a + (m.visits || 0), 0) || 1;
  return moves.filter((m) => !m.pass && (m.visits || 0) / total >= 0.03).slice(0, 5);
}

/**
 * Preview of the live candidate under `r.hover`: its simulated PV stones
 * (with captured points removed), the candidate itself, and its score delta
 * against the best move (from the side to move's point of view, <= 0).
 */
export function hoverPreview(r) {
  if (!r?.hover || r.variation || r.trial || r.recount || r.markTool) return null;
  const cands = liveCandidates(r);
  const cand = cands.find((m) => m.x === r.hover.x && m.y === r.hover.y);
  if (!cand) return null;
  const node = r.game.current;
  const turn = node.turn;
  const rawPv = cand.pv?.length ? cand.pv.slice(0, HOVER_PV_SHOWN) : [{ x: cand.x, y: cand.y }];
  const steps = simulate(node.board.signMap, turn, rawPv);
  const gone = new Set(steps.flatMap((st) => (st.captured || []).map((p) => p.x + "," + p.y)));
  const lastAt = new Map();
  const stones = [];
  for (const st of steps) {
    if (st.pass || !st.move) continue;
    stones.push({ x: st.move.x, y: st.move.y, c: st.color, n: st.n });
  }
  stones.forEach((m, i) => lastAt.set(m.x + "," + m.y, i));
  const moves = stones.filter((m, i) => lastAt.get(m.x + "," + m.y) === i && !steps.slice(m.n).some((st) => (st.captured || []).some((p) => p.x === m.x && p.y === m.y)));
  const top = r.live.moves?.[0];
  const delta = top && Number.isFinite(top.scoreLead) && Number.isFinite(cand.scoreLead) ? turn * (cand.scoreLead - top.scoreLead) : null;
  const winrate = Number.isFinite(cand.winrate) ? (turn === BLACK ? cand.winrate : 1 - cand.winrate) : null;
  return { cand, moves, gone, delta, winrate, visits: cand.visits || 0 };
}

/** Pointer or keyboard cursor moved on the review board: track hovered live candidate. */
export function reviewHover(v) {
  const r = state.review;
  if (!r || r.variation || r.trial || r.recount || r.markTool) {
    if (r?.hover) {
      r.hover = null;
      updateSlice(["analysis", "review"]);
    }
    return;
  }
  const hit = v ? liveCandidates(r).find((m) => m.x === v.x && m.y === v.y) : null;
  const next = hit ? { x: hit.x, y: hit.y } : null;
  if ((r.hover?.x ?? null) === (next?.x ?? null) && (r.hover?.y ?? null) === (next?.y ?? null)) return;
  r.hover = next;
  updateSlice(["analysis", "review"]);
}

/** Searches per interactive draft reply, by board size. */
const replyVisits = (size) => (size === 19 ? 120 : size === 13 ? 160 : 200);

/** Stop any in-flight AI reply inside a trial variation. */
export function stopReviewReply(r = state.review) {
  if (!r) return;
  r.aiCtl?.abort();
  r.aiCtl = null;
  r.aiThinking = false;
}

/**
 * Toggle automatic AI replies inside the current trial variation. Turning it
 * on after a move was already tried immediately asks for a reply.
 */
export function toggleReviewReply() {
  const r = state.review;
  if (!r?.draft || r.meta.free) return;
  const next = !r.aiReply;
  r.aiReply = next;
  if (!next) {
    stopReviewReply(r);
    updateSlice(["analysis", "review"]);
    return;
  }
  updateSlice(["analysis", "review"]);
  if (r.game.current !== r.draft.from && !r.draft.aiNodes?.has(r.game.current)) replyInDraft(r);
}

/** Ask the engine for the best reply to the current draft position and play it. */
export async function replyInDraft(r = state.review) {
  if (!r?.draft || !r.aiReply || r.meta.free) return null;
  stopLive();
  stopReviewReply(r);
  const ctl = new AbortController();
  r.aiCtl = ctl;
  r.aiThinking = true;
  const node = r.game.current;
  const draft = r.draft;
  updateSlice(["analysis", "review"]);
  let move = null;
  try {
    const a = await Engine.analyzeNode(r.game, node, replyVisits(r.game.size), { signal: ctl.signal, lane: "interactive" });
    if (a?.best) move = a.best;
  } catch (_) {
    move = null;
  }
  if (!move && !ctl.signal.aborted && !state.engine.available) {
    try {
      move = await Engine.offlineMove(r.game, { rank: 10 });
    } catch (_) {
      move = null;
    }
  }
  if (state.review !== r || r.draft !== draft || r.game.current !== node || ctl.signal.aborted || !r.aiReply) {
    if (r.aiCtl === ctl) {
      r.aiCtl = null;
      r.aiThinking = false;
    }
    return null;
  }
  r.aiCtl = null;
  r.aiThinking = false;
  if (!move) {
    updateSlice(["analysis", "review"]);
    startLive();
    return null;
  }
  const existing = node.children.find((c) => (move.pass ? c.move?.pass : c.move && !c.move.pass && c.move.x === move.x && c.move.y === move.y));
  if (existing) {
    r.game.goto(existing);
  } else {
    const res = move.pass ? r.game.pass() : r.game.play(move.x, move.y);
    if (!res.ok) {
      updateSlice(["analysis", "review"]);
      startLive();
      return null;
    }
  }
  const replyNode = r.game.current;
  (draft.aiNodes ||= new Set()).add(replyNode);
  if (move.pass) {
    Audio.pass();
    announce(t("play.theyPassed"));
  } else Audio.stone(false);
  update();
  startLive();
  return replyNode;
}
