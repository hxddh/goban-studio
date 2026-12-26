/**
 * The Library (棋谱): your games and records, the classics, and the
 * openings, one list at a time; the record under the pointer or the focus
 * is on the board. Open board and Import SGF wait at the foot. Your games
 * begin with those left unfinished (a short group of their own); the list
 * has its filter, search and order (LibraryHome). A game opens in the same
 * review as after a game (app/review-ctl.js), its stored analysis at once.
 */
import { useState } from "preact/hooks";
import * as Games from "../data/games.js";
import { t, textLang, tn } from "../i18n.js";
import { state, update } from "../app/store.js";
import * as C from "../app/controller.js";
import { classicYear, rankLabel } from "../app/play.jsx";
import { Button, Icon, MoreMenu, MOD } from "../app/parts.jsx";
import { formatPoints } from "../rules.js";
import { playersOf, relativeDay } from "./import.js";
import { StageBoard, bareBoard, gameBoard, recordBoard } from "../app/stage.jsx";
import { useJobs } from "../app/background.jsx";
import { gameInProgress } from "./home.jsx";
import { Words } from "../app/words.jsx";

/** The list shows this many games at first ("Show all" for the rest). */
const LIST_COMPACT = 8;
/** From this many games the list has its filter, search and order. */
const LIST_CONTROLS = 6;
/** Unfinished games shown before "Show all"; with more than this, "Clear unfinished games…" is offered. */
const UNFINISHED_SHOWN = 3;

/** The Library's lists, in order. */
const TABS = [
  { id: "mine", key: "library.mine" },
  { id: "classics", key: "library.classics" },
  { id: "openings", key: "play.home.explorer" },
];

export function LibraryHome() {
  const tab = TABS.some((x) => x.id === state.ui.libraryTab) ? state.ui.libraryTab : "mine";
  // What the board shows: the row last looked at in this list, else its first.
  const [look, setLook] = useState({ tab: "", id: "" });
  const looked = look.tab === tab ? look.id : "";
  const onLook = (id) => id !== looked && setLook({ tab, id });
  const at = tab === "classics" ? classicOnBoard(looked) : tab === "mine" ? recordOnBoard(looked) : { id: "", model: bareBoard(19), label: t("play.home.explorer") };
  const props = { shown: at.id, onLook };
  return (
    <>
      <div class="page library-home">
        <header class="page-head">
          <h1><Words>{t(TABS.find((x) => x.id === tab).key)}</Words></h1>
          <div class="word-tabs" role="group" aria-label={t("nav.library")}>
            {TABS.map((x) => (
              <button type="button" class={x.id === tab ? "on" : ""} data-tab={x.id} aria-pressed={x.id === tab} onClick={() => update((s) => (s.ui.libraryTab = x.id))}>
                {t(x.key)}
              </button>
            ))}
          </div>
        </header>
        {tab === "mine" && <MyGames {...props} />}
        {tab === "classics" && <Classics {...props} />}
        {tab === "openings" && <Explorer />}
        <div class="page-foot">
          <div class="actions">
            <Button onClick={C.pickImport} title={`${t("library.import")} (${MOD}O)`}>
              {t("library.import")}
            </Button>
            <Button class="paste-sgf" onClick={() => C.pasteSGF()} title={`${t("import.paste")} (${MOD}V)`}>
              {t("import.paste")}
            </Button>
            <Button class="open-board" onClick={() => C.openFreeBoard()}>
              {t("board.open")}
            </Button>
          </div>
        </div>
      </div>
      <StageBoard model={at.model} label={at.label} />
    </>
  );
}

/** The game of the list that is on the board: the one looked at, else the game in progress, else the newest. */
function recordOnBoard(id) {
  const games = Games.listGames();
  const g = games.find((x) => x.id === id);
  if (g && C.hiddenAway(state.game) && state.game.recordId === g.id) return { id: g.id, model: bareBoard(g.size), label: recordTitle(g) };
  if (g) return { id: g.id, model: recordBoard(g.thumb, g.size), label: recordTitle(g) };
  if (currentShown()) return { id: "current", model: gameBoard(state.game.game), label: t("library.inProgress") };
  const first = Games.groupGames(games).unfinished[0] || Games.groupGames(games).finished[0];
  return first ? { id: first.id, model: recordBoard(first.thumb, first.size), label: recordTitle(first) } : { id: "", model: bareBoard(19), label: t("library.mine") };
}

