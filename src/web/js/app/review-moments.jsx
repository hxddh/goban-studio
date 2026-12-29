/**
 * The key moves of a review, one at a time: the numbers beside the tabs,
 * the move on the board with its reason and its two lines, a classic's own
 * moments, and a key move tried again. Out of review.jsx.
 */
import { useEffect } from "preact/hooks";
import { BLACK, coordLabel, formatPoints } from "../rules.js";
import { currentLang, t, tn } from "../i18n.js";
import { state, useSlice } from "./store.js";
import { storyText } from "./story.js";
import { Button, IconButton, Stone } from "./parts.jsx";
import { colorName } from "./game-view.js";
import { Words } from "./words.jsx";
import { momentWords } from "../play/review-image.js";
import * as C from "./controller.js";

/** A moment's reason, what the better move does, and the habit to take from it (moment-why.js). */
export function WhyText({ stake = null, goal = null, rule = null }) {
  return (
    <>
      {(stake || goal) && (
        <p class="why-text">
          {/* Full-width punctuation carries its own space. */}
          {[stake, goal].filter(Boolean).map(storyText).join(/^(zh|ja)$/.test(currentLang()) ? "" : " ")}
        </p>
      )}
      {rule && <p class="why-rule">{t("why.rule", [storyText(rule)])}</p>}
    </>
  );
}

const lossOf = (km) => {
  const lost = Math.round(km.loss * 2) / 2;
  return tn("review.lossN", lost, [formatPoints(lost)]);
};
const moveOf = (km, size) => t("review.moveLabel", [km.index, colorName(km.move.color), coordLabel(km.move.x, km.move.y, size)]);

/** What went wrong in a few words; the move itself where nothing is known of it. */
const titleOf = (km, size) => (km.why?.title ? storyText(km.why.title) : moveOf(km, size));

/** The key move on the board, one at a time: what went wrong in a few words, why, and the two lines to look at. */
function Moment({ km }) {
  const r = state.review;
  const v = r.variation?.index === km.index ? r.variation : null;
  const story = km.story;
  const line = v?.story ? v.kind : null;
  const steps = line ? story?.[line] || [] : [];
  const step = steps[v?.step];
  const lineButton = (kind, label) => (
    <button type="button" class={v?.kind === kind ? "on" : ""} aria-pressed={v?.kind === kind} onClick={() => (story?.[kind]?.length ? C.playStory(km, kind) : C.showVariation(km, kind))}>
      {label}
    </button>
  );
  return (
    <article class="key-move on" key={km.index}>
      {/* The words come before the figures: the figures say how much, not what. */}
      <h2 class="moment-title">
        <Words>{titleOf(km, r.game.size)}</Words>
      </h2>
      <WhyText {...km.why} />
      <p class="moment-move">
        <Stone color={km.move.color} size={12} />
        <span>{moveOf(km, r.game.size)}</span>
        <em>{lossOf(km)}</em>
      </p>
      {km.again.length > 0 && <p class="fine">{t("why.again", [km.again.slice(0, 5).join(t("today.week.sep"))])}</p>}
      {/* What there is to look at stays in view however long the words are (styles.css .moment-show). */}
      <div class="moment-show">
        <div class="seg-mini moment-lines" role="group" aria-label={t("story.title")}>
          {(story?.better?.length > 0 || (km.best && !km.best.pass)) && lineButton("better", t("story.better"))}
          {lineButton("played", t("story.played"))}
          {C.canTry(km.index) && (
            <button type="button" class="try-again" onClick={() => C.tryAgain(km.index)}>
              {t("try.again")}
            </button>
          )}
        </div>
        {step && (
          <p class="story">
            <IconButton icon="prev" size={16} label={t("review.previous")} disabled={v.step === 0} onClick={() => C.showStory(km, line, v.step - 1)} />
            <span aria-live="polite">
              {t("story.step", [step.n, steps.length, storyText(step)])}
              {line === "played" && story.playedFrom === "game" && t("story.playedGame")}
            </span>
            <IconButton icon="next" size={16} label={t("review.next")} disabled={v.step >= steps.length - 1} onClick={() => C.showStory(km, line, v.step + 1)} />
          </p>
        )}
      </div>
    </article>
  );
}

/** The key moves by number, always all there: the one on the board is marked. */
export function MomentNumbers() {
  useSlice("analysis");
  const r = state.review;
  if (!r.settled || r.model?.confidence !== "high" || r.keyMoves.length < 2) return null;
  const on = state.ui.reviewTab === "analysis" || !state.ui.reviewTab;
  return (
    <div class="moment-nums" role="group" aria-label={t("report.moments")}>
      {r.keyMoves.map((km, i) => (
        <button
          type="button"
          class={on && r.focus === km.index ? "on" : ""}
          aria-pressed={on && r.focus === km.index}
          aria-label={`${i + 1} · ${moveOf(km, r.game.size)}`}
          title={moveOf(km, r.game.size)}
          onClick={() => {
            state.ui.reviewTab = "analysis";
            C.focusMistake(km);
          }}
        >
          {i + 1}
        </button>
      ))}
    </div>
  );
}

/** No key mistakes: praise only a player who did not fall behind. */
function noMistakesText(r) {
  if (r.meta.classic || !C.ownGame(r)) return t("review.noKeyMovesNeutral");
  const line = r.game.mainLine();
  const res = line[line.length - 1].result || "";
  const pts = r.points.filter(Boolean);
  const lead = pts.length ? pts[pts.length - 1].scoreLead : 0;
  const me = r.meta.humanColor ?? null;
  if (me == null) return t("review.noKeyMovesNeutral");
  const lost = res ? /^[BW]\+/.test(res) && res.startsWith("B") !== (me === BLACK) : me * lead < -2;
  return lost ? t("review.noKeyMovesBehind") : t("review.noKeyMoves");
}

