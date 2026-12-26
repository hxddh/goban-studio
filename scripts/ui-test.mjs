/**
 * Interface gate: real Chromium against the built page (frontend/dist).
 *
 *   node scripts/ui-test.mjs            run flows, budgets and visual checks
 *   node scripts/ui-test.mjs --update   rewrite the visual baselines
 *
 * Flows exercise what a person does (first run, a game to the count, a
 * review variation, a wrong answer that resets, history back/forward, the
 * keyboard-only board). Budgets fail the run when the page gets slow; each
 * is judged on the median of three runs (`medianOf`).
 * Visual checks compare key screens with tests/visual/*.png (masked where
 * the content is time-dependent) and write diffs to tests/visual/diff/.
 * A missing baseline is written locally, but fails the run when CI is set.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "frontend/dist");
const baseDir = path.join(root, "tests/visual");
const diffDir = path.join(baseDir, "diff");
const UPDATE = process.argv.includes("--update");
// GitHub Actions (and most CI) sets CI=true.
const CI = !!process.env.CI && process.env.CI !== "false" && process.env.CI !== "0";
const BUDGET = {
  firstRender: 1500, // ms from navigation to the app shell
  boardInput: 60, // ms from a click to the painted stone
  reviewOpen: 600, // ms to open a 300-move classic in review
  placeSwitch: 250, // ms to switch places
};
// Each budget is judged on the median of this many runs, so one stall on a
// shared runner neither fails a check nor hides a real slowdown.
const BUDGET_RUNS = 3;

/**
 * Run `once` (which returns one timing in ms) BUDGET_RUNS times. Returns
 * the median and a line naming every run, for the check's report. Area
 * checks (scripts/ui-tests) receive it as `medianOf`.
 */
async function medianOf(label, once) {
  const runs = [];
  for (let i = 0; i < BUDGET_RUNS; i++) runs.push(await once(i));
  const median = [...runs].sort((a, b) => a - b)[Math.floor(runs.length / 2)];
  const fmt = (ms) => (Number.isInteger(ms) ? String(ms) : ms.toFixed(1));
  return { median, runs, text: `${label} median ${fmt(median)} ms of ${runs.map(fmt).join(" / ")}` };
}
/** medianOf, checked against BUDGET[key]. */
async function withinBudget(key, label, once) {
  const { median, text } = await medianOf(label, once);
  assert(median < BUDGET[key], `${text} > ${BUDGET[key]}`);
  return text;
}

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2", ".bin": "application/octet-stream", ".webp": "image/webp", ".wav": "audio/wav", ".ogg": "audio/ogg", ".svg": "image/svg+xml", ".gz": "application/gzip", ".txt": "text/plain", ".cfg": "text/plain" };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  let file = path.join(dist, url === "/" ? "index.html" : url);
  if (!file.startsWith(dist) || !fs.existsSync(file)) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;

