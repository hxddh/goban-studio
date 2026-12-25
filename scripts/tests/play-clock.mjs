/**
 * Play: the clocks.
 */
import { test, assert, formatClock, moveMade, newClock, tick } from "./helpers.mjs";
import { clockTime, isTimeControl, parseTime, timeWord } from "../../src/web/js/model/clock.js";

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

await test("a time control is one word; anything out of range is none", () => {
  assert.deepEqual(parseTime("byo1200+5x20"), { kind: "byo", main: 1200, periods: 5, period: 20, inc: 0 });
  assert.equal(parseTime("byoyomi", 9).main, 180);
  for (const w of ["none", "move30", "byo600+3x30", "fis300+10"]) assert.equal(timeWord(parseTime(w)), w);
  for (const w of ["", "fis300+0", "byo600+99x30", "byo1e9+3x30", "move4", "move30 ", null, 7]) assert.equal(parseTime(w), null, String(w));
  assert.ok(isTimeControl("none") && isTimeControl("byoyomi") && !isTimeControl("sudden"));
});

await test("Fischer adds its seconds after every move and flags at zero", () => {
  let c = newClock("fis60+10");
  c = moveMade(tick(c, 1, 25).clock, 1);
  assert.equal(c.b.left, 45);
  assert.equal(c.w.left, 60);
  const r = tick(c, 1, 41.5);
  assert.equal(r.flagged, false);
  assert.equal(r.tickSecond, 4);
  assert.equal(tick(c, 1, 46).flagged, true);
});

await test("a clock saved by an older version goes on as it was", () => {
  const old = { mode: "byoyomi", b: { main: 180, periods: 3, left: 4, inByo: false }, w: { main: 180, periods: 2, left: 12, inByo: true }, running: null };
  assert.equal(clockTime(old).main, 180);
  assert.equal(tick(old, 1, 5).enteredByo, true);
  assert.equal(moveMade(old, -1).w.left, 30);
  assert.equal(moveMade({ mode: "move30", b: { left: 3, inByo: false }, w: { left: 30 } }, 1).b.left, 30);
});
