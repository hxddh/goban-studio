/**
 * The player's data as a whole: a write that failed (one toast), the safe state
 * when stored files cannot be read, backups and restore with their snapshot
 * and Undo, the data folder, clearing everything. The page reloads after the store changes under it.
 */
import { store } from "../data/store.js";
import { dropSnapshots, exportBackup as backupPieces, checkBackup, importBackup as restoreDoc, latestSnapshot, openBackup, undoRestore as undoRestoreDoc } from "../data/backup.js";
import { t, tn } from "../i18n.js";
import { hasFileDialogs, hasNative, normalizePaths, openFileDialog, revealDataDir } from "../host.js";
import { fileStream } from "../host-files.js";
import { state, update, toast, dismissToastKey } from "./store.js";
import { confirmAction, openSheet } from "./ctl-core.js";
import { saveText } from "./game-end.js";

/* ---------------------------------------------------------------- boot */

/** The files a write or removal last failed on (reset by whoever wants to name them). */
let failedKeys = [];

/** A file that could not be read or written: one toast, however many failed. */
export function storeError(e) {
  console.error("store:", e);
  if (e.key && (e.op === "write" || e.op === "remove") && !failedKeys.includes(e.key)) failedKeys.push(e.key);
  const read = e.op === "read" || e.op === "list";
  toast(t(read ? "store.readFailed" : "store.writeFailed"), "error", 5000, { key: "store" });
}

/** How the page reloads (tests replace it). */
let reloader = () => location.reload();
export function setReloader(fn) {
  reloader = typeof fn === "function" ? fn : () => location.reload();
}
function reloadApp() {
  reloader();
}

/** A word for after the reload (a restore): kept for the session only. */
const NOTE_KEY = "goban13:note";
function noteForReload(note) {
  try {
    sessionStorage.setItem(NOTE_KEY, note);
  } catch (_) {
    /* no session storage: the reload says nothing */
  }
}
export function takeNote() {
  try {
    const n = sessionStorage.getItem(NOTE_KEY);
    sessionStorage.removeItem(NOTE_KEY);
    return n;
  } catch (_) {
    return null;
  }
}

/* ------------------------------------------------------ the safe state */

/** Try again: the page reloads and the store is opened afresh. */
export function retryStore() {
  reloadApp();
}

/** Use the app as it is, writing nothing (a banner says so and offers Retry). */
export function continueReadOnly() {
  update((s) => {
    if (s.storeProblem) s.storeProblem = { ...s.storeProblem, continued: true };
  });
}

/**
 * Start the damaged core files over (only when each was merely damaged and
 * its copy is kept under bad/): nothing held in memory is written, the
 * damaged files are removed, and the app reloads.
 */
export async function resetDamaged() {
  const p = state.storeProblem;
  if (!p?.resettable) return false;
  update((s) => (s.storeProblem = { ...s.storeProblem, resetFailed: null }));
  store.discardHeld();
  for (const f of p.failed) store.block(f.key, false);
  store.setReadOnly(false);
  failedKeys = [];
  for (const f of p.failed) store.remove(f.key);
  const ok = await store.flush();
  if (!ok) {
    store.setReadOnly(true);
    // Say which files are still there (the screen shows it: app/safety.jsx).
    const left = failedKeys.length ? failedKeys : p.failed.map((f) => f.key);
    update((s) => (s.storeProblem = { ...s.storeProblem, resetFailed: left }));
    return false;
  }
  reloadApp();
  return true;
}

/* ----------------------------------------------------------------- backup */

/** Every stored file as one JSON document (data/backup.js). */
export async function exportBackup() {
  if (state.sheet?.kind === "progress") return false;
  await store.flush();
  const p = progress(t("backup.exporting"));
  const now = new Date();
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
  // Nothing is read, and no progress shown, before a place for it is chosen.
  const pieces = backupPieces(store, { now: now.getTime(), onProgress: p.step });
  let saved;
  try {
    saved = await saveText(`goban-studio-backup-${day}.json`, pieces, "application/json", { done: t("backup.saved") });
  } finally {
    p.close();
  }
  // With a backup just saved, the copy kept from before the last restore has done its job.
  if (saved && !store.readOnly) {
    await dropSnapshots(store);
    update();
  }
  return saved;
}

/** Work this much shorter is not worth a sheet that comes and goes. */
const PROGRESS_AFTER = 400;
const PROGRESS_EVERY = 100;

/**
 * Something that goes through every file (a backup, a restore): after a
 * moment the column says how far it is (sheets.jsx ProgressSheet), and what
 * was there comes back when it is done.
 */
function progress(title, { atOnce = false } = {}) {
  const was = state.sheet;
  let started = 0;
  let shown = 0;
  let mine = null;
  // (A restore: nothing else is to be started from its first moment on.)
  if (atOnce) {
    openSheet("progress", { title, done: null, all: 0 });
    mine = state.sheet;
  }
  return {
    step(done, all = 0) {
      const now = Date.now();
      started ||= now;
      if (now - started < PROGRESS_AFTER || now - shown < PROGRESS_EVERY) return;
      // Something else was opened meanwhile: it stays.
      if (mine && state.sheet !== mine) return;
      shown = now;
      openSheet("progress", { title, done, all });
      mine = state.sheet;
    },
    close() {
      if (mine && state.sheet === mine) update({ sheet: was });
    },
  };
}

