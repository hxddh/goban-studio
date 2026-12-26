/**
 * A heading that breaks between words. Chinese and Japanese are written
 * without spaces, so a line may break inside a word ("对手入／门"); the
 * segmenter says where words end, and only there is a break allowed
 * (styles.css h1–h3 `keep-all`). English has its spaces, and Korean keeps its
 * words whole already. What is read, copied and searched stays the same.
 */
import { currentLang } from "../i18n.js";

const made = new Map();
function segmenter(lang) {
  if (!made.has(lang)) made.set(lang, typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter(lang, { granularity: "word" }) : null);
  return made.get(lang);
}

/** Punctuation that never starts a line, or never ends one. */
const CLOSES = /^[\p{Pe}\p{Pf}\p{Po}ー々〜~%]/u;
const OPENS = /[\p{Ps}\p{Pi}]$/u;
/** A Japanese particle or ending stays with the word before it. */
const KANA = /^[\p{Script=Hiragana}]+$/u;

/** `text` in pieces that stay whole; [text] when the language needs no help. */
export function pieces(text, lang) {
  const seg = lang === "zh" || lang === "ja" ? segmenter(lang) : null;
  if (!seg || !text) return [text];
  const out = [];
  for (const { segment } of seg.segment(text)) {
    const last = out.length ? out[out.length - 1] : null;
    const joins = last !== null && (CLOSES.test(segment) || OPENS.test(last) || (lang === "ja" && KANA.test(segment)));
    if (joins) out[out.length - 1] += segment;
    else out.push(segment);
  }
  // One character alone on a line looks torn off: it stays with its neighbour.
  for (let i = out.length - 1; i > 0; i--) if ([...out[i].trim()].length <= 1 && !/\s$/.test(out[i - 1])) out.splice(i - 1, 2, out[i - 1] + out[i]);
  return out;
}

export function Words({ children, lang = currentLang() }) {
  const text = Array.isArray(children) ? children.join("") : children;
  if (typeof text !== "string") return children;
  const parts = pieces(text, lang);
  return parts.length === 1 ? text : parts.flatMap((p, i) => (i ? [<wbr />, p] : [p]));
}
