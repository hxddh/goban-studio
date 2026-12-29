/**
 * Play: reading a game — atari, what a mistake cost and where, its kind, and the stories told about it.
 */
import { test, MESSAGES, assert, ataris, attributeLoss, classifyMistake, complexity, describe, describeMistakes, empty, keyOf, lossSource, mv, narrate, parse, setLang, settled, simulate, storyText, syntheticReview, t } from "./helpers.mjs";
import { reportGame } from "./helpers.mjs";
import { onSubject } from "../../src/web/js/app/explain.js";
import { agreed, factsOf, whyOf, wordsOf } from "../../src/web/js/app/moment-why.js";
import { REVIEW } from "../../src/web/js/messages/review.js";

await test("atari detection finds chains with one liberty", () => {
  const b = empty(9);
  b[0][0] = -1;
  b[0][1] = 1;
  const list = ataris(b);
  assert.equal(list.length, 1);
  assert.equal(list[0].color, -1);
});

await test("loss source finds the group that died and classifies the mistake", () => {
  const n = 9;
  const b = empty(n);
  // A black group in the corner that dies after the mistake.
  b[0][0] = 1;
  b[0][1] = 1;
  b[1][0] = 1;
  b[1][1] = -1;
  const before = new Float32Array(n * n).fill(0);
  const after = new Float32Array(n * n).fill(0);
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [2, 0], [0, 2]]) {
    before[y * n + x] = 0.8;
    after[y * n + x] = -0.9;
  }
  const src = lossSource(b, before, after, 1);
  assert.ok(src);
  assert.equal(src.kind, "group");
  assert.equal(src.stones.length, 3);
  assert.ok(src.size >= 7);
  const theme = classifyMistake({ signMapBefore: b, move: { x: 2, y: 2, color: 1 }, pv: [], source: src, mover: 1 });
  assert.ok(["eye-space", "race-outside", "vital-point"].includes(theme));
  assert.equal(lossSource(b, null, after, 1), null);
});

await test("settled ownership and complexity read the search", () => {
  assert.equal(settled(new Float32Array(81).fill(0.95)), true);
  assert.equal(settled(new Float32Array(81).fill(0.2)), false);
  const easy = complexity({ moves: [{ visits: 95, scoreLead: 3 }, { visits: 5, scoreLead: -2 }] });
  const hard = complexity({ moves: [{ visits: 40, scoreLead: 1 }, { visits: 35, scoreLead: 0.8 }, { visits: 25, scoreLead: 0.5 }] });
  assert.ok(hard > easy);
});

await test("story: single moves are described from the board", () => {
  // Capture and atari.
  assert.equal(keyOf(parse([".X", "XOX"]), 1, 1, 2), "story.capture1");
  assert.equal(keyOf(parse([".X", "XO"]), 1, 2, 1), "story.atari1");
  // Double atari: two white stones left with one liberty each.
  const da = parse(["....", "...X", "...OX", ".XO", "..X"]);
  assert.equal(keyOf(da, 1, 2, 2), "story.doubleAtari");
  // Connect two black stones; cut two white ones.
  assert.equal(keyOf(parse(["", ".X.X"]), 1, 2, 1), "story.connect");
  assert.equal(keyOf(parse(["..X", ".O", "..O"]), 1, 2, 1), "story.cut");
  // Hane round a white stone; plain extension.
  assert.equal(keyOf(parse(["", "", "..XO"]), 1, 3, 3), "story.hane");
  assert.equal(keyOf(parse(["", "", "..XO"]), 1, 2, 3), "story.extend");
  // Attach to a lone white stone.
  assert.equal(keyOf(parse(["", "", "....O"]), 1, 4, 3), "story.attach");
  // Escape: a black stone in atari runs out.
  assert.equal(keyOf(parse([".O", "OXO"]), 1, 1, 2), "story.escape");
  // Second eye on the edge: (1,0) is one eye, (4,0) makes (3,0) the second.
  const eye = parse(["X.X..O", "XXXXXO", "OOOOOO"]);
  assert.equal(keyOf(eye, 1, 4, 0), "story.secondEye");
  // A white stone on the diagonal makes the edge eye at (1,0) false.
  const fe = parse(["X.XX", "XX"]);
  assert.equal(keyOf(fe, -1, 2, 1), "story.removeEye");
});

