/**
 * Play: living board and gameplay guardrails — candidate hover PV preview,
 * interactive AI reply in a review draft, open-boundary scoring detection,
 * last-5 move numbers, beginner self-atari avoidance, and timed game pause.
 */
import { test, assert, bundle, Game, BLACK, WHITE } from "./helpers.mjs";
import { openBoundaries } from "../../src/web/js/play/scoring-check.js";
import { beginnerMove } from "../../src/web/js/engine-pick.js";

const loadApp = () =>
  bundle([
    'export * as R from "./src/web/js/app/review-ctl.js";',
    'export { hoverPreview, liveCandidates } from "./src/web/js/app/review-reply.js";',
    'export * as Play from "./src/web/js/app/play-ctl.js";',
    'export { moveNumbers } from "./src/web/js/app/game-view.js";',
    'export { resolvePane } from "./src/web/js/app/settings-sheet.jsx";',
    'export { state } from "./src/web/js/app/store.js";',
    'export * as P from "./src/web/js/data/settings.js";',
    'export * as PM from "./src/web/js/model/player.js";',
  ]);

await test("living board: hoverPreview simulates a candidate PV, removes captures and computes score delta", async () => {
  const { R, hoverPreview, state, P, PM } = await loadApp();
  state.settings = { ...P.DEFAULT_SETTINGS, liveAnalysis: false };
  state.profile = PM.newProfile();
  const g = new Game({ size: 9 });
  g.play(2, 2);
  g.play(6, 6);
  R.openReview(g, { source: "record", startAt: 2 });
  const r = state.review;
  const nodeId = r.game.current.id;
  r.live = {
    nodeId,
    visits: 200,
    moves: [
      { x: 6, y: 2, visits: 120, winrate: 0.56, scoreLead: 1.5, pv: [{ x: 6, y: 2 }, { x: 2, y: 6 }, { x: 4, y: 4 }] },
      { x: 2, y: 6, visits: 80, winrate: 0.51, scoreLead: 0.2, pv: [{ x: 2, y: 6 }, { x: 6, y: 2 }] },
    ],
  };
  assert.equal(hoverPreview(r), null, "nothing hovered yet");
  R.reviewHover({ x: 2, y: 6 });
  assert.deepEqual(r.hover, { x: 2, y: 6 });
  const pv = hoverPreview(r);
  assert.ok(pv);
  assert.equal(pv.moves.length, 2);
  assert.equal(pv.moves[0].c, BLACK);
  assert.equal(pv.moves[1].c, WHITE);
  assert.ok(Math.abs(pv.delta - -1.3) < 0.01, `delta is -1.3: ${pv.delta}`);
  // Leaving the board clears the hover preview.
  R.reviewHover(null);
  assert.equal(r.hover, null);
  assert.equal(hoverPreview(r), null);
  R.dropReview();
});

await test("living board: toggling AI reply in a draft lets the engine answer and undo steps back both moves", async () => {
  const { R, state, P, PM } = await loadApp();
  state.settings = { ...P.DEFAULT_SETTINGS, liveAnalysis: false };
  state.profile = PM.newProfile();
  const g = new Game({ size: 9 });
  g.play(2, 2);
  g.play(6, 6);
  R.openReview(g, { source: "record", startAt: 2 });
  const r = state.review;
  // Enter a trial variation, then enable AI reply.
  R.reviewPlay(6, 2);
  assert.ok(r.draft);
  const afterHuman = r.game.current;
  R.toggleReviewReply();
  assert.equal(r.aiReply, true);
  // Wait briefly for the offline reply to land in the draft.
  for (let i = 0; i < 60 && r.aiThinking; i++) await new Promise((res) => setTimeout(res, 15));
  assert.equal(r.aiThinking, false);
  assert.notEqual(r.game.current, afterHuman, "AI added a reply stone in the draft");
  assert.ok(r.draft.aiNodes.has(r.game.current), "AI reply node is tracked");
  // Undo in draft steps back both the AI reply and the player's move before it.
  R.reviewUndo();
  assert.equal(r.draft, null, "draft discarded once stepped back to anchor");
  R.dropReview();
});

