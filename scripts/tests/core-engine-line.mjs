/**
 * Core: a whole game asked of KataGo at once (katago-line.js, engine.js analyzeMany), against a
 * host that answers as src/bridge_katago.zig does: `katago:point` events in any order, then the
 * reply. A computer's move stops it and it goes on with what is left; what it cannot do is asked
 * for one position at a time.
 *
 * A fake native host stands in for KataGo (this file has a process of its own).
 */
import { test, Game, assert } from "./helpers.mjs";
import { spaced } from "../../src/web/js/content/spaced.js";
import * as Engine from "../../src/web/js/engine.js";
import * as Line from "../../src/web/js/katago-line.js";
import { analyzeLine, lineVisits, lookCloser } from "../../src/web/js/play/analysis.js";

const listeners = {};
const lines = [];
const cancels = [];
const singles = [];
let running = null;
const host = { step: 5, fail: false, skip: new Set() };

const point = (turn) => JSON.stringify({ id: "L1", turnNumber: turn, moveInfos: [{ move: "E5", order: 1, visits: 1, winrate: 0.4, scoreLead: -1, pv: ["E5"] }, { move: "D4", order: 0, visits: 6, winrate: 0.5, scoreLead: turn >= 7 ? -5 : 0.5, pv: ["D4", "pass"] }], ownership: Array(81).fill(0.1) });

globalThis.zero = {
  on: (name, fn) => void (listeners[name] = fn),
  invoke(cmd, p) {
    if (cmd === "studio.katagoStatus") return Promise.resolve({ available: true, async: true, stream: true, models: true, line: true, version: "fake" });
    if (cmd === "studio.katagoAnalyzeAsync") {
      singles.push(p);
      return Promise.resolve({ ok: true, id: p.id, engine: p.engine || "standard", play: "D4", info: "info move D4 visits 10 winrate 0.5 scoreLead 0 prior 0.1 order 0 pv D4" });
    }
    if (cmd === "studio.katagoAnalyzeLine") {
      lines.push(p);
      if (host.fail) return Promise.resolve({ ok: false, id: p.id, error: "EngineExited" });
      return new Promise((resolve) => {
        const todo = p.turns.slice().reverse(); // not in order
        const job = { id: p.id, stop: () => (clearInterval(timer), resolve({ ok: false, id: p.id, cancelled: true })) };
        running = job;
        const timer = setInterval(() => {
          const turn = todo.shift();
          if (turn === undefined) {
            clearInterval(timer);
            return resolve({ ok: true, id: p.id });
          }
          if (!host.skip.has(turn)) listeners["katago:point"]({ id: p.id, turn, info: point(turn) });
        }, host.step);
      });
    }
    if (cmd === "studio.katagoCancel") {
      cancels.push(p);
      if (running?.id === p.id) running.stop();
      return Promise.resolve({ ok: true });
    }
    return Promise.resolve(null);
  },
};

function reset() {
  for (const l of [lines, cancels, singles]) l.length = 0;
  Object.assign(host, { step: 5, fail: false, skip: new Set() });
  Engine.setModels({ strong: true, human: false });
}
function played(n = 8, opts = {}) {
  const game = new Game({ size: 9, ...opts });
  for (let i = 0; i < n; i++) game.play(1 + (i % 7), 1 + Math.floor(i / 7) * 3);
  return game;
}

