/**
 * Today's hero for someone who has never played (first-run.js firstOffer
 * "lesson"): lesson one, started in one click, then the rest of the first
 * lessons (FIRST_STEPS) the same way. The two other first offers
 * are games, and use the suggested-game hero as it is (play/home.jsx).
 */
import { t, tn } from "../i18n.js";
import { state } from "./store.js";
import { FIRST_STEPS } from "./first-run.js";
import * as C from "./controller.js";
import { Button, Thumb } from "./parts.jsx";

/** A 9×9 board with the one stone lesson one begins with. */
const FIRST_STONE = ".".repeat(40) + "b" + ".".repeat(40);

export function FirstLessonHero() {
  // Lesson one, or — once it is done — the rest of the first lessons, one click each.
  const p = state.profile;
  const left = FIRST_STEPS.filter((id) => !p?.lessons?.[id]?.done).length;
  const started = left < FIRST_STEPS.length;
  return (
    <section class="hero enter-up" data-hero="first-lesson">
      <Thumb thumb={FIRST_STONE} size={9} />
      <div class="hero-text">
        <span class="eyebrow">{t(started ? "first.continue.eyebrow" : "first.eyebrow")}</span>
        <h2>{t(started ? "first.continue.title" : "first.lesson.title")}</h2>
        <p class="muted">{started ? tn("first.continue.body", left) : t("first.lesson.body")}</p>
      </div>
      <Button kind="primary" size="lg" onClick={C.startFirstRun}>
        {t(started ? "first.continue.start" : "first.lesson.start")}
      </Button>
    </section>
  );
}
