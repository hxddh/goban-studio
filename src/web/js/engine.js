/**
 * The one engine interface the app talks to.
 *
 *   decide(game, opponent)      the opponent's move at a rank (opponents.js)
 *   hint(game)                  the best move and its line, for the learner
 *   analyzeNode(game, node)     win rate, score lead and best line (review)
 *   deadStones(game)            stones KataGo considers dead (scoring)
 *
 * In the packaged app every call goes to KataGo, on every board size. When
 * KataGo is not available (the browser preview, or a sidecar that failed to
 * start) the calls fall back to Moka on 9×9 and the local heuristics
 * elsewhere, and `info()` says so, so the UI never presents a fallback as
 * the real thing.
 *
 * One opponent axis. The player chooses a rank; `levelFor(rank,
 * installed())` (opponents.js) names the implementation that measured
 * closest with the networks installed — human-style where it measured
 * well, the stronger network at the top, the standard ladder otherwise —
 * and `decide` plays it. With the stronger network installed, analysis,
 * review, hints and scoring use it. Every optional path falls back to the
 * shipped network when its process cannot answer.
 */
import { Game } from "./rules.js";
import { BLACK, EMPTY } from "./rules.js";
import * as KataGo from "./katago.js";
import * as Line from "./katago-line.js";
import { chooseMove as chooseLocal, evaluate as evaluateLocal } from "./ai.js";
import { scheduler } from "./scheduler.js";
import { impl, implLabel, ladder as ladderOf, levelFor } from "./opponents.js";

export { STRENGTHS, calibrated, IMPLS, RANKS, impl, implLabel, implTheta, ladder, levelFor, measured, nearest } from "./opponents.js";

/** Search budget of a human-style move in "raw" style (passes only). */
export const HUMAN_VISITS = 40;
/**
 * Analysis with the stronger network uses this share of the visits asked
 * for: it is several times slower per visit on a laptop CPU and much
 * stronger per visit, and the review should not get slower for it.
 */
export const STRONG_VISIT_SCALE = 0.5;

/** Display parts of a rank (rating.js encoding): 12 → 12 kyu, -3 → 4 dan. */
export function rankParts(rank) {
  const r = Math.round(Number(rank));
  return r > 0 ? { n: r, unit: "kyu" } : { n: 1 - r, unit: "dan" };
}

/**
 * Suggested handicap for a player of `playerRank` against an opponent that
 * plays at `opponentRank` (the measured rank shown) on a board of `size`.
 * One stone per rank on 19×19, scaled down on smaller boards; komi 0.5
 * whenever stones are given.
 */
export function suggestHandicap(playerRank, opponentRank, size) {
  if (playerRank == null || !Number.isFinite(Number(opponentRank))) return 0;
  const diff = playerRank - Number(opponentRank);
  if (diff <= 0) return 0;
  const perStone = size === 19 ? 1 : size === 13 ? 2.5 : 5;
  const stones = Math.floor(diff / perStone);
  if (stones < 2) return 0;
  return Math.min(size === 9 ? 5 : 9, stones);
}

/**
 * One search at a time, by priority (scheduler.js): the computer's move
 * first, then what the player is looking at, then pondering, then batch
 * work. The sidecar supersedes a running search with a new one, so nothing
 * else may reach KataGo. Every call takes `{ signal, lane }`; a caller that
 * no longer wants its result aborts its signal, and a search still queued
 * then never runs.
 */
export { LANES } from "./scheduler.js";
export const sched = scheduler;

/**
 * @typedef {object} SearchOptions
 * @property {AbortSignal} [signal] aborted when the result is no longer wanted
 * @property {string} [lane] the scheduler lane (scheduler.js LANES)
 * @property {any} [node] the position searched (default: the game's current node)
 * @property {number} [visits] the search budget
 * @property {(info: any) => void} [onInfo] partial results of a live search
 * @property {{ stopped?: boolean } | null} [status] told when the search was stopped (analyzeNode)
 */
/**
 * How often a request the host superseded (it answered "cancelled" though
 * nothing here cancelled it: a request that reached KataGo outside the
 * scheduler) is asked again before it is given up as cancelled.
 */
export const SUPERSEDED_RETRIES = 3;

