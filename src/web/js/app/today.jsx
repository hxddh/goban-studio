/**
 * Today: the one screen to start from. The board shows the game in
 * progress, the costliest move of your last game to play again (until it
 * was tried), or an empty one waiting for the suggested game, and the
 * heading says what it waits for, with the page's one primary button.
 * At the foot, level with the foot of the board: today's practice (or the
 * placement quiz first) as one row with a dot for each thing in it, and
 * the level with its line over the last games. The rest of your progress
 * — what is mastered, the last four weeks as dots (days, never a streak),
 * the newest milestones, this week in one line — is one click away.
 * Whatever has nothing to show is left out — a new player sees no empty
 * chart and no "0".
 */
import { useState } from "preact/hooks";
import * as Games from "../data/games.js";
import { PLACEMENT } from "../model/profile.js";
import { masteryByTheme } from "../model/review.js";
import { practiceDays, ratingHistory } from "../model/level.js";
import { GRADES, PROBLEMS } from "../content.js";
import { t, tn } from "../i18n.js";
import { state, update } from "./store.js";
import * as C from "./controller.js";
import { formatPoints } from "../rules.js";
import { Button, Dots, Icon } from "./parts.jsx";
import { StageBoard, mistakeBoard } from "./stage.jsx";
import { estimateLabel, rankText } from "./estimate-label.js";
import { ContinueHero, NextGameBoard, SuggestedHero, gameInProgress } from "../play/home.jsx";
import { pathRows } from "../practice/path.jsx";
import { activeDays, masteryTotals, ratingTrend, recentMilestones, sparkline, themesMet, weekParts } from "../practice/progress.js";
import { milestoneText, reachedMilestones } from "../practice/milestones.js";
import { FirstBoard, FirstLessonHero } from "./first-run.jsx";
import { Words } from "./words.jsx";

const DAY = 86400000;

const localeOf = (lang) => (lang === "zh" ? "zh-CN" : lang);

/** Games finished, problems solved and lessons finished in the last seven days, and whether anything was practised. */
export function weekCounts(now = Date.now(), games = Games.listGames(), problems = state.profile?.problems || {}, lessons = state.profile?.lessons || {}) {
  const since = now - 7 * DAY;
  const played = games.filter((g) => g.source !== "import" && g.result && (g.finishedAt || g.updatedAt || 0) >= since).length;
  // A solve, not an attempt: a failed retry of an old problem updates `last` but not `solvedAt`.
  const solved = Object.values(problems).filter((p) => (p.solvedAt || 0) >= since).length;
  const learned = Object.values(lessons).filter((l) => l?.done && (l.doneAt || l.at || 0) >= since).length;
  // Any attempt counts as practice (Progress's dots say so too), solved or not.
  const practised = Object.values(problems).some((p) => (p.last || 0) >= since);
  return { played, solved, lessons: learned, practised };
}

/**
 * This week in one line, without its zero parts. With nothing to count but
 * attempts, it says the week had practice (never "nothing" beside dots
 * that say otherwise); the quiet empty line only when there was none.
 */
export function weekText(counts) {
  const key = { games: "today.week.games", problems: "today.week.problems", lessons: "today.week.lessons" };
  const parts = weekParts(counts).map((p) => tn(key[p.key], p.n));
  if (!parts.length) return t(counts?.practised ? "today.weekTried" : "today.weekNone");
  if (parts.length === 1) return t("today.weekOne", parts);
  return t("today.week.line", [parts.slice(0, -1).join(t("today.week.sep")), parts.at(-1)]);
}

export function TodayView() {
  const date = new Date().toLocaleDateString(localeOf(state.settings.lang), { weekday: "long", month: "long", day: "numeric" });
  const first = !gameInProgress() && C.firstRunOffer() === "lesson";
  const again = !first && !gameInProgress() ? C.lastGameDrill() : null;
  return (
    <>
      <div class="page today">
        {gameInProgress() ? <ContinueHero eyebrow={date} other /> : first ? <FirstLessonHero /> : again ? <AgainHero m={again} eyebrow={date} /> : <SuggestedHero eyebrow={date} />}
        <div class="page-foot">
          <TodayPractice />
          <Progress />
        </div>
      </div>
      {first ? <FirstBoard /> : again ? <AgainBoard m={again} /> : <NextGameBoard />}
    </>
  );
}

