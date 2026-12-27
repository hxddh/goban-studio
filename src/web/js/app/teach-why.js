/**
 * One plain reason for the teaching warning ("why might this move cost
 * points?") and for the hint ("why this point?").
 *
 * The warning reuses the review's explanation (explain.js explainMistake:
 * where the points went and which pattern the punishing line shows), for
 * each of the two looks the warning took (engine.js weigh), and says what
 * both of them found: the same reason, else the milder one that is true in
 * both, else where the points went (moment-why.js agreed). The hint reads
 * the hinted move and its line off the board (story.js simulate); where
 * that says little, it compares the board with the one the opponent would
 * get if the player left the point alone. Nothing here searches; it is a
 * few board walks.
 *
 * Every reason is a fact read off the board or the engine's line. When no
 * reason is confident, the chooser returns null and the text stays the plain
 * number (or the plain point). Pure: no DOM, no engine, no app state.
 */
import { coordLabel } from "../rules.js";
import { t } from "../i18n.js";
import { explainMistake } from "./explain.js";
import { areaName, attributeLoss, chains } from "./insight.js";
import { agreed, factsOf } from "./moment-why.js";
import { simulate } from "./story.js";

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const colorKey = (c) => (c === 1 ? "common.black" : "common.white");
const near = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** The stone of `stones` nearest to `p` (to name a group by one point). */
function nearest(stones, p) {
  let best = null;
  for (const s of stones) if (!best || near(s, p) < near(best, p)) best = s;
  return best;
}

/**
 * Does the move at `f` (a simulate fact) really split enemy chains? It must
 * touch two of them, and no two of those may share another liberty (then
 * they could still join there: a hanging or bamboo connection).
 */
function realCut(f) {
  if (!f || f.pass || f.cuts < 2) return false;
  const ch = chains(f.after);
  const size = f.after.length;
  const ids = new Set();
  for (const [dx, dy] of DIRS) {
    const nx = f.move.x + dx;
    const ny = f.move.y + dy;
    if (nx >= 0 && ny >= 0 && nx < size && ny < size && f.after[ny][nx] === -f.color) ids.add(ch.id[ny][nx]);
  }
  const list = [...ids].map((i) => new Set(ch.list[i].libs.map((l) => l.y * size + l.x)));
  if (list.length < 2) return false;
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) for (const l of list[i]) if (list[j].has(l)) return false;
  return true;
}

/**
 * The reason a move may cost points, or null.
 *   signMapBefore  the board the player faced
 *   move, mover    the player's move and colour
 *   first, second  the two looks at it, the closer one last: each { before, after },
 *                  the searches of the position before the move (moves, ownership) and
 *                  after it (moves[0].pv is the punishing line)
 * Returns { key, params } (params may be { key } objects, see whyText).
 */
export function warningReason({ first, second, ...o }) {
  try {
    const loss = ({ before, after }) => o.mover * ((before?.moves?.[0]?.scoreLead ?? 0) - (after?.scoreLead ?? 0));
    const [a, b] = [first, second].map((l) => l && warnWhy({ ...o, ...l, loss: loss(l) }));
    if (!a || !b) return null;
    const same = agreed(a.facts, b.facts);
    const light = isLight(second.after);
    // On a small board, as with the shipped network, ground taken for the player's or for settled
    // is often neither in a longer look: only the place is said.
    if (light) same.slow = false;
    if (o.signMapBefore.length < 19 && same.kind === "mine") same.kind = "thin";
    if (a.reason && a.reason.key === b.reason?.key && AT_ONCE.has(b.reason.key) && !(light && b.reason.key === "why.warn.slow")) return b.reason;
    // Where one part of the board carries only just enough of the loss, a longer look finds another.
    if (!same.at || !(same.share >= CARRIES)) return same.slow && o.signMapBefore.length === 19 ? { key: "why.warn.slow", params: [] } : null;
    const reason = a.reason && a.reason.key === b.reason?.key && b.reason.key !== "why.warn.leak" ? b.reason : milder(same);
    return light && (UNSURE.has(reason?.key) || (reason?.key === "why.warn.place" && !(same.share >= LIGHT_CARRIES))) ? null : reason;
  } catch (_) {
    return null; // a reason is a bonus: never let it break the warning
  }
}

