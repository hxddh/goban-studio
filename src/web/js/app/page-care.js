/**
 * Three things a page that stays open for days has to look after:
 *   - the day: "Today" and "Yesterday" in the lists, the day's practice and
 *     what is due change at midnight, also when the computer slept over it;
 *   - the focus: a button that takes its own page away (Start, Continue,
 *     the last problem of the day) leaves the keyboard nowhere. The focus
 *     then goes to the heading of the page that came;
 *   - what is under the edge: a column with more below it fades out there
 *     instead of cutting a row in two (`data-more`, styles.css).
 */
import { update } from "./store.js";
import { dayKey } from "../model/util.js";

/** Draw the page again when the local day has changed. */
export function watchDay() {
  let day = dayKey(Date.now());
  const look = () => {
    const now = dayKey(Date.now());
    if (now === day) return;
    day = now;
    update();
  };
  setInterval(look, 30_000);
  document.addEventListener("visibilitychange", look);
}

const lost = (was) => document.activeElement === document.body && (!was.isConnected || was.disabled);

/** After a key that acted, see whether the focus is still somewhere (pages that load their content take a moment). */
export function watchFocus() {
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const was = /** @type {any} */ (document.activeElement);
      if (!was || was === document.body) return;
      const check = () => {
        if (!lost(was)) return;
        const to = /** @type {HTMLElement | null} */ (document.querySelector(".sheet h2, .page h1, .panel h1, h1"));
        to?.setAttribute("tabindex", "-1");
        to?.focus({ preventScroll: true });
      };
      for (const ms of [60, 400]) setTimeout(check, ms);
    },
    true,
  );
}

const SCROLLERS = ".page, .panel, .sheet-body, .settings-pane";
/** A last line's leading is not "more". */
const MORE_FROM = 12;

/** Mark the columns that go on below their edge, as they are drawn, scrolled and resized. */
export function watchMore(root) {
  let timer = 0;
  const look = () => {
    timer = 0;
    const all = [...document.querySelectorAll(SCROLLERS)].map((el) => /** @type {const} */ ([el, el.scrollHeight - el.clientHeight - el.scrollTop > MORE_FROM]));
    for (const [el, more] of all) if (more !== el.hasAttribute("data-more")) el.toggleAttribute("data-more", more);
  };
  const soon = () => (timer ||= window.setTimeout(look, 80));
  new MutationObserver(soon).observe(root, { childList: true, subtree: true, characterData: true });
  document.addEventListener("scroll", soon, { capture: true, passive: true });
  document.addEventListener("toggle", soon, true);
  window.addEventListener("resize", soon);
  soon();
}
