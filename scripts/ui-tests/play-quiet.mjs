/**
 * Play: the quiet game (docs/design.md §7). While a game is being played,
 * the column's words keep their places; over a turn only whose turn it is,
 * the captures and the clocks change; what is around the game is unseen
 * until the pointer comes to it, and never in the way of a click. The
 * buttons stand clear in every window a small screen leaves.
 */
import { AWAKE_MS } from "../../src/web/js/app/quiet.js";

const GAME = [[3, 3], [15, 3], [3, 15], [15, 15], [9, 9], [5, 2], [2, 5], [16, 9]];

export default async function ({ check, assert, fresh, origin, clickPoint }) {
  async function open(settings = { evalNote: false }, { viewport = { width: 1280, height: 800 }, locale = "en-US", clock = 0 } = {}) {
    const page = await fresh(locale, viewport);
    await page.addInitScript((s) => {
      if (!localStorage.getItem("goban9:settings.json")) localStorage.setItem("goban9:settings.json", JSON.stringify({ v: 13, lang: "en", onboarded: true, experience: "player", playerRank: 12, ...s }));
    }, settings);
    await page.goto(origin + "/");
    await page.waitForSelector(".topnav");
    await page.keyboard.press("Control+n");
    await page.click(".sheet .preset >> nth=0");
    await page.click(".sheet .segmented button >> nth=1"); // two players
    if (clock) await page.locator('.sheet .row:has-text("Clock") .segmented button').nth(clock).click();
    await page.click(".sheet-foot .btn.primary");
    await page.waitForFunction(() => window.__state.space === "play" && window.__state.play.view === "game" && window.__board?.geom?.cell > 0 && !document.querySelector(".sheet"));
    return page;
  }

  /** Every frame from now on: each word of the column that can be seen, and where it stands. */
  const watch = (page) =>
    page.evaluate(() => {
      const seen = (el) => {
        for (let n = el; n; n = n.parentElement) if (Number(getComputedStyle(n).opacity) < 0.05) return false;
        return true;
      };
      window.__turns = { moved: [], changed: new Set(), frames: 0 };
      let last = {};
      const frame = () => {
        const now = {};
        const walk = document.createTreeWalker(document.querySelector(".app"), NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) {
          const node = walk.currentNode;
          const el = node.parentElement;
          if (!node.data.trim() || el.closest(".stage, .sr-only, .toasts") || !seen(el)) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          const r = range.getBoundingClientRect();
          const row = el.closest(".player");
          const who = row ? [...row.parentElement.children].indexOf(row) + " " : "";
          // The left edge, and the middle of the line: a name may grow where it stands.
          now[who + el.className.toString().split(" ")[0] + ": " + node.data] = [r.left, (r.top + r.bottom) / 2];
        }
        for (const [k, at] of Object.entries(now)) {
          if (!last[k]) window.__turns.changed.add(k);
          else if (Math.abs(last[k][0] - at[0]) > 1 || Math.abs(last[k][1] - at[1]) > 1.5) window.__turns.moved.push(`${k} ${last[k].map(Math.round)} → ${at.map(Math.round)}`);
        }
        for (const k of Object.keys(last)) if (!now[k]) window.__turns.changed.add(k);
        window.__turns.frames++;
        last = now;
        window.__turns.raf = requestAnimationFrame(frame);
      };
      frame();
      window.__turns.changed.clear();
    });

  await check("quiet game: \"shall we count?\" is asked in the column: it hides no stone, moves nothing, and names the stones taken for dead", async () => {
    const page = await open();
    for (const [x, y] of GAME.slice(0, 2)) await clickPoint(page, x, y);
    const places = () => page.evaluate(() => [...document.querySelectorAll(".players, .panel-foot")].map((el) => Math.round(el.getBoundingClientRect().top)));
    await page.waitForFunction(() => !window.__state.game.thinking && window.__state.game.game.turn === window.__state.game.humanColor);
    const before = await places();
    // (The next move draws the page; it would clear a plain value.)
    await page.evaluate(() => {
      const g = window.__state.game;
      Object.defineProperty(g, "proposal", { get: () => true, set: () => {}, configurable: true });
      Object.defineProperty(g, "proposalDead", { get: () => ({ color: -1, count: 12, all: false }), set: () => {}, configurable: true });
    });
    await clickPoint(page, 9, 3);
    await page.waitForSelector(".count-ask");
    await page.waitForTimeout(600);
    const at = await page.evaluate(() => {
      const card = document.querySelector(".count-ask").getBoundingClientRect();
      const board = window.__board.canvas.getBoundingClientRect();
      const free = [...document.querySelectorAll(".count-ask .btn")].every((b) => {
        const r = b.getBoundingClientRect();
        return [r.left + 3, r.right - 3].every((x) => b.contains(document.elementFromPoint(x, r.top + r.height / 2)));
      });
      return { clear: card.left >= board.right || card.top >= board.bottom, free, text: document.querySelector(".count-ask p").textContent };
    });
    assert(at.clear && at.free, JSON.stringify(at));
    assert(at.text.startsWith("12 White stones can no longer live"), at.text);
    assert(String(await places()) === String(before), `moved: ${before} → ${await places()}`);
    await page.close();
  });

  for (const clock of [0, 2]) {
    await check(`quiet game: over ${GAME.length} moves ${clock ? "with clocks" : "without a clock"} no word of the column moves, and ${clock ? "only the clocks change" : "nothing changes but whose turn it is"}`, async () => {
      const page = await open({ evalNote: false }, { clock });
      await page.mouse.move(300, 400);
      await page.waitForTimeout(500);
      await watch(page);
      for (const [i, [x, y]] of GAME.entries()) {
        await clickPoint(page, x, y);
        await page.waitForFunction((n) => window.__state.game.game.moveNumber === n, i + 1);
        const active = await page.evaluate(() => [...document.querySelectorAll(".player")].map((el) => el.classList.contains("active")));
        assert(active[i % 2 === 0 ? 1 : 0] && !active[i % 2], `after move ${i + 1} the active player is ${active}`);
        await page.waitForTimeout(60);
      }
      const seen = await page.evaluate(() => ({ moved: window.__turns.moved, changed: [...window.__turns.changed], frames: window.__turns.frames }));
      assert(seen.frames > 10, `${seen.frames} frames watched`);
      assert(!seen.moved.length, `moved: ${seen.moved.slice(0, 4).join("; ")}`);
      const other = seen.changed.filter((k) => !/^\d clock/.test(k));
      assert(!other.length, `changed: ${other.slice(0, 6).join("; ")}`);
      // Whose turn it is is still said to a screen reader.
      assert((await page.textContent(".status-line")).includes("Black to play"), "the turn is said");
      const size = await page.evaluate(() => [...document.querySelectorAll(".player-name strong")].map((el) => parseFloat(getComputedStyle(el).fontSize)));
      assert(size[0] > size[1] * 1.3, `the player to move is not larger: ${size}`);
      assert(page.errors.length === 0, page.errors.join("; "));
      await page.close();
      return `${seen.frames} frames`;
    });
  }

  await check("quiet game: the places, the facts and the moves are unseen, come with the pointer over the column, go again, and stay with Ctrl+.", async () => {
    const page = await open();
    const shown = (want) =>
      page.waitForFunction((w) => [".topnav", ".toolbar", ".play-panel .moves"].every((sel) => Number(getComputedStyle(document.querySelector(sel)).opacity) === w), want, { timeout: AWAKE_MS + 2500 });
    await clickPoint(page, 3, 3);
    await shown(0);
    await page.mouse.move(1000, 400);
    await shown(1);
    await page.waitForTimeout(100);
    await shown(0); // by itself, the pointer resting
    await page.mouse.move(1000, 420);
    await shown(1);
    await page.mouse.move(300, 400); // back over the board: at once
    await shown(0);
    await page.mouse.move(4, 700); // the window's edge is not the column
    await page.waitForTimeout(400);
    await shown(0);
    await page.keyboard.press("Control+Period");
    await shown(1);
    await page.waitForTimeout(300);
    await page.mouse.move(320, 420);
    await shown(1);
    await page.keyboard.press("Control+Period");
    await shown(0);
    // The keyboard reaches them too: what has the focus is seen.
    await page.focus(".topnav .nav-item");
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".topnav")).opacity === "1");
    // Away from the game they are simply there.
    await page.keyboard.press("Control+1");
    await page.waitForFunction(() => window.__state.space === "today" && !document.querySelector(".app").classList.contains("quiet"));
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".topnav")).opacity === "1");
    await page.close();
  });

  await check("quiet game: the balance is off; a profile from before is told once, and one press turns it on again", async () => {
    const page = await open({ showEval: true });
    assert(await page.evaluate(() => window.__state.settings.showEval === false), "the balance went off");
    await page.waitForSelector(".eval-note");
    assert((await page.locator(".eval-bar").count()) === 0, "no balance");
    await page.click(".eval-note .btn >> nth=1");
    await page.waitForFunction(() => window.__state.settings.showEval === true && !document.querySelector(".eval-note"));
    await page.reload();
    await page.waitForSelector(".topnav");
    assert(await page.evaluate(() => window.__state.settings.showEval === true && window.__state.settings.evalNote === false), "kept after a restart, and not said again");
    await page.close();
  });

  // What a screen leaves for the page: 1080p at 150 % and 175 %, 1366×768 at 100 % and 125 %, and the smallest window.
  for (const [width, height] of [[1280, 633], [1097, 536], [1366, 689], [1093, 535], [720, 600]]) {
    await check(`small window: at ${width}×${height} every button of a game and of the places can be pressed, and nothing scrolls away`, async () => {
      const page = await open({ evalNote: false }, { viewport: { width, height }, clock: 2 });
      const covered = (sel) =>
        page.evaluate(async (s) => {
          const out = [];
          const list = [...document.querySelectorAll(s)].filter((el) => el.getClientRects().length);
          for (const el of list) {
            const r = el.getBoundingClientRect();
            const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
            if (r.top < 0 || r.left < 0 || r.bottom > innerHeight + 0.5 || r.right > innerWidth + 0.5 || !el.contains(hit)) out.push(`${el.textContent.trim() || el.getAttribute("aria-label")} at ${Math.round(r.top)}–${Math.round(r.bottom)}`);
          }
          return list.length ? out : ["none of " + s];
        }, sel);
      let bad = await covered(".topnav button, .play-panel .panel-foot .btn, .player .clock");
      assert(!bad.length, `in a game: ${bad.join("; ")}`);
      // A message on screen covers none of them either.
      await clickPoint(page, 3, 3);
      await page.keyboard.press("Control+s");
      await page.waitForSelector(".toast");
      await page.waitForTimeout(350);
      if (width > 860) {
        bad = await covered(".play-panel .panel-foot .btn");
        assert(!bad.length, `with a message: ${bad.join("; ")}`);
      }
      for (const [key, space, sel] of [["Control+1", "today", ".topnav button, .today .btn.primary"], ["Control+3", "practice", ".topnav button"], ["Control+4", "library", ".topnav button"]]) {
        await page.keyboard.press(key);
        await page.waitForFunction((s) => window.__state.space === s, space);
        await page.waitForTimeout(350);
        bad = await covered(sel);
        assert(!bad.length, `${space}: ${bad.join("; ")}`);
      }
      await page.keyboard.press("Control+n");
      await page.waitForSelector(".sheet-foot .btn.primary");
      await page.waitForTimeout(350);
      bad = await covered(".sheet-foot .btn");
      assert(!bad.length, `New game: ${bad.join("; ")}`);
      await page.close();
    });
  }
}