/** Reasons that name the reply, not a place. */
const AT_ONCE = new Set(["why.warn.selfAtari", "why.warn.ladder", "why.warn.snapback", "why.warn.doubleAtari", "why.warn.slow"]);

/** The share of the loss that one part of the board must carry in both looks. */
const CARRIES = 0.55;

/**
 * Without the larger network (engine.js analysisEngine) the shipped one looks,
 * and what it says of ground, and of stones that get away, is too often not
 * so (docs/review-v28-zh.md): less is said.
 */
const isLight = (a) => a?.engine === "standard";
const UNSURE = new Set(["why.warn.leak", "why.warn.slow", "why.warn.escapes"]);
const LIGHT_CARRIES = 0.75;

/**
 * What two looks agree on when they do not give the same reason, without
 * giving the better point away. Which part of the board it was holds in a
 * longer look; whether the ground there was open or thin often does not, so
 * of ground only the place is said, unless both found it safely the player's.
 */
function milder(f) {
  if (f.kind === "race" || f.kind === "group" || f.kind === "weak") return { key: "why.warn.weak", params: [f.params[1]] };
  if (f.kind === "lived") return { key: "why.warn.escapes", params: f.params };
  if (f.slow) return { key: "why.warn.slow", params: [] };
  if (f.kind === "mine") return { key: "why.warn.leak", params: [f.params[0]] };
  return f.area ? { key: "why.warn.place", params: [{ key: "area." + f.area }] } : null;
}

/** One look: { reason, facts }. */
function warnWhy(o) {
  let facts = null;
  const reason = reasonOf(o, (f) => (facts = f));
  return facts ? { reason, facts } : null;
}

function reasonOf({ signMapBefore, move, mover, loss, before, after }, found) {
  if (!signMapBefore || !move || move.pass || !after) return null;
  const size = signMapBefore.length;
  const opp = { key: colorKey(-mover) };
  const own = simulate(signMapBefore, mover, [{ x: move.x, y: move.y }]);
  if (!own.length) return null;
  const signMapAfter = own[0].after;
  const punish = (after.moves?.[0]?.pv || []).slice(0, 10);
  const facts = simulate(signMapAfter, -mover, punish);
  const reply = facts[0] && !facts[0].pass && facts[0].color === -mover ? facts[0] : null;

  const best = before?.moves?.[0];
  const m = {
    index: 1,
    move: { ...move, color: mover },
    loss,
    best: best && !best.pass ? { x: best.x, y: best.y } : null,
    pv: best?.pv || [],
    before: { board: { signMap: signMapBefore } },
    node: { board: { signMap: signMapAfter } },
  };
  const ex = explainMistake(m, before, { ...after, pv: punish }, { size });
  const { theme, attribution } = ex;
  found(ex.facts);
  // The move put itself in atari and the reply takes it.
  if (own[0].selfAtari && reply?.captured.some((p) => p.x === move.x && p.y === move.y)) return { key: "why.warn.selfAtari", params: [opp] };
  const main = attribution.regions[0];
  const ownAfter = after.ownership;
  const deadNow = (stones) => !!ownAfter && stones.length > 0 && stones.reduce((s, p) => s + ownAfter[p.y * size + p.x] * mover, 0) / stones.length <= -0.5;
  // A region that carries most of the loss: the reason must be where the points went.
  const major = main && main.share >= 0.4;
  // A group is named by its stone nearest the punishing reply (where the trouble is).
  const focus = reply ? reply.move : move;

  if (theme === "ladder") return { key: "why.warn.ladder", params: [opp] };
  if (theme === "snapback") return { key: "why.warn.snapback", params: [opp] };
  if (theme === "double-atari") return { key: "why.warn.doubleAtari", params: [opp] };
  if (!major) return null;
  if (theme === "ko") return { key: "why.warn.ko", params: [] };
  if ((theme === "race-shared" || theme === "race-outside") && main.lost.length && deadNow(main.lost)) {
    const s = nearest(main.lost, focus);
    return { key: "why.warn.race", params: [coordLabel(s.x, s.y, size)] };
  }
  if (attribution.kind === "group-died" && main.lost.length && deadNow(main.lost)) {
    const s = nearest(main.lost, focus);
    const at = coordLabel(s.x, s.y, size);
    const lost = new Set(main.lost.map((p) => p.y * size + p.x));
    const taken = facts.some((f) => f.color === -mover && f.captured?.some((p) => lost.has(p.y * size + p.x)));
    return taken ? { key: "why.warn.captured", params: [opp, at] } : { key: "why.warn.noEyes", params: [at] };
  }
  if (attribution.kind === "group-lived" && main.lived.length && ownAfter) {
    const s = nearest(main.lived, focus);
    return { key: "why.warn.escapes", params: [opp, coordLabel(s.x, s.y, size)] };
  }
  if (theme === "cut" && realCut(reply)) return { key: "why.warn.cut", params: [opp, coordLabel(reply.move.x, reply.move.y, size)] };
  if (attribution.kind === "tempo" && attribution.slow) return { key: "why.warn.slow", params: [] };
  // What the move was about, as the review will say it (moment-why.js), without giving the better point away.
  const about = ex.why.stake?.key.slice("why.stake.".length);
  if (about === "weak") return { key: "why.warn.weak", params: [ex.why.stake.params[1]] };
  if (about === "mine" || about === "thin") return { key: "why.warn.leak", params: [ex.why.stake.params[0]] };
  return null;
}

