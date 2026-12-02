/**
 * The strength estimate on screen, as one number with its ±:
 * "≈ 12 kyu (±1)". The estimate is the player model's (model/player.js
 * estimate).
 */
import { t } from "../i18n.js";
import { estimate } from "../model/level.js";
import { rankText } from "../rank-text.js";

export { rankText };

/** "≈ 12 kyu (±1)" for a profile now (or for an estimate already read). */
export function estimateLabel(profileOrEstimate, now = Date.now()) {
  const e = profileOrEstimate && Number.isFinite(profileOrEstimate.pm) ? profileOrEstimate : estimate(profileOrEstimate, { now });
  return e ? t("strength.label", [rankText(e.rank), e.pm]) : "";
}
