/**
 * Play: undo, the count and the rating around it, against a fake KataGo host:
 * what the computer played first is not taken back, a count asked for where
 * the engine has called the game finished is no early one, an early count
 * taken back leaves no trace, play that goes on after a count goes on after
 * a restart too, and a game played on from another is judged by its own
 * moves only.
 */
import { test, assert, bundle, sleep } from "./helpers.mjs";

const A = await bundle([
  'export { store } from "./src/web/js/data/store.js";',
  'export * as C from "./src/web/js/app/controller.js";',
  'export * as Lib from "./src/web/js/data/games.js";',
  'export * as P from "./src/web/js/data/settings.js";',
  'export * as PM from "./src/web/js/model/player.js";',
  'export { state } from "./src/web/js/app/store.js";',
  'export { setLang } from "./src/web/js/i18n.js";',
  'export { describeMistakes } from "./src/web/js/app/explain.js";',
  'export { Game, BLACK, WHITE } from "./src/web/js/rules.js";',
]);
const { store, C, Lib, P, PM, state, setLang, describeMistakes, Game, BLACK, WHITE } = A;
await store.open();

const L = "ABCDEFGHJ";
/** What the computer answers: "auto" (the first free point from the bottom right), or the first of a list it can play. */
let plan = "auto";
/** Every search is answered this many ms late. */
let late = 0;
const free = () => {
  const g = state.game.game;
  for (let y = 8; y >= 0; y--) for (let x = 8; x >= 0; x--) if (g.canPlay(x, y).ok) return L[x] + (9 - y);
  return "pass";
};
const open = (v) => v !== "pass" && state.game.game.canPlay(L.indexOf(v[0]), 9 - Number(v[1])).ok;
let own = new Array(81).fill(0);
globalThis.zero = {
  on: () => () => {},
  invoke: async (command, p) => {
    if (command === "studio.katagoStatus") return { available: true, engine: "KataGo", version: "KataGo test", async: true, stream: true };
    if (command === "studio.katagoCancel") return { ok: true };
    if (command !== "studio.katagoAnalyzeAsync") throw new Error("unexpected command " + command);
    await sleep(late);
    const m = plan === "auto" ? free() : plan.find(open) || "pass";
    const lead = state.game.game.score([]).diff;
    return { ok: true, id: p.id, play: m, info: `info move ${m} visits 90 winrate 0.5 scoreLead ${lead} order 0 pv ${m} info move J1 visits 9 winrate 0.5 scoreLead ${lead} order 1 pv J1 ownership ${own.join(" ")}` };
  },
};
// No reply waits like a person would: every reading of the clock is seconds after the last.
const realNow = performance.now.bind(performance);
let skew = 0;
performance.now = () => realNow() + (skew += 5000);

setLang("en");
state.settings = { ...P.DEFAULT_SETTINGS, lang: "en", teaching: false, showEval: false, onboarded: true, confirmMove: false, liveAnalysis: false, experience: "player", humanAsked: true };
state.profile = PM.newProfile();
state.engine = { kind: "katago", name: "KataGo test", available: true };

async function until(fn, what) {
  for (let i = 0; i < 2000; i++) {
    if (fn()) return;
    await sleep(2);
  }
  throw new Error("timed out waiting for " + what);
}
const start = (opts = {}) => {
  if (state.review) C.dropReview();
  plan = "auto";
  late = 0;
  own = new Array(81).fill(0);
  C.newGame({ size: 9, opponent: "ai", opponentRank: 20, color: BLACK, timeControl: "none", ...opts });
  return state.game;
};
async function play(x, y) {
  const g = state.game;
  const n = g.game.moveNumber;
  // (The weaker levels do not always play the first choice: the point may be taken.)
  while (!g.game.canPlay(x, y).ok) [x, y] = x < 8 ? [x + 1, y] : [0, (y + 1) % 9];
  C.humanPlay(x, y);
  assert.equal(g.game.moveNumber, n + 1, `the move ${x},${y}`);
  if (g.opponent === "ai") await until(() => g.game.moveNumber >= n + 2 && !g.thinking, "the reply");
}
const line = (g) => g.game.mainLine().slice(1).map((n) => `${n.move.color > 0 ? "B" : "W"}${n.move.pass ? "pass" : L[n.move.x] + (9 - n.move.y)}`).join(" ");
const counted = () => until(() => state.game.scoring && state.game.scoring.source !== "pending", "the count");