/** The classic on the board, at the first of its famous moves. */
function classicOnBoard(id) {
  const c = C.CLASSICS.find((x) => x.id === id) || C.CLASSICS[0];
  const face = c && C.classicFace(c.id);
  return { id: c?.id || "", model: face ? recordBoard(face.thumb, face.size, face.move) : null, label: c ? C.tx(c.title) : t("library.classics") };
}

/** A row that puts its position on the board when it is pointed at or focused. */
const looks = (id, shown, onLook) => ({ onPointerEnter: () => onLook(id), onFocus: () => onLook(id), "data-shown": shown === id ? "" : undefined });

/** A row's analysis being made ("Analysing… 40%"). */
function rowNote(id) {
  const a = C.rowAnalysis(id);
  if (!a || a.queued) return null;
  return <span class="row-analysis">{t("sched.row.progress", [Math.round(a.progress * 100)])}</span>;
}

function fmtDate(value) {
  try {
    const lang = state.settings.lang;
    return new Date(value).toLocaleDateString(lang === "zh" ? "zh-CN" : lang, { year: "numeric", month: "short", day: "numeric" });
  } catch (_) {
    return "";
  }
}

/** When a game was last played: "Today", "Yesterday", "3 days ago" within the week, then the date. */
export function whenText(at, now = Date.now()) {
  const days = relativeDay(at, now);
  if (days === 0) return t("library.today");
  if (days === 1) return t("library.yesterday");
  if (days != null) return tn("library.daysAgo", days);
  return fmtDate(at);
}

export function recordTitle(g) {
  if (g.name) return g.name;
  if (g.source === "board") return t("board.free");
  if (g.source === "import") return t("library.untitled");
  return g.opponent === "ai" ? t("library.vsEngine", [g.rank != null ? rankLabel(g.rank) : "KataGo"]) : t("library.twoPlayers");
}

export function outcome(g) {
  // Only a game played here can be unfinished; a record or a board without a result says nothing.
  if (!g.result) return { label: g.source === "game" ? t("library.unfinished") : "", cls: "" };
  if (g.source === "import" || g.opponent !== "ai") return { label: C.resultText(g.result), cls: "" };
  const won = g.result.startsWith("B") === (g.humanColor !== -1);
  return { label: won ? t("library.won") : t("library.lost"), cls: won ? "good" : "bad" };
}

/** Who played, when the title does not say it: the opponent of a named game, the players of an imported record. */
function whoText(g) {
  if (g.source === "import") {
    const who = playersOf(g.playerBlack, g.playerWhite);
    return who ? `${who.black} · ${who.white}` : "";
  }
  if (!g.name || g.source === "board") return "";
  return g.opponent === "ai" ? t("library.vsEngine", [g.rank != null ? rankLabel(g.rank) : "KataGo"]) : t("library.twoPlayers");
}

/**
 * A row's facts, in one line: when, the board, the moves, who (when the
 * title does not say), and the biggest swing of an analysed game. The
 * names of a record are tagged with their script's language (a Japanese
 * or Korean name keeps its own glyphs whatever the interface language).
 */
function Facts({ g, swing = true }) {
  const turn = swing && g.swing ? t("library.swing", [g.swing.index, formatPoints(g.swing.loss)]) : "";
  const who = whoText(g);
  const before = [whenText(g.updatedAt), `${g.size} × ${g.size}`, tn("play.moveN", g.moves)].join(" · ");
  return (
    <>
      {before}
      {who && " · "}
      {who && <bdi lang={textLang(who) || undefined}>{who}</bdi>}
      {turn && " · " + turn}
    </>
  );
}

