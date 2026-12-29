/**
 * The key moves of a review, one at a time, in the browser: nothing is said
 * of them before both closer looks are done, so nothing is taken back; the
 * numbers beside the tabs, the two lines, the line of the game at the foot;
 * and a new game over a page with a board has one board in the transition.
 * Loaded by scripts/ui-test.mjs (see play-review.mjs).
 */

/**
 * A KataGo host for a 19×19 record: Black's moves 21, 41 and 61 lose 12, 9
 * and 6 points; at first sight move 31 loses 15 too, which the closer look
 * does not find. Every answer takes 5 ms.
 */
function host() {
  window.__asked = [];
  const L = "ABCDEFGHJKLMNOPQRST";
  window.zero = {
    on: () => () => {},
    invoke: async (command, p) => {
      if (command === "studio.katagoStatus") return { available: true, engine: "KataGo", version: "KataGo (test)", async: true, stream: true };
      if (command === "studio.katagoCancel") return { ok: true };
      if (command === "studio.storeList") return [];
      if (command === "studio.storeWrite" || command === "studio.storeRemove") return { ok: true };
      if (command !== "studio.katagoAnalyzeAsync") return null;
      const words = (p.moves || "").split(/\s+/).filter(Boolean);
      const k = words.length / 2;
      window.__asked.push({ k, visits: p.visits });
      await new Promise((r) => setTimeout(r, 5));
      const lead = 20 - (k >= 21 ? 12 : 0) - (k >= 41 ? 9 : 0) - (k >= 61 ? 6 : 0) - (p.visits < 100 && k >= 31 && k < 32 ? 15 : 0);
      const taken = new Set(words.filter((w, i) => i % 2 === 1));
      // The better move is in another corner each time: three different mistakes.
      const free = (k < 30 ? ["Q4", "R4"] : k < 50 ? ["D16", "C16"] : ["Q16", "R16"]).filter((v) => !taken.has(v)).concat([...L].map((c) => c + "1"));
      const own = Array(361).fill("0").join(" ");
      return { ok: true, id: p.id, play: free[0], info: `info move ${free[0]} visits ${p.visits} winrate ${1 / (1 + Math.exp(-lead / 8))} scoreLead ${lead} order 0 pv ${free[0]} ${free[1]} ownership ${own}` };
    },
  };
}
const AT = (i) => "abcdefghijklmnopqrs"[4 + (i % 11)] + "abcdefghijklmnopqrs"[4 + 2 * Math.floor(i / 11)];
const RECORD = `(;GM[1]SZ[19]KM[6.5]RU[Japanese]PB[Ann]PW[Ben]RE[W+R]${Array.from({ length: 64 }, (_, i) => `;${i % 2 ? "W" : "B"}[${AT(i)}]`).join("")})`;

const LANGS = ["zh", "en", "ko", "ja"];
const LONG = {
  zh: "这一带已经定型，再下在这里几乎没有收获。更好的是右上角：那里还没有定，双方都想先走到，早一步就多一块实地，也让上边的几子连在一起。",
  en: "The area around here was already settled, so there was almost nothing to gain. The top-right corner is better: it is still open, both sides want it, and the first to play there gains ground and connects the stones above.",
  ko: "이 부근은 이미 정리되어 여기에 두어도 얻을 것이 거의 없습니다. 우상귀가 더 낫습니다. 아직 정해지지 않아 양쪽 모두 두고 싶어 하며, 먼저 두면 집이 늘고 위쪽 돌도 이어집니다.",
  ja: "この付近はもう決まっていて、打ってもほとんど得がありません。右上隅の方が良い所です。まだ決まっておらず両者が打ちたい所で、先に打てば地が増え、上の石もつながります。",
};

