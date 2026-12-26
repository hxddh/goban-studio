/**
 * Whole-board questions and the page of your mistakes, in the browser: a
 * lettered point answers on the board or from its row, then every point
 * says what it is worth and shows its line; the mistakes are all there,
 * game by game, each with a way to its game and back. Loaded by
 * scripts/ui-test.mjs; receives its helpers.
 */
import { newProfile } from "../../src/web/js/model/player.js";

const SGF = "(;GM[1]FF[4]SZ[19]KM[6.5]RU[Japanese]RE[W+R];B[pd];W[dp];B[pp];W[dd];B[fq];W[cn];B[jp];W[qf];B[nd];W[rd];B[qc];W[qi];B[dj];W[fc];B[cf];W[ch])";
const DAY = 86400000;

export default async function ({ check, assert, fresh, clickPoint, origin }) {
  const seed = (page, files) =>
    page.addInitScript((f) => {
      if (localStorage.getItem("goban9:settings.json")) return;
      for (const [k, v] of Object.entries(f)) localStorage.setItem("goban9:" + k, JSON.stringify(v));
    }, files);
  const settings = { v: 13, lang: "en", onboarded: true, evalNote: false, experience: "player", playerRank: 12 };

  await check("whole-board question: one choice on the board, then what every point is worth and its line", async () => {
    const page = await fresh();
    await seed(page, { "settings.json": settings, "profile.json": newProfile() });
    await page.goto(origin + "/");
    await page.keyboard.press("Control+3");
    await page.waitForFunction(() => window.__state.space === "practice");
    // From the catalog: the topic, its first question.
    await page.click(".catalog-tabs button >> nth=1");
    await page.click("[data-topic=whole]");
    await page.waitForSelector(".problem-card");
    const cards = await page.locator(".problem-card").count();
    assert(cards > 0, "questions in the topic");
    await page.locator(".problem-card").first().click();
    await page.waitForFunction(() => window.__state.practice.problem?.whole && window.__board?.model.marks?.length >= 3);
    const q = await page.evaluate(() => {
      const w = window.__state.practice.problem.whole;
      return { letters: window.__board.model.marks.map((m) => m.label), wrong: w.choices.find((c) => !c.best), best: w.choices.findIndex((c) => c.best), rows: document.querySelectorAll(".whole-choice").length, said: document.querySelector(".whole-choices").innerText };
    });
    assert(q.rows === q.letters.length, "a row for every letter");
    assert(!/points|Best/.test(q.said), `nothing given away: ${q.said}`);
    // Beside the letters: not an answer.
    await clickPoint(page, 0, 0);
    assert(await page.evaluate(() => window.__state.practice.problem.status === "open"), "only a lettered point answers");
    await clickPoint(page, q.wrong.x, q.wrong.y);
    await page.waitForSelector(".whole-choices.done");
    if (process.env.UI_SHOTS) await page.screenshot({ path: process.env.UI_SHOTS + "/whole.png" });
    const after = await page.evaluate(() => {
      const P = window.__state.practice.problem;
      return { status: P.status, tries: window.__state.profile.problems[P.def.id], line: window.__board.model.variation?.length, rows: [...document.querySelectorAll(".whole-choice")].map((r) => r.innerText), text: document.querySelector(".feedback").innerText };
    });
    assert(after.status === "answer" && after.tries.tries === 1 && !after.tries.solved, "one attempt, not solved");
    assert(after.line >= 1, "the best point's line is on the board");
    assert(after.rows.every((r, i) => (i === q.best ? /Best/ : /points less/).test(r)), `each point's worth: ${after.rows}`);
    // The next step is in sight, and the reason says which move it is about.
    assert(await page.locator(".btn.primary:visible").evaluate((b) => b.getBoundingClientRect().bottom <= innerHeight - 50), "Next is on the screen");
    const about = await page.evaluate(() => [window.__state.practice.problem.def, document.querySelector(".whole-why")?.innerText || ""]);
    assert(!about[0].why || about[1].includes("About " + about[0].choices[1]), about[1]);
    // The line of another point, without another attempt.
    await page.locator(".whole-choice").nth(q.best === 0 ? 1 : 0).click();
    const again = await page.evaluate(() => ({ shown: window.__state.practice.problem.shown, tries: window.__state.profile.problems[window.__state.practice.problem.def.id].tries }));
    assert(again.shown === (q.best === 0 ? 1 : 0) && again.tries === 1, "its line, no attempt");
    // Enter goes on; Back finds this one again, open.
    const id = await page.evaluate(() => window.__state.practice.problem.def.id);
    await page.locator(".btn.primary:visible").click();
    await page.waitForFunction((was) => window.__state.practice.problem?.def.id !== was, id);
    assert(page.errors.length === 0, page.errors.join("; "));
    await page.close();
  });

  await check("your mistakes: every one of them, game by game; to its game, and back; one removed and put back", async () => {
    const at = Date.now() - 2 * DAY;
    const drill = (game, index, theme) => ({ id: `${game}-${index}`, gameId: game, index, loss: 3 + index / 2, size: 19, color: 1, sgf: SGF, played: { x: 5, y: 16 }, best: { x: 9, y: 9 }, accept: [{ x: 9, y: 9 }], theme, added: at, due: index > 9 ? at + 30 * DAY : at, tries: index > 9 ? 1 : 0, s: 1 });
    const rec = (id, when) => ({ v: 13, id, createdAt: when, updatedAt: when, finishedAt: when, source: "game", sgf: SGF, meta: { opponent: "ai", humanColor: 1, rank: 12, size: 19, rules: "japanese", komi: 6.5, handicap: 0, moves: 16, result: "W+R" } });
    const mistakes = [...[5, 7, 9, 11, 13].map((i) => drill("one", i, "direction")), ...[3, 5, 7].map((i) => drill("two", i, "local"))];
    const page = await fresh();
    await seed(page, { "settings.json": { ...settings, againSkipped: "one" }, "profile.json": { ...newProfile(), mistakes }, "games/one.json": rec("one", at), "games/two.json": rec("two", at - DAY) });
    await page.goto(origin + "/");
    await page.waitForSelector(".today .hero");
    assert((await page.locator(".hero[data-hero=again]").count()) === 0, "a game the player had enough of is not offered again");
    await page.keyboard.press("Control+3");
    await page.click(".catalog-tabs button >> nth=1");
    await page.click(".mistakes-all");
    await page.waitForSelector(".mistakes-page");
    assert((await page.locator(".mistake-row").count()) === 8, "all of them");
    if (process.env.UI_SHOTS) await page.screenshot({ path: process.env.UI_SHOTS + "/mistakes.png" });
    assert((await page.locator(".mistake-game").count()) === 2, "by game");
    // One away, and back.
    await page.locator(".mistake-drop").first().click();
    await page.waitForFunction(() => document.querySelectorAll(".mistake-row").length === 7);
    await page.locator(".toast button", { hasText: "Undo" }).click();
    await page.waitForFunction(() => document.querySelectorAll(".mistake-row").length === 8);
    // A drill from here comes back here.
    await page.locator(".mistake-row").nth(1).click();
    await page.waitForFunction(() => window.__state.practice.view === "mistake" && window.__state.practice.mistake.from === "mistakes" && window.__board?.model.interactive);
    await clickPoint(page, 9, 9);
    await page.waitForFunction(() => window.__state.practice.mistake.status === "right");
    if (process.env.UI_SHOTS) await page.screenshot({ path: process.env.UI_SHOTS + "/drill.png" });
    const worth = await page.innerText(".whole-choices");
    assert(/Best/.test(worth) && /6\.5 points less/.test(worth), `what each is worth: ${worth}`);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForSelector(".mistakes-page");
    // To the game, at that move; back to the list.
    await page.locator(".mistake-game .link").first().click();
    await page.waitForFunction(() => window.__state.review && window.__state.review.game.moveNumber >= 4);
    await page.keyboard.press("Alt+ArrowLeft");
    await page.waitForSelector(".mistakes-page");
    assert(page.errors.length === 0, page.errors.join("; "));
    await page.close();
  });
}
