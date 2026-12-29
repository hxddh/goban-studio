/**
 * Practice: what a day holds, said the same everywhere. A review comes back
 * with its day (not at the hour it was missed), the day's line counts the
 * reviews of the list under it, a lesson is finished once, and a problem
 * opened from a basic shape is browsed among that shape.
 */
import { test, assert, bundle } from "./helpers.mjs";
import { daysBetween, dueBy } from "../../src/web/js/model/util.js";
import { due, isDue, reviewLoad } from "../../src/web/js/model/review.js";
import { recordProblem, recordLesson } from "../../src/web/js/model/record.js";
import { newProfile } from "../../src/web/js/model/player.js";
import { comesBackIn } from "../../src/web/js/practice/progress.js";

const at = (d, h, m = 0) => new Date(2026, 2, d, h, m).getTime();

await test("practice days: what was missed in the evening is due the next morning, never again the same day", () => {
  const p = recordProblem(newProfile(), "x-1", { solved: false }, at(10, 22, 30));
  const e = p.problems["x-1"];
  assert.equal(comesBackIn(e, at(10, 22, 31)), 1, "it says tomorrow");
  assert.equal(isDue(e, at(10, 23, 59)), false);
  assert.equal(isDue(e, at(11, 0, 5)), true, "and tomorrow it is");
  assert.deepEqual(due(p, at(11, 7)).problems, ["x-1"]);
  assert.equal(reviewLoad(p, at(11, 7)).due, 1);
  assert.equal(dueBy(0, at(11, 7)), true);
  assert.equal(daysBetween(at(10, 23, 59), at(11, 0, 1)), 1);
});

const { C, state, P, PM, Path, Today, Session, setLang, content } = await bundle([
  'export * as C from "./src/web/js/app/controller.js";',
  'export { state } from "./src/web/js/app/store.js";',
  'export * as P from "./src/web/js/data/settings.js";',
  'export * as PM from "./src/web/js/model/player.js";',
  'export * as Path from "./src/web/js/practice/path.jsx";',
  'export * as Today from "./src/web/js/app/today.jsx";',
  'export * as Session from "./src/web/js/practice/session.js";',
  'export * as content from "./src/web/js/content.js";',
  'export { setLang } from "./src/web/js/i18n.js";',
]);
setLang("en");
state.settings = { ...P.DEFAULT_SETTINGS, lang: "en", onboarded: true, experience: "player", dailySize: 5 };
state.profile = PM.newProfile();

await test("practice days: the day's line counts the reviews of today's list, not the whole backlog", () => {
  const now = Date.now();
  let p = PM.newProfile();
  for (const d of content.PROBLEMS.slice(0, 11)) p = PM.recordProblem(p, d.id, { solved: false }, now - 3 * 86400000);
  state.profile = p;
  const path = Session.pathNow(now);
  const reviews = path.items.filter((it) => it.role === "review");
  assert.ok(reviews.length > 0 && reviews.length < 11);
  assert.equal(Path.reviewsLeft(path), reviews.length);
  assert.equal(Path.reviewsLeft({ items: path.items, done: new Set(path.items.map((it) => it.key)) }), 0, "none once it is done");
});

await test("practice days: a lesson read again is not finished again this week", () => {
  const now = Date.now();
  const lessons = recordLesson({ ...newProfile(), lessons: { a: { done: true, step: 3, at: now - 30 * 86400000 } } }, "a", { done: true }, now).lessons;
  assert.equal(Today.weekCounts(now, [], {}, lessons).lessons, 0);
  const fresh = recordLesson(newProfile(), "a", { done: true }, now).lessons;
  assert.equal(Today.weekCounts(now, [], {}, fresh).lessons, 1);
});

await test("practice days: a problem opened from a basic shape is counted, skipped and gone back from among that shape", () => {
  const shape = content.PROBLEMS.find((d) => d.shape && C.problemsOfShape(d.shape).length > 2).shape;
  const list = C.problemsOfShape(shape);
  C.openShape(shape);
  C.openProblem(list[0].id);
  assert.deepEqual(C.browseList(state.practice.problem.def).map((d) => d.id), list.map((d) => d.id));
  C.nextProblem();
  assert.equal(state.practice.problem.def.id, list[1].id);
  C.prevProblem();
  assert.equal(state.practice.problem.def.id, list[0].id);
  C.openProblem(list.at(-1).id);
  C.nextProblem();
  assert.equal(state.practice.view, "topic");
  assert.equal(state.practice.shape, shape, "after the last, the shape's own page");
  // From a theme's list a problem of another theme is counted in its topic.
  C.openTopic(list[0].topic, "no-such-theme");
  C.openProblem(list[0].id);
  assert.ok(C.browseList(state.practice.problem.def).some((d) => d.id === list[0].id));
});
