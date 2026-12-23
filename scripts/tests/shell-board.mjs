/**
 * Shell: the board's colours (theme.js) and the thumbnail renderer's
 * decisions (thumb.js) — the parts that need no canvas. What they look
 * like on screen is checked in scripts/ui-tests/shell-board.mjs.
 */
import { test, assert, fs, path, root, CLASSICS, loadSGF } from "./helpers.mjs";
import { FACE_MAX_STONES, FACE_MIN_STONES, FACE_SPAN, classicFace } from "../../src/web/js/data/games.js";
import { BOARD_PALETTES, BOARD_STYLES, boardPalette, contrast, luminance } from "../../src/web/js/theme.js";
import { GRID_MIN, RIM_MIN, STAR_MIN, drawThumb, fromDiagram, fromString, thumbPlan } from "../../src/web/js/thumb.js";
import { shadeStone, shadowAt, stoneVariant } from "../../src/web/js/board-material.js";
import { TALL_RATIO, drawCandidate, drawTerritoryPoint, frameAspect, gridRatioOf, gridStrokesOf, inkOn, lastMarkOf, liftOf, starRadiusOf } from "../../src/web/js/board-surface.js";

/** An rgba() colour laid over an opaque "#RRGGBB" one, as "#RRGGBB" (what a line or a coordinate looks like on the wood). */
function over(rgba, base) {
  const m = String(rgba).match(/rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/);
  if (!m) return rgba;
  const a = Number(m[4]);
  const b = [1, 3, 5].map((i) => parseInt(base.slice(i, i + 2), 16));
  return "#" + [1, 2, 3].map((k, i) => Math.round(Number(m[k]) * a + b[i] * (1 - a)).toString(16).padStart(2, "0")).join("");
}

