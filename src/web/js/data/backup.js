/**
 * Backups (docs/storage.md, "Backups"): every stored key as one JSON document
 *
 *   { app: "goban-studio", v: 13, at, data: { key: value } }
 *
 * written with one key a line, so that it is made, checked and restored a
 * key at a time: a thousand reviewed games never have to be in memory at
 * once. A document written all on one line (as older
 * backups are) is read whole.
 *
 * `at` is when it was made (ms since 1970). The copies of damaged files
 * (bad/), the restore snapshots (backups/) and the games index (rebuilt
 * from the games) are left out.
 *
 * Import checks the document first (what it is, its version, every key
 * and the size of every file), brings every file to the current format
 * (data/migrate.js: a backup without a version is format 9), and only then
 * replaces the store with it. Before replacing, the store as it was is
 * copied to `backups/pre-restore-<time>/…` (one file per key, so no copy
 * outgrows the store's limit per file); undoRestore puts it back — after
 * a snapshot of its own, so an undo can itself be undone. A snapshot is
 * offered for SNAPSHOT_DAYS days and until the next backup is exported
 * (the player then holds a newer copy than the snapshot); after that it is
 * removed (expireSnapshots, dropSnapshots). After a restore the app
 * reloads from the store whatever happened, so memory and disk never mix
 * (app/controller.js).
 */
import { BAD_PREFIX, MAX_BYTES, validKey } from "./store.js";
import { INDEX_KEY, LEGACY_V, STORE_V, migrateFile } from "./migrate.js";

const BACKUP_APP = "goban-studio";
const BACKUP_V = STORE_V;
/** Restore snapshots: `backups/pre-restore-<time>/<key>`. */
export const BACKUPS_PREFIX = "backups/";
const SNAPSHOT_PREFIX = "backups/pre-restore-";

/** How long "Undo restore" is offered. */
export const SNAPSHOT_DAYS = 30;
const DAY_MS = 86400000;

/** Keys a backup leaves out. */
const NOT_BACKED_UP = [BAD_PREFIX, BACKUPS_PREFIX, INDEX_KEY];
const leftOut = (key) => NOT_BACKED_UP.some((p) => key.startsWith(p));

/** Files read or written before the next ones are, while a whole store goes by. */
const BATCH = 8;
/** At most this many of them wait in memory to be written back in the current format. */
const KEEP = 32;
/** The largest backup that is read whole (one not written a key a line). */
const WHOLE_BYTES = 256 * 1024 * 1024;

/**
 * Every key of `keys` with its value, a few at a time: [key, value]. What
 * had to be read for it is forgotten again. A file that cannot be read is
 * passed over (the store has reported it).
 */
async function* walk(store, keys) {
  let read = [];
  const forget = () => {
    // One that is being written back (it was in an older format) stays until it is.
    for (const key of read) store.evict(key);
    read = read.filter((key) => store.get(key) !== undefined);
  };
  for (let i = 0; i < keys.length; i += BATCH) {
    const some = keys.slice(i, i + BATCH);
    const fresh = some.filter((key) => !store.isLoaded(key));
    await Promise.all(fresh.map((key) => store.load(key).catch(() => {})));
    read.push(...fresh);
    for (const key of some) {
      const value = store.get(key);
      if (value !== undefined) yield [key, value];
    }
    if (read.length > KEEP) await store.flush();
    forget();
  }
  if (read.length) {
    await store.flush();
    forget();
  }
}

const backedUp = (store) => store.list("").filter((k) => !leftOut(k));

/**
 * The backup of a store (see data/store.js) at `now`, as the pieces of its
 * text. Every game file is read for it. `onProgress(done, all)` hears how
 * many keys are in it.
 */
export async function* exportBackup(store, { now = Date.now(), onProgress = null } = {}) {
  const keys = backedUp(store);
  yield `{"app":${JSON.stringify(BACKUP_APP)},"v":${BACKUP_V},"at":${now},"data":{`;
  let n = 0;
  for await (const [key, value] of walk(store, keys)) {
    yield `${n ? "," : ""}\n${JSON.stringify(key)}:${JSON.stringify(value)}`;
    n++;
    onProgress?.(n, keys.length);
  }
  yield "\n}}\n";
}

const isObject = (v) => v !== null && typeof v === "object";
const bytesOf = (value) => new TextEncoder().encode(JSON.stringify(value)).length;