await test("story: opening moves on 19×19 read the whole-board situation", () => {
  const b = empty(19);
  assert.equal(keyOf(b, 1, 3, 3), "story.corner");
  b[3][3] = -1;
  assert.equal(keyOf(b, 1, 5, 2), "story.approach");
  b[15][15] = 1;
  b[3][15] = 1;
  assert.equal(keyOf(b, 1, 9, 3), "story.bigPoint");
  const step = describe(simulate(b, 1, [{ x: 9, y: 3 }])[0]);
  assert.deepEqual(step.params[1], { key: "area.top" });
  // Invading between two white stones, with and without ownership.
  b[3][7] = -1;
  b[3][11] = -1;
  assert.equal(keyOf(b, 1, 9, 3), "story.invade");
  const own = new Float32Array(361).fill(0);
  own[3 * 19 + 9] = -0.8; // White's area (Black's point of view)
  assert.equal(keyOf(b, 1, 9, 3, { ownership: own }), "story.invade");
  own[3 * 19 + 9] = 0.6;
  assert.notEqual(keyOf(b, 1, 9, 3, { ownership: own }), "story.invade");
});

await test("story: a ladder is told as a ladder, and the line stops at a capture", () => {
  const b = parse(["", "", "", "....X", "...XO", ".....X"]);
  const pv = mv([[4, 5], [5, 4], [6, 4], [5, 3], [5, 2], [6, 3], [7, 3], [6, 2], [6, 1], [7, 2], [8, 2], [7, 1], [7, 0], [8, 1], [8, 0]]);
  const facts = simulate(b, 1, pv);
  assert.equal(facts.length, pv.length);
  assert.equal(facts[0].ladder, "start");
  assert.equal(facts[1].ladder, "run");
  assert.equal(facts[2].ladder, "chase");
  assert.equal(facts[14].captured.length, 8);
  const steps = narrate(facts);
  assert.equal(steps.length, 6);
  assert.deepEqual(
    steps.slice(0, 3).map((s) => s.key),
    ["story.ladderStarts", "story.ladderRun", "story.ladder"],
  );
  assert.equal(steps[0].color, 1);
  assert.equal(steps[1].color, -1);
  assert.deepEqual(steps[0].targets, [{ x: 4, y: 4 }]);
  // Not a ladder: one atari, then the stone runs to freedom.
  const free = simulate(parse(["", "", "", "....X", "...XO"]), 1, mv([[5, 4], [4, 5]]));
  assert.equal(free[0].ladder, undefined);
  // A short decisive line stops after the capture once three steps are told.
  const cap = narrate(simulate(parse([".X", "XOX", "...", "", "", "", "......X"]), 1, mv([[6, 5], [7, 7], [1, 2], [2, 7], [3, 7]])));
  assert.equal(cap[2].key, "story.capture1");
  assert.equal(cap.length, 3);
});

await test("story: ko, retaking the ko and snapback come from the rules", () => {
  const ko = parse([".XO", "XO.O", ".XO"]);
  const f = simulate(ko, 1, mv([[2, 1], [6, 6], [6, 7], [1, 1]]));
  assert.equal(f[0].ko, true);
  assert.equal(describe(f[0]).key, "story.takeKo");
  assert.equal(describe(f[3]).key, "story.retakeKo");
  assert.deepEqual(f[0].captured, [{ x: 1, y: 1 }]);
  const sb = parse(["..XO.OX", "..XO.OX", "...XXX"]);
  const s = simulate(sb, 1, mv([[4, 0], [4, 1], [4, 0]]));
  assert.equal(describe(s[0]).key, "story.throwIn");
  assert.equal(describe(s[1]).key, "story.capture1");
  assert.equal(describe(s[2]).key, "story.snapback");
  assert.deepEqual(describe(s[2]).params[1], 5);
  // An illegal move ends the line instead of throwing.
  assert.equal(simulate(ko, 1, mv([[1, 0]])).length, 0);
});

