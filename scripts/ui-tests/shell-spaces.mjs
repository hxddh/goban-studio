/**
 * Shell: the four spaces in the browser — Today, Play, Practice and
 * Library (and Settings); Today leads with one hero, Play is the board,
 * Practice has the path and the catalog, the Library the games;
 * everything survives a reload through the store, and a write that fails
 * is said once. Loaded by scripts/ui-test.mjs before the visual
 * baselines; receives its helpers (check, assert, fresh, onboard,
 * clickPoint, pointOf, origin, browser, audit).
 */
export default async function ({ check, assert, fresh, onboard, clickPoint, browser }) {
  await check("shell spaces: with motion on, places cross-fade and switching between them raises no error", async () => {
    // The other checks run with reduced motion (no transitions); this one does not.
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 860 }, locale: "en-US", reducedMotion: "no-preference" });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await onboard(page, 1);
    assert(await page.evaluate(() => document.documentElement.dataset.motion === "full"), "motion is on");
    for (const [key, space] of [["1", "today"], ["3", "practice"], ["4", "library"], ["2", "play"], ["1", "today"]]) {
      await page.keyboard.press("Control+" + key);
      await page.waitForFunction((sp) => window.__state.space === sp, space);
      await page.waitForTimeout(400);
    }
    // A transition whose update outlives the browser's limit is aborted with an error after 4 s.
    await page.waitForTimeout(4500);
    assert((await page.locator(".toast.error").count()) === 0, "no error toast");
    assert(errors.length === 0, errors.join("; "));
    await ctx.close();
  });

  await check("shell spaces: four spaces in the sidebar; Today leads with one hero, Play is the board, Practice has the path and the catalog, the Library the games", async () => {
    const page = await fresh();
    await onboard(page, 1);
    const items = await page.locator(".topnav .nav-list .nav-item").allInnerTexts();
    assert(JSON.stringify(items.map((s) => s.trim())) === JSON.stringify(["Today", "Play", "Practice", "Library"]), `sidebar: ${items.join(", ")}`);
    assert((await page.locator(".topnav .nav-foot > .nav-item:not(.status-chip)").innerText()).trim() === "Settings", "Settings below");
    // The first game ("I know the rules", started from Today's hero) is on the board; Play again stays on it.
    assert(await page.evaluate(() => window.__state.space === "play" && window.__state.play.view === "game"), "the first game is on the board");
    await page.click(".topnav .nav-item >> nth=1");
    assert(await page.evaluate(() => window.__state.space === "play" && window.__state.play.view === "game"), "Play again: the board");
    // Today: the suggested game before any move, one primary.
    await page.keyboard.press("Control+1");
    await page.waitForSelector(".today .hero");
    assert((await page.locator(".btn.primary:visible").count()) === 1, "one primary action on Today");
    assert((await page.locator(".today .hero[data-hero=suggested]").count()) === 1, "the suggested game before any move");
    // A move makes it a game in progress: Today offers to continue it.
    await page.keyboard.press("Control+2");
    await page.waitForFunction(() => window.__state.play.view === "game" && window.__board?.geom?.cell > 20);
    await clickPoint(page, 2, 2);
    await page.waitForFunction(() => window.__state.game.game.moveNumber >= 1);
    await page.keyboard.press("Control+1");
    await page.waitForSelector(".today .hero");
    assert(/^Move \d+\. (Your|Your opponent’s) turn\.$/.test((await page.innerText(".today .hero[data-hero=continue] h1")).trim()), "the game in progress leads Today");
    await page.click(".today .hero .btn.primary");
    await page.waitForFunction(() => window.__state.space === "play" && window.__state.play.view === "game");
    // Practice: the path, one primary (start it), then the course and the problems on the same page.
    await page.keyboard.press("Control+3");
    await page.waitForSelector(".practice-path .path-row");
    assert((await page.locator(".btn.primary:visible").count()) === 1, "one primary action on Practice");
    assert(await page.evaluate(() => document.querySelector(".practice-path").compareDocumentPosition(document.querySelector(".practice-home .catalog")) & Node.DOCUMENT_POSITION_FOLLOWING), "the path comes before the catalog");
    assert((await page.locator(".practice-home .units").count()) === 1, "the course is on the page");
    await page.click(".catalog-tabs button >> nth=1");
    assert((await page.locator(".practice-home .topic-row").count()) === 9, "the problem topics are on the Problems tab");
    // The Library: your games, the classics, the explorer, Import SGF.
    await page.keyboard.press("Control+4");
    await page.waitForSelector(".library-home");
    assert(JSON.stringify(await page.locator(".library-home .word-tabs button").allInnerTexts()) === JSON.stringify(["My games", "Classic games", "Openings and joseki"]), "three lists, by name");
    await page.click("[data-tab=classics]");
    assert((await page.locator(".library-home .home-classics .collection-row").count()) >= 20, "all the classics");
    assert(await page.evaluate(() => window.__board.model.board.flat().filter(Boolean).length > 10 && !!document.querySelector(".collection-row.shown")), "one of them is on the board");
    await page.click("[data-tab=openings]");
    assert((await page.locator(".library-home .home-explorer [data-explorer]").count()) === 2, "the explorer's rows: the whole board and the corner");
    assert((await page.locator(".btn.primary:visible").count()) === 0, "no primary in the Library");
    assert(page.errors.length === 0, page.errors.join("; "));
    await page.close();
  });

  await check("shell spaces: after a reload the game, the settings and a lesson's progress come back from the store", async () => {
    const page = await fresh();
    await onboard(page, 1);
    await clickPoint(page, 4, 4);
    await page.waitForFunction(() => window.__state.game.game.moveNumber >= 1);
    await page.keyboard.press("Control+3");
    await page.click(".practice-home .btn.primary");
    await page.waitForSelector(".steps");
    await page.waitForFunction(() => !!localStorage.getItem("goban9:current.json"), null, { timeout: 3000 });
    const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("goban9:")).sort());
    assert(keys.includes("goban9:settings.json") && keys.includes("goban9:current.json"), `stored: ${keys.join(", ")}`);
    assert(!(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("goban-studio.")))), "nothing under the old keys");
    await page.reload();
    // The app opens on Today, which offers the game in progress; Play is its board.
    await page.waitForSelector(".today .hero");
    const s = await page.evaluate(() => ({ space: window.__state.space, view: window.__state.play.view, moves: window.__state.game.game.moveNumber, sheet: window.__state.sheet, onboarded: window.__state.settings.onboarded }));
    assert(s.space === "today" && s.view === "game" && s.moves >= 1 && !s.sheet && s.onboarded, JSON.stringify(s));
    assert((await page.locator(".today .hero[data-hero=continue]").count()) === 1, "the game is offered again");
    await page.keyboard.press("Control+2");
    await page.waitForSelector("canvas.board");
    assert(page.errors.length === 0, page.errors.join("; "));
    await page.close();
  });

  await check("shell spaces: a write the store cannot make is one toast, however many files fail", async () => {
    const page = await fresh();
    await onboard(page, 1);
    // The preview's storage refuses everything from now on (a full disk).
    await page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new Error("QuotaExceededError");
      };
    });
    await page.keyboard.press("Control+,");
    await page.waitForSelector(".sheet");
    // Several files change at once: settings, the game on the board, the player model.
    await page.click(".settings-tab[data-pane=general]");
    await page.click(".lang-grid button[lang=ko]");
    await page.click(".lang-grid button[lang=en]");
    await page.keyboard.press("Escape");
    await clickPoint(page, 2, 2);
    await page.waitForFunction(() => window.__state.toasts.some((t) => t.key === "store"), null, { timeout: 3000 });
    await page.waitForTimeout(500);
    const toasts = await page.evaluate(() => window.__state.toasts.filter((t) => t.key === "store").length);
    assert(toasts === 1, `${toasts} toasts for the failed writes`);
    assert((await page.locator(".toast.error").count()) === 1, "one error toast on screen");
    assert((await page.textContent(".toast.error")).includes("Couldn't save your changes"), "it says what happened");
    await page.close();
  });

  await check("shell spaces: while a game waits for its count, Today says so and nobody's turn", async () => {
    const page = await fresh();
    await onboard(page, 1);
    await page.keyboard.press("Control+n");
    await page.click(".preset >> nth=2");
    await page.click(".sheet .segmented button >> nth=1");
    await page.click(".sheet-foot .btn.primary");
    await page.waitForFunction(() => window.__state.game?.opponent === "human" && window.__board?.geom?.cell > 20);
    await clickPoint(page, 2, 2);
    await page.waitForFunction(() => window.__state.game.game.moveNumber === 1);
    // The review is opened only where the game is: elsewhere ⌘⇧R leaves the game alone.
    await page.keyboard.press("Control+3");
    await page.waitForFunction(() => window.__state.space === "practice");
    await page.keyboard.press("Control+Shift+r");
    assert(await page.evaluate(() => window.__state.space === "practice" && !window.__state.review), "⌘⇧R in Practice opened the review");
    await page.keyboard.press("Control+2");
    await page.evaluate(() => {
      window.__state.game.game.pass();
      window.__state.game.game.pass();
    });
    await page.keyboard.press("Control+1");
    await page.waitForSelector(".today .hero h1");
    const phase = await page.evaluate(() => window.__state.game.game.phase);
    const said = await page.innerText(".today .hero h1");
    assert(phase === "scoring" && /Count the board/.test(said), `${phase}: ${said}`);
    assert(page.errors.length === 0, page.errors.join("; "));
    await page.close();
  });
}
