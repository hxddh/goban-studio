/**
 * Play: nothing replaces a game in progress silently. New game, Play
 * from here (a review, the explorer) and resuming another game save it to
 * the Library as unfinished; opening it there continues it with the same
 * record; it is not rated or analysed until finished. And an export that
 * the app cannot write is an error, never a fake success.
 */
import { test, assert, bundle, sleepMs } from "./helpers.mjs";

const A = await bundle([
  'export { store } from "./src/web/js/data/store.js";',
  'export * as Play from "./src/web/js/app/play-ctl.js";',
  'export * as Review from "./src/web/js/app/review-ctl.js";',
  'export * as X from "./src/web/js/app/explorer-ctl.js";',
  'export * as Records from "./src/web/js/app/library-ctl.js";',
  'export * as Analysis from "./src/web/js/play/analysis.js";',
  'export * as Practice from "./src/web/js/app/practice-ctl.js";',
  'export * as Drills from "./src/web/js/app/mistake-ctl.js";',
  'export * as Lib from "./src/web/js/data/games.js";',
  'export * as P from "./src/web/js/data/settings.js";',
  'export * as PM from "./src/web/js/model/player.js";',
  'export { state } from "./src/web/js/app/store.js";',
  'export { setLang, t } from "./src/web/js/i18n.js";',
  'export { Game, BLACK, WHITE } from "./src/web/js/rules.js";',
  'export { loadSGF } from "./src/web/js/sgf.js";',
]);
const { store, Play, Review, Records, X, Analysis, Lib, P, PM, state, setLang, t, Game, BLACK, WHITE, loadSGF } = A;
await store.open();
setLang("en");
state.settings = { ...P.DEFAULT_SETTINGS, lang: "en", onboarded: true, teaching: false, experience: "player" };
state.profile = PM.newProfile();
state.engine = { kind: "offline", available: false };

const clear = () => {
  for (const r of Lib.listGames()) Lib.deleteGame(r.id);
  state.toasts = [];
};
/** A two-player game on the board with `n` moves. */
function boardWith(n, { opponent = "human", humanColor = BLACK } = {}) {
  const game = new Game({ size: 9 });
  const pts = [[2, 2], [6, 6], [2, 6], [6, 2], [4, 4], [3, 3], [5, 5], [3, 5], [5, 3], [4, 2]];
  for (let i = 0; i < n; i++) game.play(...pts[i]);
  state.game = Play.freshGameState(game, { opponent, humanColor, rated: opponent === "ai" });
  state.review = null;
  Play.persistCurrent();
  return state.game;
}

await test("play unfinished: New game saves the game in progress to the Library as unfinished, and says so", () => {
  clear();
  boardWith(3);
  Play.newGame({ size: 9, opponent: "human" });
  const list = Lib.listGames();
  assert.equal(list.length, 1, "the game in progress is in the Library");
  assert.equal(list[0].moves, 3);
  assert.equal(Lib.isUnfinished(list[0]), true);
  assert.equal(state.game.game.moveNumber, 0, "the new game is on the board");
  assert.ok(state.toasts.some((x) => x.message === t("data.parked")));
  // An empty board, or one where only the computer moved, has nothing to keep.
  Play.newGame({ size: 9, opponent: "human" });
  const g = new Game({ size: 9 });
  g.play(4, 4);
  state.game = Play.freshGameState(g, { opponent: "ai", humanColor: WHITE });
  assert.equal(Play.unfinishedGame(), false);
  Play.newGame({ size: 9, opponent: "human" });
  assert.equal(Lib.listGames().length, 1, "nothing more was saved");
});

