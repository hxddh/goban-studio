/**
 * The board of a page that is not a game, a review or a problem being
 * solved (docs/design.md §3): the same board, in the same place, showing
 * what the page is about — the game to go on with, the next problem, the
 * record the pointer is on. It takes no move by itself; `onPlay` lets a
 * first stone on it start what it shows.
 *
 *   bareBoard(size)            an empty board
 *   openingBoard(size, handicap)  a game before its first move
 *   gameBoard(game)            a game as it stands
 *   recordBoard(thumb, size)   a record's stored picture ("b/w/." a point)
 *   problemBoard(def)          a problem as its first showing will be
 *   lessonBoard(lesson)        a lesson's first position
 *   mistakeBoard(m)            one of your own moves to find a better one for
 *
 * Each returns a BoardView model patch (board.js), or null when there is
 * nothing to show yet (its content has not arrived).
 */
import * as S from "../solver.js";
import { BLACK, handicapPoints } from "../rules.js";
import { loadSGF } from "../sgf.js";
import { lettered, questionGame, toPlay } from "../play/whole-board.js";
import { state } from "./store.js";
import * as C from "./controller.js";
import { Board } from "./parts.jsx";

/** A picture of a position: nothing on it but the stones, and no move to be made. */
function still(size, board, more = {}) {
  const s = state.settings;
  return {
    size,
    board,
    lastMove: null,
    marks: [],
    ownership: null,
    territory: null,
    deadStones: [],
    variation: null,
    moveNumbers: null,
    showCoords: s.coords,
    coordsAround: s.coordsAround,
    tall: s.tallBoard,
    view: null,
    ghost: null,
    hoverColor: null,
    interactive: false,
    ...more,
  };
}

/** A window of a board has no coordinates; a whole one has them as every board has, so its lines stay where they are from page to page. */
export function windowed(view) {
  return { view, showCoords: !view && state.settings.coords, coordsAround: state.settings.coordsAround, tall: state.settings.tallBoard };
}

export function bareBoard(size) {
  return still(size, Array.from({ length: size }, () => new Array(size).fill(0)));
}

/** A board as a game with `handicap` stones begins on it. */
export function openingBoard(size, handicap = 0) {
  const model = bareBoard(size);
  if (handicap >= 2) for (const [x, y] of handicapPoints(size, handicap)) model.board[y][x] = BLACK;
  return model;
}

export function gameBoard(game) {
  // A rated game with a clock keeps its position to itself while its clock stands still.
  if (C.hiddenAway(state.game) && state.game.game === game) return bareBoard(game.size);
  return still(game.size, game.current.board.signMap, { lastMove: game.current.move });
}

export function recordBoard(thumb, size, lastMove = null) {
  if (typeof thumb !== "string" || thumb.length !== size * size) return null;
  const board = Array.from({ length: size }, (_, y) => Array.from(thumb.slice(y * size, (y + 1) * size), (c) => (c === "b" ? 1 : c === "w" ? -1 : 0)));
  return still(size, board, { lastMove });
}

/** A problem's window and stones, with its key stones marked, exactly as it opens. */
export function problemBoard(def, playable = false) {
  if (def?.topic === "whole" && def.moves) {
    const game = questionGame(def);
    const marks = lettered(def, state.profile.problems?.[def.id]?.tries || 0).map((c) => ({ x: c.x, y: c.y, type: "label", label: c.letter, tone: "accent" }));
    return still(19, game.current.board.signMap, { lastMove: game.current.move, marks, ...(playable ? { interactive: true, hoverColor: toPlay(def) } : {}) });
  }
  if (!Array.isArray(def?.diagram)) return null;
  const pz = S.createPuzzle(C.shownDef(def));
  const board = S.signMap(pz, S.initialState(pz));
  const marks = pz.keys.filter((k) => board[k.y][k.x] === pz.keyColor).map((k) => ({ x: k.x, y: k.y, type: "triangle" }));
  return still(pz.size, board, { marks, ...windowed(pz.view), ...(playable ? { interactive: true, hoverColor: pz.userColor } : {}) });
}

/** (Null for a lesson that opens on words alone.) */
export function lessonBoard(lesson) {
  const step = (lesson?.steps || []).find((s) => s.kind === "problem" || s.board);
  const cur = step && C.buildStep(step);
  if (!cur?.pz) return null;
  const board = cur.kind === "problem" ? S.signMap(cur.pz, S.initialState(cur.pz)) : cur.pz.board;
  return still(cur.pz.size, board, windowed(cur.pz.view));
}

export function mistakeBoard(m) {
  try {
    const { game } = loadSGF(m.sgf);
    const line = game.mainLine();
    const node = line[Math.max(0, Math.min(line.length - 1, m.index - 1))];
    return still(game.size, node.board.signMap, { lastMove: node.move, hoverColor: m.color || BLACK });
  } catch (_) {
    return null;
  }
}

/** The board of the page. After the text in the document, so the page's words and actions come first for the keyboard. */
export function StageBoard({ model, label = undefined, onPlay = undefined }) {
  return (
    <section class="stage still" aria-label={label}>
      <Board model={model || bareBoard(19)} onPlay={onPlay} />
    </section>
  );
}
