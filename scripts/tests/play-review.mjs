/**
 * Play: the review controller — edits, variations and their storage in the game's file.
 */
import { test, BLACK, assert, bundle, sleep, v5Review } from "./helpers.mjs";

/** The review controller, bundled with the state and the games' store so they share one state. */
const loadControllers = () =>
  bundle([
    'export * as R from "./src/web/js/app/review-ctl.js";',
    'export { state } from "./src/web/js/app/store.js";',
    'export * as Lib from "./src/web/js/data/games.js";',
    'export * as P from "./src/web/js/data/settings.js";',
    'export * as PM from "./src/web/js/model/player.js";',
    'export { loadSGF } from "./src/web/js/sgf.js";',
    'export { buildReview, reviewFits } from "./src/web/js/play/review-model.js";',
  ]);

await test("play review: saving edited moves drops the stored review and analysis of the old moves; comments keep them", async () => {
  const { R, state, Lib, P, PM, loadSGF, buildReview, reviewFits } = await loadControllers();
  state.settings = { ...P.DEFAULT_SETTINGS, liveAnalysis: false };
  state.profile = PM.newProfile();
  const base = v5Review({ losses: { 25: 8 } });
  const rec = Lib.saveGame(base.game, { name: "stale review", opponent: "ai", humanColor: BLACK });
  Lib.patchGame(rec.id, { review: buildReview({ game: loadSGF(rec.sgf).game, points: base.points, humanColor: BLACK }) });
  assert.ok(reviewFits(Lib.getGame(rec.id).report, loadSGF(rec.sgf).game));
  R.openReview(loadSGF(rec.sgf).game, { source: "record", recordId: rec.id, humanColor: BLACK, points: base.points, startAt: 10 });
  // A comment only: the review still describes the game.
  R.setComment("note");
  R.saveEdits();
  assert.ok(Lib.getGame(rec.id).report, "a comment keeps the review");
  // A variation promoted to the main line: the stored review is of other moves.
  R.reviewGoto(30);
  R.reviewPlay(6, 6);
  assert.equal(R.promoteVariation(), true);
  R.saveEdits();
  assert.equal(Lib.getGame(rec.id).report, null, "a review of the old moves is dropped");
  R.dropReview();
  Lib.deleteGame(rec.id);
});

