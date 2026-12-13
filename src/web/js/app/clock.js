/**
 * Game clocks. Pure state transitions; the controller ticks them.
 *
 * Modes:
 *   none      — no clock
 *   move30    — 30 seconds for every move (sudden death per move)
 *   byoyomi   — main time, then N periods of P seconds (Japanese byo-yomi)
 */
const TIME_CONTROLS = {
  none: null,
  move30: { main: 0, periods: 1, period: 30, perMove: true },
  byoyomi: { main: 600, periods: 3, period: 30, perMove: false },
};

/** Main time for Japanese byo-yomi scaled to the board (9×9: 3m, 13×13: 5m, 19×19: 10m). */
export function byoyomiMain(size = 19) {
  return size <= 9 ? 180 : size <= 13 ? 300 : 600;
}

export function newClock(mode, size = 19) {
  const tc = TIME_CONTROLS[mode];
  if (!tc) return null;
  const main = mode === "byoyomi" ? byoyomiMain(size) : tc.main;
  const side = () => ({ main, periods: tc.periods, left: tc.perMove ? tc.period : main > 0 ? main : tc.period, inByo: main === 0 });
  return { mode, b: side(), w: side(), running: null };
}

/** Advance the clock of `color` (1 black, -1 white) by `dt` seconds. */
export function tick(clock, color, dt) {
  if (!clock) return { clock, flagged: false, enteredByo: false, tickSecond: null };
  const tc = TIME_CONTROLS[clock.mode];
  const key = color > 0 ? "b" : "w";
  const prev = clock[key];
  const s = { ...prev };
  const prevCeil = Math.ceil(prev.left);
  const wasByo = prev.inByo;
  s.left -= dt;
  let flagged = false;
  let enteredByo = false;
  while (s.left <= 0 && !flagged) {
    if (!s.inByo && s.main > 0) {
      s.inByo = true;
      enteredByo = true;
      s.left += tc.period;
    } else if (s.periods > 1 && !tc.perMove) {
      s.periods -= 1;
      s.left += tc.period;
    } else {
      s.left = 0;
      flagged = true;
    }
  }
  const nowCeil = Math.ceil(s.left);
  const tickSecond = !flagged && !enteredByo && (wasByo || tc.perMove) && nowCeil < prevCeil && nowCeil >= 1 && nowCeil <= 5 ? nowCeil : null;
  return { clock: { ...clock, [key]: s }, flagged, enteredByo, tickSecond };
}

/** A move was made by `color`: reset the per-move or byo-yomi period. */
export function moveMade(clock, color) {
  if (!clock) return clock;
  const tc = TIME_CONTROLS[clock.mode];
  const key = color > 0 ? "b" : "w";
  const s = { ...clock[key] };
  if (tc.perMove || s.inByo) s.left = tc.period;
  return { ...clock, [key]: s };
}

export function formatClock(side) {
  if (!side) return "";
  const t = Math.max(0, Math.ceil(side.left));
  const m = Math.floor(t / 60);
  const sec = String(t % 60).padStart(2, "0");
  return `${m}:${sec}`;
}