await test("loss attribution: a group that died, a lost race, territory, tempo, ko", () => {
  const n = 9;
  const own = () => new Float32Array(n * n);
  // A black corner group dies.
  const b = parse(["XX", "XO"]);
  let before = own();
  let after = own();
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [2, 0], [0, 2]]) {
    before[y * n + x] = 0.8;
    after[y * n + x] = -0.9;
  }
  let a = attributeLoss({ signMapBefore: b, ownBefore: before, ownAfter: after, mover: 1, move: { x: 2, y: 2 }, best: { x: 1, y: 2 }, loss: 8.3 });
  assert.equal(a.kind, "group-died");
  assert.equal(a.points, 8.3);
  assert.equal(a.regions[0].lost.length, 3);
  assert.equal(a.regions[0].area, "top-left");
  assert.equal(a.regions[0].pts, 8.5);

  // A capturing race: black and white chains side by side, white lives.
  const race = parse(["XXO", "OOO", "..."]);
  before = own();
  after = own();
  for (let x = 0; x < 4; x++)
    for (let y = 0; y < 3; y++) {
      before[y * n + x] = 0.7;
      after[y * n + x] = -0.8;
    }
  a = attributeLoss({ signMapBefore: race, ownBefore: before, ownAfter: after, mover: 1, move: { x: 6, y: 6 }, best: { x: 3, y: 0 }, loss: 10 });
  assert.equal(a.kind, "semeai");
  assert.equal(classifyMistake({ signMapBefore: race, mover: 1, attribution: a, facts: [] }), "race-outside");

  // Territory: an empty area next to the move flips.
  const terr = empty(9);
  before = own();
  after = own();
  for (let x = 5; x < 9; x++)
    for (let y = 5; y < 9; y++) {
      before[y * n + x] = 0.6;
      after[y * n + x] = -0.4;
    }
  a = attributeLoss({ signMapBefore: terr, ownBefore: before, ownAfter: after, mover: 1, move: { x: 5, y: 4 }, best: { x: 6, y: 5 }, loss: 6 });
  assert.equal(a.kind, "territory");
  assert.equal(a.regions[0].area, "bottom-right");

  // Tempo: the move was inside Black's settled corner; the loss is where the best move was.
  for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) before[y * n + x] = 0.95;
  for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) after[y * n + x] = 0.95;
  a = attributeLoss({ signMapBefore: terr, ownBefore: before, ownAfter: after, mover: 1, move: { x: 1, y: 1 }, best: { x: 6, y: 6 }, loss: 6 });
  assert.equal(a.kind, "tempo");
  assert.equal(a.slow, true);
  a = attributeLoss({ signMapBefore: terr, ownBefore: before, ownAfter: after, mover: 1, move: { x: 4, y: 0 }, best: { x: 6, y: 6 }, loss: 6 });
  assert.equal(a.kind, "tempo");
  assert.equal(a.slow, false);

  // Ko: the punishing line takes a ko in the area that flipped.
  a = attributeLoss({ signMapBefore: terr, ownBefore: before, ownAfter: after, mover: 1, move: { x: 5, y: 4 }, best: { x: 6, y: 5 }, loss: 6, refutation: [{ ko: true, move: { x: 6, y: 6 } }] });
  assert.equal(a.kind, "ko");
  assert.equal(classifyMistake({ signMapBefore: terr, mover: 1, attribution: a, facts: [] }), "ko");

  // White's point of view: the same area flipping the other way is White's loss.
  a = attributeLoss({ signMapBefore: terr, ownBefore: after, ownAfter: before, mover: -1, move: { x: 5, y: 4 }, best: { x: 6, y: 5 }, loss: 6 });
  assert.equal(a.kind, "territory");

  // No ownership (offline estimate): only the score is known.
  a = attributeLoss({ signMapBefore: terr, ownBefore: null, ownAfter: null, mover: 1, loss: 3 });
  assert.deepEqual(a, { kind: "loss", points: 3, regions: [], slow: false });
});