await test("scoring check: openBoundaries flags an unclosed border and clears once sealed", () => {
  const g = new Game({ size: 9 });
  // A wall down column 4 with a gap at (4,4): empty points touch both colours.
  for (let y = 0; y < 9; y++) {
    if (y === 4) continue;
    g.play(3, y, { color: BLACK, force: true });
    g.play(5, y, { color: WHITE, force: true });
  }
  const open = openBoundaries(g.current.board, [], []);
  assert.ok(open && open.count >= 3, "unclosed middle corridor is flagged");
  assert.ok(open.area, "names the board area");
  assert.equal(open.wide, true, "through the gap it is ground nobody has fenced");
  g.play(3, 4, { color: BLACK, force: true });
  g.play(5, 4, { color: WHITE, force: true });
  assert.equal(openBoundaries(g.current.board, [], []).wide, false, "a seam of neutral points between two walls");
  // Seal the corridor cleanly so Black owns left and White owns right.
  const sealed = new Game({ size: 9 });
  for (let y = 0; y < 9; y++) {
    sealed.play(4, y, { color: BLACK, force: true });
    sealed.play(5, y, { color: WHITE, force: true });
  }
  assert.equal(openBoundaries(sealed.current.board, [], []), null, "sealed borders have no warning");
});

await test("gameplay feel: moveNumbers supports off, last5, and all", async () => {
  const { moveNumbers, state, P } = await loadApp();
  const g = new Game({ size: 9 });
  const pts = [[2, 2], [6, 6], [6, 2], [2, 6], [4, 4], [4, 2], [4, 6]];
  for (const [x, y] of pts) g.play(x, y);
  state.settings = { ...P.DEFAULT_SETTINGS, numbers: "off" };
  assert.equal(moveNumbers(g), null);
  state.settings = { ...P.DEFAULT_SETTINGS, numbers: "last5" };
  const last5 = moveNumbers(g);
  assert.deepEqual(Object.values(last5).sort((a, b) => a - b), [3, 4, 5, 6, 7]);
  state.settings = { ...P.DEFAULT_SETTINGS, numbers: "all" };
  const all = moveNumbers(g);
  assert.deepEqual(Object.values(all).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7]);
});

await test("gameplay feel: beginnerMove avoids throwing stones into self-atari when safe moves exist", () => {
  // Leave (0,1) open with White at (1,0), (1,1), (0,2): playing (0,0) has 1 liberty at (0,1) -> self-atari.
  const g2 = new Game({ size: 9 });
  g2.play(1, 0, { color: WHITE, force: true });
  g2.play(1, 1, { color: WHITE, force: true });
  g2.play(0, 2, { color: WHITE, force: true });
  for (let i = 0; i < 40; i++) {
    const m = beginnerMove(g2);
    assert.ok(!(m.x === 0 && m.y === 0), "beginnerMove avoids self-atari at corner (0,0)");
  }
});

await test("gameplay feel: togglePause pauses and resumes timed games and blocks moves while paused", async () => {
  const { Play, state, P, PM } = await loadApp();
  state.settings = { ...P.DEFAULT_SETTINGS, teaching: false, confirmMove: false };
  state.profile = PM.newProfile();
  Play.newGame({ size: 9, opponent: "human", timeControl: "byoyomi" });
  const g = state.game;
  assert.equal(g.paused, false);
  assert.equal(g.clock.b.left, 180, "9x9 byo-yomi starts with 3 minutes");
  Play.togglePause();
  assert.equal(g.paused, true);
  Play.humanPlay(4, 4);
  assert.equal(g.game.moveNumber, 0, "board ignores moves while paused");
  Play.togglePause();
  assert.equal(g.paused, false);
  Play.humanPlay(4, 4);
  assert.equal(g.game.moveNumber, 1, "board accepts moves after resuming");
});

await test("pause isolation: paused game blocks pass, undo, redo, hint, count and mid-game review", async () => {
  const { Play, state, P, PM } = await loadApp();
  state.settings = { ...P.DEFAULT_SETTINGS, teaching: false, confirmMove: false };
  state.profile = PM.newProfile();
  Play.newGame({ size: 9, opponent: "human", timeControl: "byoyomi" });
  Play.humanPlay(4, 4);
  Play.humanPlay(2, 2);
  const g = state.game;
  const movesBefore = g.game.moveNumber;
  Play.togglePause();
  assert.equal(g.paused, true);
  Play.requestPass();
  assert.equal(g.passAsk, null, "pass request blocked while paused");
  Play.passNow();
  assert.equal(g.game.moveNumber, movesBefore, "passNow blocked while paused");
  Play.undo();
  assert.equal(g.game.moveNumber, movesBefore, "undo blocked while paused");
  Play.reviewCurrentGame();
  assert.equal(state.review, null, "reviewCurrentGame blocked while paused");
  Play.acceptCount();
  assert.equal(state.sheet, null, "acceptCount blocked while paused");
  await Play.askHint();
  assert.equal(g.hint, null, "askHint blocked while paused");
  Play.togglePause();
  assert.equal(g.paused, false);
});

