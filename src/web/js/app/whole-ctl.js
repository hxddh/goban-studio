/**
 * Whole-board questions (play/whole-board.js): a position of a whole game
 * and three or four lettered points; which is the biggest? One choice, then
 * how many points each of them is behind the best, and the moves expected
 * after each on the board.
 *
 * A question is a problem of the bank (content/bank.js): practice-ctl opens
 * it, and its record, reviews, Next and Back are a problem's.
 */
import { coordLabel, formatPoints } from "../rules.js";
import { t } from "../i18n.js";
import * as Audio from "../audio.js";
import { lettered, questionGame, toPlay } from "../play/whole-board.js";
import { dismissToastKey, state, toast, update } from "./store.js";

export const isWhole = (def) => def?.topic === "whole";

/** The state of a question on the board (practice.problem, with `whole` in place of a puzzle). */
export function wholeState(def, tries) {
  const game = questionGame(def);
  return { whole: { game, color: toPlay(def), choices: lettered(def, tries) }, status: "open", picked: null, shown: null, answer: null, openedAt: Date.now() };
}

/**
 * Answer with the choice at `i` (of whole.choices). The first answer counts;
 * after it a choice only shows its line. `record` is practice-ctl's.
 */
export function pickChoice(P, i, record) {
  const c = P?.whole?.choices[i];
  if (!c) return;
  P.shown = i;
  if (P.status !== "open") return update();
  dismissToastKey("whole");
  P.picked = i;
  P.status = c.best ? "won" : "answer";
  if (c.best) {
    Audio.stone(false);
    Audio.correct?.();
  } else {
    Audio.wrong?.();
    P.shown = P.whole.choices.findIndex((x) => x.best);
  }
  record(P, c.best);
  update();
}

/** A stone on the board answers when it is on a lettered point. */
export function playChoice(P, x, y, record) {
  const i = P.whole.choices.findIndex((c) => c.x === x && c.y === y);
  if (i < 0) {
    if (P.status === "open") toast(t("whole.onlyLetters"), "info", 0, { key: "whole", replace: true });
    return;
  }
  pickChoice(P, i, record);
}

/** The answer without a try. */
export function showBest(P, record) {
  P.shown = P.whole.choices.findIndex((c) => c.best);
  P.status = "answer";
  record(P, false);
  update();
}

/** "R14", and how far behind the best it is in words. */
export const choicePoint = (c) => coordLabel(c.x, c.y, 19);
export const choiceBehind = (c) => (c.best ? t("whole.best") : t("whole.behind", [formatPoints(Math.round(c.behind * 2) / 2)]));

/** What the answer says, in one sentence. */
export function wholeVerdict(P) {
  if (P?.status !== "won" && P?.status !== "answer") return "";
  const best = P.whole.choices.find((c) => c.best);
  const mine = P.whole.choices[P.picked];
  if (mine?.best) return t("whole.right", [choicePoint(best)]);
  return mine ? t("whole.wrong", [choicePoint(best), formatPoints(Math.round(mine.behind * 2) / 2)]) : t("whole.answer", [choicePoint(best)]);
}

export const wholeOpen = () => state.practice.view === "problem" && !!state.practice.problem?.whole;
