/**
 * Practice's pages (its home is the path, practice/path.jsx, with the catalog
 * below it): lessons, problems, a topic as numbers with the problem under
 * the pointer on the board, drills of your own mistakes, and the quiet end
 * of today's session.
 *
 * A problem says only its goal until it is solved or its answer is shown;
 * its name ("Straight three", "Snapback") would be most of the answer.
 */
import { useEffect } from "preact/hooks";
import * as S from "../solver.js";
import * as Games from "../data/games.js";
import { coordLabel } from "../rules.js";
import { t, tn } from "../i18n.js";
import { state, update } from "./store.js";
import * as C from "./controller.js";
import { Board, Button, GradeDots, Stone } from "./parts.jsx";
import { Toolbar } from "./chrome.jsx";
import { StageBoard, bareBoard, windowed } from "./stage.jsx";
import { TopicPage } from "../practice/topic.jsx";
import { PracticeHome, whyText } from "../practice/path.jsx";
import { CatalogView } from "../practice/catalog.jsx";
import { cleanFirst, comesBackIn } from "../practice/progress.js";
import { WhyText } from "./review-moments.jsx";
import { CaptureView, LessonDone } from "./beginner.jsx";
import { WholeChoices, wholeModel } from "../practice/whole.jsx";
import { MistakesPage } from "../practice/mistakes.jsx";
import { Words } from "./words.jsx";

export function PracticeView() {
  const v = state.practice.view;
  if (v === "lesson") return <LessonView />;
  if (v === "problem") return <ProblemView />;
  if (v === "topic") return <TopicPage />;
  if (v === "mistake") return <MistakeView />;
  if (v === "mistakes") return <MistakesPage />;
  if (v === "dailyDone") return <SessionDone />;
  if (v === "capture") return <CaptureView />;
  if (v === "catalog") return <CatalogView />;
  return <PracticeHome />;
}

/** The toolbar's subtitle inside today's session: "Today 2 of 6". */
function sessionSub() {
  const at = C.sessionPlace();
  return at ? t("practice.session.of", [at.n, at.total]) : "";
}

/** The panel's eyebrow inside today's session: why this item is in the path. */
function SessionWhy() {
  const it = C.sessionItem();
  return it ? <span class="eyebrow">{whyText(it)}</span> : null;
}

/**
 * Enter goes on, as the primary button does, once there is something to go
 * on from (`ready`). Not while a button or a field has the key, nor a
 * sheet or a menu; `boardOnly` leaves everything but the board to the
 * shell's own Enter (lessons, app.jsx).
 */
