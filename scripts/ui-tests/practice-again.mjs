/**
 * The day after a game, in the browser: Today puts the costliest move of
 * the last game on the board, a stone on it is the try, the drill says why
 * the move was a mistake, and problems like it come next. Its whole board
 * has its lines where the review of that game has them. Loaded by
 * scripts/ui-test.mjs; receives its helpers.
 */
import { newProfile } from "../../src/web/js/model/player.js";

const SGF = "(;GM[1]FF[4]SZ[19]KM[6.5]RU[Japanese]RE[W+R];B[pd];W[dp];B[pp];W[dd];B[fq];W[cn];B[jp];W[qf])";

export default async function ({ check, assert, fresh, clickPoint, origin }) {
  function files() {
    const at = Date.now() - 86400000;
    const drill = (index, loss, best) => ({ id: `last-${index}`, gameId: "last", index, loss, size: 19, color: 1, sgf: SGF, played: { x: 5, y: 16 }, best, accept: [best], theme: "ladder", why: { key: "why.stake.shared", params: ["R6"] }, rule: { key: "why.rule.shared", params: [] }, createdAt: at, due: at, tries: 0 });
    return {
      "settings.json": { v: 13, lang: "en", onboarded: true, evalNote: false, experience: "player", playerRank: 12 },
      "profile.json": { ...newProfile(), mistakes: [drill(5, 9, { x: 16, y: 13 }), drill(7, 4, { x: 2, y: 5 })] },
      "games/last.json": { v: 13, id: "last", createdAt: at, updatedAt: at, finishedAt: at, source: "game", sgf: SGF, meta: { opponent: "ai", humanColor: 1, rank: 12, size: 19, rules: "japanese", komi: 6.5, handicap: 0, moves: 8, result: "W+R" } },
    };
  }
  const lines = (page) =>
    page.evaluate(async () => {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const g = window.__board.geom;
      const r = window.__board.canvas.getBoundingClientRect();
      return [r.left + g.ox, r.top + g.oy, g.cell].map((v) => Math.round(v * 10) / 10).join(" ");
    });

  await check("practice again: Today starts with the costliest move of the last game; the try, the reason, then problems like it", async () => {
    const page = await fresh();
    await page.addInitScript((f) => {
      if (localStorage.getItem("goban9:settings.json")) return;
      for (const [k, v] of Object.entries(f)) localStorage.setItem("goban9:" + k, JSON.stringify(v));
    }, files());
    await page.goto(origin + "/");
    await page.waitForSelector(".today .hero[data-hero=again]");
    await page.waitForFunction(() => window.__board?.model.size === 19 && window.__board.model.interactive && window.__board.geom?.cell > 10);
    assert(/9/.test(await page.innerText(".today .hero")), "what the move cost");
    assert((await page.locator(".btn.primary:visible").count()) === 1, "one primary action");
    const today = await lines(page);
    // A stone on that board is the try.
    await clickPoint(page, 16, 13);
    await page.waitForFunction(() => window.__state.practice.view === "mistake" && window.__state.practice.mistake.status === "right");
    const drill = await lines(page);
    const said = await page.innerText(".panel, .page");
    assert(/R6/.test(said), `the reason: ${said}`);
    // Problems like it.
    await page.locator(".btn.primary:visible").click();
    await page.waitForFunction(() => window.__state.practice.view === "problem" && window.__state.practice.theme === "ladder");
    // Back on Today: the next move of that game.
    await page.keyboard.press("Control+1");
    await page.waitForFunction(() => /7/.test(document.querySelector(".today .hero[data-hero=again] h1")?.innerText || ""));
    // The same game in the Library, reviewed: the same lines.
    await page.keyboard.press("Control+4");
    await page.click(".library-home .game-row");
    await page.waitForFunction(() => window.__state.review && window.__board?.model.size === 19);
    const review = await lines(page);
    assert(today === drill && drill === review, `lines: today ${today}, drill ${drill}, review ${review}`);
    assert(page.errors.length === 0, page.errors.join("; "));
    await page.close();
  });
}
