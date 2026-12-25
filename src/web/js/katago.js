/**
 * KataGo, reached through the native host.
 *
 * The packaged macOS and Windows app ships a KataGo GTP binary, a small
 * network and a config; the native host keeps one engine process alive for
 * the session. The page asks for a search of a position and gets KataGo's
 * search report back (win rate, score lead, candidate moves with visits,
 * ownership).
 *
 * One transport, `studio.katagoAnalyzeAsync`: a worker thread in the host
 * runs the search; the UI never blocks. The host keeps KataGo's board
 * between requests and only sends the moves that changed. Partial reports
 * stream in as `katago:info` window events, a request can be cancelled,
 * and a new request supersedes the previous (which the host then answers
 * `{ ok: false, cancelled: true }`: see `status` of analyze()). (There is no synchronous
 * path: it would block the host's UI thread, and the page and the host ship
 * together.) Every request has a deadline in the host: a
 * KataGo that stops answering is killed and the request resolves null,
 * like any other failure.
 *
 * All numbers are reported from Black's point of view
 * (reportAnalysisWinratesAs = BLACK in gtp.cfg and human.cfg).
 *
 * A request may name the KataGo process that serves it (`engine`):
 * "standard" (the shipped network, default), "strong" (the optional larger
 * network) or "human" (the optional human SL model, with a `profile` such
 * as "rank_12k" and a `humanStyle` "raw" | "search"). The host answers
 * `ModelMissing` when that network is not installed; callers fall back.
 *
 * Rules: every request carries the game's ruleset, and KataGo is set
 * to it before it searches: the `rules` field of the payload (the host sends
 * `kata-set-rules japanese|chinese|korean` when it resets the board).
 * Analysis, the computer's moves and the dead stones at the end therefore
 * all use the game's rules.
 *
 * The browser preview has no child processes, so status() reports
 * unavailable and engine.js uses its offline fallbacks.
 */
import { hasNative, nativeInvoke } from "./host.js";
import { BLACK, LETTERS, coordLabel, positionBase, rulesetById } from "./rules.js";

const OFFLINE = Object.freeze({ available: false, engine: "Local", version: "", async: false, stream: false });

let probe = null;
let misses = 0;
// Whether a running search can be stopped. Every host that can search
// can; the flag stays for the scheduler's sake.
let cancellable = true;

/** The first wait before an "unavailable" status is asked again; it doubles up to STATUS_RETRY_MAX_MS. */
export const STATUS_RETRY_MS = 2000;
export const STATUS_RETRY_MAX_MS = 5 * 60 * 1000;

/** False once status() has found a host that cannot cancel a search. */
export function canCancel() {
  return cancellable;
}

/**
 * { available, engine, version, async, stream, ... }. An available engine
 * is cached for the session; "unavailable" (or a status call that failed)
 * only until the next retry, STATUS_RETRY_MS after the first miss and twice
 * as long after each further one, so a KataGo that was slow to start is
 * found later.
 */
export async function status() {
  if (!hasNative()) return OFFLINE;
  if (probe && Date.now() < probe.until) return probe.value;
  const entry = { until: Infinity, value: null };
  probe = entry;
  entry.value = (async () => {
    let st = OFFLINE;
    try {
      const value = await nativeInvoke("studio.katagoStatus");
      if (value && typeof value === "object") st = { ...value, available: !!value.available, async: !!value.async, stream: !!value.stream, models: !!value.models };
    } catch (_) {
      st = OFFLINE;
    }
    if (st.available) {
      misses = 0;
      cancellable = st.async;
    } else {
      entry.until = Date.now() + Math.min(STATUS_RETRY_MAX_MS, STATUS_RETRY_MS * 2 ** misses++);
    }
    return st;
  })();
  return entry.value;
}

/** When an "unavailable" status will be asked again (ms since the epoch), or null when none is due. */
export function statusRetryAt() {
  return probe && Number.isFinite(probe.until) ? probe.until : null;
}

function maxTimeFor(visits) {
  return visits > 600 ? 12 : visits > 150 ? 6 : 3;
}