await test("classifying a mistake reads the punishing line: ladder, vital point, cut", () => {
  const n = 9;
  // Black's stone at (4,4) dies in a ladder after Black played elsewhere.
  const b = parse(["", "", "", "....O", "...OX", ".....O"]);
  const before = new Float32Array(n * n);
  const after = new Float32Array(n * n);
  for (let x = 3; x < 9; x++)
    for (let y = 0; y < 6; y++) {
      before[y * n + x] = 0.5;
      after[y * n + x] = -0.6;
    }
  // The white stones were alive all along.
  for (const [x, y] of [[4, 3], [3, 4], [5, 5]]) before[y * n + x] = after[y * n + x] = -0.9;
  const pv = mv([[4, 5], [5, 4], [6, 4], [5, 3], [5, 2], [6, 3], [7, 3]]);
  const facts = simulate(b, -1, pv);
  const att = attributeLoss({ signMapBefore: b, ownBefore: before, ownAfter: after, mover: 1, move: { x: 0, y: 8 }, best: { x: 4, y: 5 }, loss: 7, refutation: facts });
  assert.equal(att.kind, "group-died");
  assert.equal(classifyMistake({ signMapBefore: b, mover: 1, attribution: att, facts }), "ladder");
  // A placement inside Black's eye space kills: vital point.
  const g = parse(["X...X", "XXXXX", "OOOOO"]);
  const own0 = new Float32Array(n * n);
  const own1 = new Float32Array(n * n);
  for (let x = 0; x < 5; x++)
    for (let y = 0; y < 2; y++) {
      own0[y * n + x] = 0.9;
      own1[y * n + x] = -0.9;
    }
  const f2 = simulate(g, -1, mv([[2, 0]]));
  const a2 = attributeLoss({ signMapBefore: g, ownBefore: own0, ownAfter: own1, mover: 1, move: { x: 8, y: 8 }, best: { x: 2, y: 0 }, loss: 12, refutation: f2 });
  assert.equal(classifyMistake({ signMapBefore: g, signMapAfter: g, mover: 1, attribution: a2, facts: f2 }), "vital-point");
  // Territory lost to a cut.
  const c = parse(["", "", "..X", "...X", "", "", "", "", ""]);
  const o0 = new Float32Array(n * n);
  const o1 = new Float32Array(n * n);
  for (let x = 2; x < 6; x++)
    for (let y = 2; y < 6; y++) {
      o0[y * n + x] = 0.6;
      o1[y * n + x] = -0.5;
    }
  // The two black stones themselves survive; the area between them is lost.
  for (const [x, y] of [[2, 2], [3, 3]]) o0[y * n + x] = o1[y * n + x] = 0.9;
  const f3 = simulate(c, -1, mv([[3, 2]]));
  assert.equal(f3[0].cuts, 2);
  const a3 = attributeLoss({ signMapBefore: c, ownBefore: o0, ownAfter: o1, mover: 1, move: { x: 2, y: 3 }, best: { x: 3, y: 2 }, loss: 5, refutation: f3 });
  assert.equal(a3.kind, "territory");
  assert.equal(classifyMistake({ signMapBefore: c, mover: 1, attribution: a3, facts: f3 }), "cut");
  // Tempo is strategic: no tactical theme.
  assert.equal(classifyMistake({ signMapBefore: c, mover: 1, attribution: { kind: "tempo", regions: [], points: 3 }, facts: [] }), null);
});

