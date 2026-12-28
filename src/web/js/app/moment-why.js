/**
 * What a key mistake teaches, in up to three short sentences:
 *
 *   stake   what the move was about: whose stones, which area, or the one
 *           point both sides wanted
 *   goal    what the better move does there
 *   rule    the one habit to take to the next game
 *
 * It is made in two steps. factsOf() reads what one search of the position
 * found; wordsOf() says it. Between them, agreed() keeps of two searches
 * only what both found: the same reason, or the milder one that is true in
 * both, or just where the points went, which hardly ever changes. A reason
 * that one search finds and the next one takes back is never given
 * (docs/review-v26-zh.md). Sentences name colours, not "you": a review can
 * be of both players.
 *
 * Pure: no DOM, no engine, no app state. explain.js calls it.
 */
import { coordLabel } from "../rules.js";
import { areaName, chains } from "./insight.js";

const near = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const colour = (c) => ({ key: c > 0 ? "common.black" : "common.white" });

function nearest(stones, p) {
  let best = null;
  for (const s of stones) if (!best || near(s, p) < near(best, p)) best = s;
  return best;
}

/**
 * Does the move part two enemy chains for good? Both touch it and no empty
 * point touches both; and it is a real cut: the chains met at the corner of
 * the move, or it is joined to stones of its own (a lone stone pushed in
 * between is only a wedge).
 */
function parts(f) {
  if (f.cuts < 2) return false;
  const ch = chains(f.after);
  const n = f.after.length;
  const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]]
    .map(([dx, dy]) => ({ x: f.move.x + dx, y: f.move.y + dy }))
    .filter((p) => p.x >= 0 && p.y >= 0 && p.x < n && p.y < n && f.after[p.y][p.x] === -f.color)
    .map((p) => ({ ...p, chain: ch.list[ch.id[p.y][p.x]] }));
  return beside.some((a, i) =>
    beside.slice(i + 1).some((b) => {
      if (a.chain === b.chain || (a.x !== b.x && a.y !== b.y ? false : f.connects < 1)) return false;
      return !a.chain.libs.some((p) => b.chain.libs.some((q) => q.x === p.x && q.y === p.y));
    }),
  );
}

/** What a move does at once, read off the board: [fragment, decisive]. */
function purpose(f) {
  if (!f || f.pass) return null;
  const n = f.captured.length;
  if (n) return [n === 1 ? { key: "why.hint.capture1", params: [] } : { key: "why.hint.capture", params: [n] }, n > 1];
  if (f.ataris.length >= 2) return [{ key: "why.hint.doubleAtari", params: [] }, true];
  if (f.ladder === "start") return [{ key: "why.hint.ladder", params: [] }, true];
  if (f.eyesAfter >= 2 && f.eyesBefore < 2) return [{ key: "why.hint.secondEye", params: [] }, true];
  if (f.escaped) return [{ key: "why.does.escape", params: [colour(f.color)] }, true];
  if (parts(f)) return [{ key: "why.hint.cut", params: [colour(-f.color)] }, false];
  if (f.connects >= 2) return [{ key: "why.does.connect", params: [colour(f.color)] }, false];
  if (f.zone.empty) return [{ key: "why.hint.corner", params: [] }, true];
  if (f.ataris.length && !f.selfAtari) return [{ key: "why.hint.atari", params: [] }, false];
  return null;
}

/** What the better move does about each kind of stake, and the habit that goes with it. */
const RESULT = { group: "why.goal.save", weak: "why.goal.settle", lived: "why.goal.catch", mine: "why.goal.keep", thin: "why.goal.keep", open: "why.goal.take", tilt: "why.goal.take", theirs: "why.goal.reduce" };
const RULE = { race: "race", group: "group", weak: "group", lived: "lived", mine: "keep", thin: "keep", open: "open", tilt: "open", theirs: "reduce" };
const STONES = ["race", "group", "weak"];
const GROUND = ["mine", "thin", "open", "tilt", "theirs"];

/** On a small board: how much of what is at stake is within a third of the board of the given point. */
export function aroundShare(region, best, turned, size) {
  const reach = Math.ceil(size / 3);
  let all = 0;
  let here = 0;
  for (const p of region?.points || []) {
    const v = Math.max(0, turned(p));
    all += v;
    if (near(p, best) <= reach) here += v;
  }
  return all ? here / all : 0;
}

/**
 * What one search says about a mistake: plain values that can be stored.
 *   kind, params  the stake (why.stake.*), or null where no part of the board carries the loss
 *   area, at      where the points went
 *   spread        nowhere in particular
 *   there         the better move is played there
 *   slow, ko, shared, corner, tactic   what else it found
 *   best, sure, does, reply    the better move (sure: both looks chose it) and the punishing one, and what each does at once
 *
 * @param {{ mover: number, move: any, best: any, size: number, attribution: any, theme: string | null,
 *   ownBefore?: any, ownAfter?: any, better: any[], punish: any[], selfAtari?: boolean }} o
 *   better / punish: simulate() facts of the better line and of the line after the mistake
 */