await test("play counting: a game the computer opens has nothing to undo before the player's first move, and Redo never plays for it twice", async () => {
  for (const opts of [{ color: WHITE }, { color: BLACK, handicap: 3 }]) {
    const g = start(opts);
    await until(() => g.game.moveNumber === 1 && !g.thinking, "the opening move");
    const first = line(g);
    assert.equal(C.canUndo(g), false);
    C.undo();
    assert.equal(line(g), first, "the computer's move stays");
    assert.equal(g.undos, 0, "and nothing counts as help");
    assert.equal(C.canRedo(), false);
    await play(4, 4);
    C.undo();
    assert.equal(line(g), first);
    C.redo();
    assert.equal(g.game.moveNumber, 3, "the move and its answer");
    assert.equal(g.game.turn, g.humanColor);
    assert.equal(C.canRedo(), false);
  }
});

/** Black's side of the board is walled off and the engine sure of it: the offer to count is up. */
async function offered() {
  const g = start({ opponentRank: -4, komi: 6.5 });
  plan = Array.from({ length: 9 }, (_, y) => `F${9 - y}`);
  for (let y = 0; y < 9; y++) await play(4, y);
  own = Array.from({ length: 81 }, (_, i) => (i % 9 <= 4 ? 0.98 : -0.98));
  for (let y = 0; y < 9 && !g.proposal; y++) {
    plan = [`${"GH"[y % 2]}${9 - y}`];
    await play((y % 2) * 2, y);
  }
  assert.equal(g.proposal, true, "the count is offered");
  return g;
}

await test("play counting: where the engine has called the game finished, a count is no early one — after Keep playing, and after a restart", async () => {
  let g = await offered();
  C.dismissProposal();
  assert.equal(g.proposal, false);
  C.acceptCount();
  assert.equal(g.ask, null, "nothing is asked");
  await counted();
  assert.equal(g.early, false);
  C.confirmScore();
  assert.ok(g.ratingChange, "it is rated");
  assert.equal(C.unratedReason(g), "");

  g = await offered();
  C.restoreCurrent();
  assert.notEqual(state.game, g);
  g = state.game;
  assert.equal(g.proposal, true, "the offer is still there");
  C.dismissProposal();
  C.restoreCurrent();
  g = state.game;
  assert.equal(g.proposal, false, "declined is declined");
  C.acceptCount();
  assert.equal(g.ask, null);
  assert.ok(g.scoring);
  // Elsewhere it is still asked.
  await counted();
  C.resumePlay();
  plan = "auto";
  own = new Array(81).fill(0);
  await play(0, 0);
  C.acceptCount();
  assert.equal(g.ask, "early");
  C.cancelAsk();
});

await test("play counting: an early count taken back is as if it had not been; Redo brings it back as it was", async () => {
  const g = start();
  for (const [x, y] of [[4, 4], [2, 2], [2, 6], [6, 2], [3, 3], [5, 3]]) await play(x, y);
  const n = g.game.moveNumber;
  C.acceptCount();
  C.answerAsk();
  assert.equal(g.early, true);
  C.undo();
  assert.equal(g.game.moveNumber, n);
  assert.equal(g.early, false);
  C.redo();
  assert.equal(g.early, true);
  assert.ok(g.scoring);
  C.undo();
  // Ended properly after all: only the undo is said.
  plan = ["pass"];
  C.passNow();
  await counted();
  C.confirmScore();
  assert.match(C.unratedReason(g), /took back/);
  assert.ok(Lib.getGame(g.recordId).rateBase, "so its own moves can still move the level");
});