let failures = 0;
let count = 0;
// UI_ONLY=<text>: run only the checks whose name contains it (to chase one check).
const ONLY = process.env.UI_ONLY || "";
// UI_SHARD=<i>/<n>: run every n-th check, starting with the i-th (1-based), so several processes can share the work.
const [SHARD, SHARDS] = (process.env.UI_SHARD || "1/1").split("/").map(Number);
let seen = 0;
async function check(name, fn) {
  if (ONLY && !name.includes(ONLY)) return;
  if (seen++ % SHARDS !== SHARD - 1) return;
  try {
    const extra = await fn();
    count++;
    console.log(`ok ${count} - ${name}${extra ? " (" + extra + ")" : ""}`);
  } catch (e) {
    failures++;
    const at = ONLY ? (String(e.stack || "").split("\n").find((l) => l.includes("/scripts/ui-test")) || "").trim() : "";
    console.error(`not ok - ${name}\n  ${e.message}${at ? "\n  " + at : ""}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

/** True when the run fell back to a preinstalled headless shell (launchInstalled): its layout measures differ from CI's browser. */
let installedShell = false;
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}).catch((e) => launchInstalled(e));

/**
 * CI installs the browser of the pinned Playwright. A machine that has
 * only an earlier Playwright's headless shell (a preinstalled image)
 * runs with that one instead, and says so; the visual baselines are of
 * that shell on such a machine, and within their limits of the pinned one
 * in CI. Anything but a missing browser is thrown on.
 */
async function launchInstalled(error) {
  const dir = process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (!/Executable doesn't exist/.test(error.message) || !dir || !fs.existsSync(dir)) throw error;
  const shells = fs.readdirSync(dir).filter((d) => /^chromium_headless_shell-\d+$/.test(d)).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
  const exe = shells.map((d) => path.join(dir, d, "chrome-headless-shell-linux64", "chrome-headless-shell")).find((f) => fs.existsSync(f));
  if (!exe) throw error;
  console.log(`# Playwright's own browser is not installed; using ${exe}`);
  installedShell = true;
  return chromium.launch({ executablePath: exe });
}

// Uses system fonts, which differ between machines. Visual baselines are
// taken with one pinned font (Inter, tests/fonts, never shipped) so they
// compare the layout rather than the font installed on the runner.
const PINNED_FONT = fs.readFileSync(path.join(root, "tests/fonts/inter-latin-wght-normal.woff2")).toString("base64");
const PIN_CSS = `@font-face{font-family:"Pinned";font-weight:100 900;src:url(data:font/woff2;base64,${PINNED_FONT}) format("woff2")}:root,:root:lang(zh),:root:lang(ja),:root:lang(ko){--font:"Pinned",sans-serif !important}`;

async function fresh(locale = "en-US", viewport = { width: 1200, height: 860 }, { pinFont = false } = {}) {
  const ctx = await browser.newContext({ viewport, locale, reducedMotion: "reduce", deviceScaleFactor: 1, bypassCSP: pinFont });
  if (pinFont) {
    await ctx.addInitScript((css) => {
      const add = () => {
        const st = document.createElement("style");
        st.textContent = css;
        document.head.appendChild(st);
      };
      if (document.head) add();
      else document.addEventListener("DOMContentLoaded", add);
    }, PIN_CSS);
  }
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.errors = errors;
  return page;
}

/** Board point → page coordinates, from the BoardView geometry the page exposes. */
async function pointOf(page, x, y) {
  return page.evaluate(
    ([x, y]) => {
      const c = document.querySelector("canvas.board");
      const r = c.getBoundingClientRect();
      const g = window.__board?.geom;
      if (!g) return null;
      return { x: r.left + g.ox + x * g.cell, y: r.top + g.oy + y * (g.cellY ?? g.cell) };
    },
    [x, y],
  );
}
async function clickPoint(page, x, y) {
  // The board on screen must be the one the page registered (a new view
  // registers after its first paint), its geometry must be of the canvas
  // as laid out now (the ResizeObserver reports a new size only at the
  // next frame), and the layout must have settled: the same place, size
  // and geometry over two frames, so the point read is where the click lands.
  await page.evaluate(() => (window.__clickLayout = null));
  await page.waitForFunction(() => {
    const c = document.querySelector("canvas.board");
    const b = window.__board;
    if (!(c && b && b.canvas === c && b.geom)) return false;
    const r = c.getBoundingClientRect();
    if (Math.round(r.width) !== b.cssW || Math.round(r.height) !== b.cssH) return false;
    const key = [r.left, r.top, r.width, r.height, b.geom.ox, b.geom.oy, b.geom.cell, b.model.size].join();
    const settled = window.__clickLayout === key;
    window.__clickLayout = key;
    return settled;
  });
  const p = await pointOf(page, x, y);
  assert(p, "board geometry not exposed");
  // The point the board itself reads from the click, as it reads it (board.js eventPoint).
  await page.evaluate(() => {
    const b = window.__board;
    window.__clicked = null;
    b.canvas.addEventListener("pointerdown", (e) => (window.__clicked = b.pointToVertex(...Object.values(b.eventPoint(e))) || "none"), { capture: true, once: true });
  });
  await page.mouse.click(p.x, p.y);
  // A click the board read as another point (or none) fails here, saying so, not later as a wait that times out.
  const got = await page.evaluate(() => window.__clicked);
  assert(got && got.x === x && got.y === y, `the click for ${x},${y} reached the board as ${JSON.stringify(got)}`);
}

/**
 * Go through onboarding and start what the answer asked for: lesson one
 * (choice 0), the gentle 9×9 game (1) or the 19×19 game (2). Every new
 * player lands on Today first (`firstLanding` checks that screen itself);
 * its hero's primary starts the lesson or the game in one click, which is
 * where the checks that call this begin.
 */
async function onboard(page, choice = 1, { placement = false } = {}) {
  await page.goto(origin + "/");
  await page.waitForSelector(".ob-card");
  await page.click(`.choice >> nth=${choice}`);
  await firstLanding(page);
  await page.click(".today .hero .btn.primary");
  await page.waitForFunction(() => window.__state.space !== "today");
  await page.waitForSelector("canvas.board, .page");
  // Someone who knows the rules is offered the placement quiz on Practice's
  // home; checks that are not about it answer "Not now" first, then come back.
  if (choice >= 1 && !placement) {
    const space = await page.evaluate(() => window.__state.space);
    await page.keyboard.press("Control+3");
    await page.click(".placement-offer .btn:not(.primary)");
    await page.waitForSelector(".practice-path .path-row");
    await page.waitForFunction(() => !!window.zero || JSON.parse(localStorage.getItem("goban9:profile.json") || "{}").placement?.skipped === true, null, { timeout: 3000 });
    await page.keyboard.press(space === "play" ? "Control+2" : space === "practice" ? "Control+3" : space === "library" ? "Control+4" : "Control+1");
    await page.waitForFunction((sp) => window.__state.space === sp, space);
  }
  // The store writes a moment later (data/store.js): onboarding is on disk before a test reloads.
  // (With a fake native host the files go to the host instead.)
  await page.waitForFunction(() => !!window.zero || JSON.parse(localStorage.getItem("goban9:settings.json") || "{}").onboarded === true, null, { timeout: 3000 });
}

/** After a beginner's onboarding answer: Today, with the hero for that answer and nothing started. */
async function firstLanding(page) {
  // (Someone who plays is asked for a level, whose button starts their game: no landing on Today.)
  await page.waitForSelector(".page.today .hero .btn.primary");
  await page.waitForSelector(".ob-card", { state: "detached" });
}

async function snap(page, name, mask = []) {
  // Canvases (thumbnails, the board) draw in an effect after the render, and
  // content parts may still be arriving: let both settle before the picture.
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const buf = await page.screenshot({ mask: mask.map((s) => page.locator(s)), animations: "disabled" });
  const file = path.join(baseDir, name + ".png");
  // In CI a missing baseline is a failure: writing one there would pass the
  // check against itself, and the picture would be lost with the runner.
  if (!UPDATE && !fs.existsSync(file) && CI) {
    throw new Error(`${name}: no baseline tests/visual/${name}.png (run \`npm run ui-update\` locally, look at it, and commit it)`);
  }
  if (UPDATE || !fs.existsSync(file)) {
    fs.mkdirSync(baseDir, { recursive: true });
    fs.writeFileSync(file, buf);
    return UPDATE ? "updated" : "baseline written";
  }
  const a = PNG.sync.read(fs.readFileSync(file));
  const b = PNG.sync.read(buf);
  assert(a.width === b.width && a.height === b.height, `${name}: size ${b.width}×${b.height} vs baseline ${a.width}×${a.height}`);
  const diff = new PNG({ width: a.width, height: a.height });
  // pixelmatch's OKLab metric at 0.2 counts within 0.02 points of the old YIQ one on these
  // screens (a 1 px shift, a moved block); CI's browser measures at most 0.81% against them.
  const n = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: 0.2 });
  // A surface that changed its colour a little everywhere passes pixel by pixel: the pictures' mean colours are compared too (0–255).
  const shift = [0, 1, 2].map((c) => {
    let sum = 0;
    for (let i = c; i < a.data.length; i += 4) sum += a.data[i] - b.data[i];
    return Math.abs(sum) / (a.width * a.height);
  });
  if (Math.max(...shift) > 1.5) throw new Error(`${name}: the picture's mean colour moved by ${shift.map((v) => v.toFixed(1)).join(", ")} (run \`npm run ui-update\`, look at it, and commit it)`);
  const ratio = n / (a.width * a.height);
  if (ratio > 0.012) {
    fs.mkdirSync(diffDir, { recursive: true });
    fs.writeFileSync(path.join(diffDir, name + ".png"), PNG.sync.write(diff));
    fs.writeFileSync(path.join(diffDir, name + ".actual.png"), buf);
    throw new Error(`${name}: ${(ratio * 100).toFixed(2)}% of pixels differ (limit 1.2%)`);
  }
  return `${(ratio * 100).toFixed(2)}% diff`;
}