/** One game of the list. `unfinished`: its click continues the game, and its menu offers a look instead. */
/** @param {{ g: any, unfinished?: boolean, shown?: string, onLook?: (id: string) => any }} props */
function GameRow({ g, unfinished = false, shown, onLook }) {
  const o = outcome(g);
  const title = recordTitle(g);
  const rename = { icon: "edit", label: t("library.rename"), onClick: () => C.openSheet("rename", { id: g.id, name: g.name || title }) };
  const exportIt = { icon: "share", label: t("common.exportSgf"), onClick: () => C.exportRecord(g.id) };
  const remove = { icon: "trash", label: t("common.delete"), danger: true, onClick: () => C.deleteRecord(g.id) };
  return (
    <li class={`game-item ${unfinished ? "unfinished" : ""}`}>
      <button type="button" class={`group-row game-row ${shown === g.id ? "shown" : ""}`} {...looks(g.id, shown, onLook)} onClick={() => C.openRecord(g.id)} aria-label={unfinished ? `${t("library.continue")}: ${title}` : [title, o.label].filter(Boolean).join(" · ")}>
        <span class="gr-text">
          <strong lang={textLang(title) || undefined}>{title}</strong>
          <span>
            <Facts g={g} swing={!unfinished} />
            {rowNote(g.id)}
          </span>
        </span>
        {unfinished ? (
          <span class="row-action">{t("library.continue")}</span>
        ) : (
          o.label && <span class={`outcome ${o.cls}`}>{o.label}</span>
        )}
      </button>
      {unfinished ? (
        <MoreMenu id={"unf-" + g.id} label={t("a11y.moreFor", [title])} items={[{ icon: "eye", label: t("library.look"), onClick: () => C.lookAtRecord(g.id) }, exportIt, "-", remove]} />
      ) : (
        <MoreMenu id={"rec-" + g.id} label={t("a11y.moreFor", [title])} items={[rename, exportIt, "-", remove]} />
      )}
    </li>
  );
}

/** The game on the board has a row of its own until it is kept as a record (which has one, unfinished or with its result). */
function currentShown() {
  const g = state.game;
  return gameInProgress() && !(g.recordId && Games.listGames().some((r) => r.id === g.recordId));
}

/** The game on the board now, before it is saved: one row that continues it (Today's heading says the same). */
function CurrentGame({ shown, onLook }) {
  const g = state.game;
  if (!currentShown()) return null;
  return (
    <ul class="group games current-game">
      <li class="game-item">
        <button type="button" class={`group-row game-row ${shown === "current" ? "shown" : ""}`} {...looks("current", shown, onLook)} onClick={C.continueCurrent}>
          <span class="gr-text">
            <strong>{t("library.inProgress")}</strong>
            <span>{t("library.continueTitle", [g.game.size, g.game.moveNumber])}</span>
          </span>
          <span class="row-action">{t("library.continue")}</span>
        </button>
      </li>
    </ul>
  );
}

/** The games left unfinished: a short group of their own, each row continuing its game. */
function Unfinished({ games, ...look }) {
  if (!games.length) return null;
  const shown = state.ui.allUnfinished ? games : games.slice(0, UNFINISHED_SHOWN);
  return (
    <div class="games-group unfinished-group">
      <div class="group-head">
        <h3 class="slot-title">{t("library.unfinished")}</h3>
        {games.length > UNFINISHED_SHOWN && (
          <button type="button" class="link quiet clear-unfinished" onClick={C.clearUnfinished}>
            {t("library.clearUnfinished")}
          </button>
        )}
      </div>
      <ul class="group games">
        {shown.map((g) => (
          <GameRow g={g} unfinished {...look} />
        ))}
      </ul>
      {shown.length < games.length && (
        <button
          type="button"
          class="link show-all show-unfinished"
          onClick={() => {
            state.ui.allUnfinished = true;
            update();
          }}
        >
          {t("play.home.showAll", [games.length])}
        </button>
      )}
    </div>
  );
}

