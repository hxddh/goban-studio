/**
 * What a teaching game says while it is played, against KataGo looking longer.
 *
 * fixtures/guidance.json.gz holds 19 games of players of 20 to 9 kyu
 * (moves drawn from the human-style model), one side of each the player.
 * `warn`: moves a look of 12 visits stopped for, at most a dozen a game,
 * with the looks the app takes (engine.js LOOKS), made as the app makes
 * them, and one of 300 visits. `rest`: other moves, the costliest first,
 * with the leads the app's looks found and what 120 visits say they cost.
 * `hint`: positions with the hint's search and the one with the point left
 * alone, and both again with 300 visits; games 14-18 have only these. The
 * rules were set on games 0-13, and which results are from games they had
 * not seen is in docs/review-v27-zh.md. (GAMES=8,14 REPORT=1 prints a part.)
 *
 * A position: [lead, the best move's lead, line, ownership]; ownership is a
 * string, a character a point: U+0100 + (v + 1) * 100.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { Game, assert, root, test } from "./helpers.mjs";
import { moveLoss, teachingPause } from "../../src/web/js/play/verdict.js";
import { MARGIN } from "../../src/web/js/app/teach-judge.js";
import { hintNeedsIdle, hintReason, idleFacts, warningReason } from "../../src/web/js/app/teach-why.js";

const GAMES = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(root, "scripts/tests/fixtures/guidance.json.gz"))).toString("utf8")).slice(...(process.env.GAMES || "0,99").split(",").map(Number));
const COLS = "ABCDEFGHJKLMNOPQRST";
const xy = (v) => (v === "pass" ? { pass: true } : { x: COLS.indexOf(v[0]), y: 19 - Number(v.slice(1)) });
const point = ([scoreLead, best, pv, own]) => {
  const line = pv ? pv.split(" ").map(xy) : [];
  return { scoreLead, pv: line, moves: [{ ...line[0], scoreLead: best, pv: line }], ownership: own ? Array.from(own, (c) => (c.charCodeAt(0) - 256) / 100 - 1) : null };
};
const look = ([before, after]) => ({ before: point(before), after: point(after) });
/** The kinds of a reason that say the same, the milder one first. */
const MILDER = { weak: ["weak", "noEyes", "race", "captured"] };
const RANK = 20;

const warned = [];
const quiet = [];
/** Stopped for as well, without a longer look to check the reason by. */
const unexplained = [];
const hints = [];
for (const { rank, color, moves, warn, rest, hint } of GAMES) {
  const game = new Game({ size: 19, komi: 6.5 });
  const boards = [game.board.signMap];
  for (const v of moves.split(" ")) {
    game.play(xy(v).x, xy(v).y);
    boards.push(game.board.signMap);
  }
  const pauses = (l, more = 0) => teachingPause(moveLoss(l.before, l.after, color) + more, RANK, color * l.before.moves[0].scoreLead);
  for (const [k, w] of Object.entries(warn)) {
    const at = `${rank} #${k}`;
    const [first, second, deep] = [w.quick, w.close, w.deep].map(look);
    const loss = moveLoss(deep.before, deep.after, color);
    if (!pauses(first, MARGIN) || !pauses(second)) {
      quiet.push({ at, loss });
      continue;
    }
    const seen = { signMapBefore: boards[k], move: xy(moves.split(" ")[k]), mover: color };
    warned.push({ at, loss, said: moveLoss(second.before, second.after, color), reason: warningReason({ ...seen, first, second }), longer: warningReason({ ...seen, first: deep, second: deep }), both: warningReason({ ...seen, first: second, second: deep }) });
  }
  for (const [k, { quick, close, loss }] of Object.entries(rest)) {
    const stops = ([[, best], [after]], more = 0) => teachingPause(color * (best - after) + more, RANK, color * best);
    (stops(quick, MARGIN) && close && stops(close) ? unexplained : quiet).push({ at: `${rank} #${k}`, loss });
  }
  for (const [k, h] of Object.entries(hint)) {
    const now = point(h.now);
    const deep = point(h.nowDeep);
    const move = now.pv[0];
    const ask = (a, idle) => ({ ...move, pv: a.pv[0].x === move.x && a.pv[0].y === move.y ? a.pv : now.pv, ownership: a.ownership, lead: a.moves[0].scoreLead, idle: hintNeedsIdle(boards[k], color, { ...move, pv: now.pv }) ? point(idle) : null });
    hints.push({ at: `${rank} #${k}`, reason: hintReason(boards[k], color, ask(now, h.idle)), longer: hintReason(boards[k], color, ask(deep, h.idleDeep)), stake: { params: [{ key: "area." + idleFacts(boards[k], color, { ...ask(deep, h.idleDeep), idle: point(h.idleDeep) })?.area }] } });
  }
}
const name = (r) => r?.key.split(".").pop();
/** Bottom left and left are neighbours; top and left are not. */
const areaOf = (r) => r?.params?.map((p) => p?.key || "").find((k) => k.startsWith("area."))?.slice(5);
const sameArea = (a, b) => !areaOf(a) || !areaOf(b) || areaOf(a).split("-").some((w) => areaOf(b).split("-").includes(w));
/**
 * `strict`: the longer look must give the same kind of reason. Without it, a
 * hint that says only where ("there is still a lot to play for on the left")
 * holds when what is at stake is there, whatever more a longer look can say.
 */
