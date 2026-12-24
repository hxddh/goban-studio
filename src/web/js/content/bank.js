/**
 * The problem bank as the app reads it: the solver-proved problems
 * (problems.js, graded in problem-grades.json) and the whole-board
 * questions (whole-board.json, made by scripts/make-whole-board.mjs), which
 * are problems of the topic "whole": the same record, reviews, grades and
 * daily path, another way to answer (app/whole-ctl.js).
 */
import { PROBLEMS as PROVED, SHAPES, THEMES } from "./problems.js";
import PROVED_GRADES from "./problem-grades.json" with { type: "json" };
import QUESTIONS from "./whole-board.json" with { type: "json" };

export { SHAPES, THEMES };
/** @type {any[]} */
export const PROBLEMS = [...PROVED, ...QUESTIONS.map(({ grade: _, ...q }) => ({ topic: "whole", goal: "whole", ...q }))];
/** @type {Record<string, any>} */
export const GRADES = { ...PROVED_GRADES, ...Object.fromEntries(QUESTIONS.map((q) => [q.id, { grade: q.grade }])) };
