/**
 * The Library (棋谱): your games and records, the classics, and the
 * openings, one list at a time; the record under the pointer or the focus
 * is on the board. Open board and Import SGF wait at the foot. Your games
 * begin with those left unfinished (a short group of their own); the list
 * has its filter, search and order (LibraryHome). A game opens in the same
 * review as after a game (app/review-ctl.js), its stored analysis at once.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import * as Games from "../data/games.js";
import { t, textLang, tn } from "../i18n.js";
import { state, update } from "../app/store.js";
import * as C from "../app/controller.js";
import { classicYear, rankLabel } from "../app/play.jsx";
import { Button, Icon, MoreMenu, MOD } from "../app/parts.jsx";
import { formatPoints } from "../rules.js";
import { playersOf, relativeDay } from "./import.js";
import { StageBoard, bareBoard, gameBoard, recordBoard } from "../app/stage.jsx";
import * as Engine from "../engine.js";
import { gameInProgress } from "./home.jsx";
import { Words } from "../app/words.jsx";

/** The list shows this many games at first ("Show all" for the rest). */
const LIST_COMPACT = 8;
/** A long list grows by this many rows as it is scrolled. */
const LIST_PAGE = 60;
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
  const look = useRef(newLook()).current;
  if (look.tab !== tab) Object.assign(look, { tab, id: "" });
  const props = { look };
  look.shown = onBoard(look).id;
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
      <LookBoard look={look} />
    </>
  );
}

/**
 * What the pointer or the focus is on, kept outside the page's own state:
 * moving over a list of a thousand games draws the board and the two rows
 * concerned, not the list. { tab, id: the row last looked at in this list,
 * shown: the row that is on the board (that one, else the first) }
 */
function newLook() {
  const all = new Set();
  const look = {
    tab: "",
    id: "",
    shown: "",
    on: (fn) => {
      all.add(fn);
      return () => all.delete(fn);
    },
    at: (id) => {
      if (look.id === id) return;
      look.id = look.shown = id;
      for (const fn of [...all]) fn();
    },
  };
  return look;
}

/** `read()` now, and again (with a render) whenever a look changes it. */
function useLook(look, read) {
  const [, force] = useState(0);
  const was = useRef(null);
  was.current = read();
  const again = useRef(null);
  again.current = () => read() !== was.current && force((n) => n + 1);
  useEffect(() => look.on(() => again.current()), [look]);
  return was.current;
}

const onBoard = (look) => (look.tab === "classics" ? classicOnBoard(look.id) : look.tab === "mine" ? recordOnBoard(look.id) : { id: "", model: bareBoard(19), label: t("play.home.explorer") });

