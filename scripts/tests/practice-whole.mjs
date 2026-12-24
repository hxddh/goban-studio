/**
 * Practice: whole-board questions — their kinds, what the bank holds, how
 * one is answered; the drills of your games that KataGo judges; and the
 * question about the human-style model before a first game.
 */
import fs from "node:fs";
import path from "node:path";
import { test, MESSAGES, assert, bundle, root } from "./helpers.mjs";

const W = await import("../../src/web/js/play/whole-board.js");
const { PROBLEMS, GRADES } = await import("../../src/web/js/content/bank.js");
const { FOCUS_LESSONS, THEME_TOPIC, focus, focusTopic } = await import("../../src/web/js/model/focus.js");
const { newProfile, recordProblem } = await import("../../src/web/js/model/player.js");
const { COURSE } = await import("../../src/web/js/content/course.js");
const QUESTIONS = JSON.parse(fs.readFileSync(path.join(root, "src/web/js/content/whole-board.json"), "utf8"));

await test("whole-board: a mistake's kind follows from where the better point was; nothing on a small board", () => {
  const kind = (best, played, last, size = 19) => W.wholeTheme({ size, best, played, last });
  assert.equal(kind({ x: 3, y: 3 }, { x: 4, y: 4 }, { x: 15, y: 15 }), "local");
  assert.equal(kind({ x: 3, y: 5 }, { x: 15, y: 15 }, { x: 3, y: 3 }), "answer");
  assert.equal(kind({ x: 15, y: 15 }, { x: 3, y: 5 }, { x: 3, y: 3 }), "elsewhere");
  assert.equal(kind({ x: 15, y: 15 }, { x: 3, y: 5 }, { x: 15, y: 3 }), "direction");
  assert.equal(kind({ x: 1, y: 1 }, { x: 7, y: 7 }, null, 9), null);
  for (const id of W.WHOLE_THEMES) {
    assert.ok(MESSAGES["theme." + id], `a name for ${id}`);
    assert.equal(THEME_TOPIC[id], "whole");
    assert.deepEqual(focusTopic(id, PROBLEMS), { topic: "whole", theme: id }, `questions of the kind ${id}`);
    const lessons = COURSE.flatMap((u) => u.lessons.map((l) => l.id));
    for (const l of FOCUS_LESSONS[id]) assert.ok(lessons.includes(l), l);
  }
});

await test("whole-board: every question is a legal position with a clear answer, and all of them are in the bank with a grade", () => {
  const ids = new Set();
  for (const q of QUESTIONS) {
    assert.match(q.id, /^whole-\d{3}$/);
    assert.ok(!ids.has(q.id), q.id);
    ids.add(q.id);
    assert.ok(W.isWholeTheme(q.theme), `${q.id}: ${q.theme}`);
    assert.ok(q.grade >= 1 && q.grade <= 5, `${q.id}: grade ${q.grade}`);
    const game = W.questionGame(q);
    assert.equal(game.moveNumber, q.moves.length / 2, `${q.id}: every move is legal`);
    assert.equal(game.turn, W.toPlay(q), `${q.id}: whose turn`);
    assert.ok(q.choices.length >= 3 && q.choices.length <= 4 && new Set(q.choices).size === q.choices.length, `${q.id}: three or four points`);
    assert.ok(q.behind.length === q.choices.length && q.lines.length === q.choices.length, q.id);
    assert.equal(q.behind[0], 0, `${q.id}: the first is the best`);
    for (const b of q.behind.slice(1)) assert.ok(b >= 3, `${q.id}: every other point is clearly behind (${b})`);
    for (const c of W.lettered(q)) {
      const pos = W.questionGame(q);
      assert.ok(pos.play(c.x, c.y).ok, `${q.id}: ${c.letter} is legal`);
      for (const m of c.line) assert.ok(m.pass ? pos.pass() || true : pos.play(m.x, m.y).ok, `${q.id}: the line after ${c.letter} is legal`);
    }
    const p = PROBLEMS.find((x) => x.id === q.id);
    assert.ok(p?.topic === "whole" && p.theme === q.theme && GRADES[q.id].grade === q.grade, `${q.id} is in the bank`);
    if (q.rule) assert.ok(MESSAGES[q.rule.key], q.rule.key);
    if (q.why) assert.ok(MESSAGES[q.why.key], q.why.key);
    if (q.aim) assert.ok(q.aim.params[0] === q.choices[0], `${q.id}: the reason names the best point`);
  }
  assert.ok(QUESTIONS.length > 0);
});

await test("whole-board: the letters move from try to try, the points do not", () => {
  const q = QUESTIONS[0];
  const seen = new Set();
  for (let tries = 0; tries < 24; tries++) {
    const l = W.lettered(q, tries);
    assert.deepEqual(l, W.lettered(q, tries), "the same for the same try");
    assert.deepEqual(l.map((c) => c.letter), ["A", "B", "C", "D"].slice(0, l.length));
    seen.add(l.findIndex((c) => c.best));
  }
  assert.equal(seen.size, q.choices.length, "the best point has every letter in turn");
});

await test("whole-board: a guess among a few points says nothing about the solving level", () => {
  const now = 40 * 86400000;
  const solved = (topic) => {
    let p = newProfile();
    for (const q of PROBLEMS.filter((x) => x.topic === topic).slice(0, 12)) p = recordProblem(p, q.id, { solved: true }, now - 86400000);
    return focus(p, now, { problems: PROBLEMS, grades: GRADES }).problems;
  };
  assert.equal(solved("capture").levelOnGrade, true, "problems do");
  assert.equal(solved("whole").levelOnGrade, false);
});

