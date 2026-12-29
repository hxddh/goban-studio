/**
 * Play: the next game after one that ended (rematch, colours changed, the
 * opponent that suits the player now), the single atari the board points
 * out, the board a new game begins on, and a review that opens with a quick
 * look before the stronger network goes over the game.
 */
import { test, assert, bundle, BLACK, WHITE } from "./helpers.mjs";

const load = () =>
  bundle([
    'export * as C from "./src/web/js/app/controller.js";',
    'export { state } from "./src/web/js/app/store.js";',
    'export * as Engine from "./src/web/js/engine.js";',
    'export * as P from "./src/web/js/data/settings.js";',
    'export * as PM from "./src/web/js/model/player.js";',
    'export { Game } from "./src/web/js/rules.js";',
    'export { freshAtari } from "./src/web/js/app/insight.js";',
    'export { openingBoard } from "./src/web/js/app/stage.jsx";',
  ]);
const { C, state, Engine, P, PM, Game, freshAtari, openingBoard } = await load();
const until = async (ok, what, ms = 5000) => {
  for (const t0 = Date.now(); !ok(); await new Promise((r) => setTimeout(r, 5))) if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`);
};

state.settings = { ...P.DEFAULT_SETTINGS, liveAnalysis: false, sound: false, autoStrength: true, playerRank: 12 };
state.profile = PM.newProfile();

await test("play next: a rematch keeps the board, rules, komi, clock and opponent; the colours change on request", () => {
  C.newGame({ size: 13, rules: "chinese", komi: 7.5, handicap: 0, opponent: "ai", color: WHITE, opponentRank: 12, timeControl: "none" });
  const g = state.game;
  assert.equal(C.canRematch(g), false, "not while it is played");
  g.game.resign(WHITE);
  assert.equal(C.canRematch(g), true);
  const facts = (x) => [x.game.size, x.game.rules, x.game.komi, x.game.handicap, x.opponent, x.impl, x.humanColor];
  const was = facts(g);
  C.rematch();
  assert.notEqual(state.game, g);
  assert.deepEqual(facts(state.game), was);
  assert.equal(state.game.game.moveNumber, 0);
  state.game.game.resign(WHITE);
  C.rematch({ swap: true });
  assert.equal(state.game.humanColor, BLACK, "the other colour");
  assert.deepEqual(facts(state.game).slice(0, -1), was.slice(0, -1));
});

await test("play next: a review standing on an earlier move of the finished game still offers the rematch", () => {
  C.newGame({ size: 9, opponent: "human", timeControl: "none" });
  const { game } = state.game;
  game.play(2, 2);
  game.play(6, 6);
  game.resign(BLACK);
  game.goto(game.mainLine()[1].id);
  assert.equal(C.canRematch(state.game), true);
  C.rematch();
  assert.equal(state.game.opponent, "human");
});

await test("play next: another opponent is offered only when the player's level now suggests one", () => {
  state.settings = { ...state.settings, playerRank: 12 };
  const sug = C.suggestedOpponent(9);
  C.newGame({ size: 9, opponent: "ai", color: BLACK, opponentRank: sug.opponentRank, timeControl: "none" });
  state.game.game.resign(BLACK);
  assert.equal(C.nextOpponent(), null, "the one just played suits");
  C.newGame({ size: 9, opponent: "ai", color: BLACK, opponentRank: sug.opponentRank > 20 ? 1 : 30, timeControl: "none" });
  state.game.game.resign(BLACK);
  const next = C.nextOpponent();
  assert.equal(next?.opponentRank, sug.opponentRank);
  // The same opponent with other stones is another game: it is offered too.
  C.newGame({ size: 9, opponent: "ai", color: BLACK, opponentRank: sug.opponentRank, handicap: sug.handicap ? 0 : 3, timeControl: "none" });
  state.game.game.resign(BLACK);
  assert.deepEqual([C.nextOpponent()?.opponentRank, C.nextOpponent()?.handicap], [sug.opponentRank, sug.handicap]);
  state.settings = { ...state.settings, autoStrength: false };
  assert.equal(C.nextOpponent(), null, "suggestions are off");
  state.settings = { ...state.settings, autoStrength: true };
  C.newGame({ size: 9, opponent: "human", timeControl: "none" });
  state.game.game.resign(BLACK);
  assert.equal(C.nextOpponent(), null, "two players");
});

await test("play next: only stones the last move put in atari are pointed out, one chain at most, the player's own first", () => {
  const game = new Game({ size: 9 });
  const seq = [[2, 2], [3, 2], [8, 8], [1, 2], [8, 7], [2, 1]]; // White leaves C7 one liberty
  for (const [x, y] of seq) game.play(x, y);
  assert.deepEqual(freshAtari(game.current, BLACK).stones, [{ x: 2, y: 2 }]);
  game.play(8, 6); // Black plays elsewhere: it was in atari before this move
  assert.equal(freshAtari(game.current, WHITE), null);
  assert.equal(freshAtari(game.root, BLACK), null);
});

await test("play next: the new-game sheet shows the board the game begins on", () => {
  const stones = (m) => m.board.flat().filter(Boolean).length;
  assert.equal(openingBoard(9).size, 9);
  assert.equal(stones(openingBoard(9)), 0);
  assert.equal(stones(openingBoard(19, 1)), 0, "one stone is only the first move");
  assert.equal(stones(openingBoard(19, 4)), 4);
  assert.equal(openingBoard(19, 4).interactive, false);
});

await test("play next: a review shows its key moves once, when they have been looked at twice", async () => {
  const searches = [];
  globalThis.zero = {
    on: () => () => {},
    invoke: async (command, payload) => {
      if (command === "studio.katagoStatus") return { available: true, engine: "KataGo", version: "KataGo test", async: true, stream: true, models: true };
      if (command === "studio.katagoCancel") return { ok: true };
      if (command !== "studio.katagoAnalyzeAsync") throw new Error("unexpected command " + command);
      const k = (payload.moves || "").trim() ? payload.moves.trim().split(/\s+/).length / 2 : 0;
      searches.push({ k, visits: payload.visits, engine: payload.engine || "standard" });
      // Moves 3 and 7 look costly at first; looked at closely, only 7 is, and by less.
      const first = payload.visits < 100;
      const lead = first ? 5 - (k >= 3 ? 6 : 0) - (k >= 7 ? 8 : 0) : 5 - (k >= 7 ? 5 : 0);
      return { ok: true, id: payload.id, engine: payload.engine || "standard", play: "E5", info: `info move J9 visits ${payload.visits} winrate 0.5 scoreLead ${lead} order 0 pv J9` };
    },
  };
  state.engine = { kind: "katago", name: "KataGo test", available: true };
  await Engine.detect?.();
  Engine.setModels({ strong: true });
  try {
    const game = new Game({ size: 9 });
    for (let i = 0; i < 10; i++) game.play(i % 9, (i * 2) % 9);
    C.openReview(game, { source: "import", humanColor: BLACK, autoJump: true });
    const r = state.review;
    const shown = [];
    await until(() => {
      const now = r.keyMoves.map((m) => m.index).join();
      if (now && shown.at(-1) !== now) shown.push(now);
      return r.settled;
    }, "the key moves");
    assert.ok(!shown.length || shown[0] === "7", "nothing was shown before: " + shown);
    assert.deepEqual(r.keyMoves.map((m) => [m.index, m.loss]), [[7, 5]]);
    assert.equal(r.focus, 7);
    assert.ok(searches.every((s) => s.engine === "strong"), "one network from start to end");
    assert.deepEqual([...new Set(searches.map((s) => s.visits))], [40, 100, 200], "the whole game, the closer look, and the second one twice as long");
    assert.deepEqual(searches.filter((s) => s.visits === 200).map((s) => s.k).sort(), [6, 7], "only what is left is looked at again");
    C.dropReview();
  } finally {
    Engine.setModels({ strong: false });
    delete globalThis.zero;
  }
});
