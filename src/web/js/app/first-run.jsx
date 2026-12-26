/**
 * Today's heading for someone who has never played (first-run.js firstOffer
 * "lesson"): lesson one, started in one click, then the rest of the first
 * lessons (FIRST_STEPS) the same way. The two other first offers
 * are games, and use the suggested game as it is (play/home.jsx).
 */
import { t, tn } from "../i18n.js";
import { state } from "./store.js";
import { FIRST_STEPS } from "./first-run.js";
import * as C from "./controller.js";
import { Button } from "./parts.jsx";
import { StageBoard, recordBoard } from "./stage.jsx";
import { Words } from "./words.jsx";

/** A 9×9 board with the one stone lesson one begins with. */
const FIRST_STONE = ".".repeat(40) + "b" + ".".repeat(40);

export function FirstLessonHero() {
  // Lesson one, or — once it is done — the rest of the first lessons, one click each.
  const p = state.profile;
  const left = FIRST_STEPS.filter((id) => !p?.lessons?.[id]?.done).length;
  const started = left < FIRST_STEPS.length;
  return (
    <section class="hero" data-hero="first-lesson">
      <span class="eyebrow">{t(started ? "first.continue.eyebrow" : "first.eyebrow")}</span>
      <h1><Words>{t(started ? "first.continue.title" : "first.lesson.title")}</Words></h1>
      <p class="muted">{started ? tn("first.continue.body", left) : t("first.lesson.body")}</p>
      <div class="hero-actions">
        <Button kind="primary" onClick={C.startFirstRun}>
          {t(started ? "first.continue.start" : "first.lesson.start")}
        </Button>
      </div>
    </section>
  );
}

export function FirstBoard() {
  return <StageBoard model={recordBoard(FIRST_STONE, 9)} label={t("first.eyebrow")} />;
}
