/**
 * The last moves of the game being played, and all of them on request.
 * Unseen while a game is quiet (quiet.js) until it is asked for.
 */
import { useEffect, useRef } from "preact/hooks";
import { WHITE, coordLabel } from "../rules.js";
import { t } from "../i18n.js";
import { state, update } from "./store.js";
import * as C from "./controller.js";
import { verdictOf } from "../play/verdict.js";
import { Stone } from "./parts.jsx";

/** The verdict on the player's last move (play/verdict.js), when the balance is shown. */
export function verdictShown(g) {
  return g.opponent === "ai" && !!g.verdicts && state.settings.showEval;
}

/** The opening tip of a teaching game's first moves, or null. */
export function openingTip(g) {
  const played = g.game.mainLine().length - 1;
  return played < 12 && C.teachingOn() && g.opponent === "ai" && g.game.size >= 13 ? t("tip.opening." + (Math.floor(played / 4) + 1)) : null;
}

/** How many of the last moves the closed list shows. */
const RECENT = 5;

export function MoveStrip() {
  const g = state.game;
  const game = g.game;
  const ref = useRef(null);
  const line = game.mainLine().slice(1);
  // The last five in a line, or all of them (kept for the session).
  const all = state.ui.allMoves;
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [line.length, all]);
  const peek = (i) => {
    if (g.paused) return;
    C.reviewCurrentGame();
    C.reviewGoto(i);
  };
  // Before the first move, one quiet line (where to start and how to find
  // the keys) instead of a heading, "No moves yet" and a table of keys.
  const tip = openingTip(g);
  const from = all ? 0 : Math.max(0, line.length - RECENT);
  return (
    <section class={`moves ${all && line.length ? "open" : ""}`} aria-label={t("play.moveList")}>
      {line.length === 0 ? (
        !tip && (
          <p class="moves-empty fine">
            {t("play.firstMove")}{" "}
            <button type="button" class="link" onClick={() => C.openSheet("shortcuts")}>
              {t("play.keys")}
            </button>
          </p>
        )
      ) : (
        <ol class="move-grid" ref={ref}>
          {/* A pair a row, Black first: when White plays first (handicap), the row starts with an empty cell. */}
          {all && line[0]?.move?.color === WHITE && <li class="gap" aria-hidden="true" />}
          {line.slice(from).map((n, k) => {
            const i = from + k + 1;
            const m = n.move;
            const v = verdictShown(g) ? verdictOf(g.verdicts[n.id], state.settings.playerRank) : null;
            const marked = v === "slack" || v === "mistake";
            return (
              <li class={`${i === line.length ? "last" : ""} ${marked ? `v-${v}` : ""}`}>
                <button type="button" disabled={!!g.paused} onClick={() => peek(i)} title={marked ? `${t("play.peek")} · ${t(`play.verdict.${v}Short`)}` : t("play.peek")}>
                  <span class="mn">{i}</span>
                  <Stone color={m.color} size={8} />
                  <span>{m.pass ? t("common.pass") : coordLabel(m.x, m.y, game.size)}</span>
                  {marked && <i class="v-dot" aria-label={t(`play.verdict.${v}Short`)} />}
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {line.length > RECENT && (
        <button type="button" class="link quiet moves-all" aria-expanded={!!all} onClick={() => update((s) => (s.ui.allMoves = !all))}>
          {t(all ? "play.lastMoves" : "play.allMoves")}
        </button>
      )}
    </section>
  );
}