await test("play review: the controller edits comments, marks and variations and saves them to the library", async () => {
  const { R, state, Lib, P, PM, loadSGF } = await loadControllers();
  state.settings = { ...P.DEFAULT_SETTINGS, liveAnalysis: false };
  state.profile = PM.newProfile();
  const base = v5Review({ losses: { 25: 8 } });
  const rec = Lib.saveGame(base.game, { name: "v5 test", opponent: "ai", humanColor: BLACK });
  const { game } = loadSGF(rec.sgf);
  R.openReview(game, { source: "record", recordId: rec.id, humanColor: BLACK, points: base.points, startAt: 10 });
  const r = state.review;
  assert.equal(r.edits.target, "record");
  assert.equal(r.model.confidence, "high");
  assert.equal(R.reviewModel(), r.model);
  assert.equal(r.model.phases[1].players.black.blunders, 1);

  // Comment and marks on the move on the board, saved to the record.
  assert.equal(R.setComment("Too slow here"), true);
  assert.equal(R.setComment("Too slow here"), false, "no change, no edit");
  R.toggleMark("triangle");
  assert.equal(r.markTool, "triangle");
  R.reviewPlay(6, 6);
  assert.equal(r.game.current.children.length, 1, "with the tool, a click marks instead of playing");
  assert.deepEqual(r.game.current.marks, [{ x: 6, y: 6, type: "triangle" }]);
  R.toggleMark("label", 7, 7);
  R.toggleMark("triangle");
  assert.equal(r.markTool, null);
  assert.equal(r.edits.dirty, true);
  assert.equal(R.saveEdits(), true);
  let saved = loadSGF(Lib.getGame(rec.id).sgf).game.mainLine()[10];
  assert.equal(saved.comment, "Too slow here");
  assert.deepEqual(saved.marks.map((m) => m.type), ["triangle", "label"]);
  assert.equal(Lib.getGame(rec.id).name, "v5 test", "the record keeps its name and facts");
  assert.equal(Lib.getGame(rec.id).humanColor, BLACK);

  // A variation, promoted to the main line: analyses follow their positions.
  R.reviewGoto(30);
  const oldLine = r.game.mainLine();
  R.reviewPlay(6, 6); // a new move 31 for Black
  const branch = r.game.current;
  assert.equal(R.onMainLine(), false);
  const tree = R.treeLayout();
  assert.ok(tree.nodes.some((n) => n.node === branch && n.y === 1 && n.isCurrent));
  assert.equal(R.promoteVariation(), true);
  assert.equal(r.game.mainLine()[31], branch);
  assert.equal(r.points.length, 32);
  assert.equal(r.points[30], base.points[30], "the analysis of an unchanged position is kept");
  // The new position is analysed (offline here: the estimate).
  for (let k = 0; k < 200 && r.analyzing; k++) await sleep(5);
  assert.equal(r.analyzing, false);
  assert.equal(r.points[31]?.source, "estimate");
  assert.equal(r.model.moves, 31);
  assert.equal(r.model.confidence, "low", "partly estimated");
  R.saveEdits();
  saved = loadSGF(Lib.getGame(rec.id).sgf).game;
  assert.equal(saved.mainLine().length, 32);
  assert.equal(saved.mainLine()[30].children.length, 2, "the old main line is kept as a variation");

  // Delete the old line (now a variation); the main line is untouched.
  const oldNext = oldLine[31];
  assert.equal(R.deleteBranch(oldNext), true);
  assert.equal(r.game.mainLine()[30].children.length, 1);
  assert.equal(R.deleteBranch(r.game.root), false);
  // deleteVariation() from inside a variation goes back to the branch point.
  R.reviewGoto(5);
  R.reviewPlay(12, 5);
  R.reviewPlay(12, 4);
  R.deleteVariation();
  assert.equal(r.game.current, r.game.mainLine()[5]);
  assert.equal(r.game.mainLine()[5].children.length, 1);
  R.dropReview();
  saved = loadSGF(Lib.getGame(rec.id).sgf).game;
  assert.equal(saved.mainLine()[30].children.length, 1, "leaving the review saved the last edits");
});

await test("play review: opening a key moment shows its recommended line on the board, numbered 1 to 5, not just its coordinates", async () => {
  const { R, state, P, PM } = await loadControllers();
  state.settings = { ...P.DEFAULT_SETTINGS, liveAnalysis: false };
  state.profile = PM.newProfile();
  const base = v5Review({ losses: { 25: 8 } });
  R.openReview(base.game, { source: "record", humanColor: BLACK, points: base.points, startAt: 10 });
  const r = state.review;
  const pv = [{ x: 3, y: 3 }, { x: 15, y: 15 }, { x: 3, y: 15 }, { x: 15, y: 3 }, { x: 9, y: 9 }, { x: 2, y: 2 }, { x: 16, y: 16 }];
  const km = { index: 25, move: { x: 10, y: 10, color: BLACK }, loss: 8, best: pv[0], pv };
  R.focusMistake(km);
  assert.equal(r.variation.kind, "better", "the recommended line first");
  assert.deepEqual(r.variation.moves.map((m) => m.n), [1, 2, 3, 4, 5], "its first five moves, numbered");
  assert.deepEqual(r.variation.moves.map((m) => m.c), [BLACK, -BLACK, BLACK, -BLACK, BLACK], "the mover's colour first, then in turn");
  assert.equal(r.focus, 25);
  // Without a line (or when the best move was a pass) it shows what was played next.
  R.focusMistake({ ...km, pv: [], best: null });
  assert.equal(r.variation.kind, "played");
  R.focusMistake({ ...km, best: { pass: true }, pv: [{ pass: true }] });
  assert.equal(r.variation.kind, "played");
  R.dropReview?.();
});