export function factsOf({ mover, move, best, size, attribution, theme, ownBefore = null, ownAfter = null, better, punish, selfAtari = false }) {
  const main = attribution.regions[0] || null;
  const own = colour(mover);
  const opp = colour(-mover);
  const at = (p) => coordLabel(p.x, p.y, size);
  const mean = (o, pts) => (o && pts.length ? pts.reduce((s, p) => s + o[p.y * size + p.x], 0) / pts.length : 0) * mover;
  const good = best && !best.pass ? best : null;
  const reply = punish[0] && !punish[0].pass ? punish[0].move : null;
  // The region says why only when it carries a good part of the loss.
  const major = !!main && main.share >= 0.35;
  let kind = null;
  /** @type {any[]} */
  let params = [];
  let there = false;
  let away = false;
  // On a small board a region is a handful of points and one stone can tip its mean:
  // what a word claims must be clear, not just past the line (docs/review-v29-zh.md).
  const small = size < 19;
  const held = major && ownBefore && ownAfter ? { was: mean(ownBefore, main.points), is: mean(ownAfter, main.points) } : null;
  const race = () => !small || (mean(ownAfter, main.lost) <= -0.55 && mean(ownAfter, main.lived) <= -0.6);

  if (major && (attribution.kind === "semeai" || (attribution.kind === "group-died" && main.lived.length)) && main.lost.length && main.lived.length && race()) {
    const a = nearest(main.lost, main.center);
    kind = "race";
    params = [own, at(a), opp, at(nearest(main.lived, a))];
  } else if (major && main.lost.length && !(small && main.lived.length > main.lost.length)) {
    const was = mean(ownBefore, main.lost);
    const firm = was >= 0.3 && mean(ownAfter, main.lost) <= -0.5;
    // Stones that were as good as lost already were not what the move decided.
    if (firm || was > (small ? 0.05 : -0.2)) {
      kind = firm ? "group" : "weak";
      params = [own, at(nearest(main.lost, good || main.center))];
      there = true;
      away = main.lost.every((p) => near(p, move) >= 4);
    }
  } else if (major && main.lived.length) {
    kind = "lived";
    params = [opp, at(nearest(main.lived, good || main.center))];
    there = true;
  } else if (held) {
    const { was: b, is: a } = held;
    params = [{ key: "area." + main.area }, own, opp];
    // The better move is played there, or this ground is not what it was about.
    // (On a small board three points away can be the other side: most of the ground must be round it.)
    there = !!good && (small ? aroundShare(main, good, (p) => mover * (ownBefore[p.y * size + p.x] - ownAfter[p.y * size + p.x]), size) >= 0.5 : main.points.some((p) => near(p, good) <= 3));
    if (b >= 0.3) kind = a <= (small ? -0.25 : -0.15) ? "mine" : !small || b - a >= 0.4 ? "thin" : null;
    else if (small && !there && b > -0.3) params = [];
    else if (there) kind = b > -0.3 ? (a <= (small ? -0.45 : -0.3) && !(small && b > 0.15) ? "open" : "tilt") : "theirs";
  }

  // Tactics seen in the punishing line are the lesson, whatever they cost.
  let tactic = null;
  if (selfAtari && reply && punish[0].captured.some((p) => p.x === move.x && p.y === move.y)) tactic = "selfAtari";
  else if (theme === "ladder" || theme === "snapback" || theme === "double-atari" || theme === "ko") tactic = theme;
  const says = (f) => {
    const [what, decisive] = purpose(f) || [];
    return what ? { what, decisive: !!decisive } : null;
  };
  const does = says(better[0]);
  // An empty corner left for a move elsewhere: the board itself says so.
  const corner = good && /** @type {any} */ (does?.what)?.key === "why.hint.corner" && near(good, move) >= 5 ? areaName(good.x, good.y, size) : null;
  return {
    kind,
    params: kind ? params : [],
    colours: [own, opp],
    // On a small board: this ground was the mover's and is not any more, whatever else happened there.
    gap: small && !!held && held.was >= 0.3 && held.is <= 0.35 && held.was - held.is >= 0.4,
    small,
    // Without the ownership maps nothing is known of where.
    mapped: !!(ownBefore && ownAfter),
    area: major ? main.area : null,
    // How much of the loss is there.
    share: main ? main.share : 0,
    // No part of the board carries much of the loss.
    spread: !major,
    at: major ? main.center : null,
    there,
    away,
    played: at(move),
    slow: !!attribution.slow,
    ko: theme === "ko" && major,
    // Both sides want the same point: the opponent's best reply is the move not played.
    shared: !!good && !!reply && reply.x === good.x && reply.y === good.y,
    tactic,
    best: good ? at(good) : null,
    sure: true,
    does,
    corner,
    reply: reply ? { at: at(reply), ...says(punish[0]) } : null,
  };
}

/** Is it the same part of the board? */
const samePlace = (a, b) => !!a.at && !!b.at && (near(a.at, b.at) <= 4 || a.area === b.area);