await test("play unfinished: opening it continues it on the same record; the game it replaces is kept too; finishing it updates that record", async () => {
  clear();
  boardWith(4, { opponent: "ai", humanColor: BLACK });
  state.game.clock = { kind: "move30", left: 12 };
  const parked = Play.parkCurrent();
  assert.ok(parked && parked.rated === true && parked.clock?.kind === "move30", "what it takes to continue is saved with it");
  Play.newGame({ size: 9, opponent: "human" });
  // Another game in progress (two moves: worth keeping), then the unfinished one is opened.
  state.game.game.play(1, 1);
  state.game.game.play(7, 7);
  await Play.resumeRecord(parked.id);
  const g = state.game;
  assert.equal(g.recordId, parked.id);
  assert.equal(g.game.moveNumber, 4);
  assert.equal(g.opponent, "ai");
  assert.equal(g.humanColor, BLACK);
  assert.equal(g.rated, true);
  assert.equal(state.space, "play");
  assert.equal(state.play.view, "game");
  assert.equal(Lib.listGames().length, 2, "the replaced game was parked as well");
  // Finished: the same entry, with its result.
  g.game.setResult("B+R");
  Play.saveToLibrary({ quiet: true });
  const rec = Lib.getGame(parked.id);
  assert.equal(rec.result, "B+R");
  assert.equal(Lib.isUnfinished(rec), false);
  assert.equal(Lib.listGames().length, 2, "no second copy");
});

await test("play unfinished: an unfinished game is not rated and not analysed in the background", () => {
  clear();
  boardWith(10, { opponent: "ai", humanColor: BLACK });
  const rec = Play.parkCurrent();
  assert.ok(rec.moves >= 8);
  assert.equal(state.profile.games.length, 0, "the player model has not heard of it");
  assert.deepEqual(Analysis.batchCandidates(), [], "the quiet pass leaves it alone");
  assert.equal(Analysis.wantsAnalysis(Lib.getGame(rec.id)), false);
});

await test("play unfinished: Play from here in a review, and in the explorer, keep the game in progress", () => {
  clear();
  boardWith(3);
  const imp = new Game({ size: 9 });
  imp.play(4, 4);
  imp.play(5, 5);
  const r = Lib.saveGame(imp, { source: "import", name: "record" });
  Review.openReview(loadSGF(r.sgf ?? Lib.getGame(r.id).sgf).game, { source: "record", recordId: r.id, space: "library" });
  Play.playFromHere();
  assert.equal(Lib.listGames().filter((x) => Lib.isUnfinished(x)).length, 1, "the game in progress went to the Library");
  assert.equal(state.review, null);
  // The explorer's Play from here.
  state.game.game.play(0, 0);
  state.game.humanColor = state.game.game.turn === BLACK ? WHITE : BLACK;
  state.game.opponent = "human";
  X.openExplorer("whole");
  X.explorerPlay(15, 3);
  X.explorerPlayFromHere();
  assert.equal(Lib.listGames().filter((x) => Lib.isUnfinished(x)).length, 2, "and again from the explorer");
  assert.equal(state.play.explorer, null);
});

await test("play export: in the app, a file that cannot be written is an error toast, never a download link", async () => {
  const saved = globalThis.zero;
  const calls = [];
  try {
    globalThis.zero = {
      invoke: async (command) => {
        calls.push(command);
        // The save dialog is the host's own command; the write fails.
        if (command === "studio.saveFileDialog") return "/read-only/game.sgf";
        throw new Error("EACCES");
      },
      on: () => () => {},
    };
    state.toasts = [];
    const ok = await Play.saveText("game.sgf", "(;GM[1])", "application/x-go-sgf");
    assert.equal(ok, false);
    assert.ok(calls.includes("studio.writeTextFile"), "the native write was tried");
    const last = state.toasts.at(-1);
    assert.equal(last.tone, "error");
    assert.equal(last.message, t("data.exportFailed"));
    assert.ok(!state.toasts.some((x) => x.message === t("toast.exported")), "no fake success");
    // A dialog that fails is an error too (no download link in a WebView).
    globalThis.zero = { invoke: async () => { throw new Error("no dialog"); }, on: () => () => {} };
    state.toasts = [];
    assert.equal(await Play.saveText("game.sgf", "(;)"), false);
    assert.ok(!state.toasts.some((x) => x.message === t("toast.exported")), "no fake success");
    // Cancelling the dialog (the host answers null) says nothing.
    globalThis.zero = { invoke: async () => null, on: () => () => {} };
    state.toasts = [];
    assert.equal(await Play.saveText("game.sgf", "(;)"), false);
    assert.equal(state.toasts.length, 0);
  } finally {
    globalThis.zero = saved;
  }
});

