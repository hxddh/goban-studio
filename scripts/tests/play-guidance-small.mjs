/**
 * What a teaching game says on 9×9 and 13×13, and with the shipped network
 * alone, against KataGo looking longer. (The full board: play-guidance.mjs.)
 *
 * fixtures/guidance-small.json.gz holds 15 games on 9×9 and 4 on 13×13 of
 * players of 20 to 16 kyu (moves drawn from the human-style model), one side
 * of each the player. At each of the player's moves, `strong` and `standard`:
 * the looks the app takes with either network (engine.js LOOKS): before, a
 * quick and a surer one after, and the closer pair; `deep`: before and after
 * with 250 visits of the strong one. `hint`: the hint's search and the one with
 * the point left alone, the same way. The rules were set on the first ten
 * games; the other nine they had not seen (docs/review-v28-zh.md).
 * GAMES=10,19 REPORT=1 prints a part.
 *
 * A position is as in play-guidance.mjs.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { Game, assert, root, test } from "./helpers.mjs";
import { SMALL_BAR, teachingPause, worthStopping } from "../../src/web/js/play/verdict.js";
import { MARGIN } from "../../src/web/js/app/teach-judge.js";
import { hintNeedsIdle, hintReason, idleFacts, warningReason } from "../../src/web/js/app/teach-why.js";
import { areaOf } from "../../src/web/js/engine.js";

const GAMES = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(root, "scripts/tests/fixtures/guidance-small.json.gz"))).toString("utf8")).slice(...(process.env.GAMES || "0,99").split(",").map(Number));
const COLS = "ABCDEFGHJKLMNOPQRST";
const RANK = 20;
/** How far below the bar a second look is taken (teach-judge.js DOUBTFUL). */
const DOUBTFUL = 5;
const OPPOSITE = { top: "bottom", bottom: "top", left: "right", right: "left" };
const name = (r) => r?.key.split(".").pop();
const place = (r) => r?.params?.map((p) => p?.key || "").find((k) => k.startsWith("area."))?.slice(5);
const sameArea = (a, b) => !place(a) || !place(b) || place(a).split("-").some((w) => place(b).split("-").includes(w));
/** Stones lost, or caught, and a race between them are the same fight. */
const FIGHT = { weak: ["noEyes", "race", "captured"], group: ["race"], catch: ["race"] };
const same = (a, b) => (name(a) === name(b) || !!FIGHT[name(a)]?.includes(name(b))) && sameArea(a, b);

function measure(net) {
  const m = { games: {}, stopped: [], quiet: [], told: [], hints: [] };
  for (const { name: id, size, color, moves, at } of GAMES) {
    const xy = (v) => (v === "pass" ? { pass: true } : { x: COLS.indexOf(v[0]), y: size - Number(v.slice(1)) });
    const point = ([scoreLead, best, pv, own], engine = net) => {
      const line = pv ? pv.split(" ").map(xy) : [];
      return { engine, scoreLead, pv: line, moves: [{ ...line[0], scoreLead: best, pv: line }], ownership: own ? Array.from(own, (c) => (c.charCodeAt(0) - 256) / 100 - 1) : null };
    };
    const played = moves.split(" ");
    const game = new Game({ size, komi: 6.5 });
    const boards = [game.board.signMap];
    for (const v of played) {
      game.play(xy(v).x, xy(v).y);
      boards.push(game.board.signMap);
    }
    const loss = (b, a) => color * (b[1] - a[0]);
    const pauses = (b, a, more = 0) => teachingPause(loss(b, a) + more, RANK, color * b[1]);
    const stops = [];
    for (const [k, o] of Object.entries(at)) {
      const n = Number(k);
      const [before, quick, surer, b2, a2] = o[net];
      const first = !pauses(before, quick) && loss(before, quick) >= DOUBTFUL ? surer : quick;
      const real = o.deep ? loss(...o.deep) : loss(o.strong[0], o.strong[2]);
      const big = !!b2 && pauses(before, first, MARGIN) && loss(before, first) + MARGIN >= SMALL_BAR && pauses(b2, a2) && loss(b2, a2) >= SMALL_BAR;
      (big ? m.stopped : m.quiet).push({ at: `${id} #${k}`, loss: real });
      if (big && worthStopping(loss(b2, a2), { size, at: n, stops })) stops.push({ at: n, loss: loss(b2, a2) });
      // (The reasons are checked at every move that costs what stops the full board: there are more of them.)
      if (b2 && o.deep?.[1][3] && pauses(before, first, MARGIN) && pauses(b2, a2)) {
        const seen = { signMapBefore: boards[n], move: xy(played[n]), mover: color };
        const one = { before: point(before), after: point(first) };
        const two = { before: point(b2), after: point(a2) };
        const deep = { before: point(o.deep[0], "strong"), after: point(o.deep[1], "strong") };
        const reason = warningReason({ ...seen, first: one, second: two });
        const longer = warningReason({ ...seen, first: deep, second: deep });
        if (reason) m.told.push({ at: `${id} #${k}`, reason, holds: name(reason) === "place" ? !!warningReason({ ...seen, first: two, second: deep }) : same(reason, longer) });
      }
      if (o.hint) {
        const [now, idle] = o.hint[net];
        const move = point(now).pv[0];
        if (!move || move.pass) continue;
        const ask = (a, left, engine) => {
          const p = point(a);
          const h = { ...move, engine, pv: p.pv[0]?.x === move.x && p.pv[0].y === move.y ? p.pv : point(now).pv, ownership: p.ownership, lead: a[1] };
          return { ...h, idle: left && hintNeedsIdle(boards[n], color, { ...h, pv: point(now).pv }) ? point(left) : null };
        };
        const [longNow, longIdle] = o.hint.deep;
        const deep = ask(longNow, longIdle, "strong");
        const reason = hintReason(boards[n], color, ask(now, idle, net));
        const stake = name(reason) === "open" ? idleFacts(boards[n], color, { ...deep, idle: point(longIdle) }) : null;
        const here = areaOf(move.x, move.y, size);
        m.hints.push({ at: `${id} #${k}`, reason, across: !!place(reason) && here.split("-").some((w) => place(reason).split("-").includes(OPPOSITE[w])), holds: name(reason) === "open" ? !!stake?.kind && stake.share * stake.around >= 0.35 : same(reason, hintReason(boards[n], color, deep)) });
      }
    }
    (m.games[size] ||= []).push(stops);
  }
  return m;
}

