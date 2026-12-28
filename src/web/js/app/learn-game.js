/**
 * What a finished game against the computer teaches (out of
 * play-ctl.js, so the background analysis, play/analysis.js, reaches it
 * without importing the play controller).
 */
import * as Games from "../data/games.js";
import { keepDrills, recordGame } from "../model/record.js";
import { themeLosses } from "../model/focus.js";
import { estimate, ratingChange } from "../model/level.js";
import { ownMoves } from "../model/move-loss.js";
import { rateBase } from "../model/rerate.js";
import { state } from "./store.js";
import { changeProfile } from "./ctl-core.js";
import { describeMistakes, lossesOf } from "./explain.js";
import { lessonOf } from "../play/review-model.js";
import { recordAnalysis, summarizeGame, themeCounts } from "./summary.js";

/** How the player's own moves compare with the computer's (model/move-loss.js), for a game against one of known strength. */
function ownOf(game, points, color, lib) {
  const opponent = lib?.rateBase?.even;
  const own = Number.isFinite(opponent) ? ownMoves(lossesOf(game, points), { color, aided: lib.aided }) : null;
  return own ? { ...own, opponent } : undefined;
}

/**
 * What a game against the computer teaches, from its whole-game analysis:
 * the game's record in the player model (per-phase losses, themes and what
 * each cost, model/player.js recordGame), and the two costliest mistakes
 * as drills (ids `${gameId}-${index}`). The analysis does it when it is
 * stored (play/analysis.js storeAnalysis), in the review or in the
 * background, once the closer looks are done (`refined`); its file is then
 * marked `learned`. Analysed again (an older version had only the first
 * look), its record and the drills nobody has tried yet follow, and nothing
 * is counted twice. Returns false when the game had taught before.
 */
export function learnFromGame({ game, points, humanColor, recordId = null, trendId = recordId, mistakes = null, refined = null }) {
  const lib = recordId ? Games.getGame(recordId) : null;
  const before = !!lib?.learned;
  mistakes = mistakes || describeMistakes(game, points, humanColor, 3, refined, { sure: !!refined });
  const now = Date.now();
  const was = state.profile;
  const listed = (p) => p.games.find((r) => r.id === String(trendId));
  changeProfile((profile) => {
    let p = profile;
    // Complete the game's record with per-phase losses and the themes of
    // up to ten explained mistakes, and what each theme cost (the focus).
    if (trendId && listed(p)) {
      const summary = summarizeGame({ game, points, meta: { humanColor }, keyMoves: mistakes.top });
      const ten = describeMistakes(game, points, humanColor, 10, refined, { every: true }).top;
      const themes = themeCounts(ten, humanColor);
      p = recordGame(p, { id: String(trendId), ...recordAnalysis(summary, humanColor, themes), themeLoss: themeLosses(ten, humanColor), own: ownOf(game, points, humanColor, lib) });
    }
    // The two costliest mistakes become drills.
    const gameId = recordId || String(now);
    const sgf = game.toSGF();
    const drills = [...mistakes.top]
      .sort((a, b) => b.loss - a.loss)
      .slice(0, 2)
      .filter((m) => m.loss >= 4 && m.best && !m.best.pass)
      .map((m) => ({
        gameId,
        index: m.index,
        sgf,
        color: m.move.color,
        played: { x: m.move.x, y: m.move.y },
        best: { x: m.best.x, y: m.best.y },
        accept: m.accept,
        loss: m.loss,
        theme: m.theme,
        ...lessonOf(m),
        size: game.size,
      }));
    p = keepDrills(p, gameId, drills, now, { add: !before });
    return p;
  });
  // A game with help: its own moves moved the level (model/move-loss.js), and the report says how far.
  if (lib && listed(state.profile)?.ownUsed && !listed(was).ownUsed) {
    const of = { size: game.size, now };
    Games.patchGame(recordId, { rating: ratingChange(estimate(was, of), estimate(state.profile, of)), ...(lib.rateBase ? { rateBase: { ...lib.rateBase, ...rateBase(was, game.size) } } : {}) });
  }
  if (lib && !before) Games.patchGame(recordId, { learned: true });
  return !before;
}