await test("play unfinished: what decides whether a game is rated comes back with it, and so does the style of its opponent", async () => {
  clear();
  const g = boardWith(6, { opponent: "ai" });
  Object.assign(g, { early: true, playStyle: "classical", thinking: false });
  const rec = Play.parkCurrent({ quiet: true });
  boardWith(0);
  await Play.resumeRecord(rec.id);
  assert.equal(state.game.early, true, "counted early: still not rated");
  assert.equal(state.game.playStyle, "classical");
  state.game.gen++;
  state.game.reviewed = true;
  Play.parkCurrent({ quiet: true });
  boardWith(0);
  await Play.resumeRecord(rec.id);
  assert.equal(state.game.reviewed, true, "reviewed mid-game: still not rated");
  state.game.gen++;
});

await test("play unfinished: looking at a rated game before it is over ends its rating, as Review so far does", async () => {
  clear();
  boardWith(6, { opponent: "ai" });
  const rec = Play.parkCurrent({ quiet: true });
  assert.equal(rec.rated, true);
  boardWith(0);
  Records.lookAtRecord(rec.id);
  assert.ok(state.review);
  assert.equal(Lib.getGame(rec.id).rated, false);
  assert.ok(state.toasts.some((x) => (x.text ?? x.message) === t("play.unratedNowReview")), JSON.stringify(state.toasts));
  Review.dropReview();
  await Play.resumeRecord(rec.id);
  assert.equal(state.game.rated, false);
  assert.equal(state.game.reviewed, true);
  state.game.gen++;
});

await test("play unfinished: a note written while looking at the game on the board goes on with that game", async () => {
  clear();
  const g = boardWith(6);
  const rec = Play.saveToLibrary({ quiet: true });
  // The board goes on after the save: the review shows the game as it is now, not the older copy.
  g.game.play(1, 1);
  Records.lookAtRecord(rec.id);
  assert.equal(state.review.game, g.game, "the review is of the game itself");
  assert.equal(state.review.meta.space, "library");
  assert.equal(Records.reviewUnfinished(), true, "Continue is offered");
  Review.reviewGoto(3);
  Review.setComment("watch the corner");
  Records.continueLooked();
  assert.equal(state.review, null);
  assert.equal(state.space, "play");
  assert.equal(state.game, g);
  assert.equal(g.game.current, g.game.mainLine().at(-1), "back on the last move");
  g.game.play(7, 7);
  Play.saveToLibrary({ quiet: true });
  assert.match(Lib.getGame(rec.id).sgf, /watch the corner/);
  assert.equal(Lib.getGame(rec.id).moves, 8);
});

await test("play unfinished: a note not yet written out is in the file before the game is continued from it", async () => {
  clear();
  boardWith(6);
  const rec = Play.parkCurrent({ quiet: true });
  boardWith(0);
  Records.lookAtRecord(rec.id);
  Review.reviewGoto(2);
  Review.setComment("not saved yet");
  await Records.continueLooked();
  assert.equal(state.game.game.mainLine()[2].comment, "not saved yet");
  state.game.gen++;
});

await test("play unfinished: a move tried where an unfinished game stands never becomes its next move", async () => {
  clear();
  boardWith(6);
  const rec = Play.parkCurrent({ quiet: true });
  boardWith(0);
  Records.lookAtRecord(rec.id);
  Review.reviewGoto(6);
  Review.reviewPlay(1, 1);
  assert.equal(Review.draftKeepable(), false, "it can be tried, not kept");
  Review.keepDraft();
  Review.dropReview();
  assert.equal(Lib.getGame(rec.id).moves, 6);
  await Play.resumeRecord(rec.id);
  assert.equal(state.game.game.mainLine().length - 1, 6);
  state.game.gen++;
});

