/**
 * Play: the live game and scoring. The review over any game, which is also
 * the post-game review the board turns into when a game ends, is
 * review.jsx (split out of this file).
 */
import { useEffect, useRef } from "preact/hooks";
import { BLACK, WHITE, coordLabel, formatPoints, rulesetById } from "../rules.js";
import { t, tn } from "../i18n.js";
import { state, update, useClockTicks } from "./store.js";
import * as C from "./controller.js";
import { freshAtari } from "./insight.js";
import { simulate } from "./story.js";
import { hintText, warningText } from "./teach-why.js";
import { clockTime, formatClock, timeWord } from "../model/clock.js";
import { timeText } from "./time-field.jsx";
import { NextLevel, RematchButtons } from "./next-game.jsx";
import { tallyVerdicts, verdictOf } from "../play/verdict.js";
import { Board, Button, Icon, IconButton, MoreMenu, Stone, MOD, SHIFT } from "./parts.jsx";
import { ScoreCard } from "./score-card.jsx";
import { HumanHint } from "./human-hint.jsx";
import { NarrowFold, Toolbar } from "./chrome.jsx";
import { ReviewView } from "./review.jsx";
import { classicYear, colorName, moveNumbers, rankLabel } from "./game-view.js";
import { FirstCountNote } from "./beginner.jsx";

// Shared with the review (review.jsx); classicYear and rankLabel are still imported from here.
export { classicYear, rankLabel };

/* ------------------------------------------------------------------ play */

/** Teaching "Show better": simulate the better continuation over the position before the blunder. */
function teachPreview(g, node) {
  const pv = g.pending?.showBest ? g.pending.bestPv : null;
  if (!pv || pv.length < 2 || !node.parent) return null;
  const steps = simulate(node.parent.board.signMap, g.humanColor, pv);
  const gone = new Set(steps.flatMap((st) => (st.captured || []).map((p) => p.x + "," + p.y)));
  const stones = steps.filter((st) => !st.pass && st.move).map((st) => ({ x: st.move.x, y: st.move.y, c: st.color, n: st.n }));
  const lastAt = new Map();
  stones.forEach((m, i) => lastAt.set(m.x + "," + m.y, i));
  const moves = stones.filter((m, i) => lastAt.get(m.x + "," + m.y) === i && !steps.slice(m.n).some((st) => (st.captured || []).some((p) => p.x === m.x && p.y === m.y)));
  const base = node.parent.board.signMap;
  const board = gone.size ? base.map((row, y) => row.map((v, x) => (gone.has(x + "," + y) ? 0 : v))) : base;
  return { board, moves };
}

export function PlayView() {
  const s = state;
  if (C.playReviewing()) return <ReviewView />;
  const g = s.game;
  const game = g.game;
  const focus = s.settings.focus;
  const node = game.current;
  const scoring = g.scoring;
  const marks = [];
  const tp = teachPreview(g, node);
  if (g.hint) marks.push({ ...g.hint, type: "circle", tone: "accent" });
  if (tp) {
    if (g.pending.move) marks.push({ ...g.pending.move, type: "cross", tone: "bad" });
  } else if (g.pending?.showBest && g.pending.best) {
    marks.push({ ...g.pending.best, type: "circle", tone: "good" });
  }
  if (scoring && scoring.source !== "pending" && scoring.open) {
    for (const p of scoring.open.points) marks.push({ ...p, type: "area", tone: "bad" });
  }
  // Teaching: the stones just put in atari carry a small triangle, when nothing else is being shown.
  const atari = !marks.length && !scoring && !tp ? newAtari(g) : null;
  if (atari) marks.push({ ...atari.stones[0], type: "triangle", tone: atari.color === g.humanColor ? "bad" : "good" });
  const myTurn = g.opponent === "human" || game.turn === g.humanColor;
  const paused = !!g.paused && !scoring && !node.result && game.phase === "playing";
  const veil = paused && g.rated && g.opponent === "ai";
  const model = {
    size: game.size,
    board: tp ? tp.board : node.board.signMap,
    lastMove: tp ? null : node.move,
    marks,
    ownership: null,
    territory: scoring ? scoring.score.territory : null,
    deadStones: scoring ? scoring.dead : [],
    variation: tp ? tp.moves : null,
    moveNumbers: tp ? null : moveNumbers(game),
    showCoords: s.settings.coords, coordsAround: s.settings.coordsAround, tall: s.settings.tallBoard,
    view: null,
    ghost: g.ghost ? { ...g.ghost, color: game.turn } : null,
    hoverColor: scoring || paused || tp ? null : game.turn,
    interactive: !paused && !g.thinking && !g.pending && (scoring ? true : game.phase === "playing" && !node.result && myTurn),
  };
  return (
    <>
      <Toolbar sub={focus ? null : gameFacts(g)}>{focus && <FocusTools />}</Toolbar>
      <div class={`workspace ${focus ? "focus" : ""} ${scoring ? "is-scoring" : ""} ${node.result ? "is-over" : ""}`}>
        <section class="stage" aria-label={t("nav.play")}>
          <Board model={model} onPlay={C.humanPlay} onHover={(v) => (v ? C.canPlayHere(v.x, v.y) : true)} inert={paused} hidden={veil} />
          {veil && (
            <div class="paused-veil enter-fade" role="status">
              <strong>{t("play.paused")}</strong>
              <p class="fine">{t("play.pausedRated")}</p>
              <Button kind="primary" icon="resume" onClick={C.togglePause}>
                {t("play.resume")}
              </Button>
            </div>
          )}
          {paused && !veil && (
            <div class="float-bar enter-up" role="status">
              <span>{t("play.paused")}</span>
              <Button kind="primary" size="sm" icon="resume" onClick={C.togglePause}>
                {t("play.resume")}
              </Button>
            </div>
          )}
          {g.proposal && !scoring && !node.result && !g.passAsk && !paused && <ProposalBar />}
          {focus && g.passAsk && !paused && <PassAsk float />}
        </section>
        {!focus && <PlayPanel />}
      </div>
    </>
  );
}