const app = await bundle([
  'export * as C from "./src/web/js/app/controller.js";',
  'export { state } from "./src/web/js/app/store.js";',
  'export * as P from "./src/web/js/data/settings.js";',
  'export * as PM from "./src/web/js/model/player.js";',
  'export { initialModels } from "./src/web/js/models.js";',
]);
const { C, state, P, PM } = app;
const reset = () => {
  state.settings = { ...P.DEFAULT_SETTINGS, lang: "en" };
  state.profile = PM.newProfile();
};

await test("whole-board: the first answer counts, once; then each point shows its line", () => {
  reset();
  const id = QUESTIONS[0].id;
  C.openProblem(id);
  let p = state.practice.problem;
  const wrong = p.whole.choices.findIndex((c) => !c.best);
  C.pickWhole(wrong);
  assert.equal(p.status, "answer");
  assert.equal(p.whole.choices[p.shown].best, true, "the best point's line");
  assert.deepEqual([state.profile.problems[id].tries, state.profile.problems[id].solved], [1, false]);
  assert.ok(C.wholeVerdict(p).includes(C.choicePoint(p.whole.choices[p.shown])));
  C.pickWhole(wrong);
  assert.deepEqual([p.shown, state.profile.problems[id].tries], [wrong, 1]);
  // Again: the best point, on the board.
  C.openProblem(id);
  p = state.practice.problem;
  const best = p.whole.choices.find((c) => c.best);
  C.practicePlay(best.x, best.y);
  assert.equal(p.status, "won");
  assert.deepEqual([state.profile.problems[id].tries, state.profile.problems[id].solved], [2, true]);
  // The keys of a puzzle do nothing to it.
  for (const key of ["undoProblemMove", "retryProblem", "problemHint", "clearProblemGhost"]) C[key]();
  assert.equal(p.status, "won");
  // The answer asked for is a miss.
  C.openProblem(id);
  C.showAnswer();
  assert.deepEqual([state.practice.problem.status, state.profile.problems[id].tries], ["answer", 3]);
});

await test("before the first game a level of the human-style model is asked about once; either answer starts the game", () => {
  reset();
  const models = (status) => ({ ...app.initialModels(), available: true, human: { ...app.initialModels().human, status } });
  const game = { size: 9, opponent: "ai", opponentRank: 12, timeControl: "none" };
  const asked = () => state.sheet?.kind === "humanAsk";
  // Not where it cannot be downloaded, nor for two players.
  state.models = app.initialModels();
  C.newGame(game);
  assert.ok(!asked() && state.game);
  state.models = models("absent");
  C.newGame({ ...game, opponent: "human" });
  assert.ok(!asked());
  state.game = null;
  C.newGame(game);
  assert.ok(asked() && !state.game, "asked first");
  C.answerHumanAsk(false, state.sheet.opts);
  assert.ok(!state.sheet && state.game?.opponent === "ai", "the game starts");
  assert.deepEqual([state.settings.humanAsked, state.settings.humanHintDismissed], [true, true]);
  C.newGame(game);
  assert.ok(!asked(), "never again");
  // Already there, on its way, or closed before.
  for (const [status, dismissed] of [["ready", false], ["downloading", false], ["absent", true]]) {
    state.settings = { ...P.DEFAULT_SETTINGS, lang: "en", humanHintDismissed: dismissed };
    state.models = models(status);
    C.newGame(game);
    assert.ok(!asked(), status);
  }
  state.models = app.initialModels();
});

await test("results in plain words: a draw, a void game, an unknown one, a forfeit, a win without a margin, a record's own words", () => {
  reset();
  const said = Object.fromEntries(["0", "Draw", "jigo", "Void", "?", "B+", "W+F", "b+r", "B+3.5", "Black wins big"].map((r) => [r, C.resultText(r)]));
  assert.equal(said["0"], said.Draw);
  assert.equal(said.Draw, said.jigo);
  assert.equal(new Set([said.Draw, said.Void, said["?"], said["B+"], said["W+F"], said["b+r"], said["B+3.5"]]).size, 7);
  assert.ok(/Black/.test(said["B+"]) && /White/.test(said["W+F"]) && /3\.5/.test(said["B+3.5"]));
  assert.equal(said["Black wins big"], "Black wins big");
  for (const v of Object.values(said)) assert.ok(!/\{\d\}|undefined|NaN/.test(v), v);
});

await test("your mistakes by game: the last game first, its moves in order, a game that is gone kept", async () => {
  const { byGame, isDueDrill } = await bundle(['export { byGame, isDueDrill } from "./src/web/js/practice/mistakes.jsx";']);
  const m = (gameId, index, added) => ({ id: `${gameId}-${index}`, gameId, index, added });
  const recs = { a: { finishedAt: 50 }, b: { finishedAt: 90 } };
  const groups = byGame([m("a", 30, 50), m("a", 7, 50), m("b", 12, 90), m("gone", 3, 10)], (id) => recs[id] || null);
  assert.deepEqual(groups.map((g) => [g.id, !!g.rec, g.items.map((x) => x.index)]), [["b", true, [12]], ["a", true, [7, 30]], ["gone", false, [3]]]);
  assert.equal(isDueDrill({ due: 5 }, 6), true);
  assert.equal(isDueDrill({ due: 5, retired: true }, 6), false);
});
