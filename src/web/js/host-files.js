/**
 * The user's own files (records, backups, pictures) through the host.
 *
 * The host reads and writes only files it handed out itself — what
 * the open / save dialogs below returned, documents the OS opened with the
 * app, files dropped on the window — and only .sgf, .json and .png
 * (src/files.zig). Any other path is refused (`AccessDenied`), so these
 * helpers resolve null / false for it.
 */
import { hasNative, nativeInvoke } from "./host.js";

/** Raw bytes per file call (as store.zig chunk_bytes; base64 fits one bridge message). */
export const FILE_CHUNK_BYTES = 384 * 1024;

function bytesToBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Write `bytes` to `path` through `studio.writeTextFile`, in chunks: one
 * call when it fits, else chunks from offset 0 in order, the last with
 * `done` (the host writes beside the file and renames it over at the end).
 * `call` is the bridge (a parameter so the tests can drive it).
 */
export async function writeFileChunks(call, path, bytes) {
  if (bytes.length <= FILE_CHUNK_BYTES) {
    await call("studio.writeTextFile", { path, b64: bytesToBase64(bytes) });
    return;
  }
  for (let offset = 0; offset < bytes.length; offset += FILE_CHUNK_BYTES) {
    const end = Math.min(bytes.length, offset + FILE_CHUNK_BYTES);
    await call("studio.writeTextFile", { path, b64: bytesToBase64(bytes.subarray(offset, end)), offset, done: end >= bytes.length });
  }
}

/**
 * Write `pieces` (an async iterable of strings, in order) to `path`, a chunk
 * at a time, so that a file larger than memory can be made on the way.
 * Rejects when a piece cannot be made or written.
 */
export async function writeFilePieces(path, pieces, call = nativeInvoke) {
  const chunk = new Uint8Array(FILE_CHUNK_BYTES);
  let used = 0;
  let offset = 0;
  const send = async (done) => {
    await call("studio.writeTextFile", { path, b64: bytesToBase64(chunk.subarray(0, used)), offset, done });
    offset += used;
    used = 0;
  };
  for await (const piece of pieces) {
    let bytes = new TextEncoder().encode(piece);
    while (bytes.length) {
      if (used === chunk.length) await send(false);
      const n = Math.min(bytes.length, chunk.length - used);
      chunk.set(bytes.subarray(0, n), used);
      used += n;
      bytes = bytes.subarray(n);
    }
  }
  await send(true);
}

/** The largest file read whole into memory: far more than any record or problem file. */
export const MAX_WHOLE_BYTES = 64 * 1024 * 1024;

/**
 * The file at `path` as { size, pieces() }: its bytes in order, a chunk at
 * a time, as often as asked (`studio.readTextFile`, {size, b64} per chunk).
 * Rejects when it cannot be read.
 */
export async function fileStream(path, call = nativeInvoke) {
  const read = async (offset) => {
    const r = await call("studio.readTextFile", { path, offset });
    if (!r || typeof r !== "object" || typeof r.b64 !== "string") throw new Error("BadReply");
    return { size: Number(r.size) || 0, bytes: base64ToBytes(r.b64) };
  };
  const first = await read(0);
  return {
    size: first.size,
    async *pieces() {
      let offset = 0;
      while (offset < first.size) {
        const { size, bytes } = offset ? await read(offset) : first;
        if (size !== first.size || !bytes.length) throw new Error("Changed");
        yield bytes;
        offset += bytes.length;
      }
      if (offset !== first.size) throw new Error("Changed");
    },
  };
}

/** The whole file at `path`; rejects when it cannot be read or is larger than MAX_WHOLE_BYTES. */
export async function readFileChunks(call, path) {
  const file = await fileStream(path, call);
  if (file.size > MAX_WHOLE_BYTES) throw new Error("TooLarge");
  const all = new Uint8Array(file.size);
  let at = 0;
  for await (const bytes of file.pieces()) {
    all.set(bytes, at);
    at += bytes.length;
  }
  return all;
}

export async function writeTextFile(path, text) {
  return writeBinaryFile(path, new TextEncoder().encode(text));
}

/** Write bytes (a Uint8Array) through the same native file command. */
export async function writeBinaryFile(path, bytes) {
  if (!hasNative()) return false;
  try {
    await writeFileChunks(nativeInvoke, path, bytes);
    return true;
  } catch (_) {
    return false;
  }
}

export async function readTextFile(path) {
  const bytes = await readFileBytes(path);
  return bytes ? new TextDecoder().decode(bytes) : null;
}

/** The file's raw bytes (a Uint8Array), or null; SGF import decodes them by CA. */
export async function readFileBytes(path) {
  if (!hasNative()) return null;
  try {
    return await readFileChunks(nativeInvoke, path);
  } catch (_) {
    return null;
  }
}