/** What a restore says when it cannot go ahead. */
function restoreError(error) {
  return t(error === "snapshot" ? "backup.restore.snapshotFailed" : error === "tooLarge" ? "backup.tooLarge" : error === "noSnapshot" ? "backup.undoRestore.none" : "backup.error." + error);
}

/**
 * After a restore (or its undo), whatever happened: nothing in memory may
 * be written over what is on disk now, and the app reads it all again.
 */
function reloadAfterRestore(note) {
  store.setReadOnly(true);
  noteForReload(note);
  reloadApp();
}

/** The file picked to restore from, as { size, pieces() } (data/backup.js openBackup); null when none was. Rejects when it cannot be read. */
async function pickBackup() {
  if (hasNative() && hasFileDialogs()) {
    const files = await openFileDialog({ title: t("backup.import"), allowMultiple: false });
    const path = normalizePaths(files)[0];
    return path ? fileStream(path) : null;
  }
  const f = await new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = () => resolve(input.files?.[0] || null);
    input.click();
  });
  return f && { size: f.size, pieces: async function* () { yield new Uint8Array(await f.arrayBuffer()); } };
}

/** Pick a backup file, say what it holds, and replace everything on confirm. */
export async function importBackup() {
  if (store.readOnly) return toast(t("safe.readOnlyNow"), "warning");
  let backup;
  try {
    const file = await pickBackup();
    if (!file) return;
    backup = await openBackup(file);
  } catch (e) {
    console.error("backup:", e);
    return toast(t("backup.error.unreadable"), "error");
  }
  return offerRestore(backup);
}

/** Check a backup (a source, or a document) and, on confirm, restore it. */
export async function offerRestore(backup) {
  const p = progress(t("backup.checking"));
  const c = await checkBackup(backup, { onProgress: p.step });
  p.close();
  if (!c.ok) return toast(restoreError(c.error), "error");
  confirmAction({
    title: t("backup.confirmTitle"),
    body: tn("backup.confirmFiles", c.summary.games, [c.summary.games, c.summary.keys]) + " " + t("backup.restore.safety"),
    confirm: t("backup.restore"),
    danger: true,
    onConfirm: () => restoreNow(backup),
  });
}

/** Restore `backup` now: a snapshot of what is there first, then the backup, then a reload. */
async function restoreNow(backup) {
  const p = progress(t("backup.restoring"), { atOnce: true });
  const r = await restoreDoc(store, backup, { onProgress: p.step });
  if (r.ok) return reloadAfterRestore(r.written ? "restored" : "restorePartial");
  p.close();
  toast(restoreError(r.error), "error");
}

/**
 * The latest restore snapshot ({ at, keys }), for Settings' "Undo restore";
 * null when there is none, or it is older than 30 days (data/backup.js
 * SNAPSHOT_DAYS).
 */
export function restoreSnapshot(now = Date.now()) {
  return latestSnapshot(store, now);
}

/** Show the folder that holds the player's data in Finder / Explorer (Settings → Data; the packaged app only). */
export async function revealDataFolder() {
  const r = await revealDataDir();
  if (!r.ok) toast(t("settings.reveal.failed"), "error");
  return r.ok;
}

/** Put back what was there before the last restore (Settings). */
export function undoRestore() {
  if (store.readOnly) return toast(t("safe.readOnlyNow"), "warning");
  if (!latestSnapshot(store, Date.now())) return toast(restoreError("noSnapshot"), "error");
  confirmAction({
    title: t("backup.undoRestore.title"),
    body: t("backup.undoRestore.body"),
    confirm: t("backup.undoRestore.confirm"),
    danger: true,
    onConfirm: () => undoRestoreNow(),
  });
}

async function undoRestoreNow() {
  const p = progress(t("backup.restoring"), { atOnce: true });
  const r = await undoRestoreDoc(store, { onProgress: p.step });
  if (r.ok) return reloadAfterRestore(r.written ? "undone" : "restorePartial");
  p.close();
  toast(restoreError(r.error), "error");
}

export function clearData() {
  if (store.readOnly) return toast(t("safe.readOnlyNow"), "warning");
  confirmAction({
    title: t("settings.clearConfirm"),
    body: t("settings.clearBody"),
    confirm: t("common.delete"),
    danger: true,
    onConfirm: () => clearDataNow(),
  });
}

/** Remove every stored file, then start afresh; a file that could not be removed is named, with Retry. */
export async function clearDataNow() {
  failedKeys = [];
  for (const key of store.list("")) store.remove(key);
  if (await store.flush()) return reloadApp();
  const left = failedKeys.length ? failedKeys : store.pending();
  const name = left.length > 1 ? t("clear.failedMore", [left[0], left.length - 1]) : left[0] || "";
  dismissToastKey("store");
  toast(t("clear.failed", [name]), "error", { key: "clear", replace: true, action: { label: t("common.retry"), run: () => clearDataNow() } });
}