/* ------------------------------------------------------- reading one */

/**
 * A backup to check and restore: `v` and `at` of the document, and
 * `entries()`, every [key, value] of it, as often as it is asked. It
 * throws when the document turns out to be damaged on the way.
 * @typedef {{ v: any, at: any, entries: () => AsyncIterable<[string, any]> }} BackupSource
 */

/** The source of a document in memory; null when it is not a backup of this app. */
function docSource(doc) {
  if (!isObject(doc) || Array.isArray(doc) || doc.app !== BACKUP_APP || !Number.isInteger(doc.v)) return null;
  return {
    v: doc.v,
    at: doc.at,
    async *entries() {
      if (!isObject(doc.data) || Array.isArray(doc.data)) throw new Error("damaged");
      yield* Object.entries(doc.data);
    },
  };
}

/** The lines of a file, from its pieces (Uint8Array), without their line ends. */
async function* linesOf(pieces) {
  let parts = [];
  const decode = () => {
    const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
      all.set(p, at);
      at += p.length;
    }
    parts = [];
    return new TextDecoder().decode(all).replace(/\r$/, "");
  };
  for await (const piece of pieces) {
    let from = 0;
    for (let i = piece.indexOf(10); i >= 0; i = piece.indexOf(10, from)) {
      parts.push(piece.subarray(from, i));
      from = i + 1;
      yield decode();
    }
    if (from < piece.length) parts.push(piece.subarray(from));
  }
  if (parts.length) yield decode();
}