/**
 * One request to KataGo through the scheduler: `ask(signal, out)` is a
 * katago.js call that sets `out.superseded`. Resolves { value, cancelled,
 * superseded }: `cancelled` is true when the request was stopped (its
 * signal, cancel(), quitting) or kept being superseded (`superseded` too),
 * rather than answered; a null value then says nothing about the engine.
 */
async function askKataGo(ask, { lane = "background", signal = null, yields = false } = {}) {
  const status = { cancelled: false };
  let superseded = false;
  const value = await scheduler.search(
    async (sig) => {
      for (let k = 0; ; k++) {
        const out = {};
        const v = await ask(sig, out);
        superseded = !!out.superseded && !sig.aborted;
        if (!superseded) return v;
        if (k >= SUPERSEDED_RETRIES) return null;
      }
    },
    { lane, signal, preemptible: KataGo.canCancel(), yields, status },
  );
  const stopped = status.cancelled || !!signal?.aborted;
  return { value, cancelled: stopped || superseded, superseded: superseded && !stopped };
}

/**
 * One queued search as { analysis, cancelled, superseded } (see askKataGo):
 * a cancelled search's position is no longer wanted, or could not be
 * searched now; it is not a failure of the engine.
 */
async function searchQ(game, opts = {}) {
  const { lane = "background", signal = null, ...rest } = opts;
  const { value, cancelled, superseded } = await askKataGo((sig, out) => KataGo.analyze(game, { ...rest, signal: sig, status: out }), { lane, signal });
  return { analysis: value, cancelled, superseded };
}

/**
 * How likely each of the player's moves was for players of several ranks
 * (katago.js humanMoveProbabilities), as a low-priority request: background
 * lane, and it gives way to any other search, which it never interrupts.
 * Given way to, it is asked again afterwards; null when it cannot be read
 * or was cancelled.
 */
export async function humanPolicy(game, color, profiles, { signal = null } = {}) {
  const { value } = await askKataGo((sig, out) => KataGo.humanMoveProbabilities(game, color, profiles, { signal: sig, status: out }), { lane: "background", signal, yields: true });
  return value;
}

/**
 * An analysis search on the analysis engine (the stronger network when it is
 * installed, with scaled visits), falling back to the shipped network when
 * that process cannot answer. A cancelled search is neither a failure of
 * the stronger process nor a reason to search the same position again.
 */
async function analysisR(game, opts = {}) {
  const engine = analysisEngine();
  if (engine === "standard") return searchQ(game, opts);
  const first = await searchQ(game, { ...opts, engine, visits: scaledVisits(opts.visits ?? 64, engine) });
  if (first.cancelled) return first;
  if (first.analysis) {
    strongAnswered();
    return first;
  }
  strongFailed();
  return searchQ(game, opts);
}
const analysisQ = (game, opts = {}) => analysisR(game, opts).then((r) => r.analysis);

/**
 * What answers: KataGo or the offline engine. "Offline" is asked again
 * later (katago.js status); `retryAt` says when (null: not again).
 */
export async function info() {
  const st = await KataGo.status();
  return st?.available ? { kind: "katago", name: st.version || "KataGo", available: true } : { kind: "offline", name: "", available: false, retryAt: KataGo.statusRetryAt() };
}

/* ------------------------------------------------- optional networks */

/**
 * Which optional networks are installed. Set by the models controller
 * (app/models-ctl.js) from the host's status; all false until then.
 */
const models = { strong: false, human: false };
/**
 * Consecutive failures of the strong process. After two, the standard one
 * is used instead, but not for good: STRONG_RETRY_MS after the last
 * failure the strong process is tried again, and any answer from it clears
 * the count. Only a search that ran and came back empty is a failure; a
 * cancelled one is not (see searchQ).
 */
let strongFailures = 0;
let strongFailedAt = 0;
/** How long the strong process rests after two failures in a row. */
export const STRONG_RETRY_MS = 2 * 60 * 1000;

function strongFailed() {
  strongFailures++;
  strongFailedAt = Date.now();
}

function strongAnswered() {
  strongFailures = 0;
}

/** @param {{ strong?: boolean, human?: boolean }} [installed] */
export function setModels({ strong, human } = {}) {
  if (strong !== undefined) {
    if (strong && !models.strong) strongFailures = 0;
    models.strong = !!strong;
  }
  if (human !== undefined) models.human = !!human;
}