/* ------------------------------------------------------------- flows */

await check("first run → Today, then lesson one in one click for a new player, no errors", async () => {
  // Each run is a new browser context (cold cache); the last page goes on.
  let page;
  const timing = await withinBudget("firstRender", "first render", async () => {
    if (page) await page.close();
    page = await fresh();
    const t0 = Date.now();
    await page.goto(origin + "/");
    await page.waitForSelector(".ob-card");
    return Date.now() - t0;
  });
  await page.click(".choice >> nth=0");
  // Nobody is dropped into a lesson: the app's home first, its hero offering lesson one.
  await page.waitForSelector('.page.today [data-hero="first-lesson"]');
  assert((await page.locator(".steps, .workspace").count()) === 0, "a lesson or a game opened by itself");
  await page.click(".today .hero .btn.primary");
  await page.waitForSelector(".steps");
  assert((await page.textContent(".panel")).includes("Step 1"), "lesson one did not open");
  assert(page.errors.length === 0, page.errors.join("; "));
  await page.close();
  return timing;
});

await check("two-player 9×9 game to the count, with the board played by keyboard", async () => {
  const page = await fresh();
  await onboard(page, 1);
  await page.keyboard.press("Control+n");
  await page.click(".preset >> nth=2");
  await page.click(".sheet .segmented button >> nth=1");
  await page.click(".sheet-foot .btn.primary");
  // Type once the new 9×9 board is on screen, as a person would.
  await page.waitForFunction(() => window.__board?.model.size === 9);
  await page.focus("canvas.board");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  const moves = await page.evaluate(() => window.__state.game.game.moveNumber);
  if (moves !== 2) {
    const why = await page.evaluate(() => ({
      size: window.__board.model.size,
      cursor: window.__board.model.cursor,
      interactive: window.__board.model.interactive,
      focus: document.activeElement?.tagName + "." + document.activeElement?.className,
      toasts: window.__state.toasts.map((x) => x.message),
      moves: window.__state.game.game.mainLine().slice(1).map((n) => n.move && [n.move.x, n.move.y]),
    }));
    throw new Error(`expected 2 moves, got ${moves}: ${JSON.stringify(why)}`);
  }
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press("Control+Shift+P");
    await page.click(".pass-ask .btn.primary");
  }
  await page.waitForSelector(".score-card");
  await page.click(".score-card .btn.primary");
  // The finished game turns into its review on the same board.
  await page.waitForSelector(".review-layer .review-result");
  assert(page.errors.length === 0, page.errors.join("; "));
  await page.close();
});

await check("a board click paints within budget", async () => {
  // Each run starts from a new profile and its first game, so every click
  // lands on an empty board with nothing to replace.
  const timing = await withinBudget("boardInput", "input→paint", async () => {
    const page = await fresh();
    await onboard(page, 1);
    await page.keyboard.press("Control+n");
    await page.click(".preset >> nth=0");
    await page.click(".sheet .segmented button >> nth=1");
    await page.click(".sheet-foot .btn.primary");
    const p = await pointOf(page, 3, 3);
    const ms = await page.evaluate(
      ([x, y]) =>
        new Promise((resolve) => {
          const c = document.querySelector("canvas.board");
          const t0 = performance.now();
          c.dispatchEvent(new PointerEvent("pointerdown", { clientX: x, clientY: y, button: 0, bubbles: true }));
          requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now() - t0)));
        }),
      [p.x, p.y],
    );
    const placed = await page.evaluate(() => window.__state.game.game.moveNumber);
    assert(placed === 1, "the stone was not placed");
    await page.close();
    return ms;
  });
  return timing;
});

