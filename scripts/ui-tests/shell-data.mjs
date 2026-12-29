/**
 * Shell, data safety in the browser (docs/storage.md): a settings file
 * that cannot be read puts the app in its safe state (no onboarding,
 * nothing written, Retry / Continue read-only / Start over, the damaged
 * file copied aside first); a game in progress replaced by New game waits
 * in the Library as unfinished and continues from there; a backup restore
 * keeps a snapshot that Settings can put back; in the app, an export that
 * cannot be written is an error, and the packaged page without its bridge
 * is an error screen. Loaded by scripts/ui-test.mjs; receives its helpers
 * (check, assert, fresh, onboard, clickPoint, pointOf, origin, browser,
 * audit).
 */
import fs from "node:fs";

/** In the page: a host with a file store in memory and a save dialog whose writes fail. */
function failingExportHost() {
  window.__files = {};
  const dec = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
  const enc = (text) => {
    const bytes = new TextEncoder().encode(text);
    let s = "";
    for (const b of bytes) s += String.fromCharCode(b);
    return { b64: btoa(s), size: bytes.length };
  };
  window.__writes = [];
  window.zero = {
    on: () => () => {},
    invoke: async (command, p) => {
      if (command === "studio.katagoStatus") return { available: false };
      if (command === "studio.storeList") return Object.keys(window.__files).filter((k) => k.startsWith(p.prefix || ""));
      if (command === "studio.storeRead") return window.__files[p.key] == null ? null : enc(window.__files[p.key]);
      if (command === "studio.storeWrite") {
        window.__files[p.key] = (p.offset ? window.__files[p.key] || "" : "") + dec(p.b64);
        return true;
      }
      if (command === "studio.storeRemove") {
        delete window.__files[p.key];
        return true;
      }
      // The save dialog is the host's own command; the write then fails.
      if (command === "studio.saveFileDialog") return "/read-only/game.sgf";
      if (command === "studio.writeTextFile") {
        window.__writes.push(p.path);
        throw new Error("AccessDenied");
      }
      return null;
    },
  };
}

