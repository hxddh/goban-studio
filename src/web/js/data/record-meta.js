/**
 * A game record's meta as the games index keeps it (data/games.js).
 */

/** Board sizes a record can have (sgf.js imports only these). */
const SIZES = [9, 13, 19];

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/**
 * `meta` with a size the app plays and a thumbnail of exactly size² points,
 * or neither. A hand-made or damaged file (a restored backup, say) can
 * claim anything; a size of 200000 would otherwise make every list that
 * draws its thumbnail loop for minutes.
 */
export function cleanMeta(meta) {
  if (!isObject(meta)) return {};
  const out = { ...meta };
  if (!SIZES.includes(out.size)) delete out.size;
  if (typeof out.thumb !== "string" || !out.size || out.thumb.length !== out.size * out.size) delete out.thumb;
  return out;
}
