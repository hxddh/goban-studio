/**
 * After a game: the next one, one or two presses away. The same game again, the same
 * game with the colours changed, and, when the result moved the player's
 * level, the opponent and the stones that suit it now.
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
      {t(next.handicap ? "play.nextLevelStones" : state.game.game.handicap ? "play.nextLevelEven" : "play.nextLevel", [rankLabel(next.label), next.handicap])}{" "}
      <button type="button" class="link" onClick={() => C.rematch({ opponentRank: next.opponentRank, handicap: next.handicap })}>
        {t("play.nextLevelGo")}
      </button>
    </p>
  );
}

/** The rematch with the colours changed, as a row of the menu beside Rematch; none with a handicap, whose colours are fixed. */
export function swapItem() {
  const g = state.game;
  if (g?.opponent !== "ai" || g.game.handicap || !C.canRematch(g)) return [];
  return [{ icon: "replay", label: t("play.rematchSwap"), onClick: () => C.rematch({ swap: true }) }];
}

/** Rematch; for a game that cannot be set up again, New game. */
export function RematchButton({ primary = true }) {
  const g = state.game;
  const kind = primary ? "primary" : "secondary";
  if (!C.canRematch(g))
    return (
      <Button kind={kind} onClick={() => C.openNewGame()}>
        {t("common.newGame")}
      </Button>
    );
  return (
    <Button kind={kind} class="rematch" onClick={() => C.rematch()}>
      {t("play.rematch")}
    </Button>
  );
}