/** The move of the last game to play again, before anything else; the next game waits beside it. */
function AgainHero({ m, eyebrow }) {
  const lost = Math.round(m.loss * 2) / 2;
  return (
    <section class="hero" data-hero="again">
      <span class="eyebrow">{eyebrow}</span>
      <h1><Words>{t("today.again", [m.index])}</Words></h1>
      <p class="muted">{t("today.againLost", [formatPoints(lost)])}</p>
      <div class="hero-actions">
        <Button kind="primary" onClick={() => C.openMistakeDrill(m.id)}>
          {t("try.again")}
        </Button>
        <Button onClick={() => C.openNewGame()}>{t("common.newGame")}</Button>
        <Button kind="ghost" onClick={C.skipAgain}>
          {t("today.againSkip")}
        </Button>
      </div>
    </section>
  );
}

/** Its position: a stone put on it is the try. */
function AgainBoard({ m }) {
  const model = mistakeBoard(m);
  const play = (x, y) => {
    C.openMistakeDrill(m.id);
    C.practicePlay(x, y);
  };
  return <StageBoard model={model && { ...model, interactive: true }} label={t("mistakes.title")} onPlay={model ? play : undefined} />;
}

/** What else is for today: the placement quiz first, else today's practice. */
function TodayPractice() {
  let row;
  if (C.placementOffered()) {
    row = (
      <button type="button" class="group-row today-row" data-row="placement" onClick={() => C.startPlacement()}>
        <span class="gr-text">
          <strong>{t("placement.title")}</strong>
          <span>{t("placement.leadRange", [PLACEMENT.MIN, PLACEMENT.MAX])}</span>
        </span>
        <span class="row-action">{t("placement.start")}</span>
      </button>
    );
  } else {
    const now = C.pathNow();
    const rows = pathRows(now.items);
    if (!rows.length) return null;
    const done = now.items.filter((it) => now.done.has(it.key)).length;
    // The row the next item is in: a problem is named by its theme there, never by its own name.
    const nextRow = rows.find((r) => r.items.some((it) => !now.done.has(it.key)));
    row = (
      <button type="button" class={`group-row today-row ${now.finished ? "done" : ""}`} data-row="path" onClick={now.finished ? C.practiceHome : C.startPath}>
        <span class="gr-text">
          <strong>{t("today.practice")}</strong>
          <span>{now.finished ? t("practice.path.doneLine") : nextRow ? t("common.labelValue", [t("today.next"), nextRow.title]) : ""}</span>
        </span>
        <Dots done={done} of={now.items.length} />
        {!now.finished && <span class="row-action">{now.started ? t("practice.path.resume") : t("practice.path.start")}</span>}
      </button>
    );
  }
  return (
    <ul class="group today-list">
      <li>{row}</li>
    </ul>
  );
}

/* ------------------------------------------------------------- progress */

/** "up about 2 ranks over 30 days" — the trend in words, honest about being approximate. */
export function trendText(trend) {
  const n = Math.abs(trend.ranks);
  const change = trend.ranks > 0 ? tn("progress.up", n) : trend.ranks < 0 ? tn("progress.down", n) : t("progress.same");
  return trend.days >= 2 ? t("progress.overDays", [change, trend.days]) : t("progress.overGames", [change, trend.games]);
}

/** The level: the estimate with its ±, and (from three rated games) its line over the last games. */
function LevelLine({ est, trend }) {
  const label = estimateLabel(est);
  const said = trend ? trendText(trend) : tn("play.home.levelGames", est.games);
  const W = 200;
  const H = 44;
  const sp = trend ? sparkline(trend.points, W, H) : null;
  return (
    <div class="level-line" data-row="level">
      <p class="level-now">
        <span class="fine">{t("play.home.level")}</span>
        <strong title={label}>
          {rankText(est.rank)}
          <small>±{est.pm}</small>
        </strong>
      </p>
      <p class="level-trend">
        {sp && (
          <svg class="spark" viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={t("progress.sparkLabel", [label, said])}>
            <polyline points={sp.line} />
            <circle cx={sp.end.x} cy={sp.end.y} r="3" />
          </svg>
        )}
        <span class="fine">{said}</span>
      </p>
    </div>
  );
}

/** Mastered / learning / not yet as one thin bar. */
function MasteryBar({ row, label }) {
  const part = (n) => ({ flexGrow: n, minWidth: n > 0 ? "2px" : "0" });
  return (
    <span class="mastery-bar" role="img" aria-label={label}>
      <i class="mastered" style={part(row.mastered)} />
      <i class="learning" style={part(row.learning)} />
      <i class="unseen" style={part(row.unseen)} />
    </span>
  );
}

const masteryLabel = (row) => t("progress.masteryLabel", [row.mastered, row.learning, row.unseen]);