const holds = ({ reason, longer, both, stake }, strict = false) => {
  const [a, b] = [name(reason), name(longer)];
  if (a === "open" && !strict) return areaOf(stake) !== "null" && areaOf(stake) !== "undefined" && sameArea(reason, stake);
  if (a === "place") return !!both; // the same part of the board
  return (a === b || !!MILDER[a]?.includes(b)) && sameArea(reason, longer);
};
const list = (l) => l.map((s) => `${s.at} ${name(s.reason) ?? ""}`).join(", ");
const told = warned.filter((w) => w.reason);
const why = hints.filter((h) => h.reason);
if (process.env.REPORT) {
  console.log(`warned ${warned.length + unexplained.length}, of them < 4 points: ${[...warned, ...unexplained].filter((w) => w.loss < 4).length}; blunders let pass: ${quiet.filter((q) => q.loss >= 8).length} of ${[...warned, ...unexplained, ...quiet].filter((q) => q.loss >= 8).length}`);
  console.log(`warnings with a reason ${told.length}, hold ${told.filter((x) => holds(x)).length}: ${list(told.filter((w) => !holds(w)))}`);
  console.log(`strictly ${why.filter((h) => holds(h, true)).length}`);
  console.log(`hints ${hints.length}, with a reason ${why.length}, hold ${why.filter((x) => holds(x)).length}: ${list(why.filter((h) => !holds(h)))}`);
}

await test("what a teaching game says: it stops for blunders, not for good moves", () => {
  const stopped = [...warned, ...unexplained];
  const wrong = stopped.filter((w) => w.loss < 4);
  assert.ok(wrong.length / stopped.length <= 0.05, `stopped for nothing: ${list(wrong)}`);
  const missed = quiet.filter((q) => q.loss >= 8);
  const all = [...stopped, ...quiet].filter((q) => q.loss >= 8);
  assert.ok(missed.length / all.length <= 0.1, `${missed.length} of ${all.length} let pass: ${list(missed)}`);
});

await test("what a teaching game says: nine in ten of the reasons it gives hold in a longer look", () => {
  assert.ok(told.filter((x) => holds(x)).length / told.length >= 0.9, `not: ${list(told.filter((w) => !holds(w)))}`);
});

await test("what a hint says: most have a reason, and nine in ten of those hold in a longer look", () => {
  assert.ok(why.length / hints.length >= 0.6, `${why.length} of ${hints.length}`);
  assert.ok(why.filter((x) => holds(x)).length / why.length >= 0.9, `not: ${list(why.filter((h) => !holds(h)))}`);
});
