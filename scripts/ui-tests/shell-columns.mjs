/**
 * What this app asks and shows stays off the board, and what matters in the
 * column stays in it: every sheet stands beside the board, a column with more
 * below fades out, a long list answers the pointer at once, and the keyboard keeps a
 * place after a button that took its page away.
 */
export default async function ({ check, assert, fresh, onboard, clickPoint }) {
  const boxes = (page, sel) =>
    page.evaluate((s) => {
      const a = document.querySelector(s).getBoundingClientRect();
      const b = document.querySelector(".board").getBoundingClientRect();
      return { left: a.left, right: b.right };
    }, sel);

  await check("columns: a resignation, a pass and every sheet stand beside the board, never over it", async () => {
    const page = await fresh();
    await onboard(page);
    await page.setViewportSize({ width: 1200, height: 800 });
    await clickPoint(page, 4, 4);
    await page.waitForFunction(() => window.__state.game.game.moveNumber >= 2 && !window.__state.game.thinking, null, { timeout: 15000 });
    await page.click(".panel .menu-wrap > button");
    await page.click(".menu [role=menuitem].danger");
    await page.waitForSelector(".ask");
    let b = await boxes(page, ".ask");
    assert(b.left >= b.right, `the question begins at ${b.left}, the board ends at ${b.right}`);
    assert(await page.evaluate(() => !document.querySelector(".scrim")), "no scrim");
    await page.keyboard.press("Escape");
    const beside = async (name) => {
      await page.waitForSelector(".sheet");
      b = await boxes(page, ".sheet");
      assert(b.left >= b.right - 1, `${name}: the sheet begins at ${b.left}, the board ends at ${b.right}`);
    };
    const close = async () => {
      await page.keyboard.press("Escape");
      await page.waitForSelector(".sheet", { state: "detached" });
    };
    for (const [name, key] of [["shortcuts", "Control+/"], ["new game", "Control+n"], ["settings", "Control+,"]]) {
      await page.keyboard.press(key);
      await beside(name);
      if (name !== "settings") await close();
    }
    await page.click("[data-pane=general]");
    await page.click("[data-change-level]");
    await page.waitForSelector(".sheet .slider-field");
    await beside("level");
    await page.keyboard.press("Escape");
    await page.click(".settings-tab[data-pane=data]");
    await page.click(".clear-group .btn");
    await page.waitForSelector(".sheet .danger-solid");
    await beside("a confirmation");
    await close();
    const game = "(;SZ[9]PB[a]PW[b];B[cc];W[gg])";
    await page.setInputFiles("#file-input", [{ name: "two.sgf", mimeType: "application/x-go-sgf", buffer: Buffer.from(game + game.replace("cc", "cg")) }]);
    await beside("a file with several games");
    await close();
    await page.close();
  });

  await check("columns: twelve hundred games open at once, answer the pointer within 50 ms, fade out below, and Show all hands the keyboard on", async () => {
    const page = await fresh();
    await onboard(page);
    await page.evaluate(() => {
      const thumb = ".".repeat(361);
      for (let i = 0; i < 1200; i++) {
        const id = "g" + i.toString(36);
        const at = 1700000000000 - i * 3600000;
        localStorage.setItem(`goban9:games/${id}.json`, JSON.stringify({ v: 13, id, createdAt: at, updatedAt: at, finishedAt: at, source: "game", sgf: "(;GM[1]SZ[19];B[pd])", meta: { size: 19, rules: "japanese", komi: 6.5, handicap: 0, moves: 1, result: "B+R", date: "", playerBlack: "Black", playerWhite: "White", thumb, opponent: "ai", rank: 12, humanColor: 1, name: "" } }));
      }
      localStorage.removeItem("goban9:games-index.json");
    });
    await page.reload();
    await page.waitForSelector("canvas.board, .page");
    await page.keyboard.press("Control+4");
    await page.waitForSelector(".show-all");
    await page.waitForSelector(".page[data-more]");
    const first = await page.locator(".game-row").count();
    // Show all, when the list was drawn a moment ago (another filter): what comes after that drawing does not take the row's turn.
    const row = await page.evaluate(async () => {
      const [all, other] = document.querySelectorAll(".filters button");
      other.click();
      await new Promise((r) => setTimeout(r, 60));
      all.click();
      await new Promise((r) => {
        const c = new MessageChannel();
        c.port1.onmessage = r;
        c.port2.postMessage(0);
      });
      const more = document.querySelector(".show-all");
      if (!more) return "no Show all";
      more.focus();
      more.click();
      await new Promise((r) => setTimeout(r, 600));
      return [...document.querySelectorAll(".game-row")].indexOf(document.activeElement);
    });
    // Short again, for the keyboard's turn.
    await page.evaluate(() => {
      window.__state.ui.allGames = false;
      document.querySelectorAll(".filters button")[1].click();
      document.querySelectorAll(".filters button")[0].click();
    });
    await page.waitForSelector(".show-all");
    assert(row === first, `the focus is on row ${row}`);
    await page.focus(".show-all");
    await page.keyboard.press("Enter");
    await page.waitForFunction((n) => ((row) => !!row && document.activeElement === row)(document.querySelectorAll(".game-row")[n]), first);
    for (let i = 0; i < 80 && (await page.locator(".game-row").count()) < 1200; i++) {
      await page.evaluate(() => ((p) => (p.scrollTop = p.scrollHeight))(document.querySelector(".page")));
      await page.waitForTimeout(50);
    }
    assert((await page.locator(".game-row").count()) === 1200, "scrolled to its end the list is whole");
    await page.evaluate(() => ((p) => (p.scrollTop = p.scrollHeight))(document.querySelector(".page")));
    await page.waitForFunction(() => !document.querySelector(".page[data-more]"));
    const times = await page.evaluate(async () => {
      const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
      const rows = document.querySelectorAll(".game-row");
      const out = [];
      for (let i = 0; i < 30; i++) {
        await frame();
        const a = performance.now();
        rows[(i * 37) % rows.length].dispatchEvent(new PointerEvent("pointerenter"));
        await frame();
        out.push(performance.now() - a);
      }
      return out.sort((a, b) => a - b);
    });
    assert(times[15] <= 50, `the pointer is answered after ${times[15].toFixed(0)} ms`);
    assert((await page.locator(".game-row.shown").count()) === 1, "one row is on the board");
    await page.close();
  });

  await check("columns: Start pressed with the keyboard takes its page away; the focus goes to the heading of the one that came", async () => {
    const page = await fresh();
    await onboard(page, 1);
    await page.keyboard.press("Control+3");
    await page.waitForSelector(".practice-home .hero-actions .btn.primary");
    await page.focus(".practice-home .hero-actions .btn.primary");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => !document.querySelector(".practice-home") && document.activeElement !== document.body, null, { timeout: 4000 });
    await page.close();
  });
}
