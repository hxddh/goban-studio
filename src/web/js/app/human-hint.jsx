/**
 * The human-style model, offered where it matters and nowhere else: one
 * quiet line, with its own Download and a close button, under the result
 * of a game against the computer and in New game when the opponent is a
 * kyu level. Closed once, it stays closed (settings.humanHintDismissed),
 * and it is gone once the model is there. Before the first game it would
 * change, the question is asked outright, once (HumanAskSheet).
 * Only the desktop app can download models (models.js canDownload).
 */
import { t } from "../i18n.js";
import * as M from "../models.js";
import { state } from "./store.js";
import * as C from "./controller.js";
import { Button, Icon } from "./parts.jsx";
import { Modal } from "./modal.jsx";

/**
 * Both buttons take the line (or themselves) away: the focus goes to what
 * is around it — the primary button of its sheet or card, else the sheet —
 * so it is not lost to the page (and Tab stays inside a sheet).
 */
function keepFocus(el) {
  const home = el?.closest(".sheet, .result-card, .actions, .panel");
  requestAnimationFrame(() => /** @type {HTMLElement | null} */ (home?.querySelector("button.primary") || home)?.focus?.({ preventScroll: true }));
}

export function HumanHint() {
  if (!M.offerHuman(state.models, state.settings.humanHintDismissed)) return null;
  const one = state.models.human;
  const busy = M.isBusy(one);
  return (
    <p class="human-hint fine" data-hint="human">
      <span>{busy ? t("models.hint.downloading", [M.percent(one)]) : t("models.hint.line")}</span>
      {!busy && (
        <button
          type="button"
          class="link"
          onClick={(e) => {
            keepFocus(e.currentTarget);
            C.downloadModel("human");
          }}
        >
          {t(one.status === "partial" ? "models.resume" : "models.download", [M.megabytes(M.MODELS.human.bytes)])}
        </button>
      )}
      <button
        type="button"
        class="icon-btn hint-close"
        aria-label={t("models.hint.close")}
        title={t("models.hint.close")}
        onClick={(e) => {
          keepFocus(e.currentTarget);
          C.setSetting("humanHintDismissed", true);
        }}
      >
        <Icon name="close" size={12} />
      </button>
    </p>
  );
}

/**
 * The one question before the first game against a level that this model
 * plays (game-start.js asksHuman). Both answers start the game; the model
 * arrives in the background and plays from the next game on.
 */
export function HumanAskSheet({ opts }) {
  const start = (yes) => C.answerHumanAsk(yes, opts);
  return (
    <Modal
      title={t("models.ask.title")}
      footer={
        <>
          <Button kind="ghost" onClick={() => start(false)}>
            {t("models.ask.no")}
          </Button>
          <Button kind="primary" class="primary" data-autofocus onClick={() => start(true)}>
            {t("models.ask.yes")}
          </Button>
        </>
      }
    >
      <p class="muted">{t("models.ask.body", [M.megabytes(M.MODELS.human.bytes)])}</p>
      <p class="fine">{t("models.ask.where")}</p>
    </Modal>
  );
}