await check("review: a line tried and kept, back to the game, Esc closes the layer", async () => {
  const page = await fresh();
  await onboard(page, 1);
  await page.keyboard.press("Control+n");
  await page.click(".preset >> nth=2");
  await page.click(".sheet .segmented button >> nth=1");
  await page.click(".sheet-foot .btn.primary");
  await clickPoint(page, 4, 4);
  await clickPoint(page, 2, 2);
  await page.keyboard.press("Control+Shift+R");
  await page.waitForSelector(".review-layer");
  await page.keyboard.press("ArrowLeft");
  await clickPoint(page, 6, 6);
  // The stone starts a line being tried; Keep makes it a variation of the record.
  await page.waitForSelector(".draft-bar");
  await page.click(".draft-bar .link >> nth=0");
  await page.waitForSelector(".var-bar:not(.draft-bar)");
  await page.click(".var-bar .link >> nth=0");
  await page.keyboard.press("Escape");
  await page.waitForSelector(".review-layer", { state: "detached" });
  assert(page.errors.length === 0, page.errors.join("; "));
  await page.close();
});

await check("a classic opens in review within budget", async () => {
  return withinBudget("reviewOpen", "review open", async () => {
    const page = await fresh();
    await onboard(page, 1);
    // Play again: its home, with the history and the classics.
    await page.keyboard.press("Control+4");
    const t0 = Date.now();
    await page.click("[data-tab=classics]");
    await page.click(".home-classics .collection-row >> nth=0");
    await page.waitForSelector(".review-layer .classic-moments");
    const ms = Date.now() - t0;
    await page.click(".review-tabs button >> nth=1");
    await page.waitForSelector(".review-layer .chart");
    // The curve is KataGo's own, there at once and complete, in points: no offline estimate over it.
    const shown = await page.evaluate(() => ({ leads: window.__state.review.leads?.length, moves: window.__state.review.game.mainLine().length, pass: window.__state.review.analyzing, mode: document.querySelector(".chart figcaption").innerText, status: document.querySelector(".review-panel").innerText.replace(/The position after|Estimate/g, ""), bar: document.querySelector(".eval-bar").innerText }));
    assert(shown.leads === shown.moves && !shown.pass && /Score/.test(shown.mode) && !/stimate/.test(shown.status) && /Black ahead by about 1/.test(shown.bar), `a classic's own curve: ${JSON.stringify(shown)}`);
    await page.close();
    return ms;
  });
});

await check("a wrong answer shows the refutation, then resets for another try", async () => {
  const page = await fresh();
  await onboard(page, 1);
  await page.keyboard.press("Control+3");
  await page.click(".catalog-tabs button >> nth=1");
  await page.click(".topic-row >> nth=0");
  await page.click(".problem-card >> nth=0");
  const wrong = await page.evaluate(() => {
    const P = window.__state.practice.problem;
    const S = window.__solver;
    const correct = S.solveFirstMoves(P.pz).correct.map((m) => m.x + "," + m.y);
    const st = P.st;
    for (let y = 0; y < P.pz.size; y++)
      for (let x = 0; x < P.pz.size; x++) {
        if (st.board[y * P.pz.size + x] !== 0 || correct.includes(x + "," + y)) continue;
        const v = P.pz.view;
        if (v && (x < v.x0 || x > v.x1 || y < v.y0 || y > v.y1)) continue;
        if (S.play(P.pz, st, y * P.pz.size + x)) return { x, y };
      }
    return null;
  });
  assert(wrong, "no wrong move found");
  await clickPoint(page, wrong.x, wrong.y);
  await page.waitForSelector(".feedback.bad");
  await page.waitForFunction(() => window.__state.practice.problem.feedback === "retry", null, { timeout: 4000 });
  await page.close();
});

await check("history: back and forward across the spaces", async () => {
  const page = await fresh();
  await onboard(page, 1);
  // Back and forward are checked every run; the timing is of Back.
  const timing = await withinBudget("placeSwitch", "place switch", async () => {
    await page.keyboard.press("Control+3");
    await page.keyboard.press("Control+2");
    await page.waitForFunction(() => window.__state.space === "play");
    const t0 = Date.now();
    await page.keyboard.press("Control+[");
    await page.waitForFunction(() => window.__state.space === "practice");
    const ms = Date.now() - t0;
    await page.keyboard.press("Control+]");
    await page.waitForFunction(() => window.__state.space === "play" && window.__state.play.view === "game");
    return ms;
  });
  await page.close();
  return timing;
});

await check("history: Back from a shape problem returns to its collection", async () => {
  const page = await fresh();
  await onboard(page, 1);
  await page.keyboard.press("Control+3");
  await page.click(".catalog-tabs button >> nth=1");
  await page.click(".shape-chips .chip >> nth=0");
  await page.waitForSelector(".problem-card");
  const before = await page.locator(".problem-card").count();
  await page.click(".problem-card >> nth=0");
  await page.waitForFunction(() => window.__state.practice.view === "problem");
  await page.keyboard.press("Control+[");
  await page.waitForFunction(() => window.__state.practice.view === "topic");
  const after = await page.locator(".problem-card").count();
  const shape = await page.evaluate(() => window.__state.practice.shape);
  assert(shape && after === before && after > 0, `collection lost on Back: shape=${shape}, ${after} of ${before} problems`);
  await page.close();
});

