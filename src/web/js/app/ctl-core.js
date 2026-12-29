/**
 * Shared controller pieces: settings, sheets, words for results, and
 * navigation history (back / forward across places, lessons, problems and
 * reviews).
 */
import { store } from "../data/store.js";
import { defaultRulesOf, saveSettings } from "../data/settings.js";
import { estimate } from "../model/level.js";
import { hasLang, loadLang, setLang, t } from "../i18n.js";
import * as Audio from "../audio.js";
import { applyBoardTheme } from "../theme.js";
import { setWindowTheme } from "../host.js";
import { state, update } from "./store.js";

/* ----------------------------------------------- The game in play */

/*
 * What the review (review-ctl.js) needs of the game in play: write it, and
 * let it carry on (the computer's move, pondering) once a review of it
 * closes. play-ctl.js sets these when it loads, so the review controller
 * does not import the play controller (which imports it).
 */
const gameHooks = { persist: () => {}, resume: () => {} };
export function setGameHooks(hooks) {
  Object.assign(gameHooks, hooks);
}
/** Write the game in play (play-ctl persistCurrent). */
export function persistLive() {
  gameHooks.persist();
}
/** Let the game in play carry on (play-ctl maybeComputerMove and ponder). */
export function resumeLive() {
  gameHooks.resume();
}

/* ------------------------------------------------------------ the player */

/** Where the one player model is stored (model/player.js). */
export const PROFILE_KEY = "profile.json";

/**
 * Change the player model: `fn(profile)` returns the next profile (the
 * model's mutations are pure); it is kept in the state and written.
 */
export function changeProfile(fn) {
  const next = fn(state.profile);
  if (next && next !== state.profile) {
    state.profile = next;
    store.put(PROFILE_KEY, next);
  }
  return state.profile;
}

/** The player's strength now (model/player.js estimate). */
export function playerEstimate(opts = {}) {
  return estimate(state.profile, { now: Date.now(), ...opts });
}

/** The player's rank: the estimate once a game is rated, else the rank they gave. */
export function playerRankNow() {
  const e = playerEstimate();
  return e.games > 0 ? e.rank : state.settings.playerRank ?? 30;
}

/** The rules a new game uses unless its sheet says otherwise: the player's choice, else those of the interface language. */
export function defaultRules() {
  return defaultRulesOf(state.settings);
}

export const tx = (obj) => (obj ? obj[state.settings.lang] ?? obj.en ?? obj.zh ?? "" : "");