/**
 * A classic's famous moves (Written ones only — KataGo's swings
 * read as noise, docs/classics-katago.json keeps them for writing more).
 * Each row goes to its move; the note of the move on the board is shown.
 */

export function ClassicMoments({ classic }) {
  const r = state.review;
  const line = r.game.mainLine();
  const at = C.reviewIndex();
  const moments = (classic.moments || []).filter((mo) => line[mo.index]?.move);
  if (!moments.length) return null;
  return (
    <section class="key-moves classic-moments">
      <h2 class="slot-title">{t("review.classicMoments")}</h2>
      <ol>
        {moments.map((mo) => {
          const mv = line[mo.index].move;
          const on = at === mo.index;
          const where = mv.pass ? t("common.pass") : coordLabel(mv.x, mv.y, r.game.size);
          return (
            <li class={`key-move ${on ? "on" : ""}`}>
              <button type="button" class="key-head" aria-current={on ? "step" : undefined} onClick={() => C.reviewGoto(mo.index)}>
                <Stone color={mv.color} size={12} />
                <span>{C.tx(mo.title)}</span>
                <em class="cm-at">
                  {mo.index} · {where}
                </em>
              </button>
              {on && <p>{C.tx(mo.note)}</p>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** The key move the board is on, when it is the review's page. */
export const shownMoment = (r) => (r.settled && r.model?.confidence === "high" && r.focus != null && r.keyMoves.find((k) => k.index === r.focus)) || null;

/** The key moments: KataGo's key mistakes one at a time, or the offline estimate's turning points only. */
export function Moments() {
  useSlice("analysis");
  const r = state.review;
  const m = r.model;
  // Not before they are final (review-analysis.js settle); the status line says what is going on.
  if (r.analyzing || r.refining || !r.settled) return null;
  // A classic opened without KataGo has its own curve and notes; nothing is missing.
  if ((!m || m.confidence === "none") && r.leads) return null;
  if (!m || m.confidence === "none") return <p class="muted">{t("report.noAnalysis")}</p>;
  if (m.confidence !== "high") {
    // Honesty: no loss and no better move from the estimate.
    if (!m.moments.length) return <p class="muted">{t("review.noTurningPoints")}</p>;
    return (
      <section class="key-moves turning-points">
        <h2 class="slot-title">{t("report.turningPoints")}</h2>
        <ol>
          {m.moments.map((mo) => {
            const w = momentWords(m, mo);
            return (
              <li class={`key-move ${r.focus === mo.index ? "on" : ""}`}>
                <button type="button" class="key-head" onClick={() => C.reviewGoto(mo.index)}>
                  <Stone color={mo.color} size={12} />
                  <span>
                    {w.title} · {w.played}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </section>
    );
  }
  if (!r.keyMoves.length) return <p class="muted">{noMistakesText(r)}</p>;
  const km = shownMoment(r);
  if (km)
    return (
      <section class="key-moves">
        <Moment km={km} />
      </section>
    );
  return (
    <section class="key-moves">
      <ol aria-label={t("report.moments")}>
        {r.keyMoves.map((k) => (
          <li class="key-move">
            <button type="button" class="key-head" onClick={() => C.focusMistake(k)}>
              <Stone color={k.move.color} size={12} />
              <span>{titleOf(k, r.game.size)}</span>
              <em>{lossOf(k)}</em>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** A key moment tried again: the prompt, then KataGo's verdict. */
export function TryCard() {
  const r = state.review;
  const tr = r.trial;
  const size = r.game.size;
  const next = C.triable(r).some((m) => m.index > tr.index);
  let text;
  let tone = "";
  if (tr.status === "open") text = t("try.prompt", [colorName(tr.color)]);
  else if (tr.status === "judging") text = t("try.judging");
  else if (tr.status === "good") {
    text = t("try.good");
    tone = "good";
  } else {
    text = t("try.bad", [formatPoints(tr.loss), tr.best ? coordLabel(tr.best.x, tr.best.y, size) : "—"]);
    tone = "bad";
  }
  return (
    <section class={`card try-card enter-up ${tone}`} aria-labelledby="try-title">
      <h2 id="try-title" class="slot-title">
        {t("try.title", [tr.index])}
      </h2>
      <p class="try-verdict" aria-live="polite">
        {text}
      </p>
      <div class="actions wrap">
        {tr.status === "bad" && (
          <Button onClick={C.tryRetry}>
            {t("try.again")}
          </Button>
        )}
        {(tr.status === "good" || tr.status === "bad") && (
          <Button kind={tr.status === "good" ? "secondary" : "ghost"} onClick={C.tryNext}>
            {next ? t("try.next") : t("try.done")}
          </Button>
        )}
        {(tr.status === "open" || tr.status === "judging") && (
          <Button kind="ghost" onClick={C.closeTrial}>
            {t("try.stop")}
          </Button>
        )}
      </div>
    </section>
  );
}

/** Keep `--foot-h` of the panel the height of its foot: what stands on it knows where that is. */
export function useFootHeight(panel) {
  useEffect(() => {
    const foot = panel.current?.querySelector(".panel-foot");
    if (!foot) return;
    const ro = new ResizeObserver(() => panel.current?.style.setProperty("--foot-h", `${foot.offsetHeight}px`));
    ro.observe(foot);
    return () => ro.disconnect();
  }, [panel]);
}