await test("play unfinished: a rated game saved by hand and looked at in the Library is not rated any more", () => {
  clear();
  const g = boardWith(6, { opponent: "ai" });
  const rec = Play.saveToLibrary({ quiet: true });
  assert.equal(rec.rated, true, "its record says it is rated");
  Records.lookAtRecord(rec.id);
  assert.ok(state.review);
  assert.equal(g.rated, false);
  assert.equal(g.reviewed, true);
  assert.ok(state.toasts.some((x) => (x.text ?? x.message) === t("play.unratedNowReview")));
  Review.dropReview();
  g.gen++;
});

await test("play free board: stones left on an unsaved free board are kept in the Library, with an Undo", () => {
  clear();
  boardWith(0);
  Review.openFreeBoard(9);
  Review.dropReview();
  assert.equal(Lib.listGames().length, 0, "an empty board leaves nothing");
  Review.openFreeBoard(9);
  Review.reviewPlay(4, 4);
  Review.reviewPlay(2, 2);
  Review.dropReview();
  const [rec] = Lib.listGames();
  assert.equal(rec.source, "board");
  assert.equal(rec.moves, 2);
  const said = state.toasts.find((x) => (x.text ?? x.message) === t("board.kept"));
  said.action.run();
  assert.equal(Lib.listGames().length, 0, "Undo drops it");
});

await test("play: a rated game with a clock does not show its position while it is away from its board", () => {
  clear();
  const g = boardWith(6, { opponent: "ai" });
  assert.equal(Play.hiddenAway(g), false, "no clock, nothing to hide");
  g.clock = { kind: "move30", left: 12 };
  assert.equal(Play.hiddenAway(g), true);
  g.rated = false;
  assert.equal(Play.hiddenAway(g), false);
});

await test("play: a 9×9 board takes at most five handicap stones", () => {
  Play.newGame({ size: 9, opponent: "human", handicap: 9 });
  assert.equal(state.game.game.handicap, 5);
  Play.newGame({ size: 19, opponent: "human", handicap: 9 });
  assert.equal(state.game.game.handicap, 9);
});

await test("today: the costliest untried move of the last game comes first, and problems like it come after", async () => {
  const { Drills: C, Practice } = A;
  clear();
  const mk = (n) => {
    const game = new Game({ size: 9 });
    for (const p of [[2, 2], [6, 6], [2, 6], [6, 2]].slice(0, 2 + n)) game.play(...p);
    game.setResult("W+R");
    return game;
  };
  const old = Lib.saveGame(mk(0), { opponent: "ai", humanColor: 1 });
  await sleepMs(5); // finished later
  const last = Lib.saveGame(mk(1), { opponent: "ai", humanColor: 1 });
  const drill = (gameId, index, loss) => ({ id: `${gameId}-${index}`, gameId, index, loss, size: 9, color: 1, sgf: mk(2).toSGF(), played: { x: 2, y: 2 }, best: { x: 4, y: 4 }, accept: [{ x: 4, y: 4 }], theme: "ladder", why: { key: "why.stake.shared", params: ["E5"] }, rule: { key: "why.rule.shared", params: [] }, due: 0, tries: 0 });
  state.profile = { ...state.profile, mistakes: [drill(old.id, 1, 30), drill(last.id, 1, 4), drill(last.id, 3, 9)] };
  assert.equal(C.lastGameDrill()?.id, `${last.id}-3`, "of the last game, the costliest");
  C.openMistakeDrill(`${last.id}-3`);
  assert.equal(C.mistakeHasProblems(state.practice.mistake.m), true);
  Practice.practicePlay(4, 4);
  assert.equal(state.practice.mistake.status, "right");
  assert.equal(C.lastGameDrill()?.id, `${last.id}-1`, "tried: the next one");
  C.practiseMistake();
  assert.equal(state.practice.view, "problem");
  assert.equal(state.practice.theme, "ladder", "Next stays with problems like it");
});