export default async function ({ check, assert, fresh, onboard, audit }) {
  const open = async (lang = "en-US") => {
    const page = await fresh(lang);
    await page.addInitScript(host);
    await onboard(page, 1);
    await page.waitForFunction(() => window.__state.engine?.available === true, null, { timeout: 3000 });
    // Every state of the page while the review is made, as the player sees it.
    await page.evaluate(() => {
      window.__shown = [];
      const look = () => {
        const p = document.querySelector(".review-panel");
        if (p) {
          const now = [p.querySelector(".moment-title")?.textContent || "", p.querySelectorAll(".key-moves .key-head").length, p.querySelectorAll(".moment-nums button").length, document.querySelectorAll(".track-key").length].join("|");
          if (window.__shown.at(-1) !== now) window.__shown.push(now);
        }
        requestAnimationFrame(look);
      };
      look();
    });
    await page.setInputFiles("#file-input", [{ name: "game.sgf", mimeType: "application/x-go-sgf", buffer: Buffer.from(RECORD) }]);
    await page.waitForFunction(() => window.__state.review?.settled, null, { timeout: 20000 });
    await page.waitForSelector(".moment-title");
    return page;
  };

  await check("key moves: none is shown before it has been looked at twice, and none is taken back", async () => {
    const page = await open();
    const { shown, keys, asked } = await page.evaluate(() => ({ shown: window.__shown, keys: window.__state.review.keyMoves.map((k) => k.index), asked: window.__asked }));
    assert(keys.join() === "21,41,61", `key moves ${keys}`);
    assert(asked.some((a) => a.visits < 100 && a.k === 31) && asked.some((a) => a.visits >= 100 && a.k === 31), "move 31 was looked at again");
    const [before, ...after] = shown;
    assert(before === "|0|0|0", `before: ${before}`);
    assert(after.length === 1, `the page changed its mind: ${shown.join("  →  ")}`);
    assert(!page.errors.length, page.errors.join("; "));
    await page.context().close();
    return after[0].split("|")[0];
  });

  await check("key moves: one at a time — the numbers, the two lines and the line of the game move the same board", async () => {
    const page = await open();
    const at = () =>
      page.evaluate(() => ({
        focus: window.__state.review.focus,
        title: document.querySelectorAll(".moment-title").length,
        on: [...document.querySelectorAll(".moment-nums button")].findIndex((b) => b.getAttribute("aria-pressed") === "true"),
        line: document.querySelector(".moment-lines .on")?.textContent,
        fact: document.querySelector(".moment-move")?.innerText,
        track: Number(document.querySelector(".track input").value),
      }));
    let s = await at();
    assert(s.focus === 21 && s.title === 1 && s.on === 0 && s.line === "Better line" && s.track === 20, JSON.stringify(s));
    assert(/Move 21/.test(s.fact) && /12/.test(s.fact), s.fact);
    await page.click(".moment-nums button >> nth=2");
    await page.waitForFunction(() => window.__state.review.focus === 61);
    s = await at();
    assert(s.on === 2 && s.title === 1 && s.track === 60, JSON.stringify(s));
    await page.click(".moment-lines button >> nth=1");
    s = await at();
    assert(s.line === "What happens as played" || /played/i.test(s.line), s.line);
    // From another tab a number comes back to the key move.
    await page.click(".review-tabs button >> nth=1");
    assert((await page.locator(".moment-title").count()) === 0 && (await page.locator(".moment-nums button").count()) === 3, "the numbers stay on every tab");
    await page.click(".moment-nums button >> nth=1");
    await page.waitForFunction(() => window.__state.review.focus === 41 && document.querySelector(".moment-title"));
    // The line of the game is a slider: drag, click or keys.
    const box = await page.locator(".track input").boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    s = await at();
    assert(Math.abs(s.track - 32) <= 1, `half way: ${s.track}`);
    await page.focus(".track input");
    await page.keyboard.press("End");
    assert((await at()).track === 64, "End goes to the last move");
    await page.keyboard.press("Home");
    assert((await at()).track === 0, "Home goes to the first");
    assert(!page.errors.length, page.errors.join("; "));
    await page.context().close();
  });

  for (const [lang, scheme] of [["zh-CN", "light"], ["ja-JP", "dark"], ["ko-KR", "light"]])
    await check(`key moves: the page in ${lang}, ${scheme} — audit`, async () => {
      const page = await open(lang);
      await page.emulateMedia({ colorScheme: scheme });
      await audit(page, `the key moves in ${lang}`);
      await page.context().close();
    });

  await check("one board: with motion on, a new game from a page with a board has no two boards of one name", async () => {
    const page = await fresh();
    const warned = [];
    page.on("console", (m) => /view-transition/i.test(m.text()) && warned.push(m.text()));
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.addInitScript(host);
    await onboard(page, 1);
    for (let i = 0; i < 2; i++) {
      await page.keyboard.press("Control+n");
      await page.waitForSelector(".scrim .board-frame");
      const named = await page.evaluate(() => [...document.querySelectorAll(".board-frame")].filter((el) => getComputedStyle(el).viewTransitionName !== "none").length);
      assert(named === 1, `${named} boards with the name`);
      await page.click(".sheet-foot .btn.primary");
      await page.waitForFunction(() => !window.__state.sheet && window.__state.space === "play");
      await page.waitForTimeout(500);
    }
    assert(!warned.length, warned.join("; "));
    await page.context().close();
  });

  await check("moments: however long the words, the two lines and the steps stand whole above the foot, from 768 px of height, in every language", async () => {
    const page = await open();
    await page.waitForFunction(() => window.__state.review?.settled && document.querySelector(".moment-show"), null, { timeout: 20000 });
    for (const lang of LANGS) {
      await page.evaluate(([lang, stake]) => {
        const r = window.__state.review;
        window.__state.settings = { ...window.__state.settings, lang };
        for (const k of r.keyMoves) k.why = { title: k.why?.title, stake: { zh: stake, en: stake, ko: stake, ja: stake }, rule: { zh: stake, en: stake, ko: stake, ja: stake } };
      }, [lang, LONG[lang]]);
      for (const [width, height] of [[1200, 768], [1280, 800], [1440, 900]]) {
        await page.setViewportSize({ width, height });
        for (let i = 0; i < 3; i++) {
          await page.locator(".moment-nums button").nth(i).click();
          await page.waitForSelector(".moment-show .story");
          await page.waitForTimeout(120);
          const at = await page.evaluate(() => {
            const box = (s) => document.querySelector(s).getBoundingClientRect();
            const mid = box(".moment-show .story");
            const hit = document.elementFromPoint(mid.left + mid.width / 2, mid.bottom - 3);
            return { bottom: box(".moment-show").bottom, foot: box(".panel-foot").top, top: box(".moment-lines").top, panel: box(".panel").top, seen: !!hit?.closest(".moment-show") };
          });
          assert(at.bottom <= at.foot + 1 && at.top >= at.panel && at.seen, `${lang} ${width}×${height} move ${i + 1}: ${JSON.stringify(at)}`);
        }
      }
    }
    await page.close();
  });
}