await test("clock fairness: clockTick freezes during passAsk and end-of-game proposal", async () => {
  const { Play, state, P, PM } = await loadApp();
  state.settings = { ...P.DEFAULT_SETTINGS, teaching: false, confirmMove: false };
  state.profile = PM.newProfile();
  state.space = "play";
  Play.newGame({ size: 9, opponent: "human", timeControl: "byoyomi" });
  const g = state.game;
  // Prime lastTick
  Play.clockTick();
  await new Promise((res) => setTimeout(res, 30));
  const beforePassAsk = g.clock.b.left;
  g.passAsk = "first";
  Play.clockTick();
  assert.equal(g.clock.b.left, beforePassAsk, "clock does not run while pass confirmation is open");
  g.passAsk = null;
  await new Promise((res) => setTimeout(res, 30));
  const beforeProposal = g.clock.b.left;
  g.proposal = true;
  Play.clockTick();
  assert.equal(g.clock.b.left, beforeProposal, "clock does not run while scoring proposal is open");
  g.proposal = false;
});

await test("rated integrity: opening Review so far mid-game cancels rating eligibility", async () => {
  const { Play, R, state, P, PM } = await loadApp();
  state.settings = { ...P.DEFAULT_SETTINGS, teaching: false, confirmMove: false, liveAnalysis: false };
  state.profile = PM.newProfile();
  Play.newGame({ size: 9, opponent: "ai", color: BLACK, timeControl: "byoyomi" });
  const g = state.game;
  g.game.play(4, 4);
  g.game.play(6, 6);
  assert.equal(g.rated, true);
  assert.equal(g.reviewed, false);
  Play.reviewCurrentGame();
  assert.ok(state.review, "review opened");
  assert.equal(g.rated, false, "rated flag cleared on mid-game review");
  assert.equal(g.reviewed, true, "reviewed assistance recorded");
  assert.ok(Play.unratedReason(g).length > 0, "unratedReason explains mid-game review");
  R.dropReview();
});

await test("draft AI reply: clicking an existing AI child node does not trigger AI to play for the user", async () => {
  const { R, state, P, PM } = await loadApp();
  state.settings = { ...P.DEFAULT_SETTINGS, liveAnalysis: false };
  state.profile = PM.newProfile();
  const g = new Game({ size: 9 });
  g.play(2, 2);
  g.play(6, 6);
  R.openReview(g, { source: "record", startAt: 2 });
  const r = state.review;
  R.reviewPlay(6, 2);
  const afterHuman = r.game.current;
  R.toggleReviewReply();
  for (let i = 0; i < 60 && r.aiThinking; i++) await new Promise((res) => setTimeout(res, 15));
  const aiNode = r.game.current;
  assert.ok(r.draft.aiNodes.has(aiNode), "AI reply node tracked");
  // Step back one move to human's move, then click on the AI's existing stone.
  R.reviewStep(-1);
  assert.equal(r.game.current, afterHuman);
  R.reviewPlay(aiNode.move.x, aiNode.move.y);
  assert.equal(r.game.current, aiNode, "navigated to existing AI node");
  assert.equal(r.aiThinking, false, "AI does not reply to its own stone");
  assert.equal(aiNode.children.length, 0, "no spurious move played for the user's colour");
  R.dropReview();
});

await test("settings panes: legacy pane aliases resolve cleanly to the panes there are", async () => {
  const { resolvePane } = await loadApp();
  assert.equal(resolvePane("general"), "general");
  assert.equal(resolvePane("you"), "general");
  assert.equal(resolvePane("board"), "board");
  assert.equal(resolvePane("playing"), "playing");
  assert.equal(resolvePane("engines"), "engine");
  assert.equal(resolvePane("engine"), "engine");
  assert.equal(resolvePane("data"), "data");
  assert.equal(resolvePane("about"), "about");
  assert.equal(resolvePane("unknown"), "general");
});

