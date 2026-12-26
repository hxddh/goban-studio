/**
 * A whole game at once: `studio.katagoAnalyzeLine` (src/bridge_katago.zig).
 *
 * The host runs the larger network a second time in KataGo's `analysis`
 * mode, which searches several positions of one game side by side, one
 * thread each. That goes over a game several times as fast as asking for
 * one position after another. The answers come as `katago:point` window
 * events in whatever order they are ready; the reply comes last.
 *
 * It is a request like any other to the host: a new one supersedes it, so
 * it goes through the scheduler (engine.js analyzeMany).
 */
import { nativeInvoke } from "./host.js";
import { parseVertex, positionPayload, status } from "./katago.js";
import { BLACK, positionBase } from "./rules.js";

/** Seconds one position may take at most, for a computer that is very slow. */
export const LINE_MAX_TIME = 8;

const live = new Map();
let nextId = 0;
let listening = false;

function listen() {
  if (listening || typeof globalThis.zero?.on !== "function") return;
  globalThis.zero.on("katago:point", (detail) => {
    const entry = detail && live.get(detail.id);
    const node = entry?.at.get(detail.turn);
    if (node == null) return;
    const found = readPoint(detail.info, entry.size);
    if (found) entry.onPoint(node, found);
  });
  listening = true;
}

/** KataGo's JSON for one position, in the shape of katago.js toAnalysis; null when it says nothing. */
export function readPoint(text, size) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (_) {
    return null;
  }
  const moves = [];
  for (const m of Array.isArray(raw?.moveInfos) ? raw.moveInfos : []) {
    const v = parseVertex(m.move, size);
    if (!v) continue;
    const pv = (Array.isArray(m.pv) ? m.pv : []).map((p) => parseVertex(p, size)).filter(Boolean);
    moves.push({ ...v, pv, visits: m.visits, winrate: m.winrate, scoreLead: m.scoreLead, scoreMean: m.scoreMean, scoreStdev: m.scoreStdev, prior: m.prior, utility: m.utility, lcb: m.lcb, order: m.order });
  }
  if (!moves.length || !Number.isFinite(moves[0].winrate) || !Number.isFinite(moves[0].scoreLead)) return null;
  moves.sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  const own = Array.isArray(raw.ownership) && raw.ownership.length === size * size ? Float32Array.from(raw.ownership) : null;
  return { moves, ownership: own, winrate: moves[0].winrate, scoreLead: moves[0].scoreLead };
}

/**
 * Which of `nodes` (positions of the main line) one request can ask for:
 * { payload, at }, `at` from the number of moves played to the node. The
 * others are left out: a position set up in the middle of the game has a
 * base of its own, and KataGo's `analysis` mode takes the side to move to be
 * the one that did not play last.
 */
export function linePayload(game, nodes, visits) {
  const line = game.mainLine();
  const end = line[line.length - 1];
  const base = positionBase(end);
  const { size, komi, rules, setup, moves } = positionPayload(game, end, visits);
  const rootLast = setup ? setup.split(" ").at(-2) : "W";
  const at = new Map();
  for (const node of nodes) {
    const b = positionBase(node);
    if (b.board !== base.board) continue;
    const last = b.moves.length ? (b.moves.at(-1).color === BLACK ? "B" : "W") : rootLast;
    if ((node.turn === BLACK ? "B" : "W") === last) continue;
    at.set(b.moves.length, node);
  }
  const turns = [...at.keys()].sort((a, b) => a - b);
  return { payload: { size, komi, rules, setup, moves, turns, visits, maxTime: LINE_MAX_TIME }, at };
}

/**
 * Ask for `nodes`; `onPoint(node, analysis)` for each as it is ready.
 * Resolves true when the host answered for all it was asked, false when it
 * could not, null when `signal` stopped it. `status.superseded`: as katago.js analyze.
 */
export async function analyzeNodes(game, nodes, { visits, signal = null, onPoint, status: out = null }) {
  const st = await status();
  if (!st?.available || !st.line || signal?.aborted) return signal?.aborted ? null : false;
  const { payload, at } = linePayload(game, nodes, visits);
  if (!at.size) return true;
  listen();
  const id = `l${++nextId}`;
  return new Promise((resolve) => {
    const finish = (value) => {
      live.delete(id);
      signal?.removeEventListener("abort", onAbort);
      resolve(value);
    };
    const onAbort = () => {
      // Put off for the computer's move: it goes on soon, and keeps its process.
      nativeInvoke("studio.katagoCancel", { id, release: signal.reason !== "preempted" }).catch(() => {});
      finish(null);
    };
    live.set(id, { size: game.size, at, onPoint });
    signal?.addEventListener("abort", onAbort, { once: true });
    nativeInvoke("studio.katagoAnalyzeLine", { id, ...payload }).then(
      (reply) => {
        if (reply?.cancelled === true && out && !signal?.aborted) out.superseded = true;
        finish(reply?.ok === true);
      },
      (error) => {
        console.warn("KataGo whole-game request failed", error);
        finish(false);
      },
    );
  });
}
