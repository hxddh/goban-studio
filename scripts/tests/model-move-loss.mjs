/**
 * Model: the level from a game with help (model/move-loss.js) — which moves
 * are the player's own, what they say, how far one game moves the
 * estimate, and that a game is read once and its result never.
 */
import { test, assert, BLACK, WHITE } from "./helpers.mjs";
import * as M from "../../src/web/js/model/move-loss.js";
import * as P from "../../src/web/js/model/player.js";
import { onBoard } from "../../src/web/js/model/ladder.js";
import { canRerate, rateBase, rerateGame } from "../../src/web/js/model/rerate.js";

const AT = 1_700_000_000_000;
const DAY = 86_400_000;
/** 20 moves of each side: every one of Black's costs `loss`, of White's 3. */
const losses = (loss) => Array.from({ length: 40 }, (_, i) => ({ index: i + 1, loss: i % 2 ? 3 : loss, move: { color: i % 2 ? WHITE : BLACK, x: i % 9, y: (i / 9) | 0 } }));
const game = (id, extra = {}) => ({ id, at: AT + Number(id) * DAY, size: 19, result: "B+R", won: true, moves: 120, color: BLACK, level: "10k", ...extra });

await test("own moves: how much less they gave away than the computer's, without passes and helped ones; what was taken back counts at what it cost", () => {
  const read = (l, of = {}) => M.ownMoves(l, { color: BLACK, ...of });
  assert.deepEqual(read(losses(1)), { less: 2, n: 20 });
  assert.deepEqual(read(losses(1), { color: WHITE }), { less: -2, n: 20 });
  // Move 1 had a hint, move 3 was a blunder of 11 taken back after the warning.
  assert.deepEqual(read(losses(1), { aided: { 1: null, 3: 11 } }), { less: +(3 - (18 + 11) / 19).toFixed(3), n: 19 });
  const odd = losses(1);
  odd[2].loss = -3;
  odd[4].loss = 90;
  assert.equal(read(odd).less, +(3 - (18 + 12) / 20).toFixed(3), "better than expected costs nothing, one disaster counts for twelve");
  assert.equal(read(losses(1).slice(0, 2 * M.MIN_OWN - 2)), null, "too few");
  assert.equal(read(losses(1).map((m) => ({ ...m, move: { ...m.move, pass: true } }))), null);
});

/** `games` helped games of a player of `rank`, each against the opponent the shown level would meet. */
const after = (start, rank, games, size = 19) => {
  const theta = (r) => P.gorToTheta(P.rankToRating(r));
  let p = P.newProfile({ rank: start });
  for (let i = 1; i <= games; i++) {
    const opponent = onBoard(theta(P.estimate(p, { size }).rank), size);
    p = P.recordGame(p, game(String(i), { size, hints: 1, own: { less: M.expectedLess(theta(rank), opponent, size), n: M.LESS[size].n, opponent } }));
  }
  return p;
};

await test("own moves: the level goes to the player's, up or down, on every board, whoever they play, and stays there", () => {
  for (const size of P.SIZES)
    for (const [said, really] of [[25, 18], [10, 15], [20, 8]]) {
      const off = (n) => Math.abs(P.estimate(after(said, really, n, size), { size }).rank - really);
      // (Ten games close two thirds of a wide gap: from 25 to 18 kyu that is within three ranks.)
      assert.ok(off(10) <= Math.max(3, Math.abs(said - really) / 3), `${size} ${said} ${really}: ${off(10)} off after ten`);
      assert.ok(off(40) <= 2, `${size} ${said} ${really}: ${off(40)} off after forty`);
    }
});

/** Far better than an opponent of about 10 kyu. */
const OWN = { less: 1, n: 60, opponent: 11 };

await test("own moves: a helped game moves the level by them, once, whoever won; a plain game goes by its result", () => {
  const start = P.newProfile({ rank: 25 });
  for (const help of [{ hints: 1 }, { undos: 2 }, { taught: 1 }]) {
    let p = P.recordGame(start, game("1", { ...help, won: false }));
    assert.deepEqual([p.rating, p.history, p.games[0].rated], [start.rating, [], false], "the result says nothing");
    p = P.recordGame(p, { id: "1", own: OWN });
    assert.ok(P.estimate(p).rank < 25, JSON.stringify(help));
    assert.equal(p.history.length, 1);
    assert.equal(p.games[0].rated, false);
    assert.ok(p.games[0].rating.delta > 0);
    assert.deepEqual(P.recordGame(p, { id: "1", own: OWN }).rating, p.rating, "analysed again: not twice");
    assert.deepEqual(P.normalizeProfile(JSON.parse(JSON.stringify(p))), p, "through the store and back");
  }
  const plain = P.recordGame(start, game("1"));
  assert.deepEqual(P.recordGame(plain, { id: "1", own: OWN }).rating, plain.rating);
});

await test("own moves: however many games, the estimate is never as sure as after results", () => {
  assert.ok(after(12, 12, 60).rating[19].sigma >= M.SURE);
});

await test("own moves: counted again, the step is taken back and made again; after a later game it stays", () => {
  const start = P.newProfile({ rank: 20 });
  const base = rateBase(start, 19);
  let p = P.recordGame(start, game("1", { hints: 1 }));
  p = P.recordGame(p, { id: "1", own: OWN });
  assert.ok(canRerate(p, "1", base));
  const again = rerateGame(p, "1", { won: false, result: "W+1.5", base });
  assert.deepEqual(again.rating, p.rating);
  assert.equal(again.history.length, 1);
  assert.equal(again.games[0].won, false);
  assert.equal(canRerate(P.recordGame(p, game("2")), "1", base), false);
});

await test("own moves: read after a later game, that game cannot be counted again over them", () => {
  const start = P.newProfile({ rank: 20 });
  let p = P.recordGame(start, game("1", { hints: 1 }));
  const base = rateBase(p, 19);
  p = P.recordGame(p, game("2"));
  assert.ok(canRerate(p, "2", base));
  p = P.recordGame(p, { id: "1", own: OWN });
  assert.equal(p.history.length, 2);
  assert.equal(canRerate(p, "2", base), false);
  assert.equal(canRerate(P.normalizeProfile(JSON.parse(JSON.stringify(p))), "2", base), false, "also after a restart");
  assert.deepEqual(rerateGame(p, "2", { won: false, result: "W+1.5", base }), p);
});
