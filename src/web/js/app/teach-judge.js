/**
 * What the player's move cost, right after it: the verdict of the panel
 * and the move list, and the teaching game's pause (game-turn.js asks).
 */
import * as Engine from "../engine.js";
import { t } from "../i18n.js";
import { state, updateSlice, announce } from "./store.js";
import { teachingOn } from "./ctl-core.js";
import { warningReason, warningText } from "./teach-why.js";
import { gameSignal } from "./game-session.js";
import { moveLoss, teachingPause, worthStopping } from "../play/verdict.js";

/** From this many points on a move that would pass is looked at once more. */
const DOUBTFUL = 5;
/** How far below the bar the quicker looks may be (points). */
export const MARGIN = 1.5;

/**
 * How the player's move (at `node`) compares with the best one: said
 * quietly in the panel and the move list; in a teaching game only a move
 * that changes the game pauses the reply (verdict.js teachingPause) — the
 * rest waits for the review, so the game keeps its flow. True when it
 * paused. On a small board not every blunder does (verdict.js worthStopping).
 *
 * The opponent's own search does not say it: it is another network's, and
 * the difference of two networks is not what a move cost (engine.js weigh).
 * A pause takes a second, closer look that finds the blunder too, and gives
 * a reason only when both looks found it (teach-why.js).
 */
export async function judgeMove(g, gen, node, result) {
  const from = node.parent;
  const move = node.move;
  if (!from || !move || move.pass) return false;
  const signal = gameSignal(g);
  const gone = () => state.game !== g || gen !== g.gen;
  const pauses = (look, loss) => {
    const best = look.before.moves?.[0];
    return teachingPause(loss, state.settings.playerRank, best ? g.humanColor * best.scoreLead : null);
  };
  let quick = await Engine.weigh(g.game, from, node, { known: g.before?.nodeId === from.id ? g.before : null, signal }).catch(() => null);
  if (gone() || !quick) return false;
  // Near the bar a dozen visits can miss a blunder: look at the same position a little longer.
  const near = moveLoss(quick.before, quick.after, g.humanColor);
  if (teachingOn() && near >= DOUBTFUL && !pauses(quick, near)) {
    const surer = await Engine.weigh(g.game, from, node, { look: Engine.LOOKS.sure, known: quick.before, signal }).catch(() => null);
    if (gone()) return false;
    quick = surer || quick;
  }
  g.eval = quick.after;
  let loss = moveLoss(quick.before, quick.after, g.humanColor);
  if (loss == null) return false;
  (g.verdicts ||= {})[node.id] = loss;
  // Close to the bar is close enough for the closer look, which decides.
  if (!teachingOn() || !pauses(quick, loss + MARGIN)) return false;
  const at = g.game.moveNumber - 1;
  const worth = (points) => worthStopping(points, { size: g.game.size, at, stops: g.stops });
  if (!worth(loss + MARGIN)) return false;
  const close = await Engine.weigh(g.game, from, node, { look: Engine.LOOKS.close, signal }).catch(() => null);
  if (gone()) return false;
  const closer = close && moveLoss(close.before, close.after, g.humanColor);
  // Not borne out, or not looked at twice: nothing is said.
  if (closer == null) return false;
  loss = g.verdicts[node.id] = closer;
  g.eval = close.after;
  if (!pauses(close, loss) || !worth(loss)) return false;
  (g.stops ||= []).push({ at, loss });
  g.thinking = false;
  const best = close.before.moves?.[0];
  const seen = { signMapBefore: from.board.signMap, move, mover: g.humanColor };
  const reason = warningReason({ ...seen, first: quick, second: close });
  const bestPv = best && !best.pass ? (best.pv?.length ? best.pv.slice(0, 5) : [{ x: best.x, y: best.y }]) : [];
  g.pending = { loss: Math.round(loss * 2) / 2, move, best: !best || best.pass ? null : { x: best.x, y: best.y }, bestPv, result, reason };
  announce(reason ? warningText(Math.round(loss), reason) : t("teach.warn", [Math.round(loss)]));
  updateSlice("game");
  return true;
}