await check("all four languages render every place without overflow or missing strings", async () => {
  for (const locale of ["zh-CN", "en-US", "ko-KR", "ja-JP"]) {
    const page = await fresh(locale);
    await onboard(page, 1);
    // The board (onboarding opened it), then the four spaces.
    for (const k of ["", "1", "2", "3", "4"]) {
      if (k) await page.keyboard.press("Control+" + k);
      await page.waitForTimeout(50);
      const bad = await page.evaluate(() => {
        const text = document.body.innerText;
        const raw = text.match(/\b[a-z]+\.[a-zA-Z]+(\.[a-zA-Z]+)?\b/g)?.filter((s) => /^(nav|play|review|practice|library|settings|teach|summary|common|score|error|goal|grade|topic|mistakes|explain|time|newGame|menu|store)\./.test(s));
        const over = [...document.querySelectorAll(".btn, .nav-item, .chip, .segmented button")].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent.trim());
        // docs/design.md §1: one primary action per screen.
        const visible = (el) => el.offsetParent !== null && el.getBoundingClientRect().width > 0;
        const primaries = [...document.querySelectorAll(".btn.primary")].filter(visible).length;
        return { raw: raw || [], over, primaries };
      });
      assert(bad.primaries <= 1, `${locale} place ${k || "board"}: ${bad.primaries} primary buttons`);
      assert(!bad.raw.length, `${locale}: raw keys ${bad.raw.join(", ")}`);
      assert(!bad.over.length, `${locale}: clipped ${bad.over.join(", ")}`);
    }
    assert(page.errors.length === 0, `${locale}: ${page.errors.join("; ")}`);
    await page.close();
  }
});

await check("explorer: opens from the Library, a book move shows candidates, out of the book is said", async () => {
  const page = await fresh();
  await onboard(page, 1);
  await page.keyboard.press("Control+4");
  await page.click("[data-tab=openings]");
  await page.click('.collection-row[data-explorer="whole"]');
  await page.waitForSelector(".explorer-panel");
  // Onboarding plays on 9×9 now; wait for the explorer's own 19×19 board.
  await page.waitForFunction(() => window.__board?.model.size === 19 && window.__board.geom?.cell > 0);
  const start = await page.locator(".explorer-row").count();
  assert(start > 0, "no candidates on the empty board");
  // The star point (Q16) is a book move: its continuations are listed and
  // marked on the board in the accent.
  await clickPoint(page, 15, 3);
  await page.waitForFunction(() => window.__state.explorer?.game.moveNumber === 1);
  const after = await page.evaluate(() => ({
    rows: document.querySelectorAll(".explorer-row").length,
    inBook: document.querySelectorAll('.explorer-row[data-in-book="1"]').length,
    marks: window.__board.model.marks.filter((m) => m.type === "book").length,
    text: document.querySelector(".explorer-panel").innerText,
  }));
  assert(after.rows > 0 && after.inBook > 0, `no book continuations after Q16: ${JSON.stringify(after)}`);
  assert(after.marks > 0, "no candidate marks on the board");
  assert(after.text.includes("In the book"), "the panel does not say the position is in the book");
  // A first-line move is out of the book; the preview has no KataGo.
  await clickPoint(page, 0, 0);
  await page.waitForFunction(() => document.querySelector(".explorer-panel").innerText.includes("Out of the book"));
  assert((await page.textContent(".explorer-panel")).includes("desktop app"), "the preview does not explain the missing analysis");
  // Back through the line, then the corner tree.
  await page.click(".explorer-layer .review-nav .icon-btn >> nth=1");
  await page.waitForFunction(() => window.__state.explorer?.game.moveNumber === 1);
  await page.click(".explorer-panel .segmented button >> nth=1");
  await page.waitForFunction(() => window.__state.explorer?.mode === "corner");
  await clickPoint(page, 15, 3);
  await page.waitForFunction(() => document.querySelectorAll('.explorer-row[data-in-book="1"]').length > 0);
  const primaries = await page.evaluate(() => [...document.querySelectorAll(".btn.primary")].filter((el) => el.offsetParent !== null).length);
  assert(primaries === 1, `${primaries} primary buttons`);
  await page.keyboard.press("Escape");
  await page.waitForSelector(".explorer-panel", { state: "detached" });
  assert(page.errors.length === 0, page.errors.join("; "));
  await page.close();
});

/* --------------------------------------------------------- A11y */