await test("play review: a variation promoted in 'Review so far' never becomes the saved game — leaving the review saves the game's own line again", async () => {
  const A = await bundle([
    'export { store } from "./src/web/js/data/store.js";',
    'export * as C from "./src/web/js/app/controller.js";',
    'export * as P from "./src/web/js/data/settings.js";',
    'export * as PM from "./src/web/js/model/player.js";',
    'export { state } from "./src/web/js/app/store.js";',
    'export { Game } from "./src/web/js/rules.js";',
    'export { loadSGF } from "./src/web/js/sgf.js";',
  ]);
  const { store, C, P, PM, state, Game, loadSGF } = A;
  await store.open();
  state.settings = { ...P.DEFAULT_SETTINGS, lang: "en", onboarded: true, teaching: false, experience: "player", liveAnalysis: false };
  state.profile = PM.newProfile();
  state.engine = { kind: "offline", available: false };
  const PTS = [[2, 2], [6, 6], [2, 6], [6, 2], [4, 4], [3, 3]];
  const game = new Game({ size: 9 });
  for (const p of PTS) game.play(...p);
  state.game = C.freshGameState(game, { opponent: "human", humanColor: BLACK });
  state.space = "play";
  state.play = { ...state.play, view: "game", explorer: null };
  C.persistCurrent();
  C.reviewCurrentGame();
  C.reviewGoto(2);
  C.reviewPlay(7, 7);
  C.reviewPlay(8, 8);
  assert.ok(C.keepDraft());
  C.promoteVariation();
  await sleep(600); // the edit's debounced save writes the variation as the main line
  C.dropReview();
  const moves = (g) => g.mainLine().slice(1).map((n) => `${n.move.x},${n.move.y}`).join(" ");
  const want = PTS.map(([x, y]) => `${x},${y}`).join(" ");
  assert.equal(moves(state.game.game), want, "the game in play keeps its own line");
  assert.equal(moves(loadSGF(store.get("current.json").sgf).game), want, "and so does the saved game");
});

await test("play review: a key moment with a story opens on the story's first five steps, so ← → go on stepping through it", async () => {
  const { R, state, P, PM } = await loadControllers();
  state.settings = { ...P.DEFAULT_SETTINGS, liveAnalysis: false };
  state.profile = PM.newProfile();
  const base = v5Review({ losses: { 25: 8 } });
  R.openReview(base.game, { source: "record", humanColor: BLACK, points: base.points, startAt: 10 });
  const r = state.review;
  const pts = [[3, 3], [15, 15], [3, 15], [15, 3], [9, 9], [2, 2], [16, 16]];
  const steps = pts.map(([x, y], i) => ({ move: { x, y }, color: i % 2 ? -BLACK : BLACK, n: i + 1 }));
  const km = { index: 25, move: { x: 10, y: 10, color: BLACK }, loss: 8, best: { x: 3, y: 3 }, pv: pts.map(([x, y]) => ({ x, y })), story: { better: steps, played: [] } };
  r.keyMoves = [km];
  R.focusMistake(km);
  assert.equal(r.variation.story, true, "the story, not a plain line");
  assert.equal(r.variation.kind, "better");
  assert.equal(r.variation.moves.length, 5, "its first five stones");
  R.storyStep(1);
  assert.equal(r.variation.moves.length, 6, "→ steps on");
  R.storyStep(-1);
  R.storyStep(-1);
  assert.equal(r.variation.moves.length, 4, "← steps back");
});

await test("play review: a second first move tried replaces the first; neither reaches the saved record", async () => {
  const { R, state, Lib, P, PM } = await loadControllers();
  state.settings = { ...P.DEFAULT_SETTINGS, liveAnalysis: false };
  state.profile = PM.newProfile();
  const base = v5Review({ losses: { 25: 8 } });
  const rec = Lib.saveGame(base.game, { name: "two tries", opponent: "ai", humanColor: BLACK });
  R.openReview(base.game, { source: "record", recordId: rec.id, humanColor: BLACK, points: base.points, startAt: base.game.mainLine().length - 1 });
  const r = state.review;
  const from = r.game.current;
  const free = [];
  for (let y = 0; y < r.game.size; y++) for (let x = 0; x < r.game.size; x++) if (r.game.canPlay(x, y).ok) free.push([x, y]);
  R.reviewPlay(...free[0]);
  const first = r.draft.head;
  R.reviewStep(-1);
  assert.ok(r.draft, "stepping back stays in the draft");
  R.reviewPlay(...free[1]);
  assert.notEqual(r.draft.head, first);
  assert.deepEqual(from.children, [r.draft.head], "one line is tried at a time");
  R.setComment("a note while trying");
  R.saveEdits();
  R.dropReview();
  assert.equal(from.children.length, 0);
  assert.equal(Lib.getGame(rec.id).sgf.match(/\(/g).length, 1, "the record has no variation");
  Lib.deleteGame(rec.id);
});