export function modelsState(now = Date.now()) {
  const resting = strongFailures >= 2 && now - strongFailedAt < STRONG_RETRY_MS;
  return { ...models, strongUsable: models.strong && !resting };
}

/** The process for analysis, review, hints and scoring. */
export function analysisEngine(m = modelsState()) {
  return m.strong && m.strongUsable !== false ? "strong" : "standard";
}

/** Visits to ask of `engine` for an analysis the app sizes for the shipped network. */
export function scaledVisits(visits, engine) {
  return engine === "strong" ? Math.max(1, Math.round(visits * STRONG_VISIT_SCALE)) : visits;
}

/**
 * What the opponent ladder can reach now (opponents.js `installed`): the
 * human-style network when installed, the stronger one while its process
 * answers. Pure; `m` is for the tests.
 */
export function installed(m = modelsState()) {
  return { human: !!m.human, strong: !!m.strong && m.strongUsable !== false };
}

/** The ladder as the player can choose it now (opponents.js ladder). */
export function currentLadder() {
  return ladderOf(installed());
}

/** What plays `rank` now: { rank, label, impl } (opponents.js levelFor). */
export function opponentFor(rank) {
  return levelFor(rank, installed());
}

/**
 * The implementation that plays an opponent `{ rank, impl }` (or a bare
 * rank) with `inst`: its own implementation while that can play, else
 * what plays its rank.
 * @param {any} opp
 * @param {{ human?: boolean, strong?: boolean }} [inst]
 */
export function resolveOpponent(opp, inst = installed()) {
  const o = opp && typeof opp === "object" ? opp : { rank: opp };
  const it = o.impl ? impl(o.impl) : null;
  const can = it && (it.kind === "standard" || (it.kind === "human" && inst.human) || (it.kind === "strong" && inst.strong));
  if (can) return it;
  const rank = Number.isFinite(Number(o.rank)) ? Number(o.rank) : it ? implLabel(it.id) : undefined;
  return impl(levelFor(rank, inst).impl);
}

export { beginnerMove, humanMoveFromAnalysis, moveFromAnalysis, pickCandidate } from "./engine-pick.js";
import { humanMoveFromAnalysis, moveFromAnalysis, toMove } from "./engine-pick.js";

/** The human SL process's search request for a level (katago.js options). */
export function humanRequest(human, playStyle = "modern") {
  const style = human.style === "search" ? "search" : "raw";
  const profile = playStyle === "classical" && /^rank_/.test(human.profile || "") ? "preaz_" + human.profile.slice(5) : human.profile;
  return { engine: "human", profile, humanStyle: style, ...(human.temp ? { humanTemp: human.temp } : {}), visits: human.visits ?? HUMAN_VISITS };
}

/**
 * The computer's move plus the search behind it, so the caller can judge
 * the position (teaching warnings, resignation, "shall we count?") and pace
 * its reply. `opponent` is `{ rank, impl, playStyle }` (what the game was started
 * with) or a bare rank. `analysis` is null when KataGo is not available.
 * `impl` names the implementation that chose the move, and `mode` its kind
 * ("human", "strong", "standard", or "offline" for the local fallback).
 * When an optional process cannot answer, the nearest standard level plays
 * the move (and `impl` says so).
 *
 * A search that was cancelled (the signal, or cancel(): the player took
 * the move back, started another game) ends the decision there: the result
 * has no move and `cancelled: true`. Nothing else is searched and the
 * offline engine is not asked, because the position is no longer wanted.
 * `superseded: true` with it: nothing here cancelled the search, but KataGo
 * kept answering that a newer request had replaced it (askKataGo).
 * @param {any} game
 * @param {any} opponent
 * @param {SearchOptions} [opts]
 */