/**
 * Root stones (handicap and SGF setup) as GTP plays: ["W Q16", "B D4", ...].
 *
 * White stones go first. KataGo treats the black stones played before
 * White's first move as handicap stones, and under Chinese rules gives
 * White one point for each (whiteHandicapBonus N). A root of black stones
 * only is a handicap, and KataGo counts exactly those; a root with White
 * stones is a set-up position, and placing White first keeps KataGo from
 * counting any of it as handicap. That is the same reading as
 * Game.handicap after SGF import, so the app's count and KataGo's agree.
 *
 * The stones are those of the position's base (rules.js positionBase):
 * the root, or the board a mid-game SGF setup (AB / AW / AE) produced on
 * the line to the node, whose moves then follow.
 */
function setupStones(game, base = positionBase(game.root)) {
  const size = game.size;
  const root = base.board.signMap;
  const black = [];
  const white = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = root[y][x];
      if (v === BLACK) black.push(`B ${coordLabel(x, y, size)}`);
      else if (v) white.push(`W ${coordLabel(x, y, size)}`);
    }
  }
  return [...white, ...black];
}

/**
 * The `kata-set-rules` argument for a game: exactly "japanese", "chinese"
 * or "korean" (the native host accepts nothing else).
 */
export function katagoRules(game) {
  return rulesetById(game?.rules).katago;
}

/** The moves from the base (see setupStones) to `node`: ["B D4", "W pass", ...]. */
function lineMoves(game, node, base = positionBase(node)) {
  return base.moves.map((move) => `${move.color === BLACK ? "B" : "W"} ${move.pass ? "pass" : coordLabel(move.x, move.y, game.size)}`);
}

/**
 * The structured position for `studio.katagoAnalyzeAsync` (without `id`
 * and `stream`). Exported for the self-test.
 */
export function positionPayload(game, node = game.current, visits = 64) {
  const v = Math.max(1, Math.round(visits));
  const base = positionBase(node);
  return {
    size: game.size,
    // The game's komi only: under Chinese rules KataGo adds the handicap
    // compensation itself (see RULESETS in rules.js).
    komi: game.komi,
    rules: katagoRules(game),
    setup: setupStones(game, base).join(" "),
    moves: lineMoves(game, node, base).join(" "),
    color: node.turn === BLACK ? "B" : "W",
    visits: v,
    maxTime: maxTimeFor(v),
  };
}

export function parseVertex(text, size) {
  const v = String(text || "").trim();
  if (!v) return null;
  if (/^pass$/i.test(v) || /^resign$/i.test(v)) return { pass: true };
  const x = LETTERS.indexOf(v[0].toUpperCase());
  const row = Number(v.slice(1));
  const y = size - row;
  if (x < 0 || x >= size || !Number.isInteger(row) || y < 0 || y >= size) return null;
  return { x, y };
}

/**
 * Parse a KataGo `info move …` report. Exported for the test suite.
 * Returns { moves: [...], ownership: Float32Array|null } with Black-POV values.
 */
export function parseInfo(info, size) {
  const out = { moves: [], ownership: null };
  if (!info) return out;
  const ownAt = info.indexOf(" ownership ");
  const head = ownAt >= 0 ? info.slice(0, ownAt) : info;
  if (ownAt >= 0) {
    const values = info
      .slice(ownAt + 11)
      .trim()
      .split(/\s+/)
      .map(Number);
    if (values.length >= size * size) out.ownership = Float32Array.from(values.slice(0, size * size));
  }
  for (const chunk of head.split(/(?:^|\s)info\s+/).filter(Boolean)) {
    const tokens = chunk.trim().split(/\s+/);
    const m = { pv: [] };
    for (let i = 0; i < tokens.length; i++) {
      const k = tokens[i];
      if (k === "pv") {
        m.pv = tokens.slice(i + 1).map((t) => parseVertex(t, size)).filter(Boolean);
        break;
      }
      const val = tokens[i + 1];
      if (k === "move") {
        const v = parseVertex(val, size);
        if (v) Object.assign(m, v);
        i++;
      } else if (["visits", "winrate", "scoreLead", "scoreMean", "prior", "order", "utility", "lcb", "scoreStdev"].includes(k)) {
        m[k] = Number(val);
        i++;
      }
    }
    if (m.x !== undefined || m.pass) out.moves.push(m);
  }
  out.moves.sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  return out;
}