await test("describeMistakes: attribution, theme and both stories for each key mistake", () => {
  const { game, points } = syntheticReview();
  const { top } = describeMistakes(game, points);
  assert.equal(top.length, 1);
  const km = top[0];
  assert.equal(km.index, 3); // Black's 6,2 let White take the corner
  assert.equal(km.move.color, 1);
  assert.equal(km.attribution.kind, "group-died");
  assert.ok(km.source && km.source.kind === "group", "the source is kept for the views");
  // What it was about: the corner could be saved, and was not; the better move saves it; and one thing to remember.
  assert.deepEqual(km.why.stake, { key: "why.stake.group", params: [{ key: "common.black" }, "B9"] });
  assert.equal(km.why.goal.params[0], "C9");
  assert.equal(km.why.rule.key, "why.rule.ladder", "the tactic in the punishing line is the lesson");
  assert.equal(km.why.clear, true);
  assert.ok(km.story.better.length >= 3 && km.story.better.length <= 6);
  assert.deepEqual(km.story.better[0].move, { x: 2, y: 0 });
  assert.equal(km.story.better[0].color, 1);
  assert.equal(km.story.playedFrom, "engine");
  assert.deepEqual(km.story.played[0].move, { x: 6, y: 2 });
  assert.equal(km.story.played[1].color, -1);
  assert.deepEqual(km.story.played[1].move, { x: 2, y: 0 });
  for (const s of [...km.story.better, ...km.story.played]) {
    assert.ok(MESSAGES[s.key], s.key);
    assert.ok(Array.isArray(s.params) && s.n >= 1);
  }
  // A deeper analysis of the position after the mistake replaces the refutation.
  const refined = { 3: { ...points[3], pv: mv([[1, 2], [2, 1]]) } };
  const again = describeMistakes(game, points, null, 3, refined).top[0];
  assert.equal(again.refined, true);
  assert.deepEqual(again.story.played[1].move, { x: 1, y: 2 });
  // With the position before the move looked at as closely, its better move, line and lead count …
  const before = { ...points[2], scoreLead: points[2].scoreLead + 1, best: { x: 4, y: 4 }, pv: mv([[4, 4], [2, 1]]) };
  const both = describeMistakes(game, points, null, 3, { 3: { ...refined[3], before } }).top[0];
  assert.deepEqual([both.best.x, both.best.y], [4, 4]);
  assert.deepEqual(both.story.better[0].move, { x: 4, y: 4 });
  assert.equal(Math.round((both.loss - again.loss) * 10), 10);
  // … and a move it does not find costly is no key move any more.
  const fine = { ...points[2], scoreLead: points[3].scoreLead + 1 };
  assert.equal(describeMistakes(game, points, null, 3, { 3: { ...points[3], before: fine } }).top.length, 0);
});

await test("describeMistakes degrades without KataGo: game continuation, score-only summary", () => {
  const { game, points } = syntheticReview({ engine: false });
  const km = describeMistakes(game, points).top[0];
  assert.equal(km.attribution.kind, "loss");
  assert.equal(km.theme, null);
  assert.deepEqual(km.story.better, []);
  assert.equal(km.story.playedFrom, "game");
  assert.deepEqual(km.story.played[0].move, { x: 6, y: 2 });
  assert.ok(km.story.played.length >= 3);
  assert.equal(km.why.clear, false, "the estimate gives no reason");
  assert.equal(km.why.rule, null);
  // Missing points entirely: nothing to explain, nothing thrown.
  assert.deepEqual(describeMistakes(game, points.map(() => null)).top, []);
});

await test("story text is complete in all four languages", () => {
  const { game, points } = syntheticReview();
  const km = describeMistakes(game, points).top[0];
  const entries = [km.why.stake, km.why.goal, km.why.rule, ...km.story.better, ...km.story.played];
  const keys = Object.keys(MESSAGES).filter((k) => (k.startsWith("story.") || /^why\.(stake|goal|rule)\./.test(k)) && !["story.title", "story.better", "story.played", "story.playedGame", "story.step", "story.refining"].includes(k));
  for (const k of keys) entries.push({ key: k, params: [{ key: "common.black" }, { key: "area.top" }, { key: "common.white" }, "D4"] });
  for (const lang of ["zh", "en", "ko", "ja"]) {
    setLang(lang);
    for (const e of entries) {
      const s = storyText(e);
      assert.ok(s && !/\{\d\}/.test(s) && !s.includes("story.") && !s.includes("why."), `${lang} ${e.key}: ${s}`);
    }
  }
  setLang("en");
  assert.equal(storyText({ key: "story.capture", params: [{ key: "common.white" }, 3] }), "White captures 3 stones");
  assert.equal(storyText(null), "");
  // The story's strings sit with the review's.
  for (const k of Object.keys(MESSAGES).filter((k) => k.startsWith("story."))) assert.ok(REVIEW[k], k);
});