export default async function ({ check, assert, fresh, onboard, clickPoint, origin }) {
  await check("shell data: an unreadable settings file → the safe state: no onboarding, nothing written, the file copied aside; Start over keeps the rest", async () => {
    const page = await fresh();
    await page.context().addInitScript(() => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem("goban9:settings.json", '{"lang":"en","onboarded":true, BROKEN');
      localStorage.setItem("goban9:profile.json", JSON.stringify({ v: 9 }));
    });
    await page.goto(origin + "/");
    await page.waitForSelector(".safe-screen");
    assert((await page.locator(".ob-card").count()) === 0, "no onboarding in the safe state");
    const text = await page.textContent(".safe-screen");
    assert(text.includes("Some of your saved data couldn't be read") && text.includes("settings.json"), text);
    assert(await page.evaluate(() => document.activeElement?.dataset.safe === "retry"), "Retry is focused");
    const copies = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("goban9:bad/settings-")));
    assert(copies.length === 1, `copies: ${copies}`);
    assert((await page.evaluate((k) => localStorage.getItem(k), copies[0])) === '{"lang":"en","onboarded":true, BROKEN', "the copy is the file as it was");
    // Retry: the same screen (the file is still damaged), and still no second write.
    await page.click("[data-safe=retry]");
    await page.waitForSelector(".safe-screen");
    // Continue read-only: the app works, says so, and writes nothing.
    await page.click("[data-safe=readonly]");
    await page.waitForSelector(".safe-banner");
    await page.keyboard.press("Control+2");
    // No game is made up at launch; Play's home offers the suggested game.
    await page.click(".play-home .hero .btn.primary");
    await page.waitForFunction(() => window.__state.space === "play" && window.__board?.geom?.cell > 10);
    await clickPoint(page, 3, 3);
    await page.waitForFunction(() => window.__state.game.game.moveNumber >= 1);
    await page.waitForTimeout(700);
    const disk = await page.evaluate(() => ({ settings: localStorage.getItem("goban9:settings.json"), current: localStorage.getItem("goban9:current.json") }));
    assert(disk.settings === '{"lang":"en","onboarded":true, BROKEN' && disk.current === null, JSON.stringify(disk));
    // Start these files over: the damaged file goes (its copy stays), the player model is kept, no onboarding.
    await page.reload();
    await page.waitForSelector(".safe-screen [data-safe=reset]");
    await page.click("[data-safe=reset]");
    await page.waitForFunction(() => window.__state?.ready && !window.__state.storeProblem);
    await page.waitForTimeout(200);
    assert((await page.locator(".ob-card").count()) === 0, "a player with a model is not new");
    const after = await page.evaluate(() => ({ settings: localStorage.getItem("goban9:settings.json"), profile: !!localStorage.getItem("goban9:profile.json"), copies: Object.keys(localStorage).filter((k) => k.startsWith("goban9:bad/")).length }));
    assert(after.settings === null && after.profile && after.copies >= 1, JSON.stringify(after));
    assert(page.errors.filter((e) => !/store:/.test(e)).length === 0, page.errors.join("; "));
    await page.close();
  });

  await check("shell data: New game keeps the game in progress in the Library as unfinished; opening it continues it", async () => {
    const page = await fresh();
    await onboard(page, 1);
    await page.waitForFunction(() => window.__state.play.view === "game" && window.__board?.geom?.cell > 10);
    // Two moves of the player's (a single stray click is not kept), each answered by the computer.
    for (let k = 1; k <= 2; k++) {
      const p = await page.evaluate(() => {
        const g = window.__state.game.game;
        for (const [x, y] of [[2, 2], [6, 6], [2, 6], [6, 2], [4, 4]]) if (g.canPlay(x, y).ok) return [x, y];
        return null;
      });
      await clickPoint(page, ...p);
      await page.waitForFunction((n) => window.__state.game.game.moveNumber >= n && !window.__state.game.thinking && window.__state.game.game.turn === window.__state.game.humanColor, 2 * k, { timeout: 20000 });
    }
    const before = await page.evaluate(() => window.__state.game.game.mainLine().length);
    // New game: two players on 9×9.
    await page.keyboard.press("Control+n");
    await page.click(".preset >> nth=2");
    await page.click(".sheet .segmented button >> nth=1");
    await page.click(".sheet-foot .btn.primary");
    await page.waitForFunction(() => window.__state.game.game.moveNumber === 0);
    await page.waitForFunction(() => window.__state.toasts.some((t) => /unfinished/.test(t.message)));
    await page.keyboard.press("Control+4");
    await page.waitForSelector(".library-home .game-row");
    // It is in the Library's group of unfinished games, and its row continues it.
    assert((await page.textContent(".unfinished-group .slot-title")).trim() === "Unfinished", "the unfinished group");
    const row = await page.textContent(".unfinished-group .game-row");
    assert(row.includes("Continue"), row);
    await page.click(".library-home .game-row");
    await page.waitForFunction(() => window.__state.space === "play" && window.__state.play.view === "game" && window.__state.game.recordId);
    const now = await page.evaluate(() => ({ len: window.__state.game.game.mainLine().length, opponent: window.__state.game.opponent }));
    assert(now.len >= before && now.opponent === "ai", JSON.stringify(now));
    // The two-player board it replaced had no moves: nothing more in the Library.
    await page.keyboard.press("Control+4");
    await page.waitForSelector(".library-home .game-row");
    assert((await page.locator(".library-home .game-row").count()) === 1, "one game in the Library");
    assert(page.errors.length === 0, page.errors.join("; "));
    await page.close();
  });

  await check("shell data: a backup restore keeps a snapshot; Cancel is focused; Settings undoes it", async () => {
    const page = await fresh();
    await onboard(page, 1);
    await clickPoint(page, 2, 2);
    await page.waitForFunction(() => window.__state.game.game.moveNumber >= 1);
    // Export a backup (the browser preview downloads it).
    await page.keyboard.press("Control+,");
    await page.click('[data-pane="data"]');
    const [download] = await Promise.all([page.waitForEvent("download"), page.click(".settings-group .btn >> text=Export backup")]);
    const file = await download.path();
    const doc = JSON.parse(fs.readFileSync(file, "utf8"));
    assert(doc.v === 13 && doc.data["current.json"], `backup v${doc.v}`);
    // Change something, then restore the backup.
    await page.keyboard.press("Escape");
    // A file the backup does not have (read by the store at the next start).
    await page.evaluate(() => localStorage.setItem("goban9:marker.json", "{}"));
    await page.reload();
    await page.waitForFunction(() => window.__state?.ready);
    await page.keyboard.press("Control+,");
    await page.click('[data-pane="data"]');
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.click(".settings-group .btn >> text=Restore from backup")]);
    await chooser.setFiles(file);
    await page.waitForSelector(".sheet [data-confirm-cancel]");
    // Focus moves once the sheet has painted (the modal's autofocus runs after render).
    const focused = await page
      .waitForFunction(() => document.activeElement?.hasAttribute("data-confirm-cancel"), null, { timeout: 2000 })
      .then(() => true, () => false);
    assert(focused, "Cancel is focused on a dangerous confirm");
    await Promise.all([page.waitForNavigation(), page.click(".sheet-foot .btn.primary")]);
    await page.waitForFunction(() => window.__state?.ready && window.__state.toasts.some((t) => /Backup restored/.test(t.message)));
    const keys = await page.evaluate(() => Object.keys(localStorage));
    assert(!keys.includes("goban9:marker.json"), "the restore replaced everything");
    assert(keys.some((k) => k.startsWith("goban9:backups/pre-restore-") && k.endsWith("/marker.json")), "what was there is in the snapshot");
    // Undo from Settings.
    await page.keyboard.press("Control+,");
    await page.click('[data-pane="data"]');
    await page.click("[data-undo-restore]");
    await Promise.all([page.waitForNavigation(), page.click(".sheet-foot .btn.primary")]);
    await page.waitForFunction(() => window.__state?.ready && window.__state.toasts.some((t) => /Undone\. Your data is as it was before the restore/.test(t.message)));
    assert(await page.evaluate(() => localStorage.getItem("goban9:marker.json") === "{}"), "undo put it back");
    // The undo kept a copy of what it replaced, so it is offered again (an undo can be undone)…
    const snaps = await page.evaluate(() => [...new Set(Object.keys(localStorage).map((k) => /^goban9:backups\/pre-restore-(\d+)\//.exec(k)?.[1]).filter(Boolean))]);
    assert(snaps.length === 1, `one snapshot is kept, the undo's own: ${snaps}`);
    await page.keyboard.press("Control+,");
    await page.click('[data-pane="data"]');
    await page.waitForSelector("[data-undo-restore]");
    assert((await page.textContent(".settings-pane")).includes("30 days"), "the row says how long the copy is kept");
    // …until a new backup is exported: the player then holds a newer copy.
    await Promise.all([page.waitForEvent("download"), page.click(".settings-group .btn >> text=Export backup")]);
    await page.waitForSelector("[data-undo-restore]", { state: "detached" });
    await page.waitForFunction(() => !Object.keys(localStorage).some((k) => k.startsWith("goban9:backups/")), null, { timeout: 3000 });
    assert(page.errors.length === 0, page.errors.join("; "));
    await page.close();
  });

  await check("shell data: in the app, an export that cannot be written is an error toast, never a download", async () => {
    const page = await fresh();
    await page.context().addInitScript(failingExportHost);
    await onboard(page, 1);
    let downloads = 0;
    page.on("download", () => downloads++);
    await page.keyboard.press("Control+Shift+E");
    await page.waitForFunction(() => window.__writes.length > 0 && window.__state.toasts.some((t) => t.tone === "error"));
    const msg = await page.evaluate(() => window.__state.toasts.find((t) => t.tone === "error").message);
    assert(msg.includes("couldn't be saved"), msg);
    assert(!(await page.evaluate(() => window.__state.toasts.some((t) => /exported/i.test(t.message)))), "no fake success");
    await page.waitForTimeout(300);
    assert(downloads === 0, "no download link in the app");
    await page.close();
  });

  await check("shell data: a long export says how far it is beside the board, keeps Esc and the shortcuts out, and gives Settings back when it is done", async () => {
    const page = await fresh();
    await page.context().addInitScript(failingExportHost);
    await page.context().addInitScript(() => {
      window.__files["settings.json"] = JSON.stringify({ lang: "en", onboarded: true });
      for (let i = 0; i < 120; i++) window.__files[`games/g${i}.json`] = JSON.stringify({ v: 13, id: "g" + i, createdAt: 1700000000000 + i, updatedAt: 1700000000000 + i, finishedAt: 1700000000000 + i, source: "game", sgf: "(;GM[1]SZ[9];B[ee])", meta: { size: 9, moves: 1, result: "B+R" } });
      window.__written = "";
      const invoke = window.zero.invoke;
      window.zero.invoke = async (command, p) => {
        // A slow disk, once the app is up.
        if (command === "studio.storeRead" && window.__slow) await new Promise((r) => setTimeout(r, 120));
        if (command === "studio.saveFileDialog") return "/out/backup.json";
        if (command === "studio.writeTextFile") return ((window.__written += atob(p.b64 || "")), { ok: true, path: p.path });
        return invoke(command, p);
      };
    });
    await page.goto(origin + "/");
    await page.waitForSelector(".topnav");
    await page.waitForFunction(() => !!window.__files["games-index.json"]);
    await page.keyboard.press("Control+,");
    await page.click(".settings-tab[data-pane=data]");
    await page.evaluate(() => (window.__slow = true));
    await page.click(".settings-pane .btn:has-text('Export backup')");
    await page.waitForSelector(".sheet [role=progressbar]");
    await page.keyboard.press("Tab");
    assert(await page.evaluate(() => !!document.activeElement?.closest(".sheet") && document.querySelector("#main").inert), "Tab stays on the sheet, and the page behind cannot be pressed");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+n");
    assert(await page.evaluate(() => window.__state.sheet?.kind === "progress"), "it stays until it is done");
    assert(await page.evaluate(() => document.querySelector(".sheet").getBoundingClientRect().left >= document.querySelector(".board").getBoundingClientRect().right - 1), "beside the board");
    await page.waitForFunction(() => window.__state.sheet?.kind === "settings", null, { timeout: 15000 });
    const keys = await page.evaluate(() => Object.keys(JSON.parse(window.__written).data).filter((k) => k.startsWith("games/")).length);
    assert(keys === 120, `${keys} games in the file`);
    assert(!page.errors.length, page.errors.join("; "));
    await page.close();
  });

  await check("shell data: on Windows (no menu bar) the Menu beside Settings holds the menus, with Windows shortcuts and settings checked; About opens the issue page through the host", async () => {
    const page = await fresh();
    await page.context().addInitScript(failingExportHost);
    await page.context().addInitScript(() => {
      window.__feedback = 0;
      window.__frame = null;
      const invoke = window.zero.invoke;
      window.zero.invoke = async (command, p) => {
        if (command === "studio.openFeedback") return (window.__feedback++, { ok: true });
        if (command === "studio.windowTheme") window.__frame = p;
        return invoke(command, p);
      };
    });
    await onboard(page, 1);
    // The title bar is told the page's own colours.
    const frame = await page.evaluate(() => window.__frame);
    assert(/^(light|dark|system)$/.test(frame?.scheme) && typeof frame.dark === "boolean" && /^#[0-9a-f]{6}$/i.test(frame.page) && /^#[0-9a-f]{6}$/i.test(frame.text), `the window's frame: ${JSON.stringify(frame)}`);
    const button = page.locator(".topnav .nav-foot > .menu-wrap [aria-haspopup=menu]");
    assert((await button.getAttribute("aria-label")) === "Menu", "the button says what it is");
    await button.click();
    const menu = page.locator(".topnav .menu");
    await menu.waitFor();
    const text = await menu.textContent();
    assert(text.includes("New game") && text.includes("Ctrl+N") && text.includes("Check for updates"), text);
    assert(!text.includes("⌘"), "Windows shortcuts");
    // A setting is a checkbox item; choosing it turns it on and closes the menu.
    const coords = menu.locator("[role=menuitemcheckbox]", { hasText: "Coordinates" });
    const before = await page.evaluate(() => !!window.__state.settings.coords);
    assert((await coords.getAttribute("aria-checked")) === String(before), "checked as set");
    await coords.click();
    await page.waitForFunction((b) => !!window.__state.settings.coords !== b, before);
    assert((await page.locator(".topnav .menu").count()) === 0, "closed after a choice");
    // Keyboard: the menu opens on the first item and Esc gives the focus back.
    await button.focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.activeElement?.closest?.(".topnav .menu"));
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.activeElement?.getAttribute("aria-haspopup") === "menu" && !document.querySelector(".topnav .menu"));
    // Settings → About → Problems and ideas: the host is asked, the page names no address.
    await page.keyboard.press("Control+,");
    await page.click(".settings-nav button:has-text('About')");
    await page.click("button:has-text('Open the issue page')");
    await page.waitForFunction(() => window.__feedback === 1);
    await page.close();
  });

  await check("shell data: a waiting update is kept only once the first screen is drawn; a first screen that throws never says so, and is rolled back", async () => {
    const count = (page) => page.evaluate(() => window.__ready);
    const ready = () => {
      window.__ready = 0;
      const invoke = window.zero.invoke;
      window.zero.invoke = async (command, p) => {
        // The first answer is a failed write of the acknowledgement: the page asks again.
        if (command === "studio.uiReady") return { ok: ++window.__ready > 1, drawn: !!document.querySelector("#root .topnav") };
        return invoke(command, p);
      };
    };
    const good = await fresh();
    await good.context().addInitScript(failingExportHost);
    await good.context().addInitScript(ready);
    await good.goto(origin + "/");
    await good.waitForFunction(() => window.__ready === 2, null, { timeout: 4000 });
    await good.waitForTimeout(700);
    assert((await count(good)) === 2, "asked until it was written, then no more");
    await good.close();

    const broken = await fresh();
    await broken.context().addInitScript(failingExportHost);
    await broken.context().addInitScript(ready);
    await broken.context().addInitScript(() => {
      window.__files["settings.json"] = JSON.stringify({ lang: "en", onboarded: true });
      const make = document.createElementNS;
      document.createElementNS = function (ns, tag, ...rest) {
        if (tag === "h1") throw new Error("render error (test)");
        return make.call(this, ns, tag, ...rest);
      };
    });
    await broken.goto(origin + "/");
    await broken.waitForSelector("[data-error-card]");
    await broken.waitForTimeout(2200);
    assert((await count(broken)) === 0, "a broken first screen was acknowledged");
    await broken.close();
  });

  await check("shell data: files the system opens wait in the shell until the app is up, and one more batch is taken when it says so", async () => {
    const page = await fresh();
    await page.context().addInitScript(failingExportHost);
    await page.context().addInitScript(() => {
      window.__files["settings.json"] = JSON.stringify({ lang: "en", onboarded: true });
      window.__queue = ["/a/one.sgf", "/a/two.sgf", "/a/three.sgf"];
      window.__handlers = {};
      window.zero.on = (name, fn) => ((window.__handlers[name] = fn), () => {});
      // Each its own game: the same one again would open the record that is there.
      const sgf = (path) => btoa(`(;GM[1]FF[4]SZ[9]KM[6.5]GN[${path.replace(/\W/g, "")}];B[ee];W[cc];B[gg])`);
      const invoke = window.zero.invoke;
      window.zero.invoke = async (command, p) => {
        // Two to a reply: the rest is asked for again.
        if (command === "studio.takeOpenFiles") return { paths: window.__queue.splice(0, 2), more: window.__queue.length > 0 };
        if (command === "studio.readTextFile") return { size: atob(sgf(p.path)).length, b64: sgf(p.path) };
        return invoke(command, p);
      };
    });
    await page.goto(origin + "/");
    const games = (n) => page.waitForFunction((k) => Object.keys(window.__files).filter((f) => f.startsWith("games/") && f !== "games/index.json").length === k, n, { timeout: 6000 });
    await games(3);
    // The app is in front already (the Dock): no focus event comes, only the shell's word.
    await page.evaluate(() => {
      window.__queue.push("/a/four.sgf");
      window.__handlers["open:files"]({});
    });
    await games(4);
    await page.close();
  });

  await check("shell data: the packaged page without its bridge is an error screen with Retry, and touches no browser storage", async () => {
    const page = await fresh();
    // The page as WebView2 serves it (https://native-sdk-app.localhost), with no window.zero.
    await page.route("https://native-sdk-app.localhost/**", async (route) => {
      const url = new URL(route.request().url());
      const response = await route.fetch({ url: origin + url.pathname });
      await route.fulfill({ response });
    });
    await page.goto("https://native-sdk-app.localhost/");
    await page.waitForSelector(".safe-screen", { timeout: 6000 });
    const text = await page.textContent(".safe-screen");
    assert(text.includes("can't reach your data"), text);
    assert((await page.locator(".safe-screen [data-autofocus]").count()) === 1, "Retry");
    assert((await page.locator(".ob-card").count()) === 0, "no onboarding");
    const keys = await page.evaluate(() => Object.keys(localStorage));
    assert(keys.length === 0, `nothing in localStorage: ${keys}`);
    await page.close();
  });
}
