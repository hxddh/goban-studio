/**
 * What a key mistake teaches, in up to three short sentences:
 *
 *   stake   what the move was about: whose stones, which area, or the one
 *           point both sides wanted
 *   goal    what the better move does there
 *   rule    the one habit to take to the next game
 *
 * Each is chosen only when a fact on the board or in KataGo's ownership
 * carries it. Where none does, the moment says that there is no simple
 * reason (why.unclear) instead of making one up. Sentences name colours,
 * not "you": a review can be of both players.
 *
 * Pure: no DOM, no engine, no app state. explain.js calls it.
 */
import { coordLabel } from "../rules.js";

const near = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const colour = (c) => ({ key: c > 0 ? "common.black" : "common.white" });

function nearest(stones, p) {
  let best = null;
  for (const s of stones) if (!best || near(s, p) < near(best, p)) best = s;
  return best;
}

/** What the better move does at once, read off the board: [fragment, decisive]. */
function purpose(f) {
  if (!f || f.pass) return null;
  const n = f.captured.length;
  if (n) return [n === 1 ? { key: "why.hint.capture1", params: [] } : { key: "why.hint.capture", params: [n] }, n > 1];
  if (f.ataris.length >= 2) return [{ key: "why.hint.doubleAtari", params: [] }, true];
  if (f.ladder === "start") return [{ key: "why.hint.ladder", params: [] }, true];
  if (f.eyesAfter >= 2 && f.eyesBefore < 2) return [{ key: "why.hint.secondEye", params: [] }, true];
  if (f.escaped) return [{ key: "why.hint.escape", params: [] }, true];
  if (f.connects >= 2) return [{ key: "why.hint.connect", params: [] }, false];
  if (f.zone.corner && f.zone.boxOwn === 0 && f.zone.boxOpp === 0) return [{ key: "why.hint.corner", params: [] }, true];
  return null;
}

/** What kind of thing each stake is about: two looks that name the same kind agree. */
const KIND = { group: "stones", weak: "stones", race: "stones", lived: "catch", ko: "ko", mine: "ground", thin: "ground", open: "ground", tilt: "ground", theirs: "ground", settled: "settled", shared: "shared" };
const kindOf = (why) => (why?.clear ? KIND[/** @type {keyof typeof KIND} */ (why.stake.key.slice("why.stake.".length))] : null);

/** A closer look's reason, kept only when the first look had found the same kind: else there is no simple reason to give. */
export function agreed(why, first, best, size) {
  if (!why.clear || kindOf(why) === kindOf(first)) return why;
  return { stake: best && !best.pass ? { key: "why.unclear", params: [coordLabel(best.x, best.y, size)] } : null, goal: null, rule: null, clear: false };
}

/**
 * @param {{ mover: number, move: any, best: any, size: number, attribution: any, theme: string | null,
 *   ownBefore?: any, ownAfter?: any, better: any[], punish: any[], selfAtari?: boolean }} o
 *   better / punish: simulate() facts of the better line and of the line after the mistake
 * @returns {{ stake: any, goal: any, rule: any, clear: boolean }}
 */
export function whyOf({ mover, move, best, size, attribution, theme, ownBefore = null, ownAfter = null, better, punish, selfAtari = false }) {
  const main = attribution.regions[0] || null;
  const kind = attribution.kind;
  const own = colour(mover);
  const opp = colour(-mover);
  const at = (p) => coordLabel(p.x, p.y, size);
  const mean = (o, pts) => (o && pts.length ? pts.reduce((s, p) => s + o[p.y * size + p.x], 0) / pts.length : 0) * mover;
  const good = best && !best.pass ? best : null;
  const reply = punish[0] && !punish[0].pass ? punish[0].move : null;
  // The region says why only when it carries a good part of the loss.
  const major = !!main && main.share >= 0.35;
  const say = (key, ...params) => ({ key, params });
  let stake = null;
  /** @type {any} */
  let result = null;
  let rule = null;

  // Both sides want the same point: the opponent's best reply is the move not played.
  const shared = !!good && !!reply && reply.x === good.x && reply.y === good.y;

  if (major && (kind === "semeai" || (kind === "group-died" && main.lived.length)) && main.lost.length && main.lived.length) {
    const a = nearest(main.lost, main.center);
    stake = say("why.stake.race", own, at(a), opp, at(nearest(main.lived, a)));
    rule = "race";
  } else if (major && main.lost.length) {
    const s = nearest(main.lost, good || main.center);
    const was = mean(ownBefore, main.lost);
    const firm = was >= 0.3 && mean(ownAfter, main.lost) <= -0.5;
    // Stones that were as good as lost already were not what the move decided.
    if (firm || was > -0.2) {
      stake = say(firm ? "why.stake.group" : "why.stake.weak", own, at(s));
      result = firm ? "why.goal.save" : "why.goal.settle";
      rule = main.lost.every((p) => near(p, move) >= 4) ? "tenuki" : "group";
    }
  } else if (major && main.lived.length) {
    stake = say("why.stake.lived", opp, at(nearest(main.lived, good || main.center)));
    result = "why.goal.catch";
    rule = "lived";
  } else if (major && ownBefore && ownAfter) {
    const b = mean(ownBefore, main.points);
    const a = mean(ownAfter, main.points);
    const area = { key: "area." + main.area };
    // The better move is played there, or this ground is not what it was about.
    const there = !!good && main.points.some((p) => near(p, good) <= 3);
    if (b >= 0.3) {
      stake = say(a <= -0.15 ? "why.stake.mine" : "why.stake.thin", area, own, opp);
      if (there) result = "why.goal.keep";
      if (there) rule = "keep";
    } else if (there && b > -0.3) {
      stake = say(a <= -0.3 ? "why.stake.open" : "why.stake.tilt", area, own, opp);
      result = "why.goal.take";
      rule = "open";
    } else if (there) {
      stake = say("why.stake.theirs", area, own, opp);
      result = "why.goal.reduce";
      rule = "reduce";
    }
  }
  // Tactics seen in the punishing line are the lesson, whatever they cost.
  if (selfAtari && reply && punish[0].captured.some((p) => p.x === move.x && p.y === move.y)) rule = "selfAtari";
  else if (theme === "ladder" || theme === "snapback" || theme === "double-atari" || theme === "ko") rule = theme;
  if (theme === "ko" && major) stake = say("why.stake.ko", { key: "area." + main.area });
  // Played where nothing was left to gain: that is the lesson, whichever ground was bigger.
  if (attribution.slow && (!stake || !rule || rule === "open")) {
    // "This ground" would now be the settled one: the better move is told by where it is.
    if (result) result = main ? { key: "why.warn.bigger", params: [{ key: "area." + main.area }] } : null;
    stake = say("why.stake.settled", at(move));
    rule = "settled";
  }
  if (!stake && shared) stake = say("why.stake.shared", at(good));
  if (shared && (!rule || rule === "open" || rule === "keep" || rule === "reduce")) rule = "shared";

  let goal = null;
  if (good) {
    const [does, decisive] = purpose(better[0]) || [];
    const what = does && (decisive || !result) ? does : typeof result === "string" ? say(result) : result;
    if (what) goal = say("why.goal", at(good), what);
  }
  const clear = !!stake;
  if (!clear) {
    // No honest reason: say so, and keep the better move's own plain fact when there is one.
    stake = good ? say("why.unclear", at(good)) : null;
    if (!rule || !["selfAtari", "ladder", "snapback", "double-atari"].includes(rule)) rule = null;
  }
  return { stake, goal, rule: rule ? say("why.rule." + rule) : null, clear };
}