// The in-page audit (scripts/a11y-audit.js): names, ids, references,
// pointer-only controls, unnamed images, landmarks, contrast.
const AUDIT = fs.readFileSync(path.join(root, "scripts/a11y-audit.js"), "utf8");
async function audit(page, where) {
  // Colours are measured on the settled page: a place, a sheet or the theme
  // can still be fading in (CSS animations and transitions), and a colour
  // read halfway says nothing about what a reader sees.
  await page
    .waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || (a.effect?.getTiming?.().iterations ?? 1) === Infinity), null, { timeout: 2000, polling: 50 })
    .catch(() => {});
  const found = await page.evaluate(`(${AUDIT})()`);
  assert(!found.length, `${where}: ${found.map((f) => `${f.kind} ${f.el}`).join("; ")}`);
}
/** Keep every announcement the app's live region makes (window.__heard). */
async function listen(page) {
  await page.evaluate(() => {
    window.__heard = [];
    const el = document.querySelector(".app > [aria-live]:not(.toasts)");
    new MutationObserver(() => el.textContent && window.__heard.push(el.textContent)).observe(el, { childList: true, characterData: true, subtree: true });
  });
}
/** What the app's live region and the board's own live region say. */
async function spoken(page) {
  await page.waitForTimeout(50);
  return page.evaluate(() => ({
    app: document.querySelector(".app > [aria-live]:not(.toasts)")?.textContent || "",
    board: (document.querySelector(".board-frame [aria-live]")?.textContent || "").replace(/\u200b/g, ""),
  }));
}
/** Wait (up to 2 s) until a live region says what `ok` wants; fail with what it said. */
async function hear(page, region, ok, what) {
  let last = "";
  for (let i = 0; i < 40; i++) {
    last = (await spoken(page))[region];
    if (typeof ok === "string" ? last === ok : ok(last)) return last;
  }
  throw new Error(`${what}: heard "${last}"`);
}
/** Focus the board on screen once the page has registered it (a new view registers after its first paint). */
async function focusBoard(page) {
  await page.waitForFunction(() => {
    const c = document.querySelector("canvas.board");
    return !!(c && window.__board && window.__board.canvas === c && window.__board.geom);
  });
  await page.focus("canvas.board");
}
async function newTwoPlayer9(page) {
  await page.keyboard.press("Control+n");
  await page.click(".preset >> nth=2");
  await page.click(".sheet .segmented button >> nth=1");
  await page.click(".sheet-foot .btn.primary");
  await page.waitForFunction(() => window.__board?.model.size === 9);
}

for (const [locale, scheme] of [["en-US", "light"], ["ja-JP", "dark"]]) {
  await check(`a11y: every place passes the audit (${locale}, ${scheme})`, async () => {
    const page = await fresh(locale);
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(origin + "/");
    await page.waitForSelector(".ob-card");
    await audit(page, "onboarding");
    await page.click(".choice >> nth=1");
    await firstLanding(page);
    await audit(page, "Today on the first run");
    await page.click(".today .hero .btn.primary");
    await page.waitForSelector("canvas.board");
    await audit(page, "the board");
    for (const [k, name] of [["1", "Today"], ["2", "Play"], ["3", "Practice"], ["4", "Library"]]) {
      await page.keyboard.press("Control+" + k);
      await page.waitForTimeout(60);
      await audit(page, name);
    }
    for (const [keys, what] of [["Control+n", "new game"], ["Control+,", "settings"], ["Control+/", "shortcuts"]]) {
      await page.keyboard.press(keys);
      await page.waitForSelector(".sheet");
      await audit(page, what);
      await page.keyboard.press("Escape");
      await page.waitForSelector(".sheet", { state: "detached" });
    }
    // A saved game in the history, with its row menu open.
    await newTwoPlayer9(page);
    for (const [x, y] of [[2, 2], [6, 6]]) await clickPoint(page, x, y);
    await page.keyboard.press("Control+s");
    await page.keyboard.press("Control+4");
    await page.waitForSelector(".game-row");
    await audit(page, "the Library with a game in the history");
    await page.click(".game-item .icon-btn");
    await audit(page, "history row menu");
    await page.keyboard.press("Escape");
    await page.click("[data-tab=classics]");
    await page.click(".home-classics .collection-row >> nth=0");
    await page.waitForSelector(".review-layer .classic-moments");
    await audit(page, "review");
    await page.click(".review-tabs button >> nth=1");
    await page.waitForSelector(".review-layer .chart");
    await audit(page, "review, the whole game");
    await page.keyboard.press("Control+3");
    await page.click(".lesson-row >> nth=0");
    await page.waitForSelector(".steps");
    await audit(page, "lesson");
    await page.keyboard.press("Control+3");
    await page.click(".catalog-tabs button >> nth=1");
    await page.click(".topic-row >> nth=0");
    await audit(page, "topic");
    await page.click(".problem-card >> nth=0");
    await audit(page, "problem");
    assert(page.errors.length === 0, page.errors.join("; "));
    await page.close();
  });
}

await check("a11y: every Tab stop shows a focus ring (§10)", async () => {
  const page = await fresh();
  await onboard(page, 1);
  const missing = [];
  const stops = async (where) => {
    await page.evaluate(() => document.querySelector(".nav-item")?.focus());
    const seen = new Set();
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press("Tab");
      const r = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const cs = getComputedStyle(el);
        const ring = (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== "none";
        return { id: `${el.tagName}.${el.className} ${el.getAttribute("aria-label") || el.textContent.trim().slice(0, 24)}`, ring };
      });
      if (!r || seen.has(r.id)) break;
      seen.add(r.id);
      if (!r.ring) missing.push(`${where}: ${r.id}`);
    }
    return seen.size;
  };
  let total = await stops("the board");
  for (const k of ["1", "2", "3", "4"]) {
    await page.keyboard.press("Control+" + k);
    await page.waitForTimeout(60);
    total += await stops("space " + k);
  }
  await page.keyboard.press("Control+4");
  await page.click("[data-tab=classics]");
  await page.click(".home-classics .collection-row >> nth=0");
  await page.waitForSelector(".review-layer .classic-moments");
  total += await stops("review");
  assert(!missing.length, missing.join("; "));
  await page.close();
  return `${total} stops`;
});