export async function decide(game, opponent, { signal, lane = "move", node = game.current } = {}) {
  const inst = installed();
  let it = resolveOpponent(opponent, inst);
  const rank = opponent && typeof opponent === "object" && Number.isFinite(Number(opponent.rank)) ? Number(opponent.rank) : Number.isFinite(Number(opponent)) ? Number(opponent) : implLabel(it.id);
  const playStyle = opponent && typeof opponent === "object" && opponent.playStyle === "classical" ? "classical" : "modern";
  if (it.kind === "human") {
    const { analysis, cancelled, superseded } = await searchQ(game, { ...humanRequest(it.level.human, playStyle), node, signal, lane });
    if (cancelled) return { move: null, analysis: null, mode: "human", impl: it.id, cancelled, superseded };
    const move = analysis && humanMoveFromAnalysis(game, analysis, it.level.human);
    if (move) return { move, analysis, mode: "human", impl: it.id };
    // The human process could not answer: what plays the rank without it.
    it = impl(levelFor(rank, { strong: inst.strong }).impl);
  }
  if (it.kind === "strong") {
    const { analysis, cancelled, superseded } = await searchQ(game, { visits: it.level.strong.visits, ...(it.level.strong.maxTime ? { maxTime: it.level.strong.maxTime } : {}), engine: "strong", node, signal, lane });
    if (cancelled) return { move: null, analysis: null, mode: "strong", impl: it.id, cancelled, superseded };
    if (analysis) strongAnswered();
    else strongFailed();
    const move = analysis && moveFromAnalysis(game, analysis, it.level);
    if (move) return { move, analysis, mode: "strong", impl: it.id };
    it = impl(levelFor(rank, {}).impl);
  }
  const { analysis, cancelled, superseded } = await searchQ(game, { visits: it.level.visits, node, signal, lane });
  if (cancelled) return { move: null, analysis: null, mode: "standard", impl: it.id, cancelled, superseded };
  if (analysis) {
    const move = moveFromAnalysis(game, analysis, it.level);
    if (move) return { move, analysis, mode: "standard", impl: it.id };
  }
  const move = await chooseLocal(game, { level: it.level.local, color: game.turn });
  return { move, analysis: null, mode: "offline", impl: it.id };
}

const warmed = new Set();

/**
 * Have the process that will play `opponent` started before its first move:
 * loading the stronger network takes seconds, which would otherwise be the
 * player's wait. Called while the opponent is being chosen and while the
 * player thinks; once for each network, in the background, giving way to
 * everything (a load that has begun goes on: only the search is given up).
 * The shipped network is ready in an instant and is left alone.
 * @param {any} opponent
 */
export async function warm(opponent) {
  const it = resolveOpponent(opponent, installed());
  if (!it || it.kind === "standard" || warmed.has(it.kind) || !KataGo.canCancel()) return;
  warmed.add(it.kind);
  const opts = it.kind === "human" ? { ...humanRequest(it.level.human), visits: 1 } : { engine: "strong", visits: 1 };
  const { value } = await askKataGo((signal, status) => KataGo.analyze(new Game({ size: 19 }), { ...opts, signal, status }), { yields: true });
  if (!value) warmed.delete(it.kind);
}

/**
 * The offline engine's move (ai.js) at the local level of what plays
 * `opponent` here: the computer's move when the search could not give one
 * (app/play-ctl.js falls back to it before it offers Retry).
 */
export async function offlineMove(game, opponent) {
  const it = resolveOpponent(opponent, installed());
  const std = it.kind === "standard" ? it : impl(levelFor(implLabel(it.id), {}).impl);
  return chooseLocal(game, { level: std?.level?.local ?? 3, color: game.turn });
}

/**
 * A quick look at the position (for teaching mode and the eval bar): pondering.
 * @param {any} game
 * @param {SearchOptions} [opts]
 */
export async function evaluate(game, { node = game.current, visits = 48, signal, lane = "live" } = {}) {
  return analysisQ(game, { node, visits, signal, lane });
}

/**
 * The looks at a move, in the network's own visits: a quick one after every
 * move; a surer one at the same position when the quick one is near the bar;
 * and a closer one at both positions before anything is said about it. The
 * shipped network needs more of its quicker visits (docs/review-v27-zh.md).
 */
export const LOOKS = { quick: { strong: 12, standard: 64 }, sure: { strong: 32, standard: 128 }, close: { strong: 60, standard: 200, maxTime: 2 } };