export function applyAppearance() {
  const s = state.settings;
  const root = document.documentElement;
  const dark = s.appearance === "dark" || (s.appearance === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  root.dataset.theme = dark ? "dark" : "light";
  root.dataset.motion = matchMedia("(prefers-reduced-motion: reduce)").matches ? "reduced" : "full";
  root.dataset.text = s.largeText ? "large" : "normal"; // A11y
  // The board's colours follow the theme and the board style (theme.js).
  applyBoardTheme({ style: s.boardStyle });
  // So does the window's own frame (macOS title bar and controls).
  setWindowTheme(s.appearance, () => {
    if (typeof getComputedStyle !== "function" || matchMedia("(forced-colors: active)").matches) return { dark };
    const css = getComputedStyle(root);
    return { dark, page: css.getPropertyValue("--bg").trim(), text: css.getPropertyValue("--text").trim() };
  });
}

export function setSetting(key, value) {
  update((s) => {
    s.settings = { ...s.settings, [key]: value };
  });
  saveSettings(store, state.settings);
  if (key === "lang") {
    setLang(value);
    // A language not read yet (i18n.js loadLang) shows as soon as its strings are there.
    if (!hasLang(value)) loadLang(value).then((ok) => ok && state.settings.lang === value && (syncMenus(), update()));
  }
  if (key === "volume") {
    Audio.setLevel(value);
    // The new volume, heard at once (nothing when it is off).
    Audio.stone();
  }
  if (key === "appearance" || key === "largeText" || key === "boardStyle") applyAppearance();
  if (key === "lang" || key === "coords" || key === "numbers" || key === "liveAnalysis" || key === "showEval" || key === "largeText") syncMenus();
}

let menuSync = () => {};
export function onMenusChanged(fn) {
  menuSync = fn;
}
export function syncMenus() {
  try {
    menuSync();
  } catch (_) {}
}

export function openSheet(kind, props = {}) {
  update({ sheet: { kind, ...props }, menu: null });
}

/** The sheet on screen has to be gone through (the first run), or waited for (a restore): nothing else runs under it. */
export const sheetHolds = () => state.sheet?.kind === "onboarding" || state.sheet?.kind === "progress";

/** Everything is being copied or replaced (data-ctl.js progress): files opened or dropped now have to wait. */
export const dataBusy = () => state.sheet?.kind === "progress";

export function closeSheet() {
  if (sheetHolds()) return;
  update({ sheet: null });
}

/** A question before an action (sheets.jsx ConfirmSheet; Cancel always just closes it). */
export function confirmAction({ title, body = "", confirm, danger = false, onConfirm }) {
  openSheet("confirm", { title, body, confirm, danger, onConfirm });
}

export function resultText(result) {
  if (!result) return "";
  const said = String(result).trim();
  if (/^(draw|jigo|0)$/i.test(said)) return t("common.draw");
  if (/^void$/i.test(said)) return t("result.void");
  if (/^\?*$/.test(said)) return t("result.unknown");
  const won = /^([BW])\+(.*)$/i.exec(said);
  // Words of its own in a record are shown as they are, never read as a win.
  if (!won) return said;
  const color = won[1].toUpperCase() === "B" ? t("common.black") : t("common.white");
  const by = won[2].trim();
  if (/^r(esign)?$/i.test(by)) return t("result.resign", [color]);
  if (/^t(ime)?$/i.test(by)) return t("result.time", [color]);
  if (/^f(orfeit)?$/i.test(by)) return t("result.forfeit", [color]);
  return /^\d+([.,]\d+)?$/.test(by) ? t("result.points", [color, by]) : t("result.win", [color]);
}

/** Teaching aids default to on for newer players (about 15 kyu and weaker). */
export function teachingOn() {
  const s = state.settings;
  if (s.teaching === true || s.teaching === false) return s.teaching;
  return playerRankNow() >= 15;
}

/* ------------------------------------------------------------ history */

const hist = { back: [], fwd: [] };
let restoring = false;
/** @type {(loc: any) => void} */
let restorer = () => {};

export function setRestorer(fn) {
  restorer = fn;
}

function locationNow() {
  const p = state.practice;
  const r = state.review;
  return {
    space: state.space,
    practice: {
      view: p.view,
      topic: p.topic,
      theme: p.theme || null,
      shape: p.shape || null,
      lessonId: p.lesson?.lesson?.id || null,
      lessonIndex: p.lesson?.index ?? null,
      problemId: p.problem?.def?.id || null,
      mistakeId: p.mistake?.m?.id || null,
      mistakeFrom: p.mistake?.from || null,
      daily: !!p.daily,
      captureFrom: p.capture?.from || null,
    },
    play: { ...state.play },
    review: r
      ? {
          source: r.source,
          recordId: r.meta.recordId || null,
          classicId: r.meta.classicId || null,
          openingId: r.meta.openingId || null,
          space: r.meta.space || "play",
          look: !!r.meta.look,
          index: r.game.mainLine().findIndex((n) => n.id === r.game.current.id),
        }
      : null,
  };
}

function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Record where we are before moving somewhere else. */
export function remember() {
  if (restoring) return;
  const here = locationNow();
  if (hist.back.length && same(hist.back[hist.back.length - 1], here)) return;
  hist.back.push(here);
  if (hist.back.length > 60) hist.back.shift();
  hist.fwd = [];
}

export function canGoBack() {
  return hist.back.length > 0;
}
export function canGoForward() {
  return hist.fwd.length > 0;
}

export function back() {
  if (!hist.back.length) return false;
  hist.fwd.push(locationNow());
  const loc = hist.back.pop();
  restoring = true;
  try {
    restorer(loc);
  } finally {
    restoring = false;
  }
  syncMenus();
  return true;
}

export function forward() {
  if (!hist.fwd.length) return false;
  hist.back.push(locationNow());
  const loc = hist.fwd.pop();
  restoring = true;
  try {
    restorer(loc);
  } finally {
    restoring = false;
  }
  syncMenus();
  return true;
}

export function isRestoring() {
  return restoring;
}

export { t };