/** What is mastered; on demand, theme by theme. */
function MasteryRow({ byTheme, totals }) {
  const [open, setOpen] = useState(false);
  const themes = themesMet(byTheme);
  const sub = [totals.learning > 0 ? tn("progress.learning", totals.learning) : "", totals.unseen > 0 ? tn("progress.unseen", totals.unseen) : ""].filter(Boolean).join(" · ");
  return (
    <li data-row="mastery">
      <button type="button" class="progress-row" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span class="gr-text">
          <strong>{totals.mastered > 0 ? tn("progress.mastered", totals.mastered) : t("progress.masteredNone")}</strong>
          <span>{sub}</span>
        </span>
        <MasteryBar row={totals} label={masteryLabel(totals)} />
        <Icon name={open ? "down" : "next"} size={14} />
      </button>
      {open && (
        <ul class="mastery-themes">
          {themes.map((th) => (
            <li>
              <span class="mastery-name">{C.focusName(th.key)}</span>
              <MasteryBar row={th} label={masteryLabel(th)} />
              <span class="row-count">{t("practice.ofN", [th.mastered, th.total])}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** The last four weeks, a dot a day (today last). Days practised, never a streak. */
function DaysRow({ days }) {
  const said = tn("progress.days", activeDays(days));
  return (
    <li class="progress-row" data-row="days">
      <span class="gr-text">
        <strong>{t("progress.weeks")}</strong>
        <span>{said}</span>
      </span>
      <span class="day-dots" role="img" aria-label={said}>
        {days.map((n, i) => (
          <i class={`${n > 0 ? "on" : ""} ${i % 7 === 0 && i > 0 ? "week" : ""}`} />
        ))}
      </span>
    </li>
  );
}

function Progress() {
  const now = Date.now();
  const p = state.profile;
  const est = C.playerEstimate();
  const rated = est.games > 0;
  const trend = rated ? ratingTrend(ratingHistory(p, est.size).filter((h) => h.t > (p.marks?.levelSet || 0))) : null;
  const byTheme = masteryByTheme(p, PROBLEMS, GRADES);
  const totals = masteryTotals(byTheme);
  const met = totals.mastered + totals.learning > 0;
  const days = practiceDays(p, now, 28);
  const practised = activeDays(days) > 0;
  const lang = localeOf(state.settings.lang);
  const marks = recentMilestones(reachedMilestones(now))
    .map((m) => ({ ...m, text: milestoneText(m) }))
    .filter((m) => m.text);
  const more = met || practised || marks.length > 0;
  if (!rated && !more) return null;
  return (
    <section class="today-progress" aria-label={t("progress.title")}>
      {rated && <LevelLine est={est} trend={trend} />}
      {more && (
        <button type="button" class="disclosure" aria-expanded={!!state.ui.progress} onClick={() => update((s) => (s.ui.progress = !s.ui.progress))}>
          <Icon name={state.ui.progress ? "down" : "next"} size={14} /> {t("progress.title")}
        </button>
      )}
      {more && state.ui.progress && (
      <>
      <Week />
      <ul class="group progress-list">
        {met && <MasteryRow byTheme={byTheme} totals={totals} />}
        {practised && <DaysRow days={days} />}
        {marks.length > 0 && (
          <li class="progress-row milestones" data-row="milestones">
            <span class="gr-text">
              <strong>{t("progress.milestones")}</strong>
              <ul class="milestone-list">
                {marks.map((m) => (
                  <li class="milestone">
                    <span class="milestone-text">{m.text}</span>
                    <span class="row-count">{new Date(m.at).toLocaleDateString(lang, { month: "short", day: "numeric" })}</span>
                  </li>
                ))}
              </ul>
            </span>
          </li>
        )}
      </ul>
      </>
      )}
    </section>
  );
}

/**
 * This week: the week in one line, and today's goal — the day's practice.
 * (The days practised are Progress's four weeks of dots: one picture of them.)
 * While the placement quiz stands in for today's practice, there is no goal
 * to count yet.
 */
function Week() {
  const path = C.pathNow();
  const done = path.items.filter((it) => path.done.has(it.key)).length;
  const goal = path.items.length > 0 && !C.placementOffered();
  return (
    <div class="today-week">
      <p class="muted">{t("common.labelValue", [t("today.week"), weekText(weekCounts())])}</p>
      {goal && (
        <p class="week-goal">
          {path.finished ? t("today.goalDone") : done === 0 ? tn("today.goalTodo", path.items.length) : t("today.goal", [t("practice.ofN", [done, path.items.length])])}
        </p>
      )}
    </div>
  );
}
