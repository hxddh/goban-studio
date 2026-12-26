/**
 * Play without a game on the board (下棋): the suggested game with the
 * page's one primary button, the other board as a quieter word beside it,
 * and New game for every other setting (PlayStart). Today (app/today.jsx)
 * shares the headings. The suggestion comes from the player model
 * (model/player.js suggestedGame, through app/play-ctl.js recommendedGame).
 */
import { t, tn } from "../i18n.js";
import { state } from "../app/store.js";
import * as C from "../app/controller.js";
import { rankLabel } from "../app/play.jsx";
import { colorName } from "../app/game-view.js";
import { estimateLabel } from "../app/estimate-label.js";
import { Button } from "../app/parts.jsx";
import { StageBoard, bareBoard, gameBoard } from "../app/stage.jsx";
import { Words } from "../app/words.jsx";

/**
 * A game is in progress: on the board, not finished, and with at least one
 * move of the player's (the same rule that keeps it when something
 * replaces it, play-ctl unfinishedGame; a board where only the computer
 * moved is not one).
 */
export function gameInProgress(g = state.game) {
  return C.unfinishedGame(g);
}

/** Play with no game on the board: what to play next. */
export function PlayStart() {
  return (
    <>
      <div class="page play-home">
        {gameInProgress() ? <ContinueHero /> : <SuggestedHero />}
        <Level />
        <div class="page-foot">
          <Button class="flush" onClick={() => C.openNewGame()}>
            {t("play.home.otherGame")}
          </Button>
        </div>
      </div>
      <NextGameBoard />
    </>
  );
}

/** The board of the next game: the one in progress as it stands, or an empty one of the suggested size. */
export function NextGameBoard() {
  const g = state.game;
  return gameInProgress() ? <StageBoard model={gameBoard(g.game)} label={t("library.inProgress")} /> : <StageBoard model={bareBoard(C.recommendedGame().size)} label={t("play.suggest.title")} />;
}

/** "Move 75. Your turn.": the game in progress, said by what it waits for. */
export function ContinueHero({ eyebrow = t("library.inProgress"), other = false }) {
  const g = state.game;
  const game = g.game;
  const n = game.moveNumber + 1;
  // Both passed: the game waits for its count, not for a move.
  const said = game.phase === "scoring" ? t("today.counting") : g.opponent !== "ai" ? t("today.moveOf", [n, colorName(game.turn)]) : t(game.turn === g.humanColor ? "today.moveYours" : "today.moveTheirs", [n]);
  return (
    <section class="hero" data-hero="continue">
      <span class="eyebrow">{eyebrow}</span>
      <h1><Words>{said}</Words></h1>
      <p class="muted">{[`${game.size} × ${game.size}`, g.opponent === "ai" ? t("library.vsEngine", [rankLabel(g.rank)]) : t("library.twoPlayers")].join(" · ")}</p>
      <div class="hero-actions">
        <Button kind="primary" onClick={C.continueCurrent}>
          {t("library.continue")}
        </Button>
        {other && <Button onClick={() => C.openNewGame()}>{t("common.newGame")}</Button>}
      </div>
    </section>
  );
}

function playSuggested(rec, quick) {
  const g = quick ? rec.quick : rec;
  C.newGame({ size: g.size, opponentRank: g.opponentRank, handicap: g.handicap, opponent: "ai", color: 1 });
}

export function SuggestedHero({ eyebrow = t("play.suggest.title") }) {
  const rec = C.recommendedGame();
  const why = `${rec.handicap ? t("play.suggest.handicap", [rec.handicap]) : t("play.suggest.even")} · ${rec.weak ? t("play.suggest.because", [rec.weak.theme === "endgame" ? t("topic.endgame") : C.themeName(rec.weak.theme)]) : t("play.suggest.level")}`;
  return (
    <section class="hero" data-hero="suggested">
      <span class="eyebrow">{eyebrow}</span>
      <h1><Words>{t("play.suggest.game", [rec.size, rankLabel(rec.label)])}</Words></h1>
      <p class="muted">{why}</p>
      <div class="hero-actions">
        <Button kind="primary" onClick={() => playSuggested(rec)}>
          {t("play.suggest.play")}
        </Button>
        <Button class="hero-other" onClick={() => playSuggested(rec, true)}>
          {t("play.suggest.other", [rec.quick.size])}
        </Button>
      </div>
    </section>
  );
}

/** The estimate as one number with its ±, once a game is rated. */
export function Level() {
  const e = C.playerEstimate();
  if (!(e.games > 0)) return null;
  return (
    <p class="fine play-level section">
      {t("common.label", [t("play.home.level")])}<strong title={t("strength.about")}>{estimateLabel(e)}</strong> · {tn("play.home.levelGames", e.games)}
    </p>
  );
}