/** Size, komi, handicap, time and move: the game's facts, in one line. */
function gameFacts(g) {
  const game = g.game;
  const clockText = g.clock ? timeText(timeWord(clockTime(g.clock)), game.size) : null;
  return [
    `${game.size} × ${game.size}`,
    t(rulesetById(game.rules).labelKey),
    t("play.komiN", [formatPoints(game.komi)]),
    game.handicap ? t("play.handicapN", [game.handicap]) : null,
    clockText,
    game.moveNumber ? tn("play.moveN", game.moveNumber) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function ProposalBar() {
  return (
    <div class="float-bar enter-up" role="status">
      <span>{t("play.proposeCount")}</span>
      <Button kind="primary" size="sm" onClick={C.acceptCount}>
        {t("play.countNow")}
      </Button>
      <Button kind="ghost" size="sm" onClick={C.dismissProposal}>
        {t("play.keepPlaying")}
      </Button>
    </div>
  );
}

/**
 * A pass just played, in words: "You passed", "The computer passed",
 * "Black passed" (a game between two people); "" otherwise.
 */
function passText(g) {
  const last = g.game.current.move;
  if (!last?.pass) return "";
  if (g.opponent === "human") return t("play.passedBy", [colorName(last.color)]);
  return t(last.color === g.humanColor ? "play.youPassed" : "play.theyPassed");
}

/** The status line: whose turn it is, after what a pass just played says. */
function statusText(g) {
  const passed = !g.scoring && !g.game.current.result ? passText(g) : "";
  const now = turnText(g);
  return passed ? `${passed} · ${now}` : now;
}

/** The stones the computer's last move put in atari, on the player's turn with teaching on; else null. */
function newAtari(g) {
  const node = g.game.current;
  return C.teachingOn() && g.opponent === "ai" && !node.result && g.game.turn === g.humanColor ? freshAtari(node, g.humanColor) : null;
}

function turnText(g) {
  const game = g.game;
  if (g.scoring) return t(game.rules === "chinese" ? "score.titleArea" : "play.scoring");
  if (game.current.result) return C.resultText(game.current.result);
  if (g.paused) return t("play.paused");
  if (g.pending) return t("teach.paused");
  if (g.engineFailed && C.isComputerTurn()) return t("play.engineFailed");
  if (g.thinking && C.isComputerTurn()) return t("play.thinking");
  if (g.thinking) return t("play.hintThinking");
  const color = colorName(game.turn);
  if (g.opponent === "human") return t("play.toPlay", [color]);
  if (game.turn !== g.humanColor) return t("play.theirTurn");
  const atari = newAtari(g);
  if (atari) return t(atari.color === g.humanColor ? "teach.inAtari" : "teach.canCapture");
  return t("play.yourTurn");
}

function FocusTools() {
  const g = state.game;
  const game = g.game;
  const over = !!game.current.result;
  const playing = game.phase === "playing" && !over && !g.scoring;
  const myTurn = g.opponent === "human" || game.turn === g.humanColor;
  const canUndo = !!game.current.parent && !g.thinking;
  const timed = !!g.clock && playing;
  return (
    <div class="focus-tools" role="toolbar" aria-label={t("play.focus")}>
      <span class="focus-status">
        <Stone color={game.turn} size={12} /> {statusText(g)}
      </span>
      {g.clock && <ClockFace color={game.turn} mini />}
      {timed && <IconButton icon={g.paused ? "resume" : "pause"} label={t(g.paused ? "play.resume" : "play.pause")} active={!!g.paused} onClick={C.togglePause} />}
      <IconButton icon="pass" label={t("common.pass")} onClick={C.requestPass} disabled={!playing || g.paused || !myTurn || g.thinking || !!g.pending} />
      <IconButton icon="undo" label={t("common.undo")} onClick={C.undo} disabled={!playing || g.paused || !canUndo} />
      <IconButton icon="focus" label={t("play.exitFocus")} active onClick={C.toggleFocus} />
    </div>
  );
}

/**
 * The pass waiting for its confirmation: in the panel (or over the board
 * in focus mode, which has no panel). Its button takes the focus, and gives
 * it back when the question goes.
 */
function PassAsk({ float = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const prev = /** @type {HTMLElement | null} */ (document.activeElement);
    ref.current?.querySelector(".btn.primary")?.focus({ preventScroll: true });
    return () => {
      if (prev?.isConnected) prev.focus?.({ preventScroll: true });
    };
  }, []);
  return (
    <div class={`pass-ask enter-up ${float ? "float-bar" : ""}`} role="group" aria-label={t("play.passConfirm")} ref={ref}>
      <p>{C.passAskText()}</p>
      <div class="actions">
        <Button kind="primary" size="sm" onClick={C.passNow}>
          {t("common.pass")}
        </Button>
        <Button kind="ghost" size="sm" onClick={C.cancelPass}>
          {t("common.cancel")}
        </Button>
      </div>
    </div>
  );
}

function PlayerRow({ color }) {
  const g = state.game;
  const game = g.game;
  const over = !!game.current.result || !!g.scoring;
  const active = game.turn === color && game.phase === "playing" && !over;
  const caps = game.board.getCaptures(color) || 0;
  let name;
  let sub = "";
  if (g.opponent === "ai" && color !== g.humanColor) {
    name = state.engine.available ? "KataGo" : t("play.offlineEngine");
    sub = rankLabel(g.rank);
  } else if (g.opponent === "ai") {
    name = t("play.you");
    // Your level — the estimate once a game is rated, else what you said you are.
    const e = C.playerEstimate({ size: game.size });
    const rank = e.games > 0 ? e.rank : C.playerRankNow();
    if (rank != null) sub = rankLabel(rank);
  } else name = colorName(color);
  const fx = g.captureFx && g.captureFx.color === color && performance.now() - g.captureFx.at < 1200 ? g.captureFx : null;
  const showPause = active && !!g.clock && !g.pending;
  return (
    <div class={`player ${active ? "active" : ""}`}>
      <Stone color={color} size={36} />
      <div class="player-name">
        <strong>{name}</strong>
        <span>
          {sub}
          {sub && caps > 0 && " · "}
          <span class={`player-caps ${fx ? "bump" : ""}`} title={t("play.captures")} key={fx ? fx.at : "caps"}>
            {caps > 0 ? t("play.capturesN", [caps]) : ""}
            {fx && <em class="cap-fx">+{fx.n}</em>}
          </span>
        </span>
      </div>
      {g.clock && (
        <span class="clock-group">
          <ClockFace color={color} active={active && !g.paused} />
          {showPause && <IconButton icon={g.paused ? "resume" : "pause"} size={14} label={t(g.paused ? "play.resume" : "play.pause")} active={!!g.paused} class="clock-pause" onClick={C.togglePause} />}
        </span>
      )}
      {active && g.thinking && C.isComputerTurn() && (
        <span class="thinking" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      )}
    </div>
  );
}

/**
 * One side's clock. It re-renders on each tick by itself
 * (store.js useClockTicks); a tick no longer re-renders the app.
 */
function ClockFace({ color, active = false, mini = false }) {
  useClockTicks();
  const clock = state.game?.clock;
  const side = clock ? clock[color === BLACK ? "b" : "w"] : null;
  if (!side) return null;
  if (mini) return <span class="clock mini">{formatClock(side)}</span>;
  const low = side.left <= 10 && active;
  return (
    <span class="clock-face">
      <span class={`clock ${active ? "running" : ""} ${low ? "low" : ""}`} aria-label={t("play.clock")}>
        {formatClock(side)}
      </span>
      {clockTime(clock)?.kind === "byo" && <span class="clock-byo">{t("play.byoLeft", [side.periods])}</span>}
    </span>
  );
}

function EvalBar() {
  const g = state.game;
  const e = g.eval;
  if (!state.settings.showEval || !e || !Number.isFinite(e.winrate)) return null;
  const b = Math.round(e.winrate * 100);
  const lead = e.scoreLead;
  return (
    <div class="eval-bar" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={b} aria-label={t("play.evalLabel")}>
      <div class="eval-track">
        <i style={{ width: `${b}%` }} />
      </div>
      <span class="fine">{t("play.evalText", [lead >= 0 ? t("common.black") : t("common.white"), formatPoints(Math.round(Math.abs(lead) * 2) / 2)])}</span>
    </div>
  );
}

/** The verdict on the player's last move (play/verdict.js), when the balance is shown or the game teaches. */
function verdictShown(g) {
  return g.opponent === "ai" && !!g.verdicts && (state.settings.showEval || C.teachingOn());
}

function LastVerdict() {
  const g = state.game;
  if (!verdictShown(g) || g.pending) return null;
  const line = g.game.mainLine();
  const node = [...line].reverse().find((n) => n.move && !n.move.pass && n.move.color === g.humanColor);
  const loss = node ? g.verdicts[node.id] : null;
  const v = verdictOf(loss, state.settings.playerRank);
  if (!v) return null;
  const pts = formatPoints(Math.round(loss * 2) / 2);
  return (
    <p class={`verdict v-${v}`} aria-live="polite">
      <i aria-hidden="true" />
      {t(`play.verdict.${v}`, [pts])}
    </p>
  );
}

/** How many of the last moves the closed list shows. */
const RECENT = 5;

function MoveStrip() {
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
  // Before the first move, one quiet line (the opening tip while
  // teaching, else where to start and how to find the keys) instead of a
  // heading, "No moves yet" and a table of keys.
  const tip = line.length < 12 && C.teachingOn() && g.opponent === "ai" && game.size >= 13;
  const from = all ? 0 : Math.max(0, line.length - RECENT);
  return (
    <section class={`moves ${all && line.length ? "open" : ""}`} aria-label={t("play.moveList")}>
      {tip && <p class="quiet-note opening-tip">{t("tip.opening." + (Math.floor(line.length / 4) + 1))}</p>}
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

function TeachCard() {
  const g = state.game;
  const p = g.pending;
  return (
    <section class="card teach enter-up" role="alertdialog" aria-live="assertive" aria-labelledby="teach-title">
      <h2 id="teach-title">{t("teach.title")}</h2>
      <p>{warningText(formatPoints(p.loss), p.reason)}</p>
      <div class="actions wrap">
        <Button kind="primary" onClick={C.teachTakeBack}>
          {t("teach.takeBack")}
        </Button>
        {p.best && !p.showBest && (
          <Button kind="ghost" onClick={C.teachShowBest}>
            {t("teach.showBetter")}
          </Button>
        )}
        <Button kind="ghost" onClick={C.teachKeep}>
          {t("teach.keep")}
        </Button>
      </div>
      <p class="fine">{t("teach.note")}</p>
    </section>
  );
}

function PlayPanel() {
  const g = state.game;
  const game = g.game;
  const over = !!game.current.result;
  const playing = game.phase === "playing" && !over && !g.scoring;
  const paused = !!g.paused && playing;
  const veil = paused && g.rated && g.opponent === "ai";
  const myTurn = g.opponent === "human" || game.turn === g.humanColor;
  const canUndo = !!game.current.parent && !g.thinking;
  return (
    <aside class="panel play-panel" aria-label={t("play.panel")}>
      <h1 class="sr-only">{t("nav.play")}</h1>
      <section class="players" aria-label={t("play.players")}>
        <PlayerRow color={BLACK} />
        <PlayerRow color={WHITE} />
      </section>
      {!veil && <EvalBar />}
      {!veil && <LastVerdict />}
      <div class="panel-state" key={g.scoring ? "scoring" : over ? "over" : g.pending ? "pending" : "play"}>
        {!g.scoring && !over && (
          <p class="status-line" aria-live="off">
            {statusText(g)}
          </p>
        )}
        {g.engineFailed && playing && C.isComputerTurn() && (
          <div class="actions">
            <Button kind="primary" icon="resume" onClick={C.retryComputerMove}>
              {t("play.retryMove")}
            </Button>
          </div>
        )}
        {g.pending && <TeachCard />}
        {g.scoring && <ScoringCard />}
        {over && !g.scoring && <ResultCard />}
        {playing && g.passAsk && <PassAsk />}
        {g.hint && (
          <p class="note">
            <Icon name="bulb" size={15} /> {hintText(coordLabel(g.hint.x, g.hint.y, game.size), g.hint.reason)}
          </p>
        )}
        {g.ghost && <p class="fine">{t("play.confirmHint")}</p>}
      </div>
      {!veil && !g.scoring && (
        <NarrowFold label={t("play.moveList")}>
          <MoveStrip />
        </NarrowFold>
      )}
      {!state.engine.available && g.opponent === "ai" && <p class="fine offline-note">{t("play.offlineNote")}</p>}
      {playing && !g.pending && !g.passAsk && (
        <div class="panel-foot">
          <div class="actions">
            <Button onClick={C.requestPass} disabled={paused || !myTurn || g.thinking}>
              {t("common.pass")}
            </Button>
            <Button onClick={C.undo} disabled={paused || !canUndo} title={`${t("common.undo")} (${MOD}Z)`}>
              {t("common.undo")}
            </Button>
            <Button onClick={C.askHint} disabled={paused || !myTurn || g.thinking} title={`${t("common.hint")} (${SHIFT}${MOD}H)`}>
              {t("common.hint")}
            </Button>
          </div>
          <MoreMenu
            id="play-more"
            icon={null}
            text={t("common.more")}
            items={[
              { icon: "redo", label: t("common.redo"), kbd: `${SHIFT}${MOD}Z`, onClick: C.redo, disabled: paused || !C.canRedo() },
              { icon: "chart", label: t("play.reviewSoFar"), onClick: C.reviewCurrentGame, disabled: paused || game.mainLine().length < 2 },
              { icon: "check", label: t("play.countNow"), onClick: C.acceptCount, disabled: paused || game.moveNumber < game.size * 2 },
              { icon: "focus", label: t("play.focus"), kbd: `${MOD}.`, onClick: C.toggleFocus },
              "-",
              { icon: "save", label: g.saved ? t("play.saveAgain") : t("play.save"), onClick: () => C.saveToLibrary(), disabled: game.moveNumber === 0 },
              { icon: "share", label: t("common.exportSgf"), onClick: () => C.exportSGF(), disabled: veil },
              { icon: "plus", label: t("common.newGame"), kbd: `${MOD}N`, onClick: () => C.openNewGame() },
              "-",
              { icon: "flag", label: t("common.resign"), onClick: C.requestResign, danger: true },
            ]}
          />
        </div>
      )}
    </aside>
  );
}

function ScoringCard() {
  const g = state.game;
  return (
    <ScoreCard sc={g.scoring} komi={g.game.komi} onConfirm={C.confirmScore} onCancel={C.resumePlay}>
      <FirstCountNote />
    </ScoreCard>
  );
}

/**
 * A finished game on the board without its review (rare: the review opens
 * by itself when a game ends): the result and the way into the review.
 */
/**
 * The game in one line under the result: its length, and how your moves
 * went (play/verdict.js) when they were judged.
 */
function GameTally() {
  const g = state.game;
  const moves = g.game.mainLine().length - 1;
  // Only the moves the game kept (a move taken back keeps its verdict in g.verdicts).
  const counts = tallyVerdicts(g.game.mainLine(), g.verdicts, state.settings.playerRank);
  const judged = counts.good + counts.slack + counts.mistake > 0;
  return (
    <div class="game-tally">
      <span>{tn("play.moveN", moves)}</span>
      {judged && <span>{t("play.result.verdicts", [counts.good, counts.slack, counts.mistake])}</span>}
    </div>
  );
}

function ResultCard() {
  const g = state.game;
  const headline = C.resultHeadline(g);
  return (
    <section class="card result-card enter-up" aria-live="polite">
      <span class="eyebrow">{t("play.gameOver")}</span>
      <strong class="result-big">{headline}</strong>
      {headline !== C.resultText(g.game.current.result) && <span class="muted">{C.resultText(g.game.current.result)}</span>}
      {C.unratedReason(g) && <span class="fine unrated-note">{C.unratedReason(g)}</span>}
      <GameTally />
      {g.opponent === "ai" && <HumanHint />}
      <div class="actions">
        <Button kind="primary" onClick={() => C.openPostGame(g, { inPlace: false })}>
          {t("play.reviewGame")}
        </Button>
        <RematchButtons primary={false} />
      </div>
      <NextLevel />
    </section>
  );
}