const HEAD = /^\uFEFF?(\{"app":"[^"]*","v":\d+,"at":\d+,"data":\{)$/;

/**
 * The source of a backup file. `file` is { size, pieces() } — its bytes in
 * order, as often as asked (host.js fileStream). Null when it is not a
 * backup; rejects when it cannot be read.
 * @returns {Promise<BackupSource | null>}
 */
export async function openBackup(file) {
  // A file written a key a line says so in its first line, which is short.
  let first = null;
  for await (const piece of file.pieces()) {
    const end = piece.subarray(0, 512).indexOf(10);
    first = end < 0 ? null : HEAD.exec(new TextDecoder("utf-8", { ignoreBOM: true }).decode(piece.subarray(0, end)).replace(/\r$/, ""));
    break;
  }
  if (!first) {
    if (file.size > WHOLE_BYTES) return null;
    const parts = [];
    for await (const piece of file.pieces()) parts.push(piece);
    return docSource(parseBackup(await new Blob(parts).text()));
  }
  const head = JSON.parse(first[1] + "}}");
  if (head.app !== BACKUP_APP) return null;
  return {
    v: head.v,
    at: head.at,
    async *entries() {
      let ended = false;
      let n = 0;
      for await (const line of linesOf(file.pieces())) {
        if (n++ === 0 || !line) continue;
        if (ended) throw new Error("damaged");
        if (line === "}}") ended = true;
        else yield /** @type {[string, any]} */ (Object.entries(JSON.parse(`{${line.replace(/,$/, "")}}`))[0]);
      }
      // Cut short (a copy that did not finish): the end is missing.
      if (!ended) throw new Error("damaged");
    },
  };
}

/** A document in memory, or a source as it is. */
const sourceOf = (backup) => (!Array.isArray(backup) && typeof backup?.entries === "function" ? backup : docSource(backup));

/** One entry in the current format: { value }, or { error } (checkBackup). */
function checkEntry(key, value) {
  if (!validKey(key) || !isObject(value)) return { error: "damaged" };
  // The store could not write it back (data/store.js MAX_BYTES).
  if (bytesOf(value) > MAX_BYTES) return { error: "tooLarge" };
  // Files of an older backup carry no version (format 9, LEGACY_V); a newer file carries its own.
  try {
    return { value: migrateFile(key, value).value };
  } catch (e) {
    return { error: e?.code === "newer" ? "newerVersion" : "damaged" };
  }
}

/**
 * Check a backup (a document, or a source: openBackup) without changing
 * anything (`onProgress(done)` hears how many of its files are checked):
 *   { ok: true, summary: { keys, games, at }, keys } or
 *   { ok: false, error: "notBackup" | "olderVersion" | "newerVersion" |
 *     "damaged" | "tooLarge", key? }
 * @returns {Promise<{ ok: boolean, error?: string, key?: string, summary?: any, keys?: string[] }>}
 */
export async function checkBackup(backup, { onProgress = null } = {}) {
  const src = sourceOf(backup);
  if (!src) return { ok: false, error: "notBackup" };
  // Was the first version with this format; nothing older is read.
  if (src.v < LEGACY_V) return { ok: false, error: "olderVersion" };
  if (src.v > BACKUP_V) return { ok: false, error: "newerVersion" };
  const keys = [];
  try {
    for await (const [key, value] of src.entries()) {
      if (leftOut(key)) continue;
      const { error } = checkEntry(key, value);
      if (error) return { ok: false, error, key };
      keys.push(key);
      onProgress?.(keys.length);
    }
  } catch (_) {
    return { ok: false, error: "damaged" };
  }
  return { ok: true, summary: { keys: keys.length, games: keys.filter((k) => k.startsWith("games/")).length, at: Number.isFinite(src.at) ? src.at : null }, keys };
}

/**
 * The keys of the latest restore snapshot (sorted), and when it was made;
 * null when there is none — or, given `now`, when it is older than
 * SNAPSHOT_DAYS.
 */
export function latestSnapshot(store, now = null) {
  const keys = store.list(SNAPSHOT_PREFIX);
  let best = null;
  for (const k of keys) {
    const m = /^backups\/pre-restore-(\d+)\//.exec(k);
    if (m && (best == null || Number(m[1]) > best)) best = Number(m[1]);
  }
  if (best == null) return null;
  if (now != null && now - best > SNAPSHOT_DAYS * DAY_MS) return null;
  const prefix = `${SNAPSHOT_PREFIX}${best}/`;
  return { at: best, prefix, keys: keys.filter((k) => k.startsWith(prefix)) };
}

/**
 * Put every [key, value] of `entries` in the store, a few at a time, each
 * written out before the next are read; true when all of them reached the
 * disk. Game files and snapshots do not stay in memory.
 */
async function pour(store, entries, onEach = () => {}) {
  let ok = true;
  let waiting = [];
  const out = async () => {
    ok = (await store.flush()) && ok;
    for (const key of waiting) if (/^(games|backups)\//.test(key)) store.evict(key);
    waiting = [];
  };
  for await (const [key, value] of entries) {
    store.put(key, value);
    waiting.push(key);
    onEach();
    if (waiting.length >= BATCH) await out();
  }
  await out();
  return ok;
}

async function* renamed(entries, name) {
  for await (const [key, value] of entries) yield [name(key), value];
}

/**
 * Copy the store as it is to a new snapshot and drop the older ones
 * (except the one under `keep`); resolves to the snapshot's prefix, or
 * null when it could not be written (nothing is restored then).
 */
async function writeSnapshot(store, now, { keep = "", onEach = () => {} } = {}) {
  if (!(await store.flush())) return null;
  const prefix = `${SNAPSHOT_PREFIX}${now}/`;
  const old = store.list(BACKUPS_PREFIX).filter((k) => !keep || !k.startsWith(keep));
  const keys = backedUp(store);
  // Every key is checked before the first is written: a snapshot is whole or not at all.
  if (!keys.every((key) => validKey(prefix + key))) return null;
  if (!(await pour(store, renamed(walk(store, keys), (key) => prefix + key), onEach))) {
    // Nothing half-made stays behind to be taken for the latest snapshot.
    for (const key of store.list(prefix)) store.remove(key);
    return null;
  }
  // Only the newest snapshot is kept.
  for (const key of old) store.remove(key);
  await store.flush();
  return prefix;
}

/** Make the store hold `entries` (whose keys are `keys`) and nothing else but the snapshots. */
async function replaceWith(store, keys, entries, onEach) {
  // Writes held in memory (a read-only session) are not what is restored.
  store.discardHeld();
  const wanted = new Set(keys);
  for (const key of store.list("")) if (!wanted.has(key) && !key.startsWith(BAD_PREFIX) && !key.startsWith(BACKUPS_PREFIX)) store.remove(key);
  try {
    return await pour(store, entries, onEach);
  } catch (_) {
    // The file could not be read to its end this time.
    await store.flush();
    return false;
  }
}

/**
 * Run `fn` with the store to itself. The app goes on meanwhile — the
 * computer answers, a file is dropped — and nothing of that may land in
 * what is being put there, or in only one of the store and its snapshot.
 * @template T
 * @param {(store: any) => Promise<T & { ok: boolean }>} fn
 */
async function alone(store, fn) {
  // What was written until now is part of what is replaced (and copied first).
  await store.flush();
  const own = store.takeOver();
  let replaced = true;
  try {
    const r = await fn(own);
    replaced = r.ok;
    return r;
  } finally {
    own.release(!replaced);
  }
}

/** The entries of a checked backup, in the current format. */
async function* current(src) {
  for await (const [key, value] of src.entries()) if (!leftOut(key)) yield [key, checkEntry(key, value).value];
}

/**
 * Replace everything in `store` with the backup (a document or a source)
 * and write it out, after a snapshot of what was there. Returns
 * checkBackup's answer; with `ok`, also `snapshot` (its prefix) and
 * `written` (false when a write failed: the store's onError has said
 * which). `{ ok: false, error: "snapshot" }` when the snapshot could not be
 * written (nothing was replaced). `onProgress(done, all)` hears how many
 * files are copied and written.
 * @returns {Promise<{ ok: boolean, error?: string, key?: string, summary?: any, keys?: string[], snapshot?: string, written?: boolean }>}
 */
export async function importBackup(store, backup, { now = Date.now(), onProgress = null } = {}) {
  const src = sourceOf(backup);
  const c = await checkBackup(src);
  if (!c.ok) return c;
  let done = 0;
  const all = backedUp(store).length + c.keys.length;
  const onEach = () => onProgress?.(++done, all);
  return alone(store, async (own) => {
    const snapshot = await writeSnapshot(own, now, { onEach });
    if (!snapshot) return { ok: false, error: "snapshot" };
    const written = await replaceWith(own, c.keys, current(src), onEach);
    return { ...c, snapshot, written };
  });
}

/** Remove every restore snapshot (a backup was exported, or the snapshot is too old to offer). */
export async function dropSnapshots(store) {
  const keys = store.list(BACKUPS_PREFIX);
  if (!keys.length) return true;
  for (const key of keys) store.remove(key);
  const ok = await store.flush();
  store.evict(BACKUPS_PREFIX);
  return ok;
}

/** Remove the snapshot once it is older than SNAPSHOT_DAYS (at launch). Resolves to whether one was removed. */
export async function expireSnapshots(store, now = Date.now()) {
  if (!latestSnapshot(store) || latestSnapshot(store, now)) return false;
  await dropSnapshots(store);
  return true;
}

/**
 * Put the latest snapshot back (Settings, "Undo restore"). What is there
 * now is snapshotted first, in its place, so the undo can be undone the
 * same way. { ok, written, at } or { ok: false, error: "noSnapshot" |
 * "damaged" | "snapshot" } ("snapshot": what is there could not be copied
 * first, and nothing was replaced).
 */
export async function undoRestore(store, { now = Date.now(), onProgress = null } = {}) {
  const snap = latestSnapshot(store);
  if (!snap) return { ok: false, error: "noSnapshot" };
  // Every file of it must be readable before anything is replaced.
  let readable = 0;
  for await (const _ of walk(store, snap.keys)) readable++;
  if (readable < snap.keys.length) return { ok: false, error: "damaged" };
  let done = 0;
  const all = backedUp(store).length + snap.keys.length;
  const onEach = () => onProgress?.(++done, all);
  return alone(store, (own) => putBack(own, snap, now, onEach));
}

async function putBack(store, snap, now, onEach) {
  const live = (key) => key.slice(snap.prefix.length);
  // The newer snapshot takes the place of the one being put back, once that is done.
  if (!(await writeSnapshot(store, Math.max(now, snap.at + 1), { keep: snap.prefix, onEach }))) return { ok: false, error: "snapshot" };
  const written = await replaceWith(store, snap.keys.map(live), renamed(walk(store, snap.keys), live), onEach);
  for (const key of snap.keys) store.remove(key);
  await store.flush();
  return { ok: true, written, at: snap.at };
}

/** A backup document from its file's text; null when it is not JSON. */
function parseBackup(text) {
  try {
    return JSON.parse(String(text).replace(/^﻿/, ""));
  } catch (_) {
    return null;
  }
}