await test("key moves: the same thing missed twice is told once, and a decided game gives way", () => {
  const { game, points } = reportGame({ losses: { 5: 3, 25: 8, 41: 5, 79: 2.5 } });
  // reportGame's better move is always the same point: far apart it is another mistake, near it is the same.
  const { top } = describeMistakes(game, points, 1);
  assert.deepEqual(top.map((k) => [k.index, k.again]), [[25, [5, 41]], [79, []]]);
  assert.deepEqual(describeMistakes(game, points, 1, 10, null, { every: true }).top.map((k) => k.index), [5, 25, 41, 79], "counting takes each for itself");
  // Another better point: another mistake.
  points[4].best = { x: 2, y: 9 };
  assert.deepEqual(describeMistakes(game, points, 1).top.map((k) => k.index), [5, 25, 79]);
  // The game was decided (on 13x13 from 22 points) when the big loss came: the small one that mattered is told.
  const late = reportGame({ losses: { 5: 4, 7: 40, 41: 12 } });
  assert.deepEqual(describeMistakes(late.game, late.points, 1).top.map((k) => k.index), [7]);
  late.points[4].best = { x: 2, y: 9 };
  assert.deepEqual(describeMistakes(late.game, late.points, 1).top.map((k) => k.index), [5, 7], "move 41 changed nothing");
  // Decided from the start to the end: its costliest move is still shown.
  const lost = reportGame({ losses: { 41: 12 } });
  lost.points.forEach((p) => (p.scoreLead -= 60));
  assert.deepEqual(describeMistakes(lost.game, lost.points, 1).top.map((k) => k.index), [41]);
});

await test("why a move was a mistake: each reason needs its fact, and without one only where the points went is said", () => {
  const n = 9;
  const map = (v) => new Float32Array(n * n).fill(v);
  const pts = [{ x: 6, y: 6 }, { x: 7, y: 6 }];
  const region = (more) => ({ area: "bottom-right", share: 0.8, center: { x: 6, y: 6 }, points: pts, lost: [], lived: [], ...more });
  const say = (r, before, after, more = {}) =>
    whyOf({ mover: 1, move: { x: 1, y: 1 }, best: { x: 6, y: 5 }, size: n, attribution: { kind: "territory", regions: [region(r)], slow: false }, theme: null, ownBefore: map(before), ownAfter: map(after), better: [], punish: [], ...more });
  assert.deepEqual([say({}, 0.7, -0.5).stake.key, say({}, 0.7, -0.5).rule.key], ["why.stake.mine", "why.rule.keep"]);
  assert.equal(say({}, 0.7, 0.2).stake.key, "why.stake.thin");
  assert.equal(say({}, 0, -0.6).stake.key, "why.stake.open");
  assert.equal(say({}, 0.1, -0.1).stake.key, "why.stake.tilt");
  assert.equal(say({}, -0.4, -0.9).stake.key, "why.stake.theirs");
  // White's own side is read the other way round.
  assert.equal(say({}, -0.7, 0.5, { mover: -1 }).stake.key, "why.stake.mine");
  // The better move is elsewhere, or the region is a small part of the loss: no reason is made up.
  for (const [w, stake] of [[say({}, 0, -0.6, { best: { x: 1, y: 7 } }), "place"], [say({ share: 0.2 }, 0.7, -0.5), "spread"]]) {
    assert.deepEqual([w.stake.key, w.title.key, w.goal.key, w.rule, w.clear], ["why.stake." + stake, "why.title." + stake, "why.goal.only", null, false]);
  }
  // Stones that could be saved and cannot any more; stones that were weak before.
  assert.equal(say({ lost: [{ x: 6, y: 6 }] }, 0.8, -0.9).stake.key, "why.stake.group");
  assert.equal(say({ lost: [{ x: 6, y: 6 }] }, 0.1, -0.4).stake.key, "why.stake.weak");
  assert.equal(say({ lived: [{ x: 6, y: 6 }] }, 0.8, -0.9).stake.key, "why.stake.lived");
  // Stones as good as lost before the move were not what it decided.
  assert.equal(say({ lost: [{ x: 6, y: 6 }] }, -0.5, -0.9).stake.key, "why.stake.place");
  // Played where nothing was left: the better move is told by where it is, in words all the way down.
  // On a small board only where the ground says nothing more: here first "open", then a loss too slight to name.
  const slow = { attribution: { kind: "territory", regions: [region({})], slow: true } };
  assert.equal(say({}, 0, -0.6, slow).stake.key, "why.stake.open");
  const settled = say({}, 0.7, 0.5, slow);
  assert.equal(settled.stake.key, "why.stake.settled");
  assert.doesNotMatch(storyText(settled.goal), /object/);
  assert.match(storyText(settled.goal), new RegExp(t("area.bottom-right")));
  // No better move to name, and nothing known of where: nothing is said.
  assert.equal(say({ share: 0.1 }, 0, 0, { best: null }).goal, null);
  const blind = say({}, 0, 0, { ownBefore: null });
  assert.deepEqual([blind.title, blind.stake, blind.clear], [null, null, false]);
});