await test("board palettes: pale kaya, paper print, and in the dark theme light wood a little dimmer, so stones, lines and coordinates read as well as by day", () => {
  assert.deepEqual(BOARD_STYLES, ["standard", "paper", "contrast"]);
  const light = boardPalette({ dark: false });
  const dark = boardPalette({ dark: true });
  assert.equal(boardPalette(), light, "the default is the light standard board");
  assert.equal(boardPalette({ style: "ink" }), light, "an unknown style is the standard board");
  assert.equal(light.base, "#E7C289", "pale kaya: the mean of the picture of the wood (scripts/make-assets.mjs prints it)");
  // Paper style: archival warm paper (light) and quiet dark slate-paper (dark), zero wood grain, crisp lines.
  const paperLight = boardPalette({ style: "paper" });
  const paperDark = boardPalette({ style: "paper", dark: true });
  for (const p of [paperLight, paperDark]) {
    assert.equal(p.wood, false, `${p.key}: no wood grain`);
    assert.equal(p.sprites, false, `${p.key}: flat print stones`);
    assert.ok(contrast(over(p.line, p.base), p.base) >= 4.5, `${p.key}: lines`);
    assert.ok(contrast(over(p.text, p.base), p.base) >= 4.5, `${p.key}: coordinates`);
    for (const tone of Object.values(p.tones)) assert.ok(contrast(tone, p.base) >= 4.5, `${p.key}: signal ${tone}`);
  }
  // A warm wood with colour in it, not a sand grey: red over green over blue and some saturation.
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const sat = (hex) => {
    const [r, g, b] = rgb(hex);
    return (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(r, g, b);
  };
  for (const p of [light, dark]) {
    const [r, g, b] = rgb(p.base);
    assert.ok(r > g && g > b, `${p.key}: warm`);
    assert.ok(sat(p.base) >= 0.38, `${p.key}: saturation ${sat(p.base).toFixed(2)}`);
  }
  // The dark board is light wood, only dimmer: 60–90 % of the light board's luminance (0.69 is about 13 % less
  // lightness to the eye); the room around it is dark.
  const ratio = luminance(dark.base) / luminance(light.base);
  assert.ok(ratio >= 0.6 && ratio <= 0.9, `dark/light luminance ${ratio.toFixed(2)}`);
  // Stones, lines and coordinates: black stands at 7:1 or more on both boards (WCAG's highest level; the muddy dark
  // board of v15–v17 is what this keeps out).
  const blackOn = (p) => contrast(p.stone.black.fill, p.base);
  assert.ok(blackOn(light) >= 7 && blackOn(dark) >= 7, `black ${blackOn(light).toFixed(1)} / ${blackOn(dark).toFixed(1)}`);
  for (const p of [light, dark]) {
    assert.ok(contrast(over(p.line, p.base), p.base) >= 4.5, `${p.key}: lines ${contrast(over(p.line, p.base), p.base).toFixed(1)}:1`);
    assert.ok(contrast(over(p.text, p.base), p.base) >= 4.5, `${p.key}: coordinates ${contrast(over(p.text, p.base), p.base).toFixed(1)}:1`);
    for (const tone of Object.values(p.tones)) assert.ok(contrast(tone, p.base) >= 3, `${p.key}: signal ${tone}`);
  }
  // Sprites are kept; white is barely toned down at night; black parts by contrast alone.
  assert.equal(dark.sprites, true);
  assert.ok(dark.whiteDim > 0 && dark.whiteDim <= 0.05, `whiteDim ${dark.whiteDim}`);
  assert.equal(light.whiteDim, 0);
  for (const style of BOARD_STYLES) {
    for (const mode of ["light", "dark"]) {
      const p = BOARD_PALETTES[style][mode];
      assert.equal(p.key, `${style}-${mode}`);
      // A stone's flat colour against the surface, or — where they are close — a rim that is not.
      for (const side of ["black", "white"]) {
        const st = p.stone[side];
        const body = contrast(st.fill, p.base);
        assert.ok(body >= 1.25 || !!st.rim, `${p.key} ${side}: ${body.toFixed(2)} and no rim`);
      }
      assert.ok(contrast(p.stone.black.fill, p.stone.white.fill) >= 10, `${p.key}: black against white`);
      // Marks on stones read on the stone.
      assert.ok(contrast(p.onBlack, p.stone.black.fill) >= 7 && contrast(p.onWhite, p.stone.white.fill) >= 7, `${p.key}: marks on stones`);
    }
  }
});

await test("board palettes: the high-contrast board is near-white or near-black with full-strength lines and rimmed stones", () => {
  const light = boardPalette({ style: "contrast" });
  const dark = boardPalette({ style: "contrast", dark: true });
  assert.ok(luminance(light.base) > 0.9, "near-white");
  assert.ok(luminance(dark.base) < 0.02, "near-black");
  for (const p of [light, dark]) {
    assert.equal(p.contrast, true);
    assert.equal(p.sprites, false, "flat stones");
    assert.ok(contrast(p.line, p.base) >= 7, `${p.key}: lines ${contrast(p.line, p.base).toFixed(1)}:1`);
    assert.ok(contrast(p.text, p.base) >= 7, `${p.key}: coordinates`);
    assert.ok(p.lineScale > 1, "stronger lines than the standard board");
    assert.ok(p.stone.black.rim && p.stone.white.rim, "both stones have a rim");
    for (const tone of Object.values(p.tones)) assert.ok(contrast(tone, p.base) >= 4.5, `${p.key}: ${tone}`);
  }
  // The stone that would vanish into the surface is the one with the heavy rim.
  assert.ok(contrast(light.stone.white.rim, light.base) >= 10 && light.stone.white.rimWidth >= 0.06);
  assert.ok(contrast(dark.stone.black.rim, dark.base) >= 10 && dark.stone.black.rimWidth >= 0.06);
  // The standard palettes keep ink-tinted lines (rgba), never a plain black.
  assert.match(boardPalette().line, /^rgba\(/);
});

await test("board palettes: the stylesheet's defaults are the light standard palette, and it names no other board colour", () => {
  const css = fs.readFileSync(path.join(root, "src/web/styles.css"), "utf8");
  const light = boardPalette();
  const rootBlock = css.slice(css.indexOf(":root {"), css.indexOf("}", css.indexOf(":root {")));
  assert.match(rootBlock, new RegExp(`--board: ${light.base.toLowerCase()};`));
  assert.match(rootBlock, new RegExp(`--thumb-board: ${light.base.toLowerCase()};`));
  assert.ok(rootBlock.includes(`--thumb-line: ${light.thumb.line.replace(/, /g, ", ")};`), "the thumbnail line");
  // The dark and high-contrast colours are set by theme.js on the root element, not repeated in CSS.
  const darkBlock = css.slice(css.indexOf(':root[data-theme="dark"] {'), css.indexOf("}", css.indexOf(':root[data-theme="dark"] {')));
  assert.ok(!/--board:|--thumb-board:/.test(darkBlock), "no board colour defined for the dark theme (using var(--board) is fine)");
  assert.ok(!css.toLowerCase().includes(boardPalette({ dark: true }).base.toLowerCase()));
  // The exported review image draws its small boards in the same wood.
  const image = fs.readFileSync(path.join(root, "src/web/js/play/review-image.js"), "utf8");
  assert.match(image, /drawThumb\(g, .*, boardPalette\(\)|const pal = boardPalette\(\);/);
});

await test("board signals: a candidate's figures and each side's territory read on every board, day and night", () => {
  // Stand-in context: what was filled and stroked, at which strength.
  const record = (paint) => {
    const calls = [];
    const saved = [];
    const ctx = { globalAlpha: 1, beginPath() {}, roundRect() {}, arc() {}, save: () => saved.push(ctx.globalAlpha), restore: () => (ctx.globalAlpha = saved.pop()) };
    for (const op of ["fill", "stroke", "fillText"]) ctx[op] = () => calls.push({ op, color: op === "stroke" ? ctx.strokeStyle : ctx.fillStyle, alpha: ctx.globalAlpha });
    paint(ctx);
    return calls;
  };
  const mix = (hex, alpha, base) => over(`rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")}, ${alpha})`, base);
  for (const style of BOARD_STYLES) {
    for (const mode of ["light", "dark"]) {
      const p = BOARD_PALETTES[style][mode];
      for (const rank of [0, 1, 2, 3, 5]) {
        const [disc, text] = record((ctx) => drawCandidate(ctx, 0, 0, 40, { rank, label: "52" }, p, "x"));
        const k = contrast(text.color, mix(disc.color, disc.alpha, p.base));
        assert.ok(k >= 4.5, `${p.key} candidate ${rank}: ${k.toFixed(2)}:1`);
      }
      for (const black of [true, false]) {
        const [body, rim] = record((ctx) => drawTerritoryPoint(ctx, 0, 0, 40, black, p));
        const k = Math.max(contrast(mix(body.color, body.alpha, p.base), p.base), rim ? contrast(over(rim.color, p.base), p.base) : 1);
        assert.ok(k >= 1.4, `${p.key} ${black ? "black" : "white"} territory: ${k.toFixed(2)}:1`);
        if (black) assert.ok(k >= 3, `${p.key} black territory: ${k.toFixed(2)}:1`);
      }
    }
  }
  assert.equal(inkOn("#6CC08F"), "#14120E", "dark figures on a pale disc");
  assert.equal(inkOn("#1F4F93"), "#FFFFFF");
});

await test("the stones: round, lit from the upper left, slate dark and shell light, each made at its own size", () => {
  const lum = ({ n, data }, u, v) => {
    const o = (Math.round((v + 1) / 2 * (n - 1)) * n + Math.round((u + 1) / 2 * (n - 1))) * 4;
    return (data[o] + data[o + 1] + data[o + 2]) / 3;
  };
  for (const d of [18, 40, 76, 160]) {
    const black = shadeStone(true, d, 1);
    const white = shadeStone(false, d, 1);
    assert.equal(black.n, d + 2);
    assert.equal(black.data[3], 0, "clear corners");
    assert.equal(black.data[(Math.floor(black.n / 2) * black.n + Math.floor(black.n / 2)) * 4 + 3], 255);
    for (const s of [black, white]) assert.ok(lum(s, -0.35, -0.45) > lum(s, 0.35, 0.45), `${d}: the light comes from the upper left`);
    assert.ok(lum(black, 0, 0) < 60 && lum(white, 0, 0) > 225, `${d}: ${lum(black, 0, 0)} / ${lum(white, 0, 0)}`);
    assert.deepEqual(shadeStone(false, d, 1).data, white.data, "the same stone every time");
  }
  assert.ok(shadowAt(0, 0.3) === 1 && shadowAt(2, 0.3) === 0 && shadowAt(1, 0.3) === 0.5, "a soft edge around the rim");
  assert.equal(stoneVariant(3, 4, -1, 6), stoneVariant(3, 4, -1, 6));
  assert.ok(new Set(Array.from({ length: 40 }, (_, i) => stoneVariant(i, i * 3, -1, 6))).size === 6, "all of them are used");
});

await test("last move: a light ring 0.44 of a cell across, never thinner than a hairline or smaller than it can show", () => {
  const big = lastMarkOf(60);
  assert.equal(big.radius, 13.2);
  assert.equal(big.width, 2.1);
  const small = lastMarkOf(14);
  assert.equal(small.width, 1.25, "the line never goes under 1.25 px");
  assert.ok(small.radius >= small.width * 1.6 && small.radius <= 14 * 0.25, "still a ring, still inside the stone");
  for (const cell of [10, 20, 30, 45, 80]) assert.ok(lastMarkOf(cell).radius + lastMarkOf(cell).width / 2 < cell * 0.475, `inside the stone at ${cell}`);
});

await test("a traditional board: rows 7 % further apart on a whole board only, and its frame follows", () => {
  assert.equal(gridRatioOf({ size: 19 }), 1);
  assert.equal(gridRatioOf({ size: 19, tall: true }), TALL_RATIO);
  assert.equal(gridRatioOf({ size: 19, tall: true, view: { x0: 0, y0: 0, x1: 8, y1: 8 } }), 1, "a problem window stays square");
  assert.equal(frameAspect({ size: 19, showCoords: true }), 1, "a square board's frame is square");
  const a = frameAspect({ size: 19, showCoords: true, tall: true });
  assert.ok(a < 1 && a > 1 / TALL_RATIO, `taller than wide, by a little less than the grid (${a})`);
});

await test("a stone lands: it starts in the air, comes down fast, settles, and never goes below the board", () => {
  assert.equal(liftOf(0), 1);
  assert.equal(liftOf(1), 0);
  assert.equal(liftOf(2), 0, "after the landing it stays down");
  assert.equal(liftOf(-1), 1);
  let prev = 1;
  for (let t = 0.1; t <= 1; t += 0.1) {
    const l = liftOf(t);
    assert.ok(l <= prev && l >= 0, `monotone at ${t.toFixed(1)}`);
    prev = l;
  }
  assert.ok(liftOf(0.5) < 0.2, "most of the way down by half time");
});

await test("grid: whole device pixels, at least one css pixel and at most one and a half; the edge half as heavy again; star points from 2 to 4.5 px", () => {
  // 19×19 at about 39 px a cell: a 1 css px line on Retina (it was half a pixel), one device pixel at 1×.
  assert.deepEqual(gridStrokesOf(39, 2), { line: 2, edge: 3 });
  assert.deepEqual(gridStrokesOf(39, 1), { line: 1, edge: 2 });
  // 9×9 at about 83 px a cell: capped at 1.5 css px, so a large board does not turn heavy.
  assert.deepEqual(gridStrokesOf(83, 2), { line: 3, edge: 4 });
  // The high-contrast board's lineScale still thickens it.
  assert.ok(gridStrokesOf(39, 2, 1.5).line > gridStrokesOf(39, 2).line);
  for (const cell of [8, 20, 39, 60, 83, 120]) {
    for (const dpr of [1, 1.5, 2]) {
      const g = gridStrokesOf(cell, dpr);
      assert.ok(Number.isInteger(g.line) && g.line >= 1 && g.line / dpr <= 1.5 + 0.5 / dpr, `${cell} at ${dpr}×`);
      assert.ok(g.edge >= g.line + 1 && g.edge <= g.line * 2);
    }
  }
  assert.equal(starRadiusOf(10), 2);
  assert.equal(starRadiusOf(39), 39 * 0.07);
  assert.equal(starRadiusOf(83), 4.5);
});

await test("thumbnails: what is drawn follows the cell size in device pixels — whole-pixel cells, grid and stars only when legible", () => {
  // A 19×19 Library row at 40 css px, 1× and 2×.
  const tiny = thumbPlan(19, 19, 40);
  assert.deepEqual([tiny.cell, tiny.ox, tiny.oy], [2, 1, 1], "two-pixel cells, centred");
  assert.equal(tiny.grid, false, "no grid at two pixels a cell");
  assert.equal(tiny.stars, false);
  assert.equal(tiny.stoneR, 1, "stones fill their cell");
  assert.equal(tiny.square, true, "as crisp squares: a two-pixel disc would be a blur");
  assert.ok(tiny.rim >= RIM_MIN, "the rim stays a visible hairline");
  const retina = thumbPlan(19, 19, 80);
  assert.equal(retina.cell, 4);
  assert.equal(retina.grid, true, "the grid appears from four device pixels a cell");
  assert.equal(retina.square, false, "round stones from there on");
  assert.equal(retina.stars, false);
  assert.ok(retina.rim >= RIM_MIN);
  // The same board on a hero (96 px) and the 44 px row.
  assert.equal(thumbPlan(19, 19, 44).cell, 2);
  assert.equal(thumbPlan(19, 19, 96).cell, 5);
  assert.equal(thumbPlan(19, 19, 192).stars, true, "star points once a cell is ten pixels");
  // 9×9 is roomy at every size the app uses.
  const nine = thumbPlan(9, 9, 40);
  assert.deepEqual([nine.cell, nine.grid, nine.stars], [4, true, false]);
  assert.equal(thumbPlan(9, 9, 96).stars, true);
  // The thresholds are what the plan uses.
  for (let px = 23; px <= 400; px += 7) {
    for (const n of [9, 13, 19]) {
      const p = thumbPlan(n, n, px);
      assert.ok(Number.isInteger(p.cell) && p.cell >= 1, "whole device pixels");
      assert.ok(p.ox >= 0 && p.ox + p.cell * n <= px, "the board fits");
      assert.equal(p.grid, p.cell >= GRID_MIN);
      assert.equal(p.stars, p.cell >= STAR_MIN);
      assert.equal(p.lineOffset % 1, 0.5, "lines sit on pixel centres");
      assert.ok(p.stoneR <= p.cell / 2 && p.stoneR >= p.cell / 2 - 0.5);
      assert.ok(p.rim >= RIM_MIN && p.rim <= 1.5);
    }
  }
  // A problem diagram (not square): fitted by its longer side, centred on the other; no star points.
  const d = thumbPlan(7, 4, 64);
  assert.deepEqual([d.cell, d.ox, d.oy, d.stars], [9, 0, 14, false]);
});

await test("thumbnails: both notations give the same picture, rims are drawn under the stones, and white always gets one", () => {
  const s = fromString("b.w" + "." .repeat(6), 3);
  assert.deepEqual([s.at(0, 0), s.at(1, 0), s.at(2, 0), s.at(1, 1)], ["b", null, "w", null]);
  const d = fromDiagram(["X . O", ". . .", "o x ."]);
  assert.deepEqual([d.cols, d.rows], [3, 3]);
  assert.deepEqual([d.at(0, 0), d.at(2, 0), d.at(0, 2), d.at(1, 2), d.at(2, 2)], ["b", "w", "w", "b", null]);
  // Record the drawing calls on a stand-in context.
  const draw = (spec, px, pal) => {
    const calls = [];
    const ctx = {
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 0,
      // A square stone (tiny cells) is recorded like a disc: centre and half-width.
      fillRect: (x, y, w, h) => calls.push(w === 40 || calls.length === 0 ? ["rect", ctx.fillStyle, x, y, w, h] : ["disc", ctx.fillStyle, x + w / 2, y + h / 2, w / 2]),
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => calls.push(["line"]),
      stroke: () => calls.push(["stroke", ctx.strokeStyle, ctx.lineWidth]),
      arc: (x, y, r) => (ctx.last = [x, y, r]),
      fill: () => calls.push(["disc", ctx.fillStyle, ...ctx.last]),
    };
    drawThumb(ctx, spec, thumbPlan(spec.cols, spec.rows, px), pal, px);
    return calls;
  };
  for (const pal of [boardPalette(), boardPalette({ dark: true }), boardPalette({ style: "contrast" }), boardPalette({ style: "contrast", dark: true })]) {
    const calls = draw(fromString("bw.......", 3), 40, pal);
    assert.deepEqual(calls[0], ["rect", pal.base, 0, 0, 40, 40], "the surface first");
    const discs = calls.filter((c) => c[0] === "disc");
    const whiteBody = discs.findIndex((c) => c[1] === pal.stone.white.fill && c[4] === thumbPlan(3, 3, 40).stoneR);
    const whiteRim = discs.findIndex((c) => c[1] === pal.stone.white.rim);
    assert.ok(whiteRim >= 0 && whiteRim < whiteBody, `${pal.key}: the white rim is under the white stone`);
    assert.ok(discs[whiteRim][4] > discs[whiteBody][4], "and larger than it, so the stone keeps its size");
    // Every rim (a disc larger than a stone) is drawn before the first stone body.
    const stoneR = thumbPlan(3, 3, 40).stoneR;
    const lastRim = Math.max(...discs.map((c, i) => (c[4] > stoneR ? i : -1)));
    const firstBody = discs.findIndex((c) => c[4] === stoneR);
    assert.ok(lastRim >= 0 && lastRim < firstBody, `${pal.key}: rims before bodies`);
    assert.equal(discs.filter((c) => c[4] === stoneR).length, 2, "two stones");
  }
  // At two pixels a cell the stones are squares, the rim still under and around them.
  const tinyCalls = draw(fromString("w" + ".".repeat(360), 19), 40, boardPalette());
  assert.deepEqual(tinyCalls.filter((c) => c[0] === "disc").map((c) => [c[1], c[4]]), [[boardPalette().stone.white.rim, 1 + thumbPlan(19, 19, 40).rim], [boardPalette().stone.white.fill, 1]]);
  // No grid is stroked when the cells are too small for one.
  assert.ok(!draw(fromString(".".repeat(361), 19), 40, boardPalette()).some((c) => c[0] === "stroke"));
  assert.ok(draw(fromString(".".repeat(361), 19), 80, boardPalette()).some((c) => c[0] === "stroke" && c[2] === 1), "one device pixel");
});

await test("thumbnails: a crop shows its window of the board, its cut sides run off the picture, and it has no star points", () => {
  // 19×19 with a black stone at (10, 12) and a white one at (18, 18).
  const full = ".".repeat(361).split("");
  full[12 * 19 + 10] = "b";
  full[18 * 19 + 18] = "w";
  const spec = fromString(full.join(""), 19, { x: 8, y: 8, n: 11 });
  assert.deepEqual([spec.cols, spec.rows], [11, 11]);
  assert.equal(spec.at(2, 4), "b");
  assert.equal(spec.at(10, 10), "w");
  assert.deepEqual(spec.open, { left: true, top: true, right: false, bottom: false });
  assert.equal(fromString(full.join(""), 19).open, undefined, "a whole board is closed");
  // Record where the grid lines start and end.
  const lines = (sp, px) => {
    const pts = [];
    const ctx = { fillRect: () => {}, beginPath: () => {}, stroke: () => {}, fill: () => {}, arc: () => pts.push(["arc"]), moveTo: (x, y) => pts.push(["from", x, y]), lineTo: (x, y) => pts.push(["to", x, y]) };
    drawThumb(ctx, sp, thumbPlan(sp.cols, sp.rows, px), boardPalette(), px);
    return pts;
  };
  const px = 88;
  const pts = lines(spec, px);
  const plan = thumbPlan(11, 11, px);
  const edge = plan.ox + plan.lineOffset;
  // Open left and top: the first row's line starts at the picture's edge; closed right and bottom: they stop at the last line.
  assert.deepEqual(pts[0], ["from", 0, edge]);
  assert.deepEqual(pts[1], ["to", edge + 10 * plan.cell + 0.5, edge]);
  // A 9×9 window at a size with star points would draw a 9×9 board's; a crop draws none.
  const nine = fromString(full.join(""), 19, { x: 4, y: 4, n: 9 });
  const big = thumbPlan(9, 9, 200);
  assert.ok(big.stars);
  assert.equal(lines(nine, 200).filter((p) => p[0] === "arc").length, 1, "the one black stone, no star points");
});

await test("thumbnails: a classic's face is a small window around a key moment, its move marked, with stones enough to read and not so many it is noise", () => {
  assert.ok(CLASSICS.length >= 20);
  for (const c of CLASSICS) {
    const { game } = loadSGF(c.sgf);
    const face = classicFace(game, c.moments);
    assert.equal(face.size, 19, c.id);
    assert.ok(face.crop, `${c.id}: cropped`);
    assert.equal(face.crop.n, FACE_SPAN);
    const spec = fromString(face.thumb, face.size, face.crop);
    let stones = 0;
    for (let y = 0; y < spec.rows; y++) for (let x = 0; x < spec.cols; x++) if (spec.at(x, y)) stones++;
    assert.ok(stones >= FACE_MIN_STONES && stones <= FACE_MAX_STONES, `${c.id}: ${stones} stones`);
    // The key move is marked, on a stone inside the window.
    assert.ok(spec.mark && spec.at(spec.mark.x, spec.mark.y), `${c.id}: the key move is marked`);
    // The position of one of its moments, inside the board.
    const line = game.mainLine();
    assert.ok(
      c.moments.some((m) => line[m.index]?.board && fromString(face.thumb, 19).at(line[m.index].move.x, line[m.index].move.y)),
      `${c.id}: a key moment's move is on it`,
    );
    assert.ok(face.crop.x >= 0 && face.crop.y >= 0 && face.crop.x + FACE_SPAN <= 19 && face.crop.y + FACE_SPAN <= 19, c.id);
  }
  // A record without moments keeps its final position, whole.
  const { game } = loadSGF("(;SZ[9];B[cc];W[gg])");
  const whole = classicFace(game, []);
  assert.equal(whole.crop, null);
  assert.equal(whole.size, 9);
  assert.equal(whole.thumb.length, 81);
  assert.deepEqual([whole.thumb[2 * 9 + 2], whole.thumb[6 * 9 + 6]], ["b", "w"]);
});
