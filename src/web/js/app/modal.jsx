/**
 * The frame of every sheet, with its title, its body and its footer; it
 * keeps the focus inside and gives it back. It stands where the page's
 * text stands, beside the board, which stays in view and in full light:
 * nothing the app asks or shows covers the board.
 */
import { useLayoutEffect, useRef } from "preact/hooks";
import { t } from "../i18n.js";
import * as C from "./controller.js";
import { IconButton } from "./parts.jsx";
import { Words } from "./words.jsx";

/** What had the focus before a sheet took it. @type {HTMLElement | null} */
let opener = null;

function giveBack() {
  if (document.querySelector(".sheet")) return;
  const to = opener;
  opener = null;
  const cur = document.activeElement;
  if (!cur || cur === document.body || cur === document.documentElement || !cur.isConnected) to?.focus?.({ preventScroll: true });
}

/**
 * The frame of a sheet. `onClose` is what its close button and a click
 * outside do (none: the sheet has to be waited for); `onEscape` (a sheet opened from another sheet) is what Esc
 * does instead of closing every sheet. `stage` is a board to show beside it
 * in place of the page's own. `ask`: a question, whose answers follow it
 * directly.
 * @param {{ stage?: any, ask?: boolean, title?: any, children?: any, footer?: any, onClose?: () => any, onEscape?: () => any, labelledBy?: string, class?: string }} props
 */
export function Modal({ stage = null, ask = false, title, children, footer, onClose = C.closeSheet, onEscape, labelledBy, class: cls = "" }) {
  const ref = useRef(null);
  // Before the sheet is seen: an Esc right after it came is already its own.
  useLayoutEffect(() => {
    const was = /** @type {HTMLElement | null} */ (document.activeElement);
    // (A sheet that takes another's place gives the focus back to where that one had it from.)
    if (was && was !== document.body && was.isConnected && !was.closest(".sheet")) opener = was;
    // Focus the intended control, or the sheet itself (no stray focus ring
    // on the close button when nothing is primary).
    const first = ref.current?.querySelector("[data-autofocus]") || ref.current?.querySelector("button.primary") || ref.current;
    first?.focus({ preventScroll: true });
    // Once this change of the page is done: the sheet is gone, or another is in its place.
    return () => queueMicrotask(giveBack);
  }, []);
  const onKey = (e) => {
    if (e.key === "Escape" && onEscape) {
      // Before the page's own Esc (app.jsx), which would close the sheet outright.
      e.stopPropagation();
      e.preventDefault();
      return onEscape();
    }
    if (e.key !== "Tab") return;
    const items = [...ref.current.querySelectorAll("button:not([disabled]), input:not([disabled]), select, [tabindex='0']")];
    // Nothing to go to (progress): the focus stays on the sheet.
    if (!items.length) return e.preventDefault();
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
  return (
    <div class="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose?.()}>
      {stage}
      <div class={`sheet ${ask ? "ask-sheet" : ""} ${cls}`} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={labelledBy || "sheet-title"} ref={ref} onKeyDown={onKey}>
        {title && (
          <header class="sheet-head">
            <h2 id="sheet-title"><Words>{title}</Words></h2>
            {onClose && <IconButton icon="close" label={t("common.close")} onClick={onClose} />}
          </header>
        )}
        <div class="sheet-body">{children}</div>
        {footer && <footer class="sheet-foot">{footer}</footer>}
      </div>
    </div>
  );
}
