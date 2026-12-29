/**
 * Review: the key mistakes of a game, explained.
 *
 * For each costly move: where the points went (attributeLoss, from KataGo's
 * ownership), which pattern it looks like (classifyMistake, read off the
 * punishing line), and two short stories (story.js): the better line and the
 * line as played, each a list of steps the board can play through.
 *
 * Pure (no engine, no DOM, no app state): review-ctl feeds it the whole-game
 * analysis and, for the top mistakes, at most one deeper analysis of the
 * position after the mistake (`refined`).
 */
import { BLACK } from "../rules.js";
import { attributeLoss, classifyMistake, lossSource } from "./insight.js";
import { agreed, factsOf, wordsOf } from "./moment-why.js";
import { narrate, simulate } from "./story.js";
import { wholeTheme } from "../play/whole-board.js";

/** Score lost by each main-line move, from the mover's point of view (of a game played on from another, only its own moves). */
export function lossesOf(game, points) {
  const line = game.mainLine();
  const out = [];
  for (let i = 1 + (game.from || 0); i < line.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const move = line[i].move;
    if (!a || !b || !move) continue;
    const delta = b.scoreLead - a.scoreLead;
    const loss = move.color === BLACK ? -delta : delta;
    out.push({ index: i, node: line[i], move, loss, best: a.best, pv: a.pv, before: line[i - 1] });
  }
  return out;
}

/** The share of the loss a part of the board carries to be what the explanation is about (moment-why.js). */
const ABOUT = 0.35;
/** Moves elsewhere in a row after which a line has left its subject (one exchange may come back). */
const ELSEWHERE = 2;

/**
 * How many moves of a line to show: up to the last one near `points` before
 * the play goes elsewhere for good, at least `least`. The whole line when
 * nothing in particular is explained.
 */
export function onSubject(moves, points, least) {
  if (!points?.length) return moves.length;
  const near = (p) => !p.pass && points.some((q) => Math.max(Math.abs(q.x - p.x), Math.abs(q.y - p.y)) <= NEAR);
  let end = Math.min(least, moves.length);
  for (let i = end; i < moves.length && i - end <= ELSEWHERE; i++) if (near(moves[i])) end = i + 1;
  return end;
}
/** How far from its points a move still belongs to them. */
const NEAR = 3;

/**
 * Explain one loss entry (from lossesOf).
 *   a, b      whole-game analysis before and after the move
 *   refined   optional deeper analysis of the position after the move
 *   line      the game's main line (for the as-played fallback)
 * @param {any} m
 * @param {any} a
 * @param {any} b
 * @param {{ refined?: any, line?: any[], size?: number }} [opts]
 */
export function explainMistake(m, a, b, { refined = null, line = null, size } = {}) {
  const signMap = m.before.board.signMap;
  const signMapAfter = m.node.board.signMap;
  const mover = m.move.color;
  const after = refined || b;
  // The line that punishes the mistake: the engine's best reply after it.
  const punish = after?.pv || [];
  const facts = simulate(signMapAfter, -mover, punish.slice(0, 10), { ownership: after?.ownership || null });
  const source = lossSource(signMap, a?.ownership, after?.ownership, mover);
  const attribution = attributeLoss({
    signMapBefore: signMap,
    ownBefore: a?.ownership,
    ownAfter: after?.ownership,
    mover,
    move: m.move,
    best: m.best,
    loss: m.loss,
    refutation: facts,
  });
  // Better: the engine's line from the position the mover faced.
  let betterMoves = (m.pv || []).slice(0, 10);
  if (!betterMoves.length && m.best && !m.best.pass) betterMoves = [m.best];
  const betterFacts = simulate(signMap, mover, betterMoves, { ownership: a?.ownership || null });
  const theme = classifyMistake({
    signMapBefore: signMap,
    signMapAfter,
    move: m.move,
    pv: punish,
    source,
    mover,
    attribution: a?.ownership && after?.ownership ? attribution : null,
    facts: a?.ownership && after?.ownership ? facts : null,
    better: betterFacts,
  });

  // What is shown stops where the play leaves what is explained; what is read from it (above, below) does not.
  const about = attribution.regions[0]?.share >= ABOUT ? attribution.regions[0].points : null;
  const better = narrate(betterFacts.slice(0, onSubject(betterMoves, about, 1)));
  // As played: the mistake, then the engine's refutation; without one, the
  // game's own continuation.
  let playedMoves;
  let playedFrom;
  if (punish.length) {
    playedMoves = [{ x: m.move.x, y: m.move.y }, ...punish.slice(0, 9)];
    playedFrom = "engine";
  } else {
    const cont = (line || []).slice(m.index, m.index + 6).map((n) => n.move).filter(Boolean);
    playedMoves = cont.length ? cont : [m.move];
    playedFrom = "game";
  }
  if (playedFrom === "engine") playedMoves = playedMoves.slice(0, onSubject(playedMoves, about, 2));
  const played = narrate(simulate(signMap, mover, playedMoves, { ownership: a?.ownership || null }));
  const story = { better, played, playedFrom };
  const own = simulate(signMap, mover, [{ x: m.move.x, y: m.move.y }])[0];
  const found = factsOf({
    mover,
    move: m.move,
    best: m.best,
    size: size || signMap.length,
    attribution,
    theme,
    ownBefore: a?.ownership,
    ownAfter: after?.ownership,
    better: betterFacts,
    punish: facts,
    selfAtari: !!own?.selfAtari,
  });
  return { source, attribution, theme, story, facts: found, why: wordsOf(found), refined: !!refined };
}

