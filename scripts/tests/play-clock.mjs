/**
 * Play: the clocks.
 */
import { test, assert, formatClock, moveMade, newClock, tick } from "./helpers.mjs";

await test("per-move clock flags after 30 seconds and resets after a move", () => {
  let c = newClock("move30");
  let r = tick(c, 1, 29);
  assert.equal(r.flagged, false);
  c = moveMade(r.clock, 1);
  assert.equal(c.b.left, 30);
  r = tick(c, 1, 30.5);
  assert.equal(r.flagged, true);
  assert.equal(newClock("none"), null);
});

await test("byo-yomi uses main time, then periods, then flags", () => {
  let c = newClock("byoyomi");
  let r = tick(c, -1, 600);
  assert.equal(r.flagged, false);
  assert.equal(r.clock.w.inByo, true);
  assert.equal(r.enteredByo, true);
  r = tick(r.clock, -1, 31); // one period used
  assert.equal(r.clock.w.periods, 2);
  r = tick(r.clock, -1, 61);
  assert.equal(r.flagged, true);
  assert.equal(formatClock({ left: 75 }), "1:15");
});

await test("byo-yomi scales main time by board size and signals final 5 seconds", () => {
  assert.equal(newClock("byoyomi", 9).b.left, 180);
  assert.equal(newClock("byoyomi", 13).b.left, 300);
  assert.equal(newClock("byoyomi", 19).b.left, 600);
  let c = newClock("move30");
  let r = tick(c, 1, 24.4);
  assert.equal(r.tickSecond, null);
  r = tick(r.clock, 1, 0.8); // 5.6 -> 4.8: crosses into 5s left
  assert.equal(r.tickSecond, 5);
  r = tick(r.clock, 1, 0.2); // 4.8 -> 4.6: same integer second
  assert.equal(r.tickSecond, null);
  r = tick(r.clock, 1, 1.0); // 4.6 -> 3.6: crosses into 4s left
  assert.equal(r.tickSecond, 4);
});