/** The analysis object every caller gets (final or partial), or null. Exported for the calibration harness. */
export function toAnalysis(info, playText, size) {
  const parsed = parseInfo(String(info || ""), size);
  const play = parseVertex(String(playText || ""), size);
  const top = parsed.moves[0];
  if (!top && !play) return null;
  return {
    moves: parsed.moves,
    ownership: parsed.ownership,
    winrate: top ? top.winrate : null,
    scoreLead: top ? top.scoreLead : null,
    play: play || (top ? (top.pass ? { pass: true } : { x: top.x, y: top.y }) : null),
    visits: parsed.moves.reduce((s, m) => s + (m.visits || 0), 0),
  };
}

/* ---------------------------------------------------------------- async */

/** Requests in flight: id → { size, onInfo }. */
const live = new Map();
let nextId = 0;
let listening = false;

function listen() {
  if (listening) return;
  const zero = globalThis.zero;
  if (!zero || typeof zero.on !== "function") return;
  try {
    zero.on("katago:info", (detail) => {
      const entry = detail && live.get(detail.id);
      if (!entry || typeof entry.onInfo !== "function") return;
      const partial = toAnalysis(detail.info, "", entry.size);
      if (!partial) return;
      try {
        entry.onInfo(partial);
      } catch (error) {
        console.warn("KataGo onInfo handler failed", error);
      }
    });
    listening = true;
  } catch (_) {}
}

/** The engine fields of a request (nothing for the standard engine). */
export function enginePayload({ engine = "standard", profile = "", humanStyle = "raw", humanTemp = 0 } = {}) {
  if (engine === "strong") return { engine };
  if (engine === "human") return { engine, profile, humanStyle: humanStyle === "search" ? "search" : "raw", ...(humanStyle !== "search" && humanTemp > 0 ? { humanTemp } : {}) };
  return {};
}

function analyzeAsync(game, node, visits, onInfo, signal, select, out) {
  const id = `k${++nextId}`;
  const stream = typeof onInfo === "function";
  const payload = { id, ...positionPayload(game, node, visits), ...(select?.maxTime > 0 ? { maxTime: select.maxTime } : {}), stream, ...enginePayload(select) };
  if (stream) listen();
  return new Promise((resolve) => {
    const entry = { size: game.size, onInfo: stream ? onInfo : null };
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      live.delete(id);
      if (signal) signal.removeEventListener("abort", onAbort);
      resolve(value);
    };
    // Resolve at once; the host answers the cancelled request on its own.
    const onAbort = () => {
      nativeInvoke("studio.katagoCancel", { id }).catch(() => {});
      finish(null);
    };
    live.set(id, entry);
    if (signal) signal.addEventListener("abort", onAbort, { once: true });
    nativeInvoke("studio.katagoAnalyzeAsync", payload).then(
      (reply) => {
        if (!reply || typeof reply !== "object" || reply.ok !== true) {
          if (reply?.cancelled === true && out && !signal?.aborted) out.superseded = true;
          return finish(null);
        }
        const result = toAnalysis(reply.info, reply.play, game.size);
        if (result && reply.sync && typeof reply.sync === "object") result.sync = reply.sync;
        if (result) result.engine = typeof reply.engine === "string" ? reply.engine : "standard";
        finish(result);
      },
      (error) => {
        console.warn("KataGo request failed; using the offline engine.", error);
        finish(null);
      },
    );
  });
}