/**
 * The reason for a hinted move, or null: what the move itself does, read off
 * the board after it (and off its line, for a ladder).
 *   signMap  the board now; color  the side to move
 *   hint     { x, y, pv, ownership, lead, idle } (pv starts with the hinted move when it
 *            comes from KataGo; engine: the network that looked, and with the shipped one
 *            only what the board itself shows is said; idle: the search of the board with the point left alone)
 */
export function hintReason(signMap, color, hint) {
  try {
    const now = hintWhy(signMap, color, hint);
    if (now && !MINOR.has(now.key)) return now;
    if (isLight(hint)) return null;
    // (On a small board everything touches: that a move cuts or gives atari there says little of why it is the one.)
    return needWhy(signMap, color, hint) || (signMap.length < 19 && hint.idle ? null : now);
  } catch (_) {
    return null;
  }
}

/** What a move does at once that may not be why it is good. */
const MINOR = new Set(["why.hint.connect", "why.hint.cut", "why.hint.atari", "why.hint.capture1", "why.hint.removeEye"]);

/** Would a look at the board with the point left alone say more than the move itself does? (engine.js hint) */
export const hintNeedsIdle = (signMap, color, hint) => {
  if (isLight(hint)) return false;
  const now = hint && !hint.pass ? hintReason(signMap, color, { ...hint, idle: null }) : null;
  return !!hint && !hint.pass && (!now || MINOR.has(now.key));
};

/** The share of what is at stake that must be in one part of the board. */
const CENTRED = 0.45;

/** Leaving a point alone that costs fewer points than this is no reason to play it. */
const WAITS = 4;

/** What the player loses by leaving the hinted point alone (moment-why.js factsOf), or null when it can wait. */
export function idleFacts(signMap, color, { x, y, pv = [], ownership, lead, idle }) {
  if (!ownership || !idle?.ownership) return null;
  const size = signMap.length;
  const best = { x, y };
  const line = (idle.moves?.[0]?.pv || []).slice(0, 10);
  const punish = simulate(signMap, -color, line, { ownership: idle.ownership });
  const loss = color * (lead - idle.scoreLead);
  // Where it can wait, it is not what the board is about.
  if (!(loss >= WAITS)) return null;
  const attribution = attributeLoss({ signMapBefore: signMap, ownBefore: ownership, ownAfter: idle.ownership, mover: color, best, loss, refutation: punish });
  const better = simulate(signMap, color, pv.length ? pv.slice(0, 10) : [best], { ownership });
  // (Nothing was played: the "move" is nowhere near anything.)
  const facts = factsOf({ mover: color, move: { x: -99, y: -99 }, best, size, attribution, theme: null, ownBefore: ownership, ownAfter: idle.ownership, better, punish });
  return { ...facts, around: aroundShare(attribution.regions[0], best, (p) => color * (ownership[p.y * size + p.x] - idle.ownership[p.y * size + p.x]), size) };
}

