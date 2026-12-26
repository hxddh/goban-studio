/**
 * A topic of the catalog (or a basic shape): its problems as numbers, level
 * by level, and the one under the pointer or the focus on the board, with
 * its goal and the way in at the foot of the column.
 */
import { useState } from "preact/hooks";
import { t } from "../i18n.js";
import { state, update } from "../app/store.js";
import * as C from "../app/controller.js";
import { Button, GradeDots } from "../app/parts.jsx";
import { Toolbar } from "../app/chrome.jsx";
import { StageBoard, problemBoard } from "../app/stage.jsx";
import { cleanFirst, problemStatus } from "./progress.js";
import { Words } from "../app/words.jsx";

/** A problem's state in words, for its number's label. */
function statusText(status, rec) {
  if (status === "solved" && cleanFirst(rec)) return t("practice.status.clean");
  return t("practice.status." + status);
}

/**
 * One grade's problems as numbers: filled once solved, ringed when one is
 * due again, a dot under one tried and not solved. The one under the
 * pointer or the focus is on the board (`onLook`). Arrow keys move through
 * the grid (one number takes Tab), Home and End go to its ends, Enter opens.
 */
function ProblemGrid({ items, numberOf, shown, onLook }) {
  const p = state.profile;
  const now = Date.now();
  const firstOpen = Math.max(0, items.findIndex((x) => !p.problems[x.id]?.solved));
  const [at, setAt] = useState(firstOpen);
  const onKeyDown = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const cells = [...e.currentTarget.querySelectorAll(".problem-card")];
    const i = cells.indexOf(document.activeElement);
    if (i < 0) return;
    // How many the first row holds, as laid out now.
    let cols = cells.findIndex((el) => el.offsetTop !== cells[0].offsetTop);
    if (cols < 0) cols = cells.length;
    const to = { ArrowLeft: i - 1, ArrowRight: i + 1, ArrowUp: i - cols, ArrowDown: i + cols, Home: 0, End: cells.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    if (to < 0 || to >= cells.length) return;
    setAt(to);
    cells[to].focus();
  };
  return (
    <div class="problem-grid" role="group" onKeyDown={onKeyDown}>
      {items.map((x, i) => {
        const def = C.shownDef(x);
        const rec = p.problems[x.id];
        const status = problemStatus(rec, now);
        const n = numberOf(x);
        const name = C.nameKnown(x.id) ? C.tx(x.title) : "";
        const label = [name ? t("common.labelValue", [t("practice.problemN", [n]), name]) : t("practice.problemN", [n]), C.defGoalText(def), statusText(status, rec)].filter(Boolean).join(t("a11y.sentence"));
        return (
          <button
            type="button"
            class={`problem-card ${status} ${shown === x.id ? "shown" : ""}`}
            data-status={status}
            tabIndex={i === at ? 0 : -1}
            aria-label={label}
            onFocus={() => {
              setAt(i);
              onLook(x.id);
            }}
            onPointerEnter={() => onLook(x.id)}
            onClick={() => C.openProblem(x.id)}
          >
            {n}
          </button>
        );
      })}
    </div>
  );
}

/** The problem on the board of a topic page, in words, with the way in. */
function LookedAt({ def, number }) {
  const shown = C.shownDef(def);
  const rec = state.profile.problems[def.id];
  const name = C.nameKnown(def.id) ? C.tx(def.title) : "";
  return (
    <div class="looked-at">
      <p class="fine">{[t("practice.problemN", [number]), name, statusText(problemStatus(rec, Date.now()), rec)].filter(Boolean).join(" · ")}</p>
      <div class="looked-line">
        <strong>{C.defGoalText(shown)}</strong>
        <Button kind="primary" size="sm" onClick={() => C.openProblem(def.id)}>
          {t("practice.path.start")}
        </Button>
      </div>
    </div>
  );
}

export function TopicPage() {
  const topic = state.practice.topic;
  const theme = state.practice.theme;
  const shape = state.practice.shape;
  const all = shape ? C.problemsOfShape(shape) : C.problemsOfTopic(topic);
  const themes = [...new Set(all.map((x) => x.theme).filter(Boolean))];
  const list = theme ? all.filter((x) => x.theme === theme) : all;
  const p = state.profile;
  const byGrade = [1, 2, 3, 4, 5].map((g) => ({ g, items: list.filter((x) => C.gradeOf(x.id) === g) })).filter((x) => x.items.length);
  const setTheme = (th) => update((s) => (s.practice = { ...s.practice, theme: th }));
  // The board shows the problem last looked at, else the first one not solved.
  const [look, setLook] = useState(null);
  const def = list.find((x) => x.id === look) || list.find((x) => !p.problems[x.id]?.solved) || list[0];
  const numbers = new Map(all.map((x, i) => [x.id, i + 1]));
  return (
    <>
      <Toolbar crumbs={[{ label: t("nav.practice"), onClick: C.practiceHome }]} sub={shape ? t("practice.shapes") : t("practice.problems")} />
      <div class="page topic-page">
        <header class="page-head">
          <h1><Words>{shape ? C.shapeName(shape) : t("topic." + topic)}</Words></h1>
          {!shape && <p class="muted">{t("topic." + topic + ".desc")}</p>}
        </header>
        {themes.length > 1 && (
          <div class="chips theme-filter" role="radiogroup" aria-label={t("practice.themes")}>
            <button type="button" role="radio" aria-checked={!theme} class={`chip ${!theme ? "on" : ""}`} onClick={() => setTheme(null)}>
              {t("library.kind.all")}
            </button>
            {themes.map((th) => (
              <button type="button" role="radio" aria-checked={theme === th} class={`chip ${theme === th ? "on" : ""}`} onClick={() => setTheme(th)}>
                {C.themeName(th)}
              </button>
            ))}
          </div>
        )}
        {byGrade.map(({ g, items }) => {
          const solved = items.filter((x) => p.problems[x.id]?.solved).length;
          return (
            <section class="grade-section" key={`${g}:${theme || ""}`} aria-label={t("grade." + g)}>
              <h2 class="grade-head">
                <GradeDots grade={g} /> {t("grade." + g)}
                <span class="grade-band">{C.gradeBandText(g)}</span>
                <span class="row-count">{t("practice.ofN", [solved, items.length])}</span>
              </h2>
              <ProblemGrid items={items} numberOf={(x) => numbers.get(x.id)} shown={def?.id} onLook={setLook} />
            </section>
          );
        })}
        {def && <LookedAt def={def} number={numbers.get(def.id)} />}
      </div>
      <StageBoard model={def && problemBoard(def)} label={t("practice.problem")} />
    </>
  );
}