function LookBoard({ look }) {
  useLook(look, () => look.id);
  const at = onBoard(look);
  return <StageBoard model={at.model} label={at.label} />;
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

/** The button of a row that puts its position on the board when it is pointed at or focused. */
function LookRow({ id, look, class: cls, children, ...rest }) {
  const shown = useLook(look, () => look.shown === id);
  return (
    <button type="button" class={`group-row ${cls} ${shown ? "shown" : ""}`} data-shown={shown ? "" : undefined} onPointerEnter={() => look.at(id)} onFocus={() => look.at(id)} {...rest}>
      {children}
    </button>
  );
}

const noteOf = (id) => {
  const a = C.rowAnalysis(id);
  return a && !a.queued ? t("sched.row.progress", [Math.round(a.progress * 100)]) : "";
};

/** A row's analysis being made ("Analysing… 40%"). */
function RowNote({ id }) {
  const [, set] = useState("");
  useEffect(() => Engine.sched.onChange(() => set(noteOf(id))), [id]);
  const text = noteOf(id);
  return text ? <span class="row-analysis">{text}</span> : null;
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
  const won = Games.playerWon(g);
  if (won === null) return { label: C.resultText(g.result), cls: "" };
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

/** What a row says about who and against whom, for the search. */
export const rowText = (g) => `${recordTitle(g)} ${whoText(g)}`;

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
/** @param {{ g: any, unfinished?: boolean, look?: any }} props */
function GameRow({ g, unfinished = false, look }) {
  const o = outcome(g);
  const title = recordTitle(g);
  const rename = { icon: "edit", label: t("library.rename"), onClick: () => C.openSheet("rename", { id: g.id, name: g.name || title }) };
  const exportIt = { icon: "share", label: t("common.exportSgf"), onClick: () => C.exportRecord(g.id) };
  const remove = { icon: "trash", label: t("common.delete"), danger: true, onClick: () => C.deleteRecord(g.id) };
  return (
    <li class={`game-item ${unfinished ? "unfinished" : ""}`}>
      <LookRow class="game-row" id={g.id} look={look} onClick={() => C.openRecord(g.id)}>
        <span class="gr-text">
          <strong lang={textLang(title) || undefined}>{title}</strong>
          <span>
            <Facts g={g} swing={!unfinished} />
            <RowNote id={g.id} />
          </span>
        </span>
        {unfinished ? (
          <span class="row-action">{t("library.continue")}</span>
        ) : (
          o.label && <span class={`outcome ${o.cls}`}>{o.label}</span>
        )}
      </LookRow>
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
function CurrentGame({ look }) {
  const g = state.game;
  if (!currentShown()) return null;
  return (
    <ul class="group games current-game">
      <li class="game-item">
        <LookRow class="game-row" id="current" look={look} onClick={C.continueCurrent}>
          <span class="gr-text">
            <strong>{t("library.inProgress")}</strong>
            <span>{t("library.continueTitle", [g.game.size, g.game.moveNumber])}</span>
          </span>
          <span class="row-action">{t("library.continue")}</span>
        </LookRow>
      </li>
    </ul>
  );
}

/** The games left unfinished: a short group of their own, each row continuing its game. */
function Unfinished({ games, look }) {
  const list = useRef(null);
  const reveal = useReveal(list);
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
      <ul class="group games" ref={list}>
        {shown.map((g) => (
          <GameRow g={g} unfinished look={look} />
        ))}
      </ul>
      {shown.length < games.length && (
        <button
          type="button"
          class="link show-all show-unfinished"
          onClick={() => {
            reveal(shown.length);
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

/** "Show all" goes away once it is pressed: with the keyboard, the focus moves on to the first row it brought. Call with that row's place. */
function useReveal(list) {
  const at = useRef(-1);
  // (With the rows, not after them; and not before they are there: another change may be drawn first.)
  useLayoutEffect(() => {
    const row = at.current < 0 ? null : list.current?.children[at.current];
    if (!row) return;
    row.querySelector("button")?.focus({ preventScroll: true });
    at.current = -1;
  });
  return (i) => (at.current = i);
}

/** How many rows of a long list are drawn: more as its end comes near. `key` changes with what is listed. */
function useGrowing(list, total, key) {
  const [grown, setGrown] = useState({ key, n: LIST_PAGE });
  const n = grown.key === key ? grown.n : LIST_PAGE;
  useEffect(() => {
    const rows = list.current?.children;
    if (n >= total || !rows?.length) return;
    const io = new IntersectionObserver((seen) => seen.some((e) => e.isIntersecting) && setGrown({ key, n: n + LIST_PAGE }));
    for (const row of new Set([rows[Math.max(0, rows.length - LIST_PAGE / 2)], rows[rows.length - 1]])) io.observe(row);
    return () => io.disconnect();
  }, [list, key, n, total]);
  return n;
}

/** Your games (and imported records): the unfinished ones first, then a compact list. */
function MyGames({ look }) {
  const P = state.play;
  const { unfinished, finished: all } = Games.groupGames(Games.listGames());
  const controls = all.length >= LIST_CONTROLS;
  const sort = Games.SORTS.includes(P.sort) ? P.sort : "newest";
  const games = controls ? Games.sortGames(Games.filterGames(all, { kind: P.kind, query: P.query, said: rowText }), sort) : all;
  const compact = all.length > LIST_COMPACT && !state.ui.allGames && !P.query && P.kind === "all";
  const list = useRef(null);
  const reveal = useReveal(list);
  const drawn = useGrowing(list, compact ? 0 : games.length, [compact, P.kind, P.query, sort].join());
  const shown = games.slice(0, compact ? LIST_COMPACT : drawn);
  const set = (patch) => update((s) => (s.play = { ...s.play, ...patch }));
  return (
    <section class="home-games" aria-label={t("library.mine")}>
      {!all.length && !unfinished.length && !gameInProgress() && <p class="muted">{t("library.emptyHelp")}</p>}
      <CurrentGame look={look} />
      <Unfinished games={unfinished} look={look} />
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
              <MoreMenu id="lib-sort" left icon="sort" label={t("library.sort")} text={t("library.sort." + sort)} items={Games.SORTS.map((k) => ({ label: t("library.sort." + k), checked: sort === k, onClick: () => set({ sort: k }) }))} />
              <label class="search">
                <Icon name="search" size={15} />
                <input type="search" placeholder={t("library.search")} aria-label={t("library.search")} value={P.query} onInput={(e) => set({ query: e.currentTarget.value })} />
              </label>
            </div>
          )}
          {games.length === 0 && <p class="muted center-text">{t("library.noMatch")}</p>}
          {shown.length > 0 && (
            <ul class="group games" ref={list}>
              {shown.map((g) => (
                <GameRow g={g} look={look} />
              ))}
            </ul>
          )}
          {compact && (
            <button
              type="button"
              class="link show-all"
              onClick={() => {
                reveal(shown.length);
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

function Classics({ look }) {
  const done = state.profile.classics || {};
  return (
    <section class="home-classics" aria-label={t("library.classics")}>
      <ul class="group collection">
        {C.CLASSICS.map((g) => (
          <li>
            <LookRow class={`collection-row ${done[g.id]?.done ? "done" : ""}`} id={g.id} look={look} onClick={() => C.openClassic(g.id)}>
              <span class="collection-year">{classicYear(g.date)}</span>
              <span class="gr-text">
                <strong>{C.tx(g.title)}</strong>
                <span>
                  {C.tx(g.blackName)} · {C.tx(g.whiteName)}
                </span>
              </span>
              <span class="outcome">{C.resultText(g.result)}</span>
              {done[g.id]?.done && <Icon name="check" size={15} />}
            </LookRow>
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