await test("why a move was a mistake: an empty corner left open is said from the board, when both looks want it", () => {
  const empty = Array.from({ length: 19 }, () => Array(19).fill(0));
  const about = (move) =>
    factsOf({ mover: 1, move, best: { x: 15, y: 15 }, size: 19, attribution: { kind: "tempo", regions: [], slow: false }, theme: null, ownBefore: new Float32Array(361), ownAfter: new Float32Array(361), better: simulate(empty, 1, [{ x: 15, y: 15 }]), punish: [] });
  const far = about({ x: 3, y: 18 });
  const w = wordsOf(agreed(far, far));
  assert.deepEqual([w.stake.key, w.stake.params, w.rule.key, w.clear], ["why.stake.corner", [{ key: "area.bottom-right" }], "why.rule.open", true]);
  assert.equal(wordsOf(about({ x: 16, y: 12 })).stake.key, "why.stake.spread", "a move played there already took it");
  assert.equal(wordsOf(agreed({ ...far, corner: null }, far)).stake.key, "why.stake.spread");
});

await test("why a move was a mistake: two looks say what both found, the milder of two readings, or only where", () => {
  const n = 9;
  const pt = (x, y) => ({ x, y });
  const look = (r, before, after, more = {}) => {
    const map = (v) => new Float32Array(n * n).fill(v);
    const region = { area: "bottom-right", share: 0.8, center: pt(6, 6), points: [pt(6, 6), pt(7, 6)], lost: [], lived: [], ...r };
    return factsOf({ mover: 1, move: pt(1, 1), best: pt(6, 5), size: n, attribution: { kind: "territory", regions: [region], slow: false }, theme: null, ownBefore: map(before), ownAfter: map(after), better: [], punish: [], ...more });
  };
  const both = (a, b) => wordsOf(agreed(a, b));
  const stake = (a, b) => both(a, b).title.key.slice("why.title.".length);
  const stone = { lost: [pt(6, 6)] };
  const group = look(stone, 0.8, -0.9);
  const weak = look(stone, 0.1, -0.4);
  const mine = look({}, 0.7, -0.5);
  const open = look({}, 0, -0.6);
  const theirs = look({}, -0.4, -0.9);
  assert.equal(stake(group, group), "group");
  for (const [a, b, says] of [[group, weak, "weak"], [mine, look({}, 0.7, 0.2), "thin"], [open, look({}, 0.1, -0.1), "tilt"], [open, theirs, "tilt"], [mine, theirs, "place"], [group, open, "place"]]) {
    assert.equal(stake(a, b), says, `${a.kind} + ${b.kind}`);
    assert.equal(stake(b, a), says, `${b.kind} + ${a.kind}`);
  }
  // A race one look sees and the other does not: the stones it was about are still named.
  const race = look({ lost: [pt(6, 6)], lived: [pt(7, 6)] }, 0.5, -0.5, { attribution: { kind: "semeai", slow: false, regions: [{ area: "bottom-right", share: 0.8, center: pt(6, 6), points: [pt(6, 6)], lost: [pt(6, 6)], lived: [pt(7, 6)] }] } });
  assert.deepEqual([both(race, weak).stake.key, both(race, weak).stake.params[1]], ["why.stake.weak", "G3"]);
  // Another part of the board: not even where is sure, only what was better.
  assert.equal(stake(open, look({ area: "top-left", center: pt(1, 1) }, 0, -0.6)), "better");
  // On a small board the ground runs across it: the better move "gets there first" only where most of it is.
  const wide = { area: "top-right", center: pt(7, 1), points: [pt(7, 0), pt(8, 0), pt(7, 1), pt(8, 1), pt(7, 2), pt(4, 5)] };
  const far = wordsOf(look(wide, 0, -0.6, { best: pt(1, 6) }));
  assert.deepEqual([far.stake.key, far.goal.key, far.rule], ["why.stake.place", "why.goal.only", null]);
  const near = wordsOf(look(wide, 0, -0.6, { best: pt(6, 2) }));
  assert.deepEqual([near.stake.key, near.goal.params[1].key], ["why.stake.open", "why.goal.take"]);
  const kept = wordsOf(look(wide, 0.7, -0.5, { best: pt(3, 6) }));
  assert.deepEqual([kept.stake.key, kept.goal.key], ["why.stake.mine", "why.goal.only"], "nor does it keep ground it is far from");
  // The pass that is stored keeps the facts, so they survive JSON.
  assert.deepEqual(both(JSON.parse(JSON.stringify(group)), weak), both(group, weak));
});