await test("play counting: after Keep playing a pass ends nothing by itself, the count is not offered again at once, and a restart goes on with the game", async () => {
  let g = start();
  for (const [x, y] of [[4, 4], [2, 2], [2, 6], [6, 2]]) await play(x, y);
  plan = ["pass"];
  C.requestPass();
  C.requestPass();
  await counted();
  C.resumePlay();
  assert.equal(g.game.phase, "playing");
  assert.equal(g.proposalSeen, g.game.moveNumber);
  C.restoreCurrent();
  g = state.game;
  assert.equal(g.game.phase, "playing", "no count after the restart");
  assert.equal(g.scoring, null);
  // The player has passed before: this pass is played at once, and one more ends the game.
  plan = ["pass"];
  C.requestPass();
  assert.equal(g.ask, null);
  await counted();
  C.restoreCurrent();
  assert.ok(state.game.scoring, "a count that was going on comes back");
  // Keep playing, take the passes back, pass again: that count comes back too.
  C.resumePlay();
  C.undo();
  assert.equal(state.game.resumedAt, state.game.game.moveNumber);
  C.restoreCurrent();
  assert.equal(state.game.scoring, null, "the passes before the first count are still over");
  plan = ["pass"];
  C.requestPass();
  assert.equal(state.game.ask, null, "one pass ends nothing here either");
  await counted();
  C.restoreCurrent();
  assert.ok(state.game.scoring, "also after passes taken back");
});

await test("play counting: the review does not open over a count, which would never finish", async () => {
  const g = start();
  for (const [x, y] of [[4, 4], [2, 2], [2, 6]]) await play(x, y);
  plan = ["pass"];
  late = 20;
  C.passNow();
  await until(() => g.scoring, "the count");
  assert.equal(g.scoring.source, "pending");
  C.reviewCurrentGame();
  assert.equal(state.review, null);
  assert.equal(g.rated, true);
  await counted();
});

await test("play counting: a resignation is asked under the players and starts on Cancel", async () => {
  const g = start();
  await play(4, 4);
  C.requestResign();
  assert.equal(g.ask, "resign");
  assert.equal(state.sheet, null, "nothing covers the board");
  assert.equal(C.cancelAsk(), true);
  assert.equal(g.game.current.result, null);
  C.requestResign();
  C.answerAsk();
  assert.equal(g.game.current.result, "W+R");
});

await test("play counting: stones suggested for the player are the player's, also after a game that gave the computer some", () => {
  const g = start({ size: 19, color: WHITE, handicap: 3 });
  g.gen++;
  g.thinking = false;
  g.game.setResult("W+R");
  C.rematch({ opponentRank: 15, handicap: 3 });
  assert.equal(state.game.humanColor, BLACK);
  assert.equal(state.game.game.handicap, 3);
});

await test("play counting: in a game played on from another only its own moves are looked at, live and from the Library", async () => {
  const game = new Game({ size: 9 });
  for (const [x, y] of [[2, 2], [6, 6], [2, 6], [6, 2], [4, 4], [3, 3]]) game.play(x, y);
  C.openReview(game, { source: "record", space: "library" });
  C.playFromHere({ opponent: "ai", color: WHITE, opponentRank: 20 });
  const g = state.game;
  assert.equal(g.game.from, 6);
  await until(() => g.game.moveNumber === 7 && !g.thinking, "the computer's move");
  await play(4, 6);
  C.persistCurrent();
  C.restoreCurrent();
  assert.equal(state.game.game.from, 6, "and after a restart");
  // White lost 20 points at move 4, and 10 at move 8: the first was not the player's.
  const lead = [0, 0, 0, 0, 20, 20, 20, 20, 30, 30];
  const points = state.game.game.mainLine().map((_, i) => ({ scoreLead: lead[i], best: { x: 0, y: 0 }, pv: [{ x: 0, y: 0 }], moves: [{ x: 0, y: 0, visits: 9, scoreLead: lead[i] }] }));
  assert.deepEqual(describeMistakes(state.game.game, points, WHITE).top.map((m) => m.index), [8]);
  const rec = C.saveToLibrary({ quiet: true });
  assert.equal(Lib.getGame(rec.id).from, 6);
  // Undo below where it was taken over: what is played there now is the player's own.
  while (state.game.game.moveNumber > 4) C.undo();
  assert.equal(state.game.game.from, state.game.game.moveNumber);
  while (C.canRedo()) C.redo();
  assert.equal(state.game.game.from, 6, "Redo brings back both");
});