for (const locale of ["en-US", "zh-CN"]) {
  await check(`a11y: the board speaks — moves, points, last move, turn, rows (${locale})`, async () => {
    const page = await fresh(locale);
    await onboard(page, 1);
    const L = await page.evaluate(() => window.__state.settings.lang);
    const want = {
      en: { b: "Black E6", w: "White D6", point: "E6, black, 3 liberties", last: "Last move: White D6", turn: "Black to play", row: "Row 6: black E; white D", undo: "Move taken back" },
      zh: { b: "黑 E6", w: "白 D6", point: "E6，黑子，3 口气", last: "最后一手：白 D6", turn: "轮到黑下", row: "第 6 行：黑子 E；白子 D", undo: "已悔棋" },
    }[L];
    await newTwoPlayer9(page);
    await focusBoard(page);
    await page.keyboard.press("ArrowUp");
    await hear(page, "board", (s) => s.startsWith("E6"), "the cursor point");
    await page.keyboard.press("Enter");
    await hear(page, "app", want.b, "placed stone");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Enter");
    await hear(page, "app", want.w, "second stone");
    const keys = [["ArrowRight", null], ["i", want.point], ["m", want.last], ["t", want.turn], ["r", want.row]];
    for (const [key, text] of keys) {
      await page.keyboard.press(key);
      if (text) await hear(page, "board", text, `key ${key}`);
    }
    await page.keyboard.press("b");
    await hear(page, "board", (s) => s.includes(want.row), "the board summary");
    await page.keyboard.press("Control+z");
    await hear(page, "app", (s) => s.startsWith(want.undo), "undo");
    // Review: stepping through the moves speaks each one.
    await page.keyboard.press("Enter"); // White D6 again (M left the cursor there)
    await hear(page, "app", want.w, "replayed stone");
    await page.keyboard.press("Control+Shift+R");
    await page.waitForSelector(".review-layer");
    await focusBoard(page);
    await page.keyboard.press(",");
    await hear(page, "app", (s) => s.includes(want.b), "review: back a move");
    await page.keyboard.press(".");
    await hear(page, "app", (s) => s.includes(want.w), "review: forward a move");
    assert(page.errors.length === 0, page.errors.join("; "));
    await page.close();
  });
}

await check("a11y: problems say the goal, the reply and the verdict; lessons read their step", async () => {
  const page = await fresh();
  await onboard(page, 1);
  await page.keyboard.press("Control+3");
  await page.click(".catalog-tabs button >> nth=1");
  await page.click(".topic-row >> nth=0");
  await page.click(".problem-card >> nth=0");
  const goal = await page.evaluate(() => document.querySelector(".goal").textContent.trim());
  await hear(page, "app", (s) => s.includes(goal), "the problem's goal");
  await focusBoard(page);
  await page.keyboard.press("t");
  await hear(page, "board", goal, "T");
  const right = await page.evaluate(() => {
    const P = window.__state.practice.problem;
    return { ...window.__solver.solveFirstMoves(P.pz).correct[0], color: P.pz.userColor === 1 ? "Black" : "White" };
  });
  await listen(page);
  await clickPoint(page, right.x, right.y);
  await page.waitForFunction(() => window.__state.practice.problem.status !== "open" || window.__state.practice.problem.feedback === "keep", null, { timeout: 4000 });
  await page.waitForTimeout(150);
  const heard = await page.evaluate(() => window.__heard);
  const verdict = await page.evaluate(() => document.querySelector(".feedback")?.textContent.trim());
  // The player's colour: a problem is first shown Black or White to play (practice/transform.js).
  assert(new RegExp(`^${right.color} [A-T]\\d+`).test(heard[0] || ""), `the move was not spoken as ${right.color}'s: ${heard.join(" | ")}`);
  assert(heard.some((h) => h.includes(verdict)), `the verdict "${verdict}" was not spoken: ${heard.join(" | ")}`);
  await page.keyboard.press("Control+3");
  await page.click(".catalog-tabs button >> nth=0");
  await page.click(".lesson-row >> nth=0");
  await page.waitForSelector(".steps");
  await hear(page, "app", (s) => s.includes("Step 1 of"), "the lesson step");
  await page.close();
});

await check("a11y: radio groups take arrow keys, menus give focus back on Esc", async () => {
  const page = await fresh();
  await onboard(page, 1);
  // A segmented control (New game: the opponent).
  await page.keyboard.press("Control+n");
  await page.waitForSelector(".sheet .segmented");
  // The sheet gives itself its first focus after it mounts; let that happen first.
  await page.waitForFunction(() => document.querySelector(".sheet")?.contains(document.activeElement), null, { timeout: 2000 });
  await page.waitForTimeout(100);
  const checked = () => page.evaluate(() => [...document.querySelectorAll(".sheet .segmented")[0].querySelectorAll("[role=radio]")].findIndex((b) => b.getAttribute("aria-checked") === "true"));
  const was = await checked();
  await page.focus(".sheet .segmented button[aria-checked=true]");
  await page.keyboard.press("ArrowRight");
  // The choice re-renders on the next frame; wait for it rather than read it at once.
  await page
    .waitForFunction((was) => [...document.querySelectorAll(".sheet .segmented")[0].querySelectorAll("[role=radio]")].findIndex((b) => b.getAttribute("aria-checked") === "true") !== was, was, { timeout: 2000 })
    .catch(() => {});
  assert((await checked()) !== was, "→ did not choose the next segment");
  await page.waitForFunction(() => document.activeElement?.getAttribute("aria-checked") === "true", null, { timeout: 2000 }).catch(() => {});
  assert(await page.evaluate(() => document.activeElement.getAttribute("aria-checked") === "true"), "focus did not follow the choice");
  // Back to the board.
  await page.keyboard.press("Escape");
  await page.waitForSelector(".sheet", { state: "detached" });
  await page.waitForFunction(() => window.__state.play.view === "game");
  await page.focus(".panel .menu-wrap > button");
  await page.keyboard.press("Enter");
  await page.waitForSelector(".menu [role=menuitem]");
  await page.waitForFunction(() => document.activeElement?.getAttribute("role") === "menuitem", null, { timeout: 2000 }); // the menu takes focus
  await page.keyboard.press("Escape");
  await page.waitForSelector(".menu", { state: "detached" });
  await page.waitForFunction(() => document.activeElement?.matches(".panel .menu-wrap > button"), null, { timeout: 2000 }); // Esc gives it back to the button
  // Larger text: one step up the type scale, and back.
  const body = (px) => page.waitForFunction((px) => getComputedStyle(document.body).fontSize === px, px, { timeout: 2000 });
  await body("15px");
  await page.keyboard.press("Control+Equal");
  await body("17px");
  await page.keyboard.press("Control+Minus");
  await body("15px");
  await page.close();
});

