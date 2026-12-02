/**
 * A rank as words, for every place that shows one (the estimate, the
 * opponent, the review's rating line, onboarding's levels).
 */
import { t } from "./i18n.js";
import { rankParts } from "./model/ladder.js";

/** Kyu ranks weaker than this are a beginner's in Chinese, Korean and Japanese use (rank.novice). */
export const NOVICE_KYU = 25;

/**
 * A rank (kyu 30…1, 1 dan = 0, 2 dan = -1 …) as shown: "≈ 12 kyu", "≈ 4 dan".
 * Past NOVICE_KYU a kyu is said as a beginner's level ("入门（约 29 级）"):
 * those numbers are a computer ladder's, not ranks people use in Asia.
 */
export function rankText(rank) {
  const r = rankParts(rank);
  if (r.unit !== "kyu") return t("rank.dan", [r.n]);
  return t(r.n > NOVICE_KYU ? "rank.novice" : "rank.kyu", [r.n]);
}
