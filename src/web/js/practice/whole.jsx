/**
 * A whole-board question on the page: the lettered points on the board, the
 * same letters as rows beside it; once answered, how far behind the best
 * each one is, and the line of the one chosen.
 */
import { t } from "../i18n.js";
import { state } from "../app/store.js";
import * as C from "../app/controller.js";
import { lineOf } from "../play/whole-board.js";

/** The board of a question: letters while it is open; then the shown choice's line, the other letters beside it. */
export function wholeModel(P) {
  const { game, color, choices } = P.whole;
  const done = P.status !== "open";
  const shown = done ? choices[P.shown] : null;
  const line = shown ? lineOf(shown, color) : null;
  const taken = new Set((line || []).map((m) => `${m.x},${m.y}`));
  const marks = choices
    .filter((c) => !taken.has(`${c.x},${c.y}`))
    .map((c, i) => ({ x: c.x, y: c.y, type: "label", label: c.letter, tone: !done ? "accent" : c.best ? "good" : choices[P.picked] === c ? "bad" : undefined, i }));
  return {
    size: game.size,
    board: game.current.board.signMap,
    lastMove: line ? null : game.current.move,
    marks,
    variation: line,
    view: null,
    showCoords: state.settings.coords, coordsAround: state.settings.coordsAround, tall: state.settings.tallBoard,
    hoverColor: color,
    interactive: !done,
  };
}

/** The choices as rows: a way to answer from the keyboard, then what each is worth. */
export function WholeChoices({ P }) {
  const done = P.status !== "open";
  return (
    <ul class={`group whole-choices ${done ? "done" : ""}`} aria-label={t("whole.choices")}>
      {P.whole.choices.map((c, i) => (
        <li>
          <button type="button" class={`group-row whole-choice ${done && c.best ? "best" : ""} ${done && P.shown === i ? "on" : ""}`} aria-pressed={done ? P.shown === i : undefined} onClick={() => C.pickWhole(i)}>
            <b class="whole-letter">{c.letter}</b>
            <span class="gr-text">
              <strong>{C.choicePoint(c)}</strong>
              {done && P.picked === i && <span>{t("whole.yours")}</span>}
            </span>
            {done && <span class="row-count">{C.choiceBehind(c)}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}