/**
 * A move weighed: the position before it (`from`) and after it (`to`), both
 * searched by one network, since the leads of two networks cannot be
 * subtracted. `known` is a search of `from` made earlier (pondering): it is
 * used when the same network made it. Resolves { before, after }, or null
 * when either is missing, was cancelled, or another network had to answer.
 * @param {any} game
 * @param {any} from
 * @param {any} to
 * @param {{ look?: { strong: number, standard: number, maxTime?: number }, known?: any, signal?: AbortSignal, lane?: string }} [opts]
 */
export async function weigh(game, from, to, { look = LOOKS.quick, known = null, signal, lane = "move" } = {}) {
  const ask = (node) => {
    const engine = analysisEngine();
    // (analysisR scales what it is asked for the stronger network.)
    const visits = engine === "strong" ? look.strong / STRONG_VISIT_SCALE : look.standard;
    return analysisQ(game, { node, visits, ...(look.maxTime ? { maxTime: look.maxTime } : {}), signal, lane });
  };
  const after = await ask(to);
  if (!after) return null;
  const before = known && known.engine === after.engine ? known : await ask(from);
  return before && before.engine === after.engine ? { before, after } : null;
}

/**
 * Live analysis of the position on screen (review, explorer), with partial results.
 * @param {any} game
 * @param {any} node
 * @param {SearchOptions} [opts]
 */
export async function live(game, node, { visits = 240, onInfo, signal, lane = "interactive" } = {}) {
  return analysisQ(game, { node, visits, onInfo, signal, lane });
}

/**
 * Stop the searches of the play view (the computer's move, hints, counting,
 * pondering and the position on screen): queued ones never run, a running
 * one is cancelled. Background work (reviews, reports) carries on; it is
 * stopped through its owner (scheduler.js cancelOwner).
 */
export function cancel() {
  scheduler.cancelLanes(["move", "interactive", "live"]);
}

export async function chooseMove(game, opponent, opts = {}) {
  // Never resign, never pass early while the board is open: KataGo's own
  // choice is a pass only when the game is really over.
  const { move, impl: played, cancelled } = await decide(game, opponent, opts);
  if (move || cancelled) return move;
  const std = impl(played)?.kind === "standard" ? impl(played) : impl(levelFor(implLabel(played), {}).impl);
  return chooseLocal(game, { level: std.level.local, color: game.turn });
}

/**
 * The engine's suggestion for the side to move, with a short line (the player waits on it).
 * `more(hint)`: whether to look at the board with the point left alone as
 * well (`idle`), which says what the point is for (teach-why.js).
 * @param {any} game
 * @param {SearchOptions & { more?: (hint: any) => boolean }} [opts]
 */
export async function hint(game, { signal, lane = "move", node = game.current, more } = {}) {
  // The position asked about, fixed now (a queued search would otherwise read the board when it runs).
  const { analysis, cancelled } = await analysisR(game, { node, visits: 200, signal, lane });
  if (analysis?.moves?.length) {
    const top = analysis.moves[0];
    const h = { ...toMove(top), pv: top.pv || [], source: "katago", ownership: analysis.ownership, lead: top.scoreLead, engine: analysis.engine, idle: null };
    if (more?.(h)) {
      const left = { parent: node, move: { pass: true, color: node.turn }, board: node.board, turn: -node.turn, children: [] };
      const idle = await analysisR(game, { node: left, visits: 100, signal, lane });
      if (idle.cancelled) return null;
      // Another network's map of the board says nothing about this one's.
      if (idle.analysis?.engine === analysis.engine) h.idle = idle.analysis;
    }
    return h;
  }
  // Cancelled, or the board moved on meanwhile (an undo): no answer for a position no longer wanted.
  if (cancelled || game.current !== node) return null;
  const move = await chooseLocal(game, { level: 4, color: game.turn });
  return { ...move, pv: [], source: "offline" };
}

/**
 * Review data for one position: Black-POV win rate and score lead, and the
 * best move with its line. `visits` trades accuracy for speed. Null when
 * there is none; `status.stopped` then says the search was cancelled
 * (no estimate stands in for it).
 * @param {any} game
 * @param {any} node
 * @param {number} [visits]
 * @param {SearchOptions} [opts]
 */
export async function analyzeNode(game, node, visits = 48, { signal, lane = "background", status = null } = {}) {
  const { analysis: a, cancelled } = await analysisR(game, { node, visits, signal, lane });
  if (cancelled && status) status.stopped = true;
  return pointOf(a);
}