await test("why a move was a mistake: a cut is said only when the stones are parted for good, and the reply only when both looks expect it", () => {
  const facts = (rows, moves) => simulate(parse(rows), 1, moves);
  const about = (better, punish = []) =>
    wordsOf(factsOf({ mover: 1, move: { x: 0, y: 0 }, best: better[0].move, size: 5, attribution: { kind: "loss", regions: [], slow: false }, theme: null, ownBefore: new Float32Array(25), ownAfter: new Float32Array(25), better, punish }));
  const parted = about(facts([".....", "..X..", ".O.O.", "..X..", "....."], [{ x: 2, y: 2 }]));
  assert.equal(storyText(parted.goal), t("why.goal", ["C3", t("why.hint.cut", [t("common.white")])]));
  const around = about(facts([".....", ".....", ".O.O.", ".....", "....."], [{ x: 2, y: 2 }]));
  assert.doesNotMatch(storyText(around.goal), new RegExp(t("why.hint.cut", [t("common.white")])), "they can still join under it or over it");
});

await test("classifying a mistake: a stone or two is saved or caught, not made to live", () => {
  const signs = empty(9);
  signs[4][4] = 1;
  signs[4][5] = -1;
  const region = (kind, stones) => ({ kind, regions: [{ kind, lost: kind === "group-died" ? stones : [], lived: kind === "group-lived" ? stones : [], points: [], share: 1 }] });
  const theme = (kind, stones, best) =>
    classifyMistake({ signMapBefore: signs, move: { x: 0, y: 0, color: 1 }, source: null, mover: 1, attribution: region(kind, stones), facts: [], better: best ? [{ color: 1, captured: [], ataris: [], connects: 0, ...best }] : [] });
  const own = [{ x: 4, y: 4 }];
  const at = { move: { x: 4, y: 5 } };
  assert.equal(theme("group-died", own, at), "escape");
  assert.equal(theme("group-died", own, { ...at, connects: 2 }), "connect");
  assert.equal(theme("group-died", own, { ...at, captured: [{ x: 5, y: 4 }] }), "capture-to-save");
  assert.equal(theme("group-died", own, { move: { x: 8, y: 8 } }), null, "the better move has nothing to do with them");
  assert.equal(theme("group-died", own, null), null);
  const theirs = [{ x: 5, y: 4 }];
  assert.equal(theme("group-lived", theirs, { ...at, ataris: [{ stones: theirs }] }), "atari");
  assert.equal(theme("group-lived", theirs, at), null, "a net is not claimed");
  // A group is still a matter of eyes.
  const group = [{ x: 0, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 1 }];
  assert.equal(theme("group-died", group, at), "eye-space");
  assert.equal(theme("group-lived", group, at), "vital-point");
});

await test("the line shown stops where the play leaves what is explained", () => {
  const points = [{ x: 2, y: 2 }, { x: 3, y: 2 }];
  const near = { x: 4, y: 4 };
  const far = { x: 15, y: 15 };
  assert.equal(onSubject([near, far, far, far, near], points, 1), 1, "gone for good: only the move itself");
  assert.equal(onSubject([near, near, far, far, near, far], points, 1), 5, "one exchange elsewhere comes back");
  assert.equal(onSubject([near, near, near], points, 1), 3);
  assert.equal(onSubject([far, far, far, far], points, 2), 2, "the mistake and its answer always");
  assert.equal(onSubject([near, { pass: true }], points, 1), 1);
  assert.equal(onSubject([far, far, far], null, 1), 3, "nothing in particular explained");
});
