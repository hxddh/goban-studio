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

await test("own moves: the player's own, without passes and helped ones; what was taken back counts at what it cost", () => {
  assert.deepEqual(M.ownMoves(losses(2), { color: BLACK }), { loss: 2, n: 20 });
  assert.equal(M.ownMoves(losses(2), { color: WHITE }).loss, 9);
  // Move 1 had a hint, move 3 was a blunder of 11 taken back after the warning.
  assert.deepEqual(M.ownMoves(losses(2), { color: BLACK, aided: { 1: null, 3: 11 } }), { loss: +((18 * 2 + 11) / 19).toFixed(3), n: 19 });
  // One disaster is a blunder like another, a move better than expected costs nothing.
  const odd = losses(2);
  odd[0].loss = 80;
  odd[2].loss = -3;
  assert.equal(M.ownMoves(odd, { color: BLACK }).loss, (12 + 18 * 2) / 20);
  assert.equal(M.ownMoves(losses(2).slice(0, 2 * M.MIN_OWN - 2), { color: BLACK }), null, "too few");
  assert.equal(M.ownMoves(losses(2).map((m) => ({ ...m, move: { ...m.move, pass: true } })), { color: BLACK }), null);
});

await test("own moves: the more they give away the weaker the reading, on every board, between the weakest and the strongest measured", () => {
  for (const size of P.SIZES) {
    const ranks = [0.1, 0.8, 1.5, 2.5, 4, 6, 12].map((loss) => M.rankOfOwn({ loss }, size));
    assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b), String(size));
    assert.ok(ranks[0] >= 1 && ranks.at(-1) <= 20 && ranks.at(-1) > ranks[0] + 8, `${size}: ${ranks}`);
  }
});

await test("own moves: a helped game moves the level by them, once, whoever won; a plain game goes by its result", () => {
  const start = P.newProfile({ rank: 25 });
  for (const help of [{ hints: 1 }, { undos: 2 }, { taught: 1 }]) {
    let p = P.recordGame(start, game("1", { ...help, won: false }));
    assert.deepEqual([p.rating, p.history, p.games[0].rated], [start.rating, [], false], "the result says nothing");
    p = P.recordGame(p, { id: "1", own: { loss: 2, n: 60 } });
    assert.ok(P.estimate(p).rank < 25, JSON.stringify(help));
    assert.equal(p.history.length, 1);
    assert.equal(p.games[0].rated, false);
    assert.ok(p.games[0].rating.delta > 0);
    assert.deepEqual(P.recordGame(p, { id: "1", own: { loss: 2, n: 60 } }).rating, p.rating, "analysed again: not twice");
    assert.deepEqual(P.normalizeProfile(JSON.parse(JSON.stringify(p))), p, "through the store and back");
  }
  const plain = P.recordGame(start, game("1"));
  assert.deepEqual(P.recordGame(plain, { id: "1", own: { loss: 0.2, n: 60 } }).rating, plain.rating);
});

await test("own moves: as weak as the weakest measured is no news of someone weaker; the estimate is never as sure as after results", () => {
  let p = P.newProfile({ rank: 27 });
  p = P.recordGame(p, game("1", { hints: 1, own: { loss: 12, n: 60 } }));
  assert.equal(P.estimate(p).rank, 27);
  assert.equal(P.estimate(p).games, 1);
  p = P.newProfile({ rank: 12 });
  const mu = p.rating[19].mu;
  p = P.recordGame(p, game("1", { hints: 1, own: { loss: 12, n: 60 } }));
  assert.ok(p.rating[19].mu < mu, "someone stronger is taken down by it");
  for (let i = 2; i <= 40; i++) p = P.recordGame(p, game(String(i), { hints: 1, own: { loss: 3, n: 60 } }));
  assert.ok(p.rating[19].sigma >= M.SURE - 1e-9, String(p.rating[19].sigma));
});

await test("own moves: counted again, the step is taken back and made again; after a later game it stays", () => {
  const start = P.newProfile({ rank: 20 });
  const base = rateBase(start, 19);
  let p = P.recordGame(start, game("1", { hints: 1 }));
  p = P.recordGame(p, { id: "1", own: { loss: 1.5, n: 60 } });
  assert.ok(canRerate(p, "1", base));
  const again = rerateGame(p, "1", { won: false, result: "W+1.5", base });
  assert.deepEqual(again.rating, p.rating);
  assert.equal(again.history.length, 1);
  assert.equal(again.games[0].won, false);
  assert.equal(canRerate(P.recordGame(p, game("2")), "1", base), false);
});