/* ---------------------------------------------------------- area checks */
// Each area keeps its browser checks in scripts/ui-tests/*.mjs (by area: shell-*, play-*, practice-*).
for (const f of fs.readdirSync(path.join(root, "scripts/ui-tests")).filter((n) => n.endsWith(".mjs")).sort()) {
  const mod = await import("./ui-tests/" + f);
  await mod.default({ check, assert, fresh, onboard, firstLanding, clickPoint, pointOf, origin, browser, installedShell, audit, medianOf });
}

/* ------------------------------------------------------------ visuals */

for (const vp of [
  { width: 1200, height: 860, tag: "1200" },
  { width: 1440, height: 900, tag: "1440" },
  { width: 1920, height: 1080, tag: "1920" },
  // The dark theme once, at the common size: the board stays light wood in a dark room.
  { width: 1440, height: 900, tag: "1440-dark", scheme: "dark" },
  // Windows high contrast (forced colours): every place still readable, the board plain.
  { width: 1440, height: 900, tag: "1440-forced", forced: true },
]) {
  await check(`visual: places at ${vp.tag}`, async () => {
    const page = await fresh("en-US", { width: vp.width, height: vp.height }, { pinFont: true });
    if (vp.scheme) await page.emulateMedia({ colorScheme: vp.scheme });
    if (vp.forced) await page.emulateMedia({ forcedColors: "active" });
    // One fixed day: Practice's path is drawn from the date, and its rows
    // (masked below, but not their height) would move the course under them.
    // Only the date is fixed; timers run as usual.
    await page.clock.setFixedTime(new Date("2026-11-11T12:00:00"));
    await page.evaluate(() => document.fonts.ready);
    await onboard(page, 1);
    // A fixed two-player position so the board is deterministic.
    await page.keyboard.press("Control+n");
    await page.click(".preset >> nth=2");
    await page.click(".sheet .segmented button >> nth=1");
    await page.click(".sheet-foot .btn.primary");
    // The canvas is reused across games: wait until it shows the new 9×9
    // board, or the clicks are placed with the previous board's geometry.
    await page.waitForFunction(() => window.__board?.model.size === 9 && window.__board.geom?.cell > 40);
    const pts = [[2, 2], [6, 6], [6, 2], [2, 6], [4, 4]];
    for (let i = 0; i < pts.length; i++) {
      await clickPoint(page, ...pts[i]);
      await page.waitForFunction((n) => window.__state.game?.game.moveNumber === n, i + 1, { timeout: 3000 });
    }
    const out = [];
    out.push(await snap(page, `play-${vp.tag}`));
    // Today: the game in progress, today's practice (the date changes with the day).
    await page.keyboard.press("Control+1");
    await page.waitForSelector(".today .hero");
    out.push(await snap(page, `today-${vp.tag}`, [".today .hero .eyebrow", ".today-row .gr-text span"]));
    // Practice: the path (its problems change with the day), then the course/problems switch.
    await page.keyboard.press("Control+3");
    await page.waitForSelector(".practice-home .catalog .catalog-tabs");
    out.push(await snap(page, `practice-${vp.tag}`, [".practice-next", ".practice-path .path-list", ".stage.still"]));
    // The Library: your games (empty: nothing saved), the classics, the explorer.
    await page.keyboard.press("Control+4");
    await page.waitForSelector(".library-home");
    out.push(await snap(page, `library-${vp.tag}`));
    await page.keyboard.press("Control+,");
    out.push(await snap(page, `settings-${vp.tag}`, [".about"]));
    // The post-game review: the same game counted, its board turned into its
    // review (the offline estimate here: turning points, no phase numbers).
    await page.keyboard.press("Escape");
    await page.waitForSelector(".sheet", { state: "detached" });
    await page.keyboard.press("Control+2");
    await page.waitForFunction(() => window.__state.play.view === "game" && window.__board?.model.size === 9);
    for (let i = 0; i < 2; i++) {
      await page.keyboard.press("Control+Shift+P");
      await page.click(".pass-ask .btn.primary");
    }
    await page.waitForSelector(".score-card .btn.primary:not([disabled])");
    await page.click(".score-card .btn.primary");
    await page.waitForSelector(".review-layer .review-result");
    await page.waitForFunction(() => !window.__state.review.analyzing && window.__state.toasts.length === 0, null, { timeout: 15000 });
    out.push(await snap(page, `review-${vp.tag}`));
    await page.close();
    return out.join(", ");
  });
}

await browser.close();
server.close();
if (failures) {
  console.error(`\n${count} passed; ${failures} failed.`);
  process.exit(1);
}
console.log(`\n${count} UI checks passed.`);