/** What the review keeps of a search: null when it found nothing. */
function pointOf(a) {
  if (!a?.moves?.length) return null;
  const top = a.moves[0];
  return { source: "katago", winrate: top.winrate, scoreLead: top.scoreLead, best: toMove(top), pv: top.pv || [], moves: a.moves, ownership: a.ownership };
}

/**
 * Many positions of one game with the stronger network, several at a time
 * (katago-line.js), as one background request: `onPoint(node, point)` as
 * each is ready. A computer's move stops it, and it goes on afterwards with
 * what is left. Resolves the positions it could not do (all of them without
 * the stronger network): the caller asks for those one by one.
 * `visits` are the network's own (not scaled).
 * @param {any} game
 * @param {any[]} nodes
 * @param {{ visits: number, signal?: AbortSignal | null, onPoint: (node: any, point: any) => void }} opts
 */
export async function analyzeMany(game, nodes, { visits, signal = null, onPoint }) {
  const left = new Set(nodes);
  if (left.size < 2 || analysisEngine() !== "strong") return nodes;
  await askKataGo(
    (sig, out) =>
      Line.analyzeNodes(game, [...left], {
        visits,
        signal: sig,
        status: out,
        onPoint: (node, a) => {
          const p = pointOf(a);
          if (p && !sig.aborted && left.delete(node)) onPoint(node, p);
        },
      }),
    { lane: "background", signal },
  );
  return nodes.filter((n) => left.has(n));
}

/** Offline stand-in for analyzeNode: a heuristic score estimate. */
export function estimateNode(game, node) {
  // White's points for nothing on the board: komi, plus the handicap
  // compensation under Chinese rules (0 otherwise). The board heuristic is
  // a rough balance either way; area and territory scores differ by little
  // more than the captures.
  const lead = evaluateLocal(node.board, BLACK, game.size) - game.komi - (game.handicapCompensation || 0);
  return { source: "estimate", winrate: 1 / (1 + Math.exp(-lead / 8)), scoreLead: lead, best: null, pv: [], ownership: null };
}

/**
 * Dead stones at the end of the game, from KataGo's ownership. A stone is
 * dead when the area under it clearly belongs to the other colour. Returns
 * [] when the engine is unavailable; the player marks stones by hand then.
 * @param {any} game
 * @param {SearchOptions} [opts]
 */
export async function deadStones(game, { signal, lane = "interactive", node = game.current } = {}) {
  const a = await analysisQ(game, { node, visits: 160, signal, lane });
  if (!a?.ownership) return { stones: [], source: "manual" };
  return { stones: deadFromOwnership(node.board, a.ownership), source: "katago", ownership: a.ownership };
}

/**
 * The dead stones of a finished board from KataGo's ownership (Black's
 * point of view, row-major), decided chain by chain: a chain is dead when
 * the mean ownership under it clearly belongs to the other colour, so a
 * chain is never split into dead and living stones. Seki stones (ownership
 * near zero) live; a stone left in atari inside the other side's area is
 * dead. Exported for the tests.
 */
export function deadFromOwnership(board, ownership, threshold = 0.45) {
  const size = board.width;
  const seen = new Set();
  const dead = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = board.get([x, y]);
      if (v === EMPTY || seen.has(y * size + x)) continue;
      const chain = board.getChain([x, y]);
      let sum = 0;
      for (const [cx, cy] of chain) {
        seen.add(cy * size + cx);
        sum += ownership[cy * size + cx];
      }
      if (v * (sum / chain.length) < -threshold) for (const [cx, cy] of chain) dead.push({ x: cx, y: cy });
    }
  }
  return dead.sort((p, q) => p.y - q.y || p.x - q.x);
}

/** Coarse location name for a point, for review sentences. */
export function areaOf(x, y, size) {
  const third = size / 3;
  const col = x < third ? "left" : x >= size - third ? "right" : "center";
  const row = y < third ? "top" : y >= size - third ? "bottom" : "center";
  if (row === "center" && col === "center") return "center";
  if (row === "center") return col;
  if (col === "center") return row;
  return `${row}-${col}`;
}
