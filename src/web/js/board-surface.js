/**
 * The board's surface and grid, by the cell size (docs/review-v14-zh.md
 * §3.3): the grid's strokes, the star points, the last-move ring, the hover
 * preview's edge, the wood, a stone's landing and its finish at small sizes. Pure functions
 * of their arguments, so board.js stays the renderer and these numbers can
 * be tested and tuned in one place.
 */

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
 * A hover preview: a sculptural translucent stone over a wood mask (so the
 * grid never cuts through it), lit from the top-left like the real stones
 * with a crisp rim so it reads cleanly as a preview rather than a stain.
 */
export function drawPreview(ctx, cx, cy, cell, black, base = null) {
  const r = cell * 0.475;
  ctx.save();
  if (base) {
    ctx.fillStyle = base;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const grad = ctx.createRadialGradient(cx - r * 0.34, cy - r * 0.38, r * 0.06, cx, cy, r);
  if (black) {
    grad.addColorStop(0, "rgba(74, 72, 68, 0.72)");
    grad.addColorStop(0.55, "rgba(28, 27, 25, 0.68)");
    grad.addColorStop(1, "rgba(14, 13, 12, 0.76)");
  } else {
    grad.addColorStop(0, "rgba(255, 255, 252, 0.92)");
    grad.addColorStop(0.7, "rgba(246, 243, 236, 0.84)");
    grad.addColorStop(1, "rgba(222, 215, 200, 0.86)");
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = black ? "rgba(18, 16, 12, 0.72)" : "rgba(42, 28, 12, 0.34)";
  ctx.lineWidth = Math.max(0.85, cell * 0.02);
  ctx.beginPath();
  ctx.arc(cx, cy, r - ctx.lineWidth / 2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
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
 * does not turn heavy); the edge is twice the inner line. `scale` is the
 * palette's lineScale (the high-contrast board).
 */
export function gridStrokesOf(cell, dpr = 1, scale = 1) {
  const css = Math.min(1.5, Math.max(1, cell * 0.022)) * scale;
  const line = Math.max(1, Math.round(css * dpr));
  return { line, edge: Math.max(line + 1, line * 2) };
}

/** A star point's radius (css px): 8.5 % of a cell, from 2.5 to 5 px. */
export function starRadiusOf(cell) {
  return Math.min(5, Math.max(2.5, cell * 0.085));
}

/** A small deterministic generator (mulberry32) for the wood. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Seamless pale kaya masame (straight-cut grain), drawn once per board size
 * into the cached surface: warm directional sheen, gently undulating organic
 * grain ribbons without rectangular seams, and a whisper of cross-grain silk
 * luster (chijimi-moku). Contrast stays under ~3.5 % so lines and stones
 * remain effortless to read.
 */
export function drawWood(g, w, h, theme) {
  const rnd = seeded(0x60ba19);
  const darkInk = theme.dark ? "34, 20, 4" : "118, 72, 22";
  const warmLight = theme.dark ? "255, 236, 198" : "255, 248, 228";
  // Gentle directional warmth from top-left light to lower-right amber depth.
  const sheen = g.createLinearGradient(0, 0, w, h);
  sheen.addColorStop(0, `rgba(${warmLight}, ${theme.dark ? "0.045" : "0.055"})`);
  sheen.addColorStop(0.52, "rgba(0, 0, 0, 0)");
  sheen.addColorStop(1, `rgba(${darkInk}, ${theme.dark ? "0.055" : "0.045"})`);
  g.fillStyle = sheen;
  g.fillRect(0, 0, w, h);

  // Broad, gently curved organic masame bands (no vertical seam edges).
  const bands = Math.max(18, Math.round(w / 32));
  g.save();
  g.lineCap = "round";
  for (let i = 0; i < bands; i++) {
    const u = (i + (rnd() - 0.5) * 0.7) / bands;
    const x0 = u * w;
    const drift1 = (rnd() - 0.5) * w * 0.045;
    const drift2 = (rnd() - 0.5) * w * 0.045;
    const bw = Math.max(10, (0.018 + rnd() * 0.055) * w);
    const isDark = rnd() < 0.54;
    const alpha = (0.01 + rnd() * 0.018) * (isDark ? 1 : 0.75);
    g.strokeStyle = `rgba(${isDark ? darkInk : warmLight}, ${alpha.toFixed(3)})`;
    g.lineWidth = bw;
    g.beginPath();
    g.moveTo(x0, -bw);
    g.bezierCurveTo(x0 + drift1, h * 0.34, x0 + drift2, h * 0.68, x0 + (drift1 + drift2) * 0.45, h + bw);
    g.stroke();
  }
  // Delicate flowing earlywood/latewood contours — curved gently so they never mimic straight grid lines.
  const fibers = Math.max(26, Math.round(w / 22));
  for (let i = 0; i < fibers; i++) {
    const x0 = ((i + rnd() * 0.9) / fibers) * w;
    const bow = (rnd() - 0.5) * w * 0.032;
    const sway = (rnd() - 0.5) * w * 0.024;
    const alpha = 0.012 + rnd() * 0.018;
    g.strokeStyle = `rgba(${darkInk}, ${alpha.toFixed(3)})`;
    g.lineWidth = Math.max(1, w * (0.0018 + rnd() * 0.0032));
    g.beginPath();
    g.moveTo(x0, -4);
    g.bezierCurveTo(x0 + bow, h * 0.32, x0 - sway, h * 0.68, x0 + bow * 0.35, h + 4);
    g.stroke();
  }
  // Whisper-soft cross-grain silk shimmer (kaya chijimi-moku), perpendicular to the grain.
  for (let i = 0; i < 6; i++) {
    const y = (0.12 + rnd() * 0.76) * h;
    const sh = (0.05 + rnd() * 0.09) * h;
    const grad = g.createLinearGradient(0, y - sh, 0, y + sh);
    grad.addColorStop(0, `rgba(${warmLight}, 0)`);
    grad.addColorStop(0.5, `rgba(${warmLight}, ${(0.01 + rnd() * 0.012).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${warmLight}, 0)`);
    g.fillStyle = grad;
    g.fillRect(0, y - sh, w, sh * 2);
  }
  g.restore();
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
 * Dual-layer grounded contact shadow for a stone resting on the board:
 * 1) a soft warm directional cast shadow toward the bottom-right, widening
 *    and softening as the stone lifts;
 * 2) a tight, darker ambient-occlusion contact ring directly under the stone's
 *    base so the piece feels seated with real weight on the wood.
 */
export function drawStoneShadow(ctx, cx, cy, r, lift, theme, alpha = 1) {
  const castX = cx + r * (0.065 + 0.14 * lift);
  const castY = cy + r * (0.115 + 0.32 * lift);
  const castR = r * (1.07 + 0.16 * lift);
  ctx.globalAlpha = alpha * (1 - 0.55 * lift);
  const cast = ctx.createRadialGradient(castX, castY, r * 0.68, castX, castY, castR);
  cast.addColorStop(0, theme.shadow);
  cast.addColorStop(0.76, theme.shadow);
  cast.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = cast;
  ctx.beginPath();
  ctx.arc(castX, castY, castR, 0, Math.PI * 2);
  ctx.fill();

  // Tight ambient-occlusion crevice directly beneath the seated stone.
  if (lift < 0.7) {
    const aoAlpha = alpha * (1 - lift / 0.7) * (theme.wood ? 0.55 : 0.35);
    const aoX = cx + r * 0.02;
    const aoY = cy + r * 0.04;
    const aoR = r * 1.005;
    ctx.globalAlpha = aoAlpha;
    const ao = ctx.createRadialGradient(aoX, aoY, r * 0.78, aoX, aoY, aoR);
    ao.addColorStop(0, theme.shadow);
    ao.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = ao;
    ctx.beginPath();
    ctx.arc(aoX, aoY, aoR, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = alpha;
}

/**
 * A stone's finish for its size on screen (`device` = its diameter in
 * device pixels). The sprites are drawn at 256 px; shrunk to a 19×19 cell
 * the white stone's shell lines turn into noise and the black stone's broad
 * highlight disappears. Below about 80 device pixels a soft glaze calms the
 * white face (its rim shading stays), and black gets back a faint highlight
 * towards the light (top left). Nothing is added at large sizes.
 */
export function finishStone(ctx, cx, cy, r, black, device) {
  const k = Math.min(1, Math.max(0, (80 - device) / 40));
  if (k <= 0) return;
  const g = black
    ? ctx.createRadialGradient(cx - r * 0.34, cy - r * 0.4, 0, cx - r * 0.34, cy - r * 0.4, r * 0.64)
    : ctx.createRadialGradient(cx - r * 0.1, cy - r * 0.12, 0, cx, cy, r * 0.86);
  if (black) {
    g.addColorStop(0, `rgba(155, 152, 146, ${(0.18 * k).toFixed(3)})`);
    g.addColorStop(1, "rgba(155, 152, 146, 0)");
  } else {
    g.addColorStop(0, `rgba(251, 249, 244, ${(0.52 * k).toFixed(3)})`);
    g.addColorStop(0.7, `rgba(246, 243, 236, ${(0.3 * k).toFixed(3)})`);
    g.addColorStop(1, "rgba(246, 243, 236, 0)");
  }
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * The board's edge, so a whole board reads as a crafted block of wood (or a
 * fine archival sheet on the paper style) rather than a flat card: a warm
 * chamfer catchlight along top and left, and a soft grounded bevel along
 * bottom and right.
 */
export function drawBoardEdge(g, w, h, theme) {
  const topHi = theme.wood ? (theme.dark ? "rgba(255, 242, 214, 0.24)" : "rgba(255, 252, 240, 0.48)") : theme.dark ? "rgba(255, 255, 255, 0.08)" : "rgba(255, 255, 255, 0.7)";
  const topSoft = theme.wood ? (theme.dark ? "rgba(255, 242, 214, 0.08)" : "rgba(255, 250, 236, 0.16)") : "rgba(255, 255, 255, 0)";
  const botShade = theme.wood ? (theme.dark ? "rgba(24, 13, 2, 0.28)" : "rgba(86, 52, 14, 0.18)") : theme.dark ? "rgba(0, 0, 0, 0.3)" : "rgba(40, 34, 22, 0.08)";
  const botSoft = theme.wood ? (theme.dark ? "rgba(24, 13, 2, 0.1)" : "rgba(86, 52, 14, 0.06)") : "rgba(0, 0, 0, 0)";
  g.fillStyle = topSoft;
  g.fillRect(0, 0, w, 3);
  g.fillRect(0, 0, 3, h);
  g.fillStyle = topHi;
  g.fillRect(0, 0, w, 1);
  g.fillRect(0, 0, 1, h);
  g.fillStyle = botSoft;
  g.fillRect(0, h - 5, w, 5);
  g.fillRect(w - 5, 0, 5, h);
  g.fillStyle = botShade;
  g.fillRect(0, h - 2, w, 2);
  g.fillRect(w - 2, 0, 2, h);
}

/** Soft rounded ownership square beneath the stones during analysis. */
export function drawOwnershipPoint(ctx, cx, cy, cell, v) {
  const a = Math.min(1, Math.abs(v));
  const r = cell * (0.14 + 0.23 * a);
  const rad = Math.max(1.5, r * 0.38);
  ctx.save();
  ctx.fillStyle = v > 0 ? `rgba(22, 21, 19, ${(0.18 + 0.42 * a).toFixed(3)})` : `rgba(255, 254, 249, ${(0.34 + 0.52 * a).toFixed(3)})`;
  ctx.beginPath();
  ctx.roundRect(cx - r, cy - r, r * 2, r * 2, rad);
  ctx.fill();
  if (v < 0 && a > 0.35) {
    ctx.strokeStyle = `rgba(34, 24, 10, ${(0.14 * a).toFixed(3)})`;
    ctx.lineWidth = Math.max(0.75, cell * 0.018);
    ctx.stroke();
  }
  ctx.restore();
}

/** Refined rounded territory marker during counting. */
export function drawTerritoryPoint(ctx, cx, cy, cell, isBlack) {
  const r = cell * 0.175;
  const rad = Math.max(1.5, r * 0.45);
  ctx.save();
  ctx.fillStyle = isBlack ? "rgba(22, 21, 19, 0.84)" : "rgba(253, 251, 246, 0.94)";
  ctx.strokeStyle = isBlack ? "rgba(255, 255, 255, 0.18)" : "rgba(34, 24, 10, 0.36)";
  ctx.lineWidth = Math.max(0.9, cell * 0.025);
  ctx.beginPath();
  ctx.roundRect(cx - r, cy - r, r * 2, r * 2, rad);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/**
 * Live analysis candidate marker harmonized to the board's token palette:
 * rank 0 (best move) gets the good signal with a luminous focus halo and
 * subtle elevation; ranks 1–2 use the accent; further candidates step down
 * gently. On larger cells an optional second line (`mark.sub`) shows compact
 * score difference without cluttering tight 19×19 grids.
 */
export function drawCandidate(ctx, cx, cy, cell, mark, theme, font) {
  const rank = mark.rank || 0;
  const rr = cell * (rank === 0 ? 0.44 : 0.41);
  const fill = rank === 0 ? theme.tones.good : rank <= 2 ? theme.tones.accent : theme.stone.black.fill;
  const alpha = rank === 0 ? 0.94 : rank === 1 ? 0.86 : rank === 2 ? 0.74 : Math.max(0.54, 0.66 - (rank - 3) * 0.08);
  ctx.save();
  // Soft backing shadow so candidate discs hover cleanly over grid intersections.
  if (!theme.contrast) {
    ctx.fillStyle = theme.shadow;
    ctx.globalAlpha = rank === 0 ? 0.55 : 0.32;
    ctx.beginPath();
    ctx.arc(cx, cy + cell * 0.035, rr * 1.03, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = alpha;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(cx, cy, rr, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  // Rank 0 gets a crisp white inner ring so the eye locks onto the top choice immediately.
  if (rank === 0) {
    ctx.strokeStyle = "rgba(255, 255, 255, 0.86)";
    ctx.lineWidth = Math.max(1.25, cell * 0.042);
    ctx.beginPath();
    ctx.arc(cx, cy, rr - ctx.lineWidth * 0.6, 0, Math.PI * 2);
    ctx.stroke();
  }
  const hasSub = mark.sub && cell >= 36;
  if (mark.label) {
    ctx.fillStyle = "#fff";
    const s = String(mark.label);
    const fs = Math.max(8, cell * (hasSub ? 0.31 : s.length > 3 ? 0.29 : 0.35));
    ctx.font = `600 ${fs}px ${font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s, cx, cy + (hasSub ? -cell * 0.1 : 0.5));
  }
  if (hasSub) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
    ctx.font = `500 ${Math.max(7.5, cell * 0.22)}px ${font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(mark.sub), cx, cy + cell * 0.16);
  }
  ctx.restore();
}
