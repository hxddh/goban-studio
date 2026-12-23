/**
 * The board's grid and what is drawn on it, by the cell size: the grid's
 * strokes, the star points, the last-move ring, a stone's landing, territory
 * and KataGo's candidates. Pure functions of their arguments, so board.js
 * stays the renderer and these numbers can be tested and tuned in one place.
 * What the board is made of is board-material.js.
 */
import { contrast } from "./theme.js";

/**
 * The last-move ring for a cell size (css px): 0.44 × cell across, its line
 * 3.5 % of a cell and never under 1.25 px, so it stays a ring on a small
 * board and a light hairline on a large one (it marks the stone without
 * outweighing it).
 */
export function lastMarkOf(cell) {
  const width = Math.max(1.25, cell * 0.035);
  return { radius: Math.max(width * 1.6, cell * 0.22), width };
}

/**
 * The part of the board a problem window shows. A tight window is widened
 * towards the open side to at least MIN_SPAN lines apart, so a corner problem
 * keeps its surroundings and stones stay a natural size instead of filling
 * the frame.
 */
const MIN_SPAN = 8;
export function windowOf(view, size) {
  if (!view) return { x0: 0, y0: 0, x1: size - 1, y1: size - 1 };
  const want = Math.min(size - 1, MIN_SPAN);
  const grow = (a, b) => {
    a = Math.max(0, a);
    b = Math.min(size - 1, b);
    let need = want - (b - a);
    while (need > 0) {
      // Grow evenly, but never past an edge: what one side cannot take goes
      // to the other.
      if (a > 0 && (b >= size - 1 || (need & 1) === 0)) a--;
      else if (b < size - 1) b++;
      else break;
      need--;
    }
    return [a, b];
  };
  const [x0, x1] = grow(view.x0, view.x1);
  const [y0, y1] = grow(view.y0, view.y1);
  return { x0, y0, x1, y1 };
}

/**
 * A traditional board (Settings → Board): its lines are about 22 mm apart
 * across and 23.7 mm down, so that seen from the player's seat its squares
 * look square. Only a whole board; a problem window stays square.
 */
export const TALL_RATIO = 1.07;
export function gridRatioOf(model) {
  return model?.tall && !model.view ? TALL_RATIO : 1;
}

/**
 * Width / height of the board frame for a model: 1 for a whole board (a
 * little less for a traditional one), the window's own proportion
 * (clamped) for a problem window.
 */
export function frameAspect(model) {
  const v0 = model?.view;
  if (!v0) {
    const n = (model?.size || 19) - 1;
    const m = model?.showCoords ? 2.5 : 1.6;
    return (n + m) / (n * gridRatioOf(model) + m);
  }
  const v = windowOf(v0, model.size || 19);
  const m = model.showCoords ? 2.5 : 1.6;
  const r = (v.x1 - v.x0 + m) / (v.y1 - v.y0 + m);
  return Math.max(0.6, Math.min(1.7, r));
}
/**
 * Grid strokes for a cell size (css px) and device pixel ratio, in whole
 * device pixels: the inner line is 2.2 % of a cell, at least 1 css px and
 * at most 1.5 (a 19×19 board keeps a line that holds its stones; a 9×9 one
 * does not turn heavy); the edge is half as heavy again, a frame and not a
 * border. `scale` is the
 * palette's lineScale (the high-contrast board).
 */
export function gridStrokesOf(cell, dpr = 1, scale = 1) {
  const css = Math.min(1.5, Math.max(1, cell * 0.022)) * scale;
  const line = Math.max(1, Math.round(css * dpr));
  return { line, edge: Math.max(line + 1, Math.floor(line * 1.5)) };
}

/** A star point's radius (css px): 7 % of a cell, from 2 to 4.5 px. */
export function starRadiusOf(cell) {
  return Math.min(4.5, Math.max(2, cell * 0.07));
}

/**
 * How high a stone being placed still is, from the share `t` of the landing
 * time that has passed: 1 in the air, 0 on the board, easing out (it comes
 * down fast and settles), never below the board.
 */
export function liftOf(t) {
  const u = Math.min(1, Math.max(0, t));
  return Math.pow(1 - u, 3);
}

/**
 * Ink that reads on `fill` laid at `alpha` over `under`: white or near-black,
 * whichever stands out more. A disc's letter is chosen by what is under it,
 * not by the theme: the dark theme has pale discs as well as deep ones.
 */
export function inkOn(fill, alpha = 1, under = fill) {
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const a = rgb(fill);
  const b = rgb(under);
  const mixed = "#" + a.map((v, i) => Math.round(v * alpha + b[i] * (1 - alpha)).toString(16).padStart(2, "0")).join("");
  return contrast(mixed, "#FFFFFF") >= contrast(mixed, "#14120E") ? "#FFFFFF" : "#14120E";
}

/** A small square in a side's colour, with that side's own rim where its colour alone would sink into the surface. */
function sidePoint(ctx, cx, cy, r, black, theme, alpha) {
  const st = black ? theme.stone.black : theme.stone.white;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = st.fill;
  ctx.beginPath();
  ctx.roundRect(cx - r, cy - r, r * 2, r * 2, Math.max(1, r * 0.3));
  ctx.fill();
  if (st.rim) {
    ctx.strokeStyle = st.rim;
    ctx.lineWidth = Math.max(1, r * 0.2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Who holds a point (KataGo's ownership, -1…1), under the stones: larger and stronger the surer it is. */
export function drawOwnershipPoint(ctx, cx, cy, cell, v, theme) {
  const a = Math.min(1, Math.abs(v));
  sidePoint(ctx, cx, cy, cell * (0.1 + 0.16 * a), v > 0, theme, 0.45 + 0.45 * a);
}

/** A point of territory during the count. */
export function drawTerritoryPoint(ctx, cx, cy, cell, isBlack, theme) {
  sidePoint(ctx, cx, cy, cell * 0.16, isBlack, theme, 0.95);
}

/**
 * A move KataGo considers: a flat disc, the first in the good signal, the
 * next two in the accent, the rest in ink, each fainter than the one before.
 * On cells with room for it a second line (`mark.sub`) gives the difference
 * in points.
 */
export function drawCandidate(ctx, cx, cy, cell, mark, theme, font) {
  const rank = mark.rank || 0;
  const fill = rank === 0 ? theme.tones.good : rank <= 2 ? theme.tones.accent : theme.stone.black.fill;
  const alpha = rank === 0 ? 0.96 : rank === 1 ? 0.9 : rank === 2 ? 0.8 : Math.max(0.6, 0.7 - (rank - 3) * 0.05);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(cx, cy, cell * (rank === 0 ? 0.44 : 0.4), 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = inkOn(fill, alpha, theme.base);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const hasSub = mark.sub && cell >= 36;
  if (mark.label) {
    const s = String(mark.label);
    ctx.font = `600 ${Math.max(8, cell * (hasSub ? 0.31 : s.length > 3 ? 0.29 : 0.35))}px ${font}`;
    ctx.fillText(s, cx, cy + (hasSub ? -cell * 0.1 : 0.5));
  }
  if (hasSub) {
    ctx.font = `500 ${Math.max(7.5, cell * 0.22)}px ${font}`;
    ctx.fillText(String(mark.sub), cx, cy + cell * 0.17);
  }
  ctx.restore();
}