/** The stake that is true in both searches: theirs when it is the same, else the milder one: [kind, params], or null. */
function common(a, b) {
  if (!a.kind || !b.kind || !samePlace(a, b)) return null;
  if (a.kind === b.kind) return [b.kind, b.params];
  const has = (...k) => k.includes(a.kind) && k.includes(b.kind);
  const race = [a, b].find((f) => f.kind === "race");
  // Whether they could still be saved is not sure, that they came into danger is.
  if (has(...STONES)) return ["weak", (b.kind === "race" ? a : b).params.slice(0, 2)];
  if (race && has("race", "lived")) return ["lived", (b.kind === "lived" ? b : a).params];
  if (has("mine", "thin")) return ["thin", b.params];
  if (has("open", "tilt")) return ["tilt", b.params];
  if (a.gap && b.gap) return ["thin", [{ key: "area." + b.area }, ...b.colours]];
  if (has(...GROUND) && !(has("theirs", "mine") || has("theirs", "thin"))) return ["tilt", b.params];
  return null;
}

/**
 * What two searches of the same mistake agree on: the second one's facts
 * (the deeper), without anything the first one did not find too.
 */
export function agreed(first, second) {
  if (!first || !second) return second;
  const both = common(first, second);
  const place = samePlace(first, second);
  return {
    ...second,
    kind: both ? both[0] : null,
    params: both ? both[1] : [],
    area: place ? second.area : null,
    at: place ? second.at : null,
    share: Math.min(first.share, second.share),
    spread: first.spread && second.spread,
    there: first.there && second.there,
    away: first.away && second.away,
    slow: first.slow && second.slow,
    ko: first.ko && second.ko,
    gap: !!first.gap && !!second.gap,
    shared: first.shared && second.shared && first.best === second.best,
    sure: first.sure && first.best === second.best,
    corner: first.corner === second.corner ? second.corner : null,
    tactic: first.tactic === second.tactic ? second.tactic : null,
    reply: first.reply?.at === second.reply?.at ? second.reply : null,
  };
}

/**
 * The sentences for what is known. `clear`: it is a reason, not only where
 * the points went; `title`: the same in a few words.
 * @returns {{ title: any, stake: any, goal: any, rule: any, clear: boolean }}
 */
export function wordsOf(f) {
  const say = (key, ...params) => ({ key, params });
  const area = f.area ? { key: "area." + f.area } : null;
  let kind = f.kind;
  let params = f.params;
  let result = f.there && kind ? (RESULT[kind] ? say(RESULT[kind]) : null) : null;
  let rule = kind ? (f.away && (kind === "group" || kind === "weak") ? "tenuki" : RULE[/** @type {keyof typeof RULE} */ (kind)]) : null;
  if (GROUND.includes(kind) && !f.there) rule = null;
  if (f.ko && area) {
    kind = "ko";
    params = [area];
  }
  if (f.tactic) rule = f.tactic;
  // Played where nothing was left to gain: that is the lesson, whichever ground was bigger.
  // (On a small board nothing stays settled for long: only where no ground says more.)
  if (f.slow && (!kind || (!f.small && (!rule || rule === "open")))) {
    // "This ground" would now be the settled one: the better move is told by where it is.
    result = area ? say("why.warn.bigger", area) : null;
    kind = "settled";
    params = [f.played];
    rule = "settled";
  }
  if (!kind && f.corner) {
    kind = "corner";
    params = [{ key: "area." + f.corner }];
    rule ||= "open";
  }
  // The better move gains something at once that anyone can check on the board.
  if (!kind && f.sure && f.does?.decisive && f.does.what.key !== "why.hint.corner") {
    kind = "missed";
    params = [f.best];
  }
  if (!kind && f.shared) {
    kind = "shared";
    params = [f.best];
  }
  if (f.shared && (!rule || rule === "open" || rule === "keep" || rule === "reduce")) rule = "shared";
  const clear = !!kind;
  if (!clear) {
    // No reason that holds: where the points went is still known.
    // Where even that is not sure, only the better move is named.
    kind = area ? "place" : f.spread || !f.best ? "spread" : "better";
    params = area ? [area, ...f.colours] : kind === "better" ? [f.best] : [];
    if (rule === "shared" || rule === "settled") rule = null;
  }
  // (That it takes the empty corner has been said.)
  const what = kind === "corner" ? null : f.does && (f.does.decisive || !result) ? f.does.what : result;
  let goal = null;
  if (f.best) goal = what ? say("why.goal", f.best, what) : say("why.goal.only", f.best);
  // Where the better move says little by itself, what the opponent does next says more.
  if (f.reply?.what && !(what && clear)) goal = { key: goal ? "why.both" : "why.next", params: goal ? [goal, say("why.next", f.colours[1], f.reply.at, f.reply.what)] : [f.colours[1], f.reply.at, f.reply.what] };
  const told = clear || f.mapped;
  return { title: told ? say("why.title." + kind, ...params) : null, stake: told && kind !== "better" ? say("why.stake." + kind, ...params) : null, goal, rule: rule ? say("why.rule." + rule) : null, clear };
}

/** One search's facts and their words at once (a position looked at once). */
export const whyOf = (o) => wordsOf(factsOf(o));
