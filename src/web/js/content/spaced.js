/**
 * Chinese text as the app sets it: a space between a Chinese character and
 * a figure or a Latin word next to it ("第 44 手", "用 KataGo"), as the
 * interface strings are written. The lessons and problems are written
 * without thinking of it, and pass through here. The number on a stone
 * stays with its colour, the way go books name it: 黑1, 白12.
 */
const HAN = "\\u4e00-\\u9fff";
const BEFORE = new RegExp(`([${HAN}])(?=[0-9A-Za-z])`, "g");
const AFTER = new RegExp(`([0-9A-Za-z%])(?=[${HAN}])`, "g");

export function spaced(zh) {
  return zh.replace(BEFORE, (_, c, at) => ((c === "黑" || c === "白") && /[0-9]/.test(zh[at + 1]) ? c : c + " ")).replace(AFTER, "$1 ");
}