/** A lead this large, held before and after a move by the same side, is a game already decided. */
const DECIDED = { 9: 15, 13: 22, 19: 30 };

/** Was the game already decided when this move was played, and still after it? */
export function decided(a, b, size) {
  const lead = DECIDED[size] || 30;
  const far = (p) => Number.isFinite(p?.scoreLead) && Math.abs(p.scoreLead) >= lead;
  return far(a) && far(b) && a.scoreLead > 0 === b.scoreLead > 0;
}

/** How many moves apart two mistakes can be and still be the same thing missed twice. */
const SAME_WITHIN = 30;

const samePoint = (p, q) => !!p && !!q && !p.pass && !q.pass && p.x === q.x && p.y === q.y;

/** Two mistakes over the same thing: the same better point, or the same ground lost, not long after. */
function sameMiss(a, b) {
  if (a.move.color !== b.move.color || Math.abs(a.index - b.index) > SAME_WITHIN) return false;
  if (samePoint(a.best, b.best)) return true;
  const A = a.lost();
  const B = b.lost();
  if (!A.size || !B.size) return false;
  let both = 0;
  for (const k of A) if (B.has(k)) both++;
  return both >= Math.min(A.size, B.size) * 0.6;
}

/**
 * The moves worth studying (of `color`, or of both), costliest first. The
 * same thing missed again within SAME_WITHIN moves is one mistake (the
 * costliest, with `again`: the others that missed the very same point), and a move of a game already
 * decided gives way to those that still mattered.
 */
function worthStudying(all, points, size) {
  const list = all.map((m) => {
    let lost = null;
    const a = points[m.index - 1];
    const b = points[m.index];
    return {
      ...m,
      decided: decided(a, b, size),
      again: /** @type {number[]} */ ([]),
      lost: () => (lost ||= new Set((lossSource(m.before.board.signMap, a?.ownership, b?.ownership, m.move.color)?.points || []).map((p) => p.y * size + p.x))),
    };
  });
  const alive = list.filter((m) => !m.decided);
  // A game that was decided all along keeps its one costliest move.
  const pool = alive.length ? alive : list.slice(0, 1);
  const out = [];
  for (const m of pool) {
    const same = out.find((o) => sameMiss(o, m));
    if (!same) out.push(m);
    else if (samePoint(same.best, m.best)) same.again = [...same.again, m.index].sort((x, y) => x - y);
  }
  return out;
}

/**
 * The key moves (of `color`, or of both), explained: where the loss came
 * from, which pattern it looks like, what it teaches (moment-why.js), which
 * moves would have been fine (to grade a drill later), and the story of
 * both lines.
 *
 * `refined` maps a main-line index to a deeper analysis of the position
 * after that move, with one of the position before it as `before`
 * (review-analysis.js refineKeyMoves): the loss is then measured by them, and a mistake it does not bear out is dropped.
 * `sure`: only the ones looked at twice (`first`), which is what is shown.
 * `every`: each costly move for itself, for counting (learn-game.js), not
 * the ones worth studying.
 */
export function describeMistakes(game, points, color = null, n = 3, refined = null, { every = false, sure = false } = {}) {
  const all = lossesOf(game, points);
  const line = game.mainLine();
  const costly = all
    .map((m) => {
      const r = refined?.[m.index];
      if (!r || !Number.isFinite(r.scoreLead)) return m;
      // The position before the move looked at as closely, when it was: its better move and line replace the first look's.
      const b = r.before || points[m.index - 1];
      return { ...m, loss: m.move.color * (b.scoreLead - r.scoreLead), ...(r.before?.best ? { best: b.best, pv: b.pv } : {}) };
    })
    .filter((m) => m.loss >= 2 && (!sure || refined?.[m.index]?.first) && !m.move.pass && (color == null || m.move.color === color))
    .sort((a, b) => b.loss - a.loss);
  const top = (every ? costly : worthStudying(costly, points, game.size))
    .slice(0, n)
    .sort((a, b) => a.index - b.index)
    .map(({ lost: _, ...m }) => {
      const a = refined?.[m.index]?.before || points[m.index - 1];
      const b = points[m.index];
      const ex = explainMistake(m, a, b, { refined: refined?.[m.index] || null, line, size: game.size });
      // Looked at twice: only what both looks found is said. (`first`: the closer look before this one; a game stored without it has the whole-game pass.)
      const r = refined?.[m.index];
      const look = ex.facts;
      if (r?.before) {
        ex.facts = agreed(r.first || explainMistake(m, points[m.index - 1], b, { line, size: game.size }).facts, ex.facts);
        ex.why = wordsOf(ex.facts);
      }
      // No tactic in it: its kind on the whole board, which is what there is to practise.
      ex.theme ||= wholeTheme({ size: game.size, best: m.best, played: m.move, last: m.before.move });
      const bestLead = a?.moves?.[0]?.scoreLead;
      const accept = (a?.moves || [])
        .filter((c) => !c.pass && (c.visits || 0) > 0 && Number.isFinite(c.scoreLead) && m.move.color * (bestLead - c.scoreLead) <= 1.5)
        .map((c) => ({ x: c.x, y: c.y }));
      return { ...m, ...ex, look, accept: accept.length ? accept : m.best && !m.best.pass ? [{ x: m.best.x, y: m.best.y }] : [] };
    });
  return { all, top };
}