const nets = { strong: measure("strong"), standard: measure("standard") };
const list = (l) => l.map((s) => `${s.at} ${name(s.reason) ?? s.loss.toFixed(1)}`).join(", ");
const why = (m) => m.hints.filter((h) => h.reason);
const count = (l, f) => l.filter(f).length;
if (process.env.REPORT) {
  for (const [net, m] of Object.entries(nets)) {
    console.log(`${net}: big enough to stop ${m.stopped.length}, of them < 4 points ${count(m.stopped, (s) => s.loss < 4)}; of ${SMALL_BAR + 3} or more let pass ${count(m.quiet, (q) => q.loss >= SMALL_BAR + 3)} of ${count([...m.stopped, ...m.quiet], (q) => q.loss >= SMALL_BAR + 3)}, of ${SMALL_BAR} or more ${count(m.quiet, (q) => q.loss >= SMALL_BAR)} of ${count([...m.stopped, ...m.quiet], (q) => q.loss >= SMALL_BAR)}`);
    console.log(`  stops a game: ${Object.entries(m.games).map(([s, g]) => `${s}: ${g.map((x) => x.length).join(" ")}`).join("; ")}`);
    console.log(`  warnings with a reason ${m.told.length}, hold ${count(m.told, (t) => t.holds)}: ${list(m.told.filter((t) => !t.holds))}`);
    console.log(`  hints ${m.hints.length}, with a reason ${why(m).length}, hold ${count(why(m), (h) => h.holds)}, across the board ${count(m.hints, (h) => h.across)}: ${list(why(m).filter((h) => !h.holds))}`);
  }
}

await test("teaching on a small board: it stops for big blunders, not for good moves, and a few times a game", () => {
  const m = nets.strong;
  const wrong = m.stopped.filter((s) => s.loss < 4);
  assert.ok(wrong.length / m.stopped.length <= 0.05, `stopped for nothing: ${list(wrong)}`);
  const nine = m.games[9];
  assert.ok(nine.reduce((s, g) => s + g.length, 0) / nine.length <= 3, `9×9: ${nine.map((g) => g.length)}`);
});

await test("teaching on a small board: nine in ten of the reasons hold in a longer look, with either network", () => {
  for (const [net, m] of Object.entries(nets)) assert.ok(count(m.told, (t) => t.holds) / m.told.length >= 0.9, `${net}: ${list(m.told.filter((t) => !t.holds))}`);
});

await test("teaching on a small board: a hint never names the other side of the board; most have a reason, and nine in ten hold", () => {
  for (const [net, m] of Object.entries(nets)) {
    assert.deepEqual(m.hints.filter((h) => h.across).map((h) => h.at), [], net);
    assert.ok(count(why(m), (h) => h.holds) / why(m).length >= 0.9, `${net}: ${list(why(m).filter((h) => !h.holds))}`);
  }
  // (The shipped network alone gives a reason only when the board shows it.)
  assert.ok(why(nets.strong).length / nets.strong.hints.length >= 0.6);
});
