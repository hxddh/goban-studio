/**
 * Play: the verdict on a move (play/verdict.js) — the points it lost
 * against the best move, and the word for them; the same threshold as the
 * teaching warning.
 */
import { test, assert } from "./helpers.mjs";
import { SLACK_FROM, blunderFrom, mistakeFrom, moveLoss, tallyVerdicts, teachingPause, worthStopping, REST, SMALL_BAR, verdictOf } from "../../src/web/js/play/verdict.js";

await test("play verdict: the loss is the best move's lead minus the lead after the move, for the mover", () => {
  const before = { moves: [{ scoreLead: 3 }] };
  assert.equal(moveLoss(before, { scoreLead: 1 }, 1), 2, "Black lost two points");
  assert.equal(moveLoss(before, { scoreLead: 5 }, -1), 2, "White gained Black two: White lost two");
  assert.equal(moveLoss({ moves: [] }, { scoreLead: 1 }, 1), null, "no best move, nothing to say");
  assert.equal(moveLoss(before, { scoreLead: NaN }, 1), null);
});

await test("play verdict: the game's tally counts only the moves it kept, not one taken back", () => {
  // Moves 1 and 3 are on the main line; move "2b" was a mistake that was taken back.
  const line = [{ id: "root" }, { id: "1" }, { id: "2" }, { id: "3" }];
  const verdicts = { 1: 0.5, "2b": 9, 3: 2 };
  assert.deepEqual(tallyVerdicts(line, verdicts, 15), { good: 1, slack: 1, mistake: 0 });
  assert.deepEqual(tallyVerdicts(line, null, 15), { good: 0, slack: 0, mistake: 0 });
});

await test("play verdict: good below 1.5 points, slack from 1.5, a mistake at the teaching warning's threshold", () => {
  assert.equal(verdictOf(0, 15), "good");
  assert.equal(verdictOf(-2, 15), "good", "better than the engine's first choice is still good");
  assert.equal(verdictOf(SLACK_FROM, 15), "slack");
  assert.equal(verdictOf(3.9, 15), "slack");
  assert.equal(verdictOf(4, 15), "mistake");
  assert.equal(mistakeFrom(15), 4, "15 kyu");
  assert.equal(mistakeFrom(25), 4);
  assert.equal(mistakeFrom(8), 6, "8 kyu: wider");
  assert.equal(mistakeFrom(-2), 6, "3 dan");
  assert.equal(verdictOf(5, 8), "slack", "wider for the rank the warning is wider for");
  assert.equal(verdictOf(null, 15), null);
});

await test("play verdict: a teaching game pauses only on a move that changes the game; smaller mistakes wait for the review", () => {
  assert.equal(blunderFrom(15), 8);
  assert.equal(blunderFrom(5), 12);
  // A slack move or a plain mistake while the game stays as it was: no pause.
  assert.equal(teachingPause(2, 15, 3), false, "slack");
  assert.equal(teachingPause(5, 15, 12), false, "a mistake, still well ahead");
  assert.equal(teachingPause(5, 15, -10), false, "a mistake, already behind");
  // A blunder always pauses.
  assert.equal(teachingPause(8, 15, 20), true);
  assert.equal(teachingPause(11, 5, 30), false, "below a stronger player's blunder");
  assert.equal(teachingPause(12, 5, 30), true);
  // A mistake that turns a winning game into a losing one pauses.
  assert.equal(teachingPause(7, 15, 4), true, "ahead by 4, behind by 3 after it");
  assert.equal(teachingPause(5, 15, 1), false, "an even game before it: it was not won yet");
  assert.equal(teachingPause(5, 15, 3), false, "an even game after it: it is not lost yet");
  assert.equal(teachingPause(5, 15, null), false, "no lead known");
});

await test("play verdict: on a small board a teaching game stops for the first big blunder, a worse one, or after a good few moves", () => {
  const stops = [{ at: 4, loss: 14 }];
  const at = (n, loss, size = 9) => worthStopping(loss, { size, at: n, stops });
  assert.equal(worthStopping(SMALL_BAR, { size: 9, at: 4 }), true, "the first");
  assert.equal(worthStopping(SMALL_BAR - 0.5, { size: 13, at: 4 }), false, "not big enough for a small board");
  assert.equal(at(8, 13), false);
  assert.equal(at(8, 14), false);
  assert.equal(at(8, 15), true, "a worse one than before");
  assert.equal(at(4, 12), true, "the same move tried again");
  assert.equal(worthStopping(30, { size: 9, at: 4, stops: [...stops, { at: 4, loss: 13 }] }), false, "once more, not until it is a good one");
  assert.equal(at(4 + 2 * REST - 2, 13), false);
  assert.equal(at(4 + 2 * REST, 13), true, "after a rest");
  assert.equal(at(2, 13), true, "a stop later than this position (undone since) does not count");
  assert.equal(at(8, 13, 13), false);
  assert.equal(at(8, 9, 19), true, "the full board has room for each");
});