/** Your games (and imported records): the unfinished ones first, then a compact list. */
function MyGames(look) {
  useJobs(); // a row's "Analysing… 40%" follows its analysis
  const P = state.play;
  const { unfinished, finished: all } = Games.groupGames(Games.listGames());
  const controls = all.length >= LIST_CONTROLS;
  const sort = Games.SORTS.includes(P.sort) ? P.sort : "newest";
  const games = controls ? Games.sortGames(Games.filterGames(all, { kind: P.kind, query: P.query }), sort) : all;
  const compact = all.length > LIST_COMPACT && !state.ui.allGames && !P.query && P.kind === "all";
  const shown = compact ? games.slice(0, LIST_COMPACT) : games;
  const set = (patch) => update((s) => (s.play = { ...s.play, ...patch }));
  return (
    <section class="home-games" aria-label={t("library.mine")}>
      {!all.length && !unfinished.length && !gameInProgress() && <p class="muted">{t("library.emptyHelp")}</p>}
      <CurrentGame {...look} />
      <Unfinished games={unfinished} {...look} />
      {all.length > 0 && (
        <div class="games-group">
          {unfinished.length > 0 && (
            <div class="group-head">
              <h3 class="slot-title">{t("library.finished")}</h3>
            </div>
          )}
          {controls && (
            <div class="filters">
              <div class="chips" role="radiogroup" aria-label={t("library.filter")}>
                {["all", "won", "lost", "imported"].map((k) => (
                  <button type="button" role="radio" aria-checked={P.kind === k} class={`chip ${P.kind === k ? "on" : ""}`} onClick={() => set({ kind: k })}>
                    {t("library.kind." + k)}
                  </button>
                ))}
              </div>
              <label class="search">
                <Icon name="search" size={15} />
                <input type="search" placeholder={t("library.search")} aria-label={t("library.search")} value={P.query} onInput={(e) => set({ query: e.currentTarget.value })} />
              </label>
              <MoreMenu id="lib-sort" icon="sort" label={t("library.sort")} text={t("library.sort." + sort)} items={Games.SORTS.map((k) => ({ label: t("library.sort." + k), checked: sort === k, onClick: () => set({ sort: k }) }))} />
            </div>
          )}
          {games.length === 0 && <p class="muted center-text">{t("library.noMatch")}</p>}
          {shown.length > 0 && (
            <ul class="group games">
              {shown.map((g) => (
                <GameRow g={g} {...look} />
              ))}
            </ul>
          )}
          {shown.length < games.length && (
            <button
              type="button"
              class="link show-all"
              onClick={() => {
                state.ui.allGames = true;
                update();
              }}
            >
              {t("play.home.showAll", [games.length])}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function Classics({ shown, onLook }) {
  const done = state.profile.classics || {};
  return (
    <section class="home-classics" aria-label={t("library.classics")}>
      <ul class="group collection">
        {C.CLASSICS.map((g) => (
          <li>
            <button type="button" class={`group-row collection-row ${done[g.id]?.done ? "done" : ""} ${shown === g.id ? "shown" : ""}`} {...looks(g.id, shown, onLook)} onClick={() => C.openClassic(g.id)}>
              <span class="collection-year">{classicYear(g.date)}</span>
              <span class="gr-text">
                <strong>{C.tx(g.title)}</strong>
                <span>
                  {C.tx(g.blackName)} · {C.tx(g.whiteName)}
                </span>
              </span>
              <span class="outcome">{C.resultText(g.result)}</span>
              {done[g.id]?.done && <Icon name="check" size={15} />}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Openings and joseki: one row for the whole board and one for the corner. */
function Explorer() {
  return (
    <section class="home-explorer" aria-label={t("play.home.explorer")}>
      <p class="muted">{t("explorer.help")}</p>
      <ul class="group collection">
        {["whole", "corner"].map((mode) => (
          <li>
            <button type="button" class="group-row collection-row" data-explorer={mode} onClick={() => C.openExplorer(mode)}>
              <span class="gr-text">
                <strong>{t("explorer." + mode)}</strong>
                <span>{t("explorer.row." + mode)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
