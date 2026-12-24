/**
 * The whole-board questions (content/whole-board.json, made by
 * scripts/make-whole-board.mjs) and the kinds of whole-board mistake they
 * and the review share.
 *
 * A costly move that matches no tactic still has a kind: how the better
 * move, the move played and the opponent's last move lie to each other.
 * That can be read off the board, so it is always true, and it says what to
 * practise; why the better move is better is another matter (moment-why.js),
 * and is said only where a fact carries it.
 *
 * Pure: no DOM, no engine, no app state.
 */
import { parseVertex } from "../katago.js";
import { Game } from "../rules.js";

/**
 * The kinds, in the order they are read:
 *   local      the right place, another point of it
 *   answer     the opponent's last move had to be answered
 *   elsewhere  the opponent's last move was answered, and need not have been
 *   direction  the biggest point was on another side of the board
 */
export const WHOLE_THEMES = ["local", "answer", "elsewhere", "direction"];
export const isWholeTheme = (id) => WHOLE_THEMES.includes(id);

/** Boards on which "elsewhere" means something. */
const WHOLE_FROM = 13;
const LOCAL = 4;
const REPLY = 4;
const AWAY = 6;

const far = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/** The kind of a costly move: `last` is the opponent's move before it (null: none, or a pass). */
export function wholeTheme({ size, best, played, last = null }) {
  if (size < WHOLE_FROM || !best || best.pass || !played || played.pass) return null;
  if (far(best, played) <= LOCAL) return "local";
  if (last && !last.pass) {
    if (far(best, last) <= REPLY && far(played, last) >= AWAY) return "answer";
    if (far(played, last) <= REPLY && far(best, last) >= AWAY) return "elsewhere";
  }
  return "direction";
}

/** Moves as the content keeps them: two letters each, Black first ("pddp" is Q16, D4). */
const LETTERS = "abcdefghijklmnopqrstuvwxyz";
export const packMoves = (list) => list.map((p) => LETTERS[p.x] + LETTERS[p.y]).join("");
export const unpackMoves = (s) => (s.match(/../g) || []).map((m) => ({ x: LETTERS.indexOf(m[0]), y: LETTERS.indexOf(m[1]) }));

/** The position of a question, with its moves behind it. */
export function questionGame(q) {
  const game = new Game({ size: 19, rules: "japanese", komi: 6.5 });
  for (const m of unpackMoves(q.moves)) game.play(m.x, m.y);
  return game;
}

/** The colour to play in a question. */
export const toPlay = (q) => (q.moves.length % 4 ? -1 : 1);

/**
 * The lettered points of a question as the board shows them:
 * [{ letter, x, y, behind, line, best }], `behind` the points it is behind the
 * best (0 for the best itself). The content lists the best first; the order
 * on the board follows the id and how often it was tried, so a review asks
 * for the point, not for the letter remembered.
 */
export function lettered(q, tries = 0) {
  let h = 2166136261 ^ tries;
  for (const ch of q.id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const list = q.choices.map((label, i) => ({ ...parseVertex(label, 19), behind: q.behind[i], line: (q.lines[i] || []).map((v) => parseVertex(v, 19)), best: i === 0 }));
  for (let i = list.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 13), 1540483477) >>> 0;
    const j = h % (i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list.map((c, i) => ({ letter: "ABCD"[i], ...c }));
}

/** A choice and the moves expected after it, numbered for the board. */
export function lineOf(choice, color) {
  return [{ x: choice.x, y: choice.y }, ...choice.line].map((m, i) => ({ ...m, c: i % 2 ? -color : color, n: i + 1 })).filter((m) => !m.pass);
}
