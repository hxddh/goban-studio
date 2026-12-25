/**
 * After a game: the next one, one press away. The same game again, the same
 * game with the colours changed, and, when the result moved the player's
 * level, the opponent that suits it now.
 */
import { t } from "../i18n.js";
import { state } from "./store.js";
import * as C from "./controller.js";
import { rankLabel } from "./game-view.js";
import { Button } from "./parts.jsx";

/** The opponent that suits the player now, when it is not the one just played. */
export function NextLevel() {
  const next = C.nextOpponent();
  if (!next) return null;
  return (
    <p class="next-level">
      {t("play.nextLevel", [rankLabel(next.label)])}{" "}
      <button type="button" class="link" onClick={() => C.rematch({ opponentRank: next.opponentRank, handicap: next.handicap })}>
        {t("play.nextLevelGo")}
      </button>
    </p>
  );
}

/** Rematch, and with the colours changed; for a game that cannot be set up again, New game. */
export function RematchButtons({ primary = true }) {
  const g = state.game;
  const kind = primary ? "primary" : "secondary";
  if (!C.canRematch(g))
    return (
      <Button kind={kind} onClick={() => C.openNewGame()}>
        {t("common.newGame")}
      </Button>
    );
  return (
    <>
      <Button kind={kind} class="rematch" onClick={() => C.rematch()}>
        {t("play.rematch")}
      </Button>
      {g.opponent === "ai" && !g.game.handicap && (
        <Button class="rematch-swap" onClick={() => C.rematch({ swap: true })}>
          {t("play.rematchSwap")}
        </Button>
      )}
    </>
  );
}
