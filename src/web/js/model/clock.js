/**
 * Game clocks. Pure state transitions; the controller ticks them.
 *
 * A time control is one word, kept in the settings and in a saved clock:
 *
 *   none        no clock
 *   move30      30 seconds for every move (sudden death per move)
 *   byo600+3x30 main time in seconds, then periods × seconds (Japanese byo-yomi)
 *   fis600+10   main time in seconds, and seconds added after every move (Fischer)
 *
 * `byoyomi` alone is byo-yomi with the main time that suits the board, as
 * older settings have it.
 */

/** Main time for Japanese byo-yomi scaled to the board (9×9: 3m, 13×13: 5m, 19×19: 10m). */
export function byoyomiMain(size = 19) {
  return size <= 9 ? 180 : size <= 13 ? 300 : 600;
}

/** What each part of a time control may be: [least, most, step]. Times in seconds. */
export const TIME_RANGE = {
  move: [5, 120, 5],
  main: [60, 5400, 60],
  periods: [1, 10, 1],
  period: [10, 60, 5],
  inc: [5, 60, 5],
};
/** @type {(v: number, range: number[]) => boolean} */
const within = (v, [lo, hi]) => Number.isInteger(v) && v >= lo && v <= hi;

/**
 * A time control's parts, or null for no clock (and for anything that is
 * not a time control): { kind: "move" | "byo" | "fis", main, periods, period, inc }.
 */
export function parseTime(text, size = 19) {
  const s = text === "byoyomi" ? `byo${byoyomiMain(size)}+3x30` : String(text ?? "");
  let m = /^move(\d+)$/.exec(s);
  if (m) return within(+m[1], TIME_RANGE.move) ? { kind: "move", main: 0, periods: 1, period: +m[1], inc: 0 } : null;
  m = /^byo(\d+)\+(\d+)x(\d+)$/.exec(s);
  if (m) return within(+m[1], TIME_RANGE.main) && within(+m[2], TIME_RANGE.periods) && within(+m[3], TIME_RANGE.period) ? { kind: "byo", main: +m[1], periods: +m[2], period: +m[3], inc: 0 } : null;
  m = /^fis(\d+)\+(\d+)$/.exec(s);
  if (m) return within(+m[1], TIME_RANGE.main) && within(+m[2], TIME_RANGE.inc) ? { kind: "fis", main: +m[1], periods: 1, period: 0, inc: +m[2] } : null;
  return null;
}

/** The word for a time control's parts. */
export function timeWord(tc) {
  if (!tc) return "none";
  return tc.kind === "move" ? `move${tc.period}` : tc.kind === "byo" ? `byo${tc.main}+${tc.periods}x${tc.period}` : `fis${tc.main}+${tc.inc}`;
}

/** Whether a stored value is a time control (settings.js). */
export const isTimeControl = (text) => text === "none" || !!parseTime(text);

/**
 * The parts of a clock's time control. An older saved clock has the
 * word `byoyomi` and its main time in each side.
 */
export function clockTime(clock) {
  if (!clock) return null;
  if (clock.mode === "byoyomi") return parseTime(`byo${clock.b?.main || 600}+3x30`);
  return parseTime(clock.mode);
}

export function newClock(mode, size = 19) {
  const tc = parseTime(mode, size);
  if (!tc) return null;
  const side = () => ({ main: tc.main, periods: tc.periods, left: tc.main > 0 ? tc.main : tc.period, inByo: tc.kind === "move" });
  return { mode: timeWord(tc), b: side(), w: side(), running: null };
}

/** Advance the clock of `color` (1 black, -1 white) by `dt` seconds. */
export function tick(clock, color, dt) {
  const tc = clockTime(clock);
  if (!tc) return { clock, flagged: false, enteredByo: false, tickSecond: null };
  const key = color > 0 ? "b" : "w";
  const prev = clock[key];
  const s = { ...prev };
  const prevCeil = Math.ceil(prev.left);
  const wasByo = prev.inByo;
  s.left -= dt;
  let flagged = false;
  let enteredByo = false;
  while (s.left <= 0 && !flagged) {
    if (tc.kind === "byo" && !s.inByo) {
      s.inByo = true;
      enteredByo = true;
      s.left += tc.period;
    } else if (tc.kind === "byo" && s.periods > 1) {
      s.periods -= 1;
      s.left += tc.period;
    } else {
      s.left = 0;
      flagged = true;
    }
  }
  const nowCeil = Math.ceil(s.left);
  // The last five seconds are counted out where running out of them loses something.
  const counts = wasByo || tc.kind !== "byo";
  const tickSecond = !flagged && !enteredByo && counts && nowCeil < prevCeil && nowCeil >= 1 && nowCeil <= 5 ? nowCeil : null;
  return { clock: { ...clock, [key]: s }, flagged, enteredByo, tickSecond };
}

/** A move was made by `color`: the period starts again, or the increment is added. */
export function moveMade(clock, color) {
  const tc = clockTime(clock);
  if (!tc) return clock;
  const key = color > 0 ? "b" : "w";
  const s = { ...clock[key] };
  if (tc.kind === "fis") s.left += tc.inc;
  else if (tc.kind === "move" || s.inByo) s.left = tc.period;
  return { ...clock, [key]: s };
}

export function formatClock(side) {
  if (!side) return "";
  const t = Math.max(0, Math.ceil(side.left));
  const m = Math.floor(t / 60);
  const sec = String(t % 60).padStart(2, "0");
  return `${m}:${sec}`;
}