/** On a small board: how much of what is at stake is within a third of the board of the hinted point. */
function aroundShare(region, best, turned, size) {
  const reach = Math.ceil(size / 3);
  let all = 0;
  let here = 0;
  for (const p of region?.points || []) {
    const v = Math.max(0, turned(p));
    all += v;
    if (Math.max(Math.abs(p.x - best.x), Math.abs(p.y - best.y)) <= reach) here += v;
  }
  return all ? here / all : 0;
}

/** That is what the point is for. */
function needWhy(signMap, color, hint) {
  const f = idleFacts(signMap, color, hint);
  if (!f) return null;
  if (f.there || f.kind === "race") {
    if (f.kind === "race") return { key: "why.need.race", params: [f.params[1]] };
    // Stones are named only when they were safe and are lost without the move.
    if (f.kind === "group") return { key: "why.need.group", params: [f.params[1]] };
    if (f.kind === "lived") return { key: "why.need.catch", params: f.params };
    // Stones in some danger, ground that is firm, thin, open or leaning to the other
    // side: which of them it is changes with the length of the look, so only the place is said.
    if (signMap.length < 19) {
      // One fight can fill a small board, and its middle is then no name for the place: the hinted point's own part of the board is, where most of it is around there.
      return f.kind && f.share * f.around >= CENTRED ? { key: "why.need.open", params: [{ key: "area." + areaName(hint.x, hint.y, signMap.length) }] } : null;
    }
    if (f.kind && f.share >= CENTRED) return { key: "why.need.open", params: [{ key: "area." + f.area }] };
  }
  return null;
}

function hintWhy(signMap, color, hint) {
  if (!signMap || !hint || hint.pass) return null;
  const pv = hint.pv || [];
  const line = pv[0] && pv[0].x === hint.x && pv[0].y === hint.y ? pv.slice(0, 10) : [{ x: hint.x, y: hint.y }];
  const facts = simulate(signMap, color, line);
  const f = facts[0];
  if (!f || f.pass) return null;
  const opp = { key: colorKey(-color) };
  const n = f.captured.length;
  if (n) return n === 1 ? { key: "why.hint.capture1", params: [] } : { key: "why.hint.capture", params: [n] };
  if (f.ataris.length >= 2) return { key: "why.hint.doubleAtari", params: [] };
  if (f.ladder === "start") return { key: "why.hint.ladder", params: [] };
  if (f.escaped) return { key: "why.hint.escape", params: [] };
  if (f.eyesAfter >= 2 && f.eyesBefore < 2) return { key: "why.hint.secondEye", params: [] };
  if (f.oppEyesLost > 0) return { key: "why.hint.removeEye", params: [opp] };
  if (f.connects >= 2) return { key: "why.hint.connect", params: [] };
  if (realCut(f)) return { key: "why.hint.cut", params: [opp] };
  if (f.ataris.length === 1) return { key: "why.hint.atari", params: [] };
  if (f.zone.corner && f.zone.boxOwn === 0 && f.zone.boxOpp === 0) return { key: "why.hint.corner", params: [] };
  return null;
}

function reasonText(r) {
  if (!r?.key) return "";
  return t(r.key, (r.params || []).map((p) => (p && typeof p === "object" && p.key ? t(p.key) : p)));
}

/** The warning's text: the number, and the reason when there is one. */
export function warningText(points, reason) {
  return reason ? t("teach.bodyWhy", [points, reasonText(reason)]) : t("teach.body", [points]);
}

/** The hint's text: the point, and the reason when there is one. */
export function hintText(label, reason) {
  return reason ? t("play.hintWhy", [label, reasonText(reason)]) : t("play.hintAt", [label]);
}