/**
 * Search the position at `node` (default: the current node) with `visits`.
 *
 *   onInfo(partial)  called with partial results (same shape) while the
 *                    search runs, about five times a second
 *   signal           AbortSignal: abort cancels the search; resolves null
 *   engine           "standard" | "strong" | "human" (see above)
 *   profile, humanStyle, humanTemp   human engine only (`humanTemp`: how widely
 *                    the "raw" style strays from the profile's likeliest moves)
 *   maxTime          seconds the search may take at most
 *
 *   status           optional object: `superseded` is set to true when the
 *                    host answered that it cancelled the search although
 *                    `signal` did not abort (a newer request reached KataGo
 *                    first). That is not a failure of the engine; the
 *                    scheduler (engine.js) asks again.
 *
 * Resolves { moves, ownership, winrate, scoreLead, play, visits, engine }
 * or null when KataGo is not available, the request fails (including an
 * optional network that is not installed), or it was cancelled or
 * superseded by a newer request.
 */
export async function analyze(game, { node = game.current, visits = 64, onInfo = null, signal = null, engine = "standard", profile = "", humanStyle = "raw", humanTemp = 0, maxTime = 0, status: out = null } = {}) {
  if (!hasNative() || signal?.aborted) return null;
  const st = await status();
  if (!st?.available || signal?.aborted) return null;
  // A host without the async command cannot search (no sync path).
  if (!st.async) return null;
  // Optional networks need a host with `models`.
  if (engine !== "standard" && !st.models) return null;
  return analyzeAsync(game, node, visits, onInfo, signal, { engine, profile, humanStyle, humanTemp, maxTime }, out);
}

/* ------------------------------------------- Human policy of moves */

/**
 * How likely each of one player's moves was for players of several
 * ranks, from the human SL model (model/move-rank.js reads a rank from it).
 *
 * The host offers `studio.katagoHumanPolicy` when the human SL model is
 * installed, announced by `humanPolicy: true` in `studio.katagoStatus`
 * (bridge_katago.zig); without it this resolves to null.
 * The search requests cannot stand in for it: their report lists only the
 * moves the search visited, with the main network's prior, so the move
 * played is often missing. The host call, on the human slot, brings
 * KataGo to each position of the main line before a move of `color`
 * (the same position fields as katagoAnalyzeAsync, with `moves` the whole
 * line), and for each profile sends `kata-set-param humanSLProfile <p>`
 * and `kata-raw-human-nn 0`, answering
 *   { ok: true, moves: [{ index, p: { [profile]: probability of the move played } }] }
 * (index: the move's number in the line, 0-based; passes left out).
 *
 * It reaches the same KataGo as the searches, so it goes through the
 * scheduler like them (engine.js humanPolicy), never straight to the host:
 * a request that reached the host while a search ran would cancel it.
 * `status.superseded` is set as for analyze().
 *
 * Resolves that list, or null when the host, the human model or the
 * request is not there (the caller then shows nothing), or when `signal`
 * aborts (at once; the host answers the cancelled request on its own).
 */
export async function humanMoveProbabilities(game, color, profiles, { signal = null, status: out = null } = {}) {
  if (!hasNative() || signal?.aborted) return null;
  const st = await status();
  if (!st?.available || !st.humanPolicy || signal?.aborted) return null;
  const base = positionPayload(game, game.mainLine ? game.mainLine().at(-1) : game.current, 1);
  const id = `h${++nextId}`;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", onAbort);
      resolve(value);
    };
    const onAbort = () => {
      nativeInvoke("studio.katagoCancel", { id }).catch(() => {});
      finish(null);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    nativeInvoke("studio.katagoHumanPolicy", { id, size: base.size, komi: base.komi, rules: base.rules, setup: base.setup, moves: base.moves, color: color === BLACK ? "B" : "W", profiles: profiles.slice() }).then(
      (reply) => {
        if (!reply || reply.ok !== true || !Array.isArray(reply.moves)) {
          if (reply?.cancelled === true && out && !signal?.aborted) out.superseded = true;
          return finish(null);
        }
        finish(reply.moves.filter((m) => m && Number.isFinite(m.index) && m.p && typeof m.p === "object"));
      },
      (error) => {
        console.warn("KataGo human policy request failed", error);
        finish(null);
      },
    );
  });
}

/** Whether this host can answer humanMoveProbabilities (and the human model is installed). */
export async function canReadHumanPolicy() {
  if (!hasNative()) return false;
  const st = await status();
  return !!(st?.available && st.humanPolicy);
}