await test("whole game: every fourth position first, then the others, with few visits; the points land where they belong whatever their order", async () => {
  reset();
  const game = played();
  const order = [];
  const progress = [];
  const points = await analyzeLine(game, { visits: 80, onPoint: (i) => order.push(i), onProgress: (k) => progress.push(k) });
  assert.deepEqual(lines.map((l) => l.turns), [[0, 4, 8], [1, 2, 3, 5, 6, 7]]);
  assert.equal(lines[0].visits, lineVisits(9));
  assert.equal(lines[0].moves.split(" ").length, 16);
  assert.deepEqual(order, [8, 4, 0, 7, 6, 5, 3, 2, 1]);
  assert.deepEqual(progress, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(points.map((p) => p.scoreLead), [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, -5, -5]);
  assert.deepEqual({ ...points[0].best }, { x: 3, y: 5 }, "the candidate KataGo ranks first");
  assert.equal(points[0].ownership.length, 81);
  assert.equal(points[0].source, "katago");
  assert.equal(singles.length, 0);
});

await test("whole game: the computer's move stops it, keeps its process, and it goes on with what is left", async () => {
  reset();
  host.step = 20;
  const game = played();
  let seen = 0;
  let move = null;
  const points = await analyzeLine(game, {
    onPoint: () => {
      if (++seen === 5) move = Engine.decide(new Game({ size: 9 }), Engine.currentLadder()[0].label, {});
    },
  });
  assert.ok((await move).move);
  assert.equal(lines.length, 3);
  assert.deepEqual(lines[2].turns, [1, 2, 3, 5], "what it had is not asked again");
  assert.deepEqual(cancels, [{ id: lines[1].id, release: false }]);
  assert.ok(points.every(Boolean));
  assert.equal(seen, 9);
});

await test("whole game: given up for good, its process goes too and nothing is asked in its place", async () => {
  reset();
  host.step = 20;
  const ctl = new AbortController();
  const points = await analyzeLine(played(), { signal: ctl.signal, onPoint: () => ctl.abort() });
  assert.equal(points, null);
  assert.deepEqual(cancels, [{ id: lines[0].id, release: true }]);
  assert.equal(singles.length, 0);
});

await test("whole game: what it could not do is asked for one position at a time", async () => {
  reset();
  host.skip.add(4);
  let points = await analyzeLine(played(), {});
  assert.equal(singles.length, 1);
  assert.ok(points.every((p) => p.source === "katago"));
  reset();
  host.fail = true;
  points = await analyzeLine(played(), {});
  assert.equal(singles.length, 9);
  assert.ok(points.every((p) => p.source === "katago"));
  // Without the stronger network it is not used.
  reset();
  Engine.setModels({ strong: false });
  await analyzeLine(played(), {});
  assert.equal(lines.length, 0);
});

await test("whole game: only positions where the other side played last; a handicap's stones come first", () => {
  const game = played(4);
  game.current.turn = -game.current.turn;
  assert.deepEqual(Line.linePayload(game, game.mainLine(), 8).payload.turns, [0, 1, 2, 3]);
  const h = new Game({ size: 9, komi: 0.5, handicap: 2 });
  h.play(4, 4);
  const { payload } = Line.linePayload(h, h.mainLine(), 8);
  assert.equal(payload.setup.split(" ").length, 4);
  assert.deepEqual(payload.turns, [0, 1]);
});

await test("whole game: an answer that says nothing is not an answer", () => {
  assert.equal(Line.readPoint("{broken", 9), null);
  assert.equal(Line.readPoint('{"moveInfos":[]}', 9), null);
  assert.equal(Line.readPoint('{"moveInfos":[{"move":"D4","winrate":null,"scoreLead":1}]}', 9), null);
  assert.equal(Line.readPoint(point(0), 19).ownership, null, "another board's ownership");
});

await test("closer looks: the key mistakes known at the start are looked at together, before and after each", async () => {
  reset();
  const game = played(20);
  const points = await analyzeLine(game, {});
  lines.length = 0;
  const looks = await lookCloser(game, points, {});
  assert.ok(looks.done);
  const found = Object.keys(looks.refined).map(Number);
  assert.ok(found.length >= 1);
  assert.ok(lines.length >= 1);
  assert.deepEqual(lines[0].turns.filter((k) => found.includes(k) || found.includes(k + 1)), lines[0].turns);
  assert.equal(lines[0].visits, Engine.scaledVisits(200, "strong"));
  for (const k of found) assert.ok(looks.refined[k].before);
  assert.equal(singles.length, 0);
});

await test("getting ready: the network of the opponent shown is loaded once, with one short search, and the shipped one is left alone", async () => {
  reset();
  const top = Engine.currentLadder().at(-1);
  assert.equal(Engine.resolveOpponent({ rank: top.rank }).kind, "strong");
  await Promise.all([Engine.warm({ rank: top.rank }), Engine.warm({ rank: top.rank })]);
  assert.deepEqual(singles.map((p) => [p.engine, p.visits]), [["strong", 1]]);
  await Engine.warm({ rank: Engine.currentLadder()[0].rank });
  assert.equal(singles.length, 1);
});

await test("a move weighed: both positions by one network, and an earlier search only when that network made it", async () => {
  reset();
  const game = played(3);
  const node = game.current;
  const known = { engine: "strong", scoreLead: 1, moves: [] };
  const a = await Engine.weigh(game, node.parent, node, { known });
  assert.equal(a.before, known, "what was pondered is used");
  assert.deepEqual(singles.map((p) => [p.engine, p.visits]), [["strong", Engine.LOOKS.quick.strong]]);
  singles.length = 0;
  const b = await Engine.weigh(game, node.parent, node, { known: { ...known, engine: "standard" } });
  assert.equal(singles.length, 2, "another network's search is not compared with this one's");
  assert.equal(b.before.engine, b.after.engine);
  singles.length = 0;
  await Engine.weigh(game, node.parent, node, { look: Engine.LOOKS.close });
  assert.deepEqual(singles.map((p) => p.visits), [Engine.LOOKS.close.strong, Engine.LOOKS.close.strong]);
  reset();
  Engine.setModels({ strong: false });
  await Engine.weigh(game, node.parent, node);
  assert.deepEqual(singles.map((p) => [p.engine || "standard", p.visits]), [["standard", 64], ["standard", 64]]);
});

await test("Chinese lessons are set with a space beside figures and Latin words, but not between a colour and its stone's number", () => {
  for (const [from, to] of [["第44手", "第 44 手"], ["用KataGo看", "用 KataGo 看"], ["黑1、白12都好", "黑1、白12 都好"], ["胜3目半，9×9", "胜 3 目半，9×9"], ["第 44 手", "第 44 手"]]) assert.equal(spaced(from), to);
});
