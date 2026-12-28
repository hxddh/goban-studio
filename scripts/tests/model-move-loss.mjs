/**
 * Model: the level from a game with help (model/move-loss.js) — which moves
 * are the player's own, what they say, how far one game moves the
 * estimate, and that a game is read once and its result never.
 */
import { test, assert, BLACK, WHITE } from "./helpers.mjs";
import * as M from "../../src/web/js/model/move-loss.js";
import * as P from "../../src/web/js/model/player.js";
import { canRerate, rateBase, rerateGame } from "../../src/web/js/model/rerate.js";

const AT = 1_700_000_000_000;
const DAY = 86_400_000;
/** 20 moves of each side, every one of Black's costing `loss`. */
const losses = (loss) => Array.from({ length: 40 }, (_, i) => ({ index: i + 1, loss: i % 2 ? 9 : loss, move: { color: i % 2 ? WHITE : BLACK, x: i % 9, y: (i / 9) | 0 } }));
const game = (id, extra = {}) => ({ id, at: AT + Number(id) * DAY, size: 19, result: "B+R", won: true, moves: 120, color: BLACK, level: "10k", ...extra });

await test("own moves: the player's own, without passes, helped ones and those of a decided game; what was taken back counts at what it cost", () => {
  const level = Array(41).fill({ scoreLead: 0 });
  const read = (l, of = {}, points = level) => M.ownMoves(l, points, { color: BLACK, ...of });
  assert.deepEqual(read(losses(1)), { loss: 1, n: 20 });
  assert.equal(read(losses(1), { color: WHITE }).loss, 2, "a blunder of nine counts for two");
  // Move 1 had a hint, move 3 was a blunder of 11 taken back after the warning.
  assert.deepEqual(read(losses(1), { aided: { 1: null, 3: 11 } }), { loss: +((18 + 2) / 19).toFixed(3), n: 19 });
  const better = losses(1);
  better[2].loss = -3;
  assert.equal(read(better).loss, 19 / 20, "a move better than expected costs nothing");
  assert.equal(read(losses(1).slice(0, 2 * M.MIN_OWN - 2)), null, "too few");
  assert.equal(read(losses(1).map((m) => ({ ...m, move: { ...m.move, pass: true } }))), null);
  assert.equal(read(losses(1), {}, level.map((p, i) => ({ scoreLead: i < 10 ? 0 : -45 }))), null, "lost long ago");
});

/** `games` helped games of someone who gives away what a player of `rank` does. */
const after = (start, rank, games, size = 19) => {
  const loss = M.expectedLoss(P.gorToTheta(P.rankToRating(rank)), size);
  let p = P.newProfile({ rank: start });
  for (let i = 1; i <= games; i++) p = P.recordGame(p, game(String(i), { size, hints: 1, own: { loss, n: size === 9 ? 22 : 80 } }));
  return p;
};

await test("own moves: the level goes to where such moves are usual, up or down, on every board, and stops there", () => {
  for (const size of P.SIZES)
    for (const [said, really] of [[25, 18], [10, 15], [20, 8]]) {
      const off = (n) => Math.abs(P.estimate(after(said, really, n, size), { size }).rank - really);
      assert.ok(off(5) < Math.abs(said - really), `${size} ${said} ${really}: nearer after five`);
      assert.ok(off(10) <= 3 || size === 9, `${size} ${said} ${really}: ${off(10)} off after ten`);
      assert.ok(off(40) <= 1, `${size} ${said} ${really}: ${off(40)} off after forty`);
    }
});

await test("own moves: a helped game moves the level by them, once, whoever won; a plain game goes by its result", () => {
  const start = P.newProfile({ rank: 25 });
  for (const help of [{ hints: 1 }, { undos: 2 }, { taught: 1 }]) {
    let p = P.recordGame(start, game("1", { ...help, won: false }));
    assert.deepEqual([p.rating, p.history, p.games[0].rated], [start.rating, [], false], "the result says nothing");
    p = P.recordGame(p, { id: "1", own: { loss: 0.8, n: 60 } });
    assert.ok(P.estimate(p).rank < 25, JSON.stringify(help));
    assert.equal(p.history.length, 1);
    assert.equal(p.games[0].rated, false);
    assert.ok(p.games[0].rating.delta > 0);
    assert.deepEqual(P.recordGame(p, { id: "1", own: { loss: 0.8, n: 60 } }).rating, p.rating, "analysed again: not twice");
    assert.deepEqual(P.normalizeProfile(JSON.parse(JSON.stringify(p))), p, "through the store and back");
  }
  const plain = P.recordGame(start, game("1"));
  assert.deepEqual(P.recordGame(plain, { id: "1", own: { loss: 0.2, n: 60 } }).rating, plain.rating);
});

await test("own moves: however many games, the estimate is never as sure as after results", () => {
  assert.ok(after(12, 12, 60).rating[19].sigma >= M.SURE);
});

await test("own moves: counted again, the step is taken back and made again; after a later game it stays", () => {
  const start = P.newProfile({ rank: 20 });
  const base = rateBase(start, 19);
  let p = P.recordGame(start, game("1", { hints: 1 }));
  p = P.recordGame(p, { id: "1", own: { loss: 0.8, n: 60 } });
  assert.ok(canRerate(p, "1", base));
  const again = rerateGame(p, "1", { won: false, result: "W+1.5", base });
  assert.deepEqual(again.rating, p.rating);
  assert.equal(again.history.length, 1);
  assert.equal(again.games[0].won, false);
  assert.equal(canRerate(P.recordGame(p, game("2")), "1", base), false);
});
