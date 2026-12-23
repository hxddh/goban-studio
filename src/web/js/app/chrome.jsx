/**
 * Window chrome (docs/design.md §3, §7): the four places (Today, Play,
 * Practice, Library) and Settings as a line of words over the column, and
 * the quiet row a page may start with — the way back, where you are and
 * one or two actions.
 */
import { useEffect, useState } from "preact/hooks";
import { t } from "../i18n.js";
import { state } from "./store.js";
import * as C from "./controller.js";
import { Icon, MOD, MoreMenu } from "./parts.jsx";
import { StatusChip } from "./status-chip.jsx";

/** The places, in order (spaces.js SPACES, one list). */
export const SPACES = C.SPACES.map((id) => ({ id, key: "nav." + id }));

/** Narrow windows (the text is under the board): styles.css uses the same width. */
const NARROW_QUERY = "(max-width: 860px)";

/** Whether the window is narrow now; follows resizes. */
function useNarrow() {
  const [narrow, setNarrow] = useState(() => typeof matchMedia === "function" && matchMedia(NARROW_QUERY).matches);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const mq = matchMedia(NARROW_QUERY);
    const on = () => setNarrow(mq.matches);
    mq.addEventListener?.("change", on);
    on();
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return narrow;
}

/**
 * Something a narrow window keeps behind a disclosure (the move list
 * under the game bar): in a wide window its children as they are, in a
 * narrow one a closed row with `label` that opens them.
 */
export function NarrowFold({ label, children }) {
  const narrow = useNarrow();
  const [open, setOpen] = useState(false);
  if (!narrow) return children;
  return (
    <div class={`narrow-fold ${open ? "open" : ""}`}>
      <button type="button" class="disclosure" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={open ? "down" : "next"} size={14} /> {label}
      </button>
      {open && children}
    </div>
  );
}

/**
 * The four places and Settings. `menu` (a function returning MoreMenu
 * items) puts the app's menus behind a button at the end, for a window
 * with no menu bar (the packaged app on Windows; app.jsx pageMenuItems).
 * @param {{ inert?: boolean, menu?: (() => any[]) | null }} props
 */
export function Nav({ inert = false, menu = null }) {
  return (
    <nav class="topnav" aria-label={t("nav.main")} inert={inert || undefined}>
      <ul class="nav-list">
        {SPACES.map((sp, i) => (
          <li>
            <button
              type="button"
              class={`nav-item ${state.space === sp.id ? "on" : ""}`}
              aria-current={state.space === sp.id ? "page" : undefined}
              title={`${t(sp.key)} (${MOD}${i + 1})`}
              onClick={() => C.goSpace(sp.id)}
            >
              {t(sp.key)}
            </button>
          </li>
        ))}
      </ul>
      <div class="nav-foot">
        <StatusChip />
        <button type="button" class="nav-item" title={`${t("nav.settings")} (${MOD},)`} onClick={() => C.openSheet("settings")}>
          {t("nav.settings")}
        </button>
        {menu && <MoreMenu id="app-menu" items={menu()} label={t("menu.app")} icon="list" />}
      </div>
    </nav>
  );
}

/**
 * The row over a page. `crumbs` are links back up the hierarchy; `title`
 * is the current place (a page with its own heading leaves it out);
 * children are the actions, at the end of the row.
 * @param {{ crumbs?: { label: any, onClick?: () => any }[], title?: any, titleLang?: string, sub?: any, children?: any, class?: string }} props
 */
export function Toolbar({ crumbs = [], title, titleLang = null, sub, children, class: cls = "" }) {
  return (
    <header class={`toolbar ${cls}`}>
      <div class="tb-title">
        {crumbs.map((c, idx) => (
          <>
            <button type="button" class="crumb" onClick={c.onClick}>
              {idx === 0 && <Icon name="back" size={14} />}
              <span>{c.label}</span>
            </button>
            {(idx < crumbs.length - 1 || title || sub) && <Icon name="next" size={12} />}
          </>
        ))}
        {title && <h1 lang={titleLang || undefined}>{title}</h1>}
        {sub && <span class="tb-sub">{sub}</span>}
      </div>
      <div class="tb-actions">{children}</div>
    </header>
  );
}

export function isFocus() {
  return !!state.settings.focus && C.boardShown();
}
