/**
 * Settings: `settings.json` in the store (data/store.js).
 *
 *   loadSettings(store)       the stored settings over the defaults, checked
 *   saveSettings(store, s)    write them (debounced by the store)
 *
 * Pure apart from the store it is given; a missing or broken value falls
 * back to the default of that one setting, never to an error, and a number
 * outside its range is brought into it. The file carries the store's
 * format version `v` (data/migrate.js); the settings themselves do not.
 */
import { isTimeControl } from "../model/clock.js";
import { SETTINGS_KEY, STORE_V } from "./migrate.js";

export { SETTINGS_KEY };

export const DEFAULT_SETTINGS = {
  lang: null,
  appearance: "auto", // auto | light | dark
  coords: true,
  tallBoard: false, // a traditional board: rows a little further apart than columns (board-surface.js TALL_RATIO)
  coordsAround: false, // coordinates on all four sides of the board, not only below and on the left
  volume: "normal", // off | quiet | normal | loud (audio.js VOLUME_LEVELS)
  numbers: "off", // off | last5 | all
  lastMoveMark: true, // the mark on the last stone played
  boardStyle: "standard", // standard | contrast (theme.js boardPalette)
  opponentRank: 30, // the opponent, a rank of the ladder (opponents.js)
  playerRank: null, // self-assessed kyu (30…1) or dan as 0, -1 …; null = new player
  experience: null, // "new" | "rules" | "player"
  onboarded: false,
  largeText: false,
  teaching: null, // null = decide from the estimate (on for newer players)
  confirmMove: false, // two-click placement
  confirmProblemMove: false, // Two-click placement in problems
  showEval: false, // the balance while playing, and the verdict on each move (play/verdict.js): the review has both
  evalNote: false, // to be said once, in the next game: the balance is off now, and where to turn it on (play.jsx EvalNote)
  timeControl: "none", // a time control of model/clock.js: none, move30, byo600+3x30, fis600+10
  liveAnalysis: true, // candidate overlay in review
  autoStrength: true, // follow the estimate when suggesting an opponent
  boardSize: 19, // the size last chosen for a new game
  autoUpdateCheck: false, // opt-in: ask GitHub for the latest release once a week
  // japanese | chinese | korean; null = never chosen: the rules of the
  // interface language (rulesForLang), read through defaultRulesOf.
  defaultRules: null,
  captureWins: 0, // capture Go games won (the beginner bridge, Practice)
  dailySize: 5, // problem items in a day of Practice: 3 | 5 | 10 (model/player.js RULES.DAILY_SIZES)
  firstCountSeen: false, // the one-time note on the first count was shown
  humanAsked: false, // whether to download the human-style model was asked, before a first game (app/human-hint.jsx HumanAskSheet)
  againSkipped: "", // the game whose moves Today no longer offers to play again (app/mistake-ctl.js skipAgain)
  humanHintDismissed: false, // the one line that offers the human-style model was closed (app/human-hint.jsx)
};

/**
 * Ranks (the app's encoding: kyu 30…1, 0 = 1 dan, -1 = 2 dan …): the
 * opponent is a rank of the ladder (opponents.js RANKS, 30 … 8 dan), the
 * player's own rank 30 kyu … 9 dan.
 */
const OPPONENT_RANKS = [-7, 30];
const PLAYER_RANKS = [-8, 30];
/** Capture Go games won: a count, kept to a sane size. */
const MAX_COUNT = 1e6;

/** @type {(v: number, range: number[]) => number} */
const clampInt = (v, [lo, hi]) => Math.max(lo, Math.min(hi, Math.round(v)));

/** @type {Record<string, any[]>} */
const ONE_OF = {
  appearance: ["auto", "light", "dark"],
  boardSize: [9, 13, 19],
  defaultRules: [null, "japanese", "chinese", "korean"],
  volume: ["off", "quiet", "normal", "loud"],
  numbers: ["off", "last5", "all"],
  boardStyle: ["standard", "paper", "contrast"],
  experience: [null, "new", "rules", "player"],
  dailySize: [3, 5, 10],
  lang: [null, "zh", "en", "ko", "ja"], // i18n.js LANG_IDS (null: detect)
};

/**
 * The rules a new profile starts with, by interface language: Chinese
 * rules (komi 7.5) in Chinese, Korean rules in Korean, Japanese rules in
 * Japanese and English.
 */
export function rulesForLang(lang) {
  return lang === "zh" ? "chinese" : lang === "ko" ? "korean" : "japanese";
}

/** The rules new games use: the player's choice, else those of the interface language. */
export function defaultRulesOf(settings) {
  return settings?.defaultRules || rulesForLang(settings?.lang);
}

/** Any stored value → complete settings. */
export function normalizeSettings(raw) {
  const s = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const out = { ...DEFAULT_SETTINGS, ...s };
  // Sound was a switch before it was a volume: off stays off.
  if (s.volume === undefined && s.sound === false) out.volume = "off";
  delete out.sound;
  // Move numbers was a switch before it offered Last 5: true stays all, false stays off.
  if (out.numbers === true) out.numbers = "all";
  else if (out.numbers === false) out.numbers = "off";
  // A settings file from before the rules followed the language always
  // carried the rules in use; one of an onboarded player without them
  // (older still) played Japanese rules. Only a new profile has none.
  if (s.defaultRules === undefined && s.onboarded === true) out.defaultRules = "japanese";
  // The balance was on by default, so a file cannot say whether it was
  // chosen: it goes off for everyone once, and the next game says so.
  if (s.evalNote === undefined && s.onboarded === true && s.showEval !== false) {
    out.showEval = false;
    out.evalNote = true;
  }
  delete out.focus; // the focus mode there was: every game is quiet now
  if (typeof out.timeControl !== "string" || !isTimeControl(out.timeControl)) out.timeControl = DEFAULT_SETTINGS.timeControl;
  for (const [k, allowed] of Object.entries(ONE_OF)) if (!allowed.includes(out[k])) out[k] = DEFAULT_SETTINGS[k];
  for (const k of ["coords", "coordsAround", "tallBoard", "lastMoveMark", "onboarded", "largeText", "confirmMove", "confirmProblemMove", "showEval", "evalNote", "liveAnalysis", "autoStrength", "autoUpdateCheck", "firstCountSeen", "humanAsked", "humanHintDismissed"]) {
    if (typeof out[k] !== "boolean") out[k] = DEFAULT_SETTINGS[k];
  }
  if (typeof out.againSkipped !== "string") out.againSkipped = "";
  if (out.teaching !== true && out.teaching !== false) out.teaching = null;
  if (!Number.isFinite(out.opponentRank)) out.opponentRank = DEFAULT_SETTINGS.opponentRank;
  out.opponentRank = clampInt(out.opponentRank, OPPONENT_RANKS);
  if (out.playerRank != null && !Number.isFinite(out.playerRank)) out.playerRank = null;
  if (out.playerRank != null) out.playerRank = clampInt(out.playerRank, PLAYER_RANKS);
  if (!Number.isFinite(out.captureWins) || out.captureWins < 0) out.captureWins = 0;
  out.captureWins = Math.min(MAX_COUNT, Math.floor(out.captureWins));
  // The file's version is the store's business, not a setting.
  delete out.v;
  return out;
}

export function loadSettings(store) {
  return normalizeSettings(store.get(SETTINGS_KEY));
}

export function saveSettings(store, settings) {
  store.put(SETTINGS_KEY, { ...settings, v: STORE_V });
}
