/**
 * Your mistakes: every drill of your own games, game by game, newest first,
 * each with what it cost, its kind and whether it is due; the one under the
 * pointer or the focus is on the board. A game's heading opens its review
 * at the first of them. Reached from the catalog and from a drill.
 */
import { dueBy } from "../model/util.js";
import { useState } from "preact/hooks";
import * as Games from "../data/games.js";
import { formatPoints } from "../rules.js";
import { t } from "../i18n.js";
import { state } from "../app/store.js";
import * as C from "../app/controller.js";
import { Button, Icon } from "../app/parts.jsx";
import { Toolbar } from "../app/chrome.jsx";
import { StageBoard, bareBoard, mistakeBoard } from "../app/stage.jsx";
import { outcome, recordTitle, whenText } from "../play/library.jsx";
import { Words } from "../app/words.jsx";

/** A retired drill (answered well over months, model/memory.js) never comes due again. */
export const isDueDrill = (m, now) => !m.retired && dueBy(m.due, now);

/** The drills by game, the game last played first: [{ id, rec, at, items }], each game's in move order. */
export function byGame(mistakes, recordOf) {
  const groups = new Map();
  for (const m of mistakes || []) {
    const id = m.gameId == null ? "" : String(m.gameId);
    const g = groups.get(id) || { id, rec: id ? recordOf(id) : null, at: 0, items: [] };
    g.items.push(m);
    g.at = Math.max(g.at, g.rec?.finishedAt || m.added || 0);
    groups.set(id, g);
  }
  const out = [...groups.values()].sort((a, b) => b.at - a.at);
  for (const g of out) g.items.sort((a, b) => a.index - b.index);
  return out;
}

function statusOf(m, now) {
  if (m.retired) return t("practice.status.mastered");
  if (!m.tries) return t("practice.status.new");
  if (isDueDrill(m, now)) return t("practice.mistakes.due");
  return m.streak > 0 ? t("practice.status.solved") : t("practice.status.tried");
}

export function MistakesPage() {
  const now = Date.now();
  const mistakes = state.profile.mistakes;
  const groups = byGame(mistakes, Games.getGame);
  const due = mistakes.filter((m) => isDueDrill(m, now));
  const [look, setLook] = useState(null);
  const shown = mistakes.find((m) => m.id === look) || due[0] || mistakes[0];
  return (
    <>
      <Toolbar crumbs={[{ label: t("nav.practice"), onClick: C.practiceHome }]} sub={t("mistakes.title")} />
      <div class="page mistakes-page">
        <header class="page-head">
          <h1><Words>{t("mistakes.title")}</Words></h1>
          <p class="muted">{mistakes.length ? t("mistakes.summary", [mistakes.length, due.length]) : t("mistakes.none")}</p>
        </header>
        {groups.map((g) => (
          <section class="section mistake-game" key={g.id}>
            <h2 class="grade-head">
              <span>{[g.rec ? recordTitle(g.rec) : t("mistakes.gameGone"), g.rec ? outcome(g.rec).label : "", g.at ? whenText(g.at) : ""].filter(Boolean).join(" · ")}</span>
              {g.rec && (
                <button type="button" class="link" onClick={() => C.openMistakeGame(g.items[0].id)}>
                  {t("mistakes.game")}
                </button>
              )}
            </h2>
            <ul class="group mistakes-list">
              {g.items.map((m) => (
                <li key={m.id} class="mistake-item">
                  <button type="button" class={`group-row mistake-row ${shown?.id === m.id ? "shown" : ""}`} onFocus={() => setLook(m.id)} onPointerEnter={() => setLook(m.id)} onClick={() => C.openMistakeDrill(m.id)}>
                    <span class="gr-text">
                      <strong>{t("practice.mistakes.move", [m.size || 19, m.index])}</strong>
                      <span>{[m.loss != null ? t("review.lossN", [formatPoints(Math.round(m.loss * 2) / 2)]) : "", m.theme ? C.themeName(m.theme) : ""].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span class="row-count">{statusOf(m, now)}</span>
                  </button>
                  <button type="button" class="icon-btn mistake-drop" aria-label={t("mistakes.remove", [m.index])} title={t("mistakes.remove", [m.index])} onClick={() => C.dropMistake(m.id)}>
                    <Icon name="close" size={12} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {due.length > 0 && (
          <div class="page-foot">
            <div class="actions">
              <Button kind="primary" onClick={() => C.openMistakeDrill(due[0].id)}>
                {t("mistakes.start")}
              </Button>
            </div>
          </div>
        )}
      </div>
      <StageBoard model={(shown && mistakeBoard(shown)) || bareBoard(19)} label={t("mistakes.title")} />
    </>
  );
}