function useEnterToContinue(ready, go, { boardOnly = false } = {}) {
  useEffect(() => {
    if (!ready) return undefined;
    const onKey = (e) => {
      if (e.key !== "Enter" || e.repeat || e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      if (e.metaKey || e.ctrlKey || e.altKey || state.sheet || state.menu) return;
      const el = e.target;
      if (el?.closest?.("button, a, input, textarea, select, [role=menu]")) return;
      if (boardOnly && !el?.closest?.("canvas")) return;
      e.preventDefault();
      go();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [ready, go, boardOnly]);
}

/* ------------------------------------------------------------ a topic */

function MistakeView() {
  const D = state.practice.mistake;
  const m = D.m;
  const game = D.game;
  const node = game.current;
  const daily = state.practice.daily;
  const marks = [];
  if (D.status === "wrong" || D.status === "same") marks.push({ ...D.last, type: "cross", tone: "bad" });
  if (D.status === "revealed" || D.status === "right") for (const a of m.accept || [m.best]) marks.push({ ...a, type: "circle", tone: "good" });
  if (D.status === "revealed") marks.push({ ...m.played, type: "cross", tone: "bad" });
  const board = node.board.signMap.map((r) => r.slice());
  if ((D.status === "right" || D.status === "judging") && D.last) board[D.last.y][D.last.x] = m.color;
  const model = {
    size: game.size,
    board,
    lastMove: D.status === "right" || D.status === "judging" ? D.last : node.move,
    marks,
    showCoords: state.settings.coords, coordsAround: state.settings.coordsAround, tall: state.settings.tallBoard,
    view: null,
    hoverColor: m.color,
    interactive: D.status !== "right" && D.status !== "revealed" && D.status !== "judging",
  };
  const done = D.status === "right" || D.status === "revealed";
  // On its own (Today's move from the last game), problems like it come next; today's session has its own order.
  const similar = !daily && C.mistakeHasProblems(m);
  useEnterToContinue(done, similar ? C.practiseMistake : C.nextAfterMistake);
  const more = !daily && C.moreOfLastGame();
  const cost = D.status === "wrong" ? D.tried.find((p) => p.x === D.last.x && p.y === D.last.y)?.loss : null;
  const msg =
    D.status === "judging" ? t("try.judging") : D.status === "right" ? t("mistakes.right") : D.status === "same" ? t("mistakes.same") : D.status === "wrong" ? (cost != null ? t("mistakes.wrongBy", [formatLoss(cost)]) : t("mistakes.wrong")) : D.status === "revealed" ? t("mistakes.revealed") : t("mistakes.prompt", [formatLoss(m.loss)]);
  return (
    <>
    <Toolbar crumbs={[{ label: t("nav.practice"), onClick: C.practiceHome }]} sub={sessionSub() || t("mistakes.title")} />
    <div class="workspace">
      <section class="stage" aria-label={t("mistakes.title")}>
        <Board model={model} onPlay={C.practicePlay} />
      </section>
      <aside class="panel">
        <div class="panel-title">
          {daily && <SessionWhy />}
          <h1 class="goal">
            <Stone color={m.color} size={18} /> <Words>{t("mistakes.goal")}</Words>
          </h1>
          <p class="muted">{[t("mistakes.item", [m.index, m.size]), m.theme ? C.themeName(m.theme) : ""].filter(Boolean).join(" · ")}</p>
        </div>
        <p class={`feedback ${D.status === "right" ? "good" : D.status === "wrong" || D.status === "same" ? "bad" : "info"}`}>{msg}</p>
        {done && <WhyText stake={m.why} rule={m.rule} />}
        {done && <Worth D={D} />}
        <div class="actions wrap">
          {done && similar && (
            <Button kind="primary" onClick={C.practiseMistake}>
              {t("mistakes.similar")}
            </Button>
          )}
          {done && (
            <Button kind={similar ? "ghost" : "primary"} onClick={C.nextAfterMistake}>
              {more ? t("mistakes.next", [more.index]) : t("common.continue")}
            </Button>
          )}
          {D.status !== "right" && D.status !== "revealed" && (
            <Button kind="ghost" onClick={C.revealMistake}>
              {t("practice.showAnswer")}
            </Button>
          )}
          {done && Games.getGame(m.gameId) && (
            <Button kind="ghost" onClick={() => C.openMistakeGame(m.id)}>
              {t("mistakes.game")}
            </Button>
          )}
        </div>
      </aside>
    </div>
    </>
  );
}

/** After a drill: the better move, the move of the game and what was tried, each with what it costs. */
function Worth({ D }) {
  const { m } = D;
  const at = (p) => coordLabel(p.x, p.y, m.size || D.game.size);
  const rows = [
    { p: m.best, note: "", worth: t("whole.best"), best: true },
    ...D.tried.map((p) => ({ p, note: t("whole.yours"), worth: p.loss > 0 ? t("whole.behind", [formatLoss(p.loss)]) : t("whole.asGood"), best: false })),
    { p: m.played, note: t("mistakes.inGame"), worth: t("whole.behind", [formatLoss(m.loss)]), best: false },
  ];
  return (
    <ul class="group whole-choices done" aria-label={t("whole.choices")}>
      {rows.map((r) => (
        <li class={`group-row whole-choice ${r.best ? "best" : ""}`}>
          <span class="gr-text">
            <strong>{at(r.p)}</strong>
            {r.note && <span>{r.note}</span>}
          </span>
          <span class="row-count">{r.worth}</span>
        </li>
      ))}
    </ul>
  );
}

function formatLoss(v) {
  return String(Math.round((v || 0) * 2) / 2);
}

function puzzleModel(P, extra = {}) {
  const pz = P.pz;
  const marks = [];
  let board = S.signMap(pz, P.st);
  // The stones the goal is about carry a small triangle while they stand.
  for (const k of pz.keys) if (board[k.y][k.x] === pz.keyColor) marks.push({ x: k.x, y: k.y, type: "triangle" });
  if (P.hintAt) marks.push({ ...P.hintAt, type: "circle", tone: "accent" });
  let variation = null;
  if (P.answer) {
    board = S.signMap(pz, S.initialState(pz));
    variation = P.answer;
  }
  const lastMove = P.last ? { x: P.last.x, y: P.last.y } : null;
  return {
    size: pz.size,
    board,
    lastMove,
    marks,
    ownership: null,
    territory: null,
    deadStones: [],
    variation,
    moveNumbers: null,
    ...windowed(pz.view),
    hoverColor: P.st.toMove,
    ghost: P.ghost ? { ...P.ghost, color: P.st.toMove } : null,
    interactive: P.status === "open" && !P.busy && !P.answer,
    ...extra,
  };
}

function ProblemFeedback({ P, success = null }) {
  const counting = P.pz.counting;
  if (P.feedback === "solved" && counting) return <p class="feedback good">{t(C.feedbackKey(P), C.endgameArgs(P))}</p>;
  if (P.answer) return <p class="feedback info">{counting && P.pz.ask === "value" ? t(P.pz.value === 1 ? "practice.endgame.valueAnswerOne" : "practice.endgame.valueAnswer", C.endgameArgs(P)) : t("practice.answerShown")}</p>;
  if (P.feedback === "solved") return <p class="feedback good">{P.result === "seki" ? t(C.feedbackKey(P)) : success || t("practice.solved")}</p>;
  if (P.feedback === "ko" || P.feedback === "wrong") return <p class="feedback bad">{t(C.feedbackKey(P))}</p>;
  if (P.feedback === "keep") return <p class="feedback">{t("practice.keepGoing")}</p>;
  if (P.feedback === "retry" && !P.hintAt) return <p class="feedback">{t("practice.retryNow")}</p>;
  if (P.busy) return <p class="feedback muted">{t("practice.answering")}</p>;
  return null;
}

/**
 * A "how many points" question: the values to choose from. A wrong choice
 * stays crossed out; the right one is marked once found or shown.
 */
function ValueChoices({ P }) {
  const pz = P.pz;
  const done = P.status === "won" || !!P.answer;
  return (
    <div class="chips value-choices" role="group" aria-label={t("practice.endgame.choices")}>
      {pz.choices.map((v) => {
        const wrong = (P.wrongValues || []).includes(v);
        const right = done && v === pz.value;
        return (
          <button type="button" class={`chip ${right ? "on" : ""} ${wrong ? "off" : ""}`} aria-pressed={right} disabled={done || wrong} onClick={() => C.answerValue(v)}>
            {v === 1 ? t("practice.endgame.onePoint") : t("practice.endgame.points", [String(v)])}
          </button>
        );
      })}
    </div>
  );
}

function ProblemControls({ P, onNext = null, nextLabel = null }) {
  const value = !P.whole && P.pz.counting && P.pz.ask === "value";
  if (value || P.whole) {
    const done = P.status === "won" || P.status === "answer";
    return (
      <div class="actions wrap">
        {done && onNext && (
          <Button kind="primary" onClick={onNext}>
            {nextLabel}
          </Button>
        )}
        {!done && value && (
          <Button kind="ghost" onClick={C.problemHint}>
            {t("common.hint")}
          </Button>
        )}
        {!done && (
          <Button kind="ghost" onClick={C.showAnswer}>
            {t("practice.showAnswer")}
          </Button>
        )}
      </div>
    );
  }
  return (
    <div class="actions wrap">
      {P.status === "won" && onNext && (
        <Button kind="primary" onClick={onNext}>
          {nextLabel}
        </Button>
      )}
      {P.status === "open" && !P.answer && (
        <Button kind="ghost" onClick={C.problemHint} disabled={P.busy}>
          {t("common.hint")}
        </Button>
      )}
      {P.status !== "lost" && (P.answer || P.history.length > 0) && (
        <Button kind="ghost" onClick={C.retryProblem}>
          {t("practice.retry")}
        </Button>
      )}
      {P.status === "open" && !P.answer && (
        <Button kind="ghost" onClick={C.showAnswer}>
          {t("practice.showAnswer")}
        </Button>
      )}
      {P.answer && onNext && (
        <Button kind="primary" onClick={onNext}>
          {nextLabel}
        </Button>
      )}
    </div>
  );
}

/**
 * What this problem is: how hard, your record with it and, once its name
 * may be said (`named`), its theme.
 */
function ProblemFacts({ def, grade, named }) {
  const rec = state.profile.problems[def.id];
  const record = !rec ? t("practice.recordNew") : cleanFirst(rec) && rec.tries === 1 ? t("practice.recordClean") : rec.solved ? tn("practice.recordSolved", rec.tries) : tn("practice.recordTried", rec.tries);
  return (
    <dl class="facts">
      <dt>{t("practice.difficulty")}</dt>
      <dd>
        <GradeDots grade={grade} /> {C.gradeBandText(grade)}
      </dd>
      {named && def.theme && (
        <>
          <dt>{t("practice.themes")}</dt>
          <dd>
            <button type="button" class="link" onClick={() => C.openTopic(def.topic, def.theme)}>
              {C.themeName(def.theme)}
            </button>
          </dd>
        </>
      )}
      <dt>{t("practice.record")}</dt>
      <dd>{record}</dd>
    </dl>
  );
}

/**
 * Under the verdict: the problem's name, once it is solved or its answer
 * shown; after a miss, when it comes back ("back in about 3 days"; not in
 * the placement quiz, which is not a review).
 */
function ProblemResult({ P, placing }) {
  // A whole-board question has no name.
  const named = !P.whole && C.problemNamed(P);
  const back = !placing && P.missed ? comesBackIn(state.profile.problems[P.def.id], Date.now()) : null;
  if (!named && back == null) return null;
  return (
    <div class="result-lines">
      {named && <p class="result-name">{t("common.labelValue", [t("practice.thisProblem"), C.tx(P.def.title)])}</p>}
      {back != null && <p class="fine come-back">{back === 1 ? t("practice.backTomorrow") : t("practice.backInDays", [back])}</p>}
    </div>
  );
}

/** A whole-board question's choices and what the answer says. */
function WholeAnswer({ P }) {
  const done = P.status !== "open";
  return (
    <>
      <WholeChoices P={P} />
      {done && <p class={`feedback ${P.status === "won" ? "good" : P.picked == null ? "info" : "bad"}`}>{C.wholeVerdict(P)}</p>}
    </>
  );
}

/**
 * The reason, where the board carries one, after the buttons (it can be
 * long). It is about the move people played there, the second of the
 * content's choices, whichever one was picked: it says which.
 */
function WholeWhy({ def }) {
  return (
    <>
      {def.why && (
        <div class="whole-why">
          <p class="fine">{t("whole.about", [def.choices[1]])}</p>
          <WhyText stake={def.why} goal={def.aim} rule={def.rule} />
        </div>
      )}
      <p class="fine">{t("whole.how")}</p>
    </>
  );
}

function ProblemView() {
  const pr = state.practice;
  const P = pr.problem;
  const def = P.def;
  const placing = C.placementPlace();
  const daily = pr.daily || placing;
  const list = state.practice.theme ? C.problemsOfTheme(state.practice.theme) : C.problemsOfTopic(def.topic);
  const n = list.findIndex((x) => x.id === def.id) + 1;
  const grade = C.gradeOf(def.id);
  const done = P.status === "won" || P.status === "answer" || !!P.answer;
  const named = P.whole ? done : C.problemNamed(P);
  useEnterToContinue(done, C.nextProblem);
  const whole = !!P.whole;
  const crumbs = [{ label: t("nav.practice"), onClick: C.practiceHome }];
  if (!daily) crumbs.push({ label: t("topic." + def.topic), onClick: () => C.openTopic(def.topic) });
  return (
    <>
    <Toolbar crumbs={crumbs} sub={placing ? t("placement.of", [placing.n, placing.total]) : daily ? sessionSub() : t("practice.ofN", [n, list.length])} />
    <div class="workspace">
      <section class="stage" aria-label={t("practice.problem")}>
        <Board model={whole ? wholeModel(P) : puzzleModel(P)} onPlay={C.practicePlay} />
      </section>
      <aside class="panel">
        <div class="panel-title">
          {pr.daily && <SessionWhy />}
          <h1 class="goal">
            <Stone color={whole ? P.whole.color : P.pz.userColor} size={18} /> <Words>{C.problemGoal(P)}</Words>
          </h1>
        </div>
        {whole && <WholeAnswer P={P} />}
        {P.hintAt || P.used ? <p class="note">{C.tx(def.hint)}</p> : null}
        {P.review && def.shown && <p class="fine">{t("practice.turned") /* a review only: a first showing may be recoloured too */}</p>}
        {P.pz?.counting && P.pz.ask === "value" && <ValueChoices P={P} />}
        {!whole && <ProblemFeedback P={P} />}
        <ProblemResult P={P} placing={!!placing} />
        {P.ghost && <p class="fine">{t("play.confirmHint")}</p>}
        <ProblemControls P={P} onNext={C.nextProblem} nextLabel={daily ? t("common.continue") : t("practice.nextProblem")} />
        {whole && done && <WholeWhy def={def} />}
        <ProblemFacts def={def} grade={grade} named={named} />
        {!daily && (
          <footer class="panel-foot">
            <button type="button" class="link" onClick={C.prevProblem} disabled={n <= 1}>
              ← {t("practice.prev")}
            </button>
            <span>{t("practice.ofN", [n, list.length])}</span>
            <button type="button" class="link" onClick={C.nextProblem}>
              {t("practice.skip")} →
            </button>
          </footer>
        )}
      </aside>
    </div>
    </>
  );
}

function LessonView() {
  const L = state.practice.lesson;
  // Lesson complete, with its bridge into a game (beginner.jsx).
  return L.finished ? <LessonDone L={L} /> : <LessonStep L={L} />;
}

function LessonStep({ L }) {
  const steps = L.lesson.steps;
  const cur = L.cur;
  const step = cur.step;
  let model = null;
  let onPlay = null;
  if (cur.kind === "problem") {
    model = puzzleModel(cur);
    onPlay = C.practicePlay;
  } else if (cur.pz) {
    const marks = [];
    const ox = cur.pz.x0;
    const oy = cur.pz.y0;
    if (cur.kind === "read") for (const m of step.board.marks || []) marks.push({ ...m, x: m.x + ox, y: m.y + oy });
    if (cur.kind === "place" && cur.result === "wrong" && cur.wrongAt) marks.push({ ...cur.wrongAt, type: "cross", tone: "bad" });
    if (cur.kind === "place" && cur.showAccept) for (const a of step.accept) marks.push({ x: a.x + ox, y: a.y + oy, type: "circle", tone: "good" });
    const board = cur.pz.board.map((r) => r.slice());
    if (cur.placed) board[cur.placed.y][cur.placed.x] = cur.toMove;
    model = {
      size: cur.pz.size,
      board,
      lastMove: cur.placed || null,
      marks,
      ownership: null,
      territory: null,
      deadStones: [],
      variation: null,
      moveNumbers: null,
      ...windowed(cur.pz.view),
      hoverColor: cur.kind === "place" && cur.result !== "right" ? cur.toMove : null,
      interactive: cur.kind === "place" && cur.result !== "right",
    };
    onPlay = C.practicePlay;
  }
  const stepDone = cur.kind === "read" || (cur.kind === "place" && cur.result === "right") || (cur.kind === "problem" && (cur.status === "won" || cur.answer));
  const last = L.index === steps.length - 1;
  // Enter on the board goes on too (the shell handles Enter anywhere else).
  useEnterToContinue(stepDone, C.lessonContinue, { boardOnly: true });
  const goal = C.stepGoalText(cur);
  return (
    <>
    <Toolbar crumbs={[{ label: t("nav.practice"), onClick: C.practiceHome }]} sub={sessionSub() || C.tx(L.unit.title)} />
    <div class="workspace">
      <section class="stage" aria-label={C.tx(L.lesson.title)}>
        {model ? <Board model={model} onPlay={onPlay} /> : <div class="board-placeholder" />}
      </section>
      <aside class="panel">
        <div class="panel-title">
          <h1><Words>{C.tx(L.lesson.title)}</Words></h1>
        </div>
        <div class="steps" role="progressbar" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={L.index + 1} aria-label={t("practice.stepOf", [L.index + 1, steps.length])}>
          {steps.map((_, i) => (
            <i class={i < L.index ? "done" : i === L.index ? "on" : ""} />
          ))}
        </div>
        <p class="lesson-text">{C.tx(step.text)}</p>
        {goal && (
          <p class="goal">
            <Stone color={cur.kind === "problem" ? cur.pz.userColor : cur.toMove} size={14} /> {goal}
          </p>
        )}
        {cur.kind === "problem" && <ProblemFeedback P={cur} success={step.success ? C.tx(step.success) : null} />}
        {cur.kind === "place" && cur.result === "right" && <p class="feedback good">{C.tx(step.success)}</p>}
        {cur.kind === "place" && cur.result === "wrong" && <p class="feedback bad">{C.tx(step.wrong)}</p>}
        <div class="actions wrap">
          {stepDone && (
            <Button kind="primary" onClick={C.lessonContinue}>
              {last ? t("practice.finishLesson") : t("common.continue")}
            </Button>
          )}
          {cur.kind === "problem" && !stepDone && <ProblemControls P={cur} />}
          {cur.kind === "problem" && cur.answer && <ProblemControls P={cur} />}
          {cur.kind === "place" && cur.result !== "right" && (
            <Button
              kind="ghost"
              onClick={() => {
                cur.showAccept = true;
                update();
              }}
            >
              {t("common.hint")}
            </Button>
          )}
        </div>
        <footer class="panel-foot">
          <button type="button" class="link" onClick={C.lessonBack} disabled={L.index === 0}>
            ← {t("practice.prevStep")}
          </button>
          <span>{t("practice.stepOf", [L.index + 1, steps.length])}</span>
          <span />
        </footer>
      </aside>
    </div>
    </>
  );
}

/** The quiet end of today's session. */
function SessionDone() {
  return (
    <>
      <Toolbar crumbs={[{ label: t("nav.practice"), onClick: C.practiceHome }]} />
      <div class="page">
        <section class="hero celebrate session-done">
          <h1><Words>{t("practice.path.doneToday")}</Words></h1>
          <p class="muted">{t("practice.path.doneLine")}</p>
          <div class="hero-actions">
            <Button kind="primary" onClick={C.practiceHome}>
              {t("practice.backHome")}
            </Button>
            <Button kind="ghost" onClick={C.openCatalog}>
              {t("practice.catalog")}
            </Button>
          </div>
        </section>
      </div>
      <StageBoard model={bareBoard(19)} label={t("practice.path.doneToday")} />
    </>
  );
}
