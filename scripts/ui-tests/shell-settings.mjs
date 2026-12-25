/**
 * Shell: Settings pane by pane and the first run.
 *
 * - No pane of Settings is taller than its sheet at 1200×800, in the four
 *   languages, with larger text too, and in the packaged app's fullest
 *   state (a download running, another failed, an Undo restore row).
 * - The volume: four levels, kept, heard once on a change, silent when off.
 * - You: one row for the level (the estimate with its ±) and Change…,
 *   which asks for the level again; the daily practice size.
 * - The rules of new games follow the interface language for a new
 *   profile and stay what an existing player had.
 * - The first run: every answer of onboarding lands on Today, whose hero
 *   starts what the answer asked for in one click.
 *
 * Loaded by scripts/ui-test.mjs; receives its helpers.
 */
import { fakeHost } from "./shell-sheets.mjs";

const LOCALES = [
  ["en-US", "en"],
  ["zh-CN", "zh"],
  ["ko-KR", "ko"],
  ["ja-JP", "ja"],
];
const PANES = ["general", "board", "playing", "engine", "about"];
/**
 * Panes allowed to scroll with larger text at this height: the backup, the
 * updates and the undo row together, as the page beneath scrolls too. At
 * the usual size none: a pane that grows past it is split or trimmed.
 */
const MAY_SCROLL = ["about"];

/**
 * KataGo for the Engines pane, on top of shell-sheets' fake host (which an
 * earlier init script installs): `window.__katago` is the status,
 * `window.__katagoAnswer` answers a search (after `window.__katagoDelay`
 * ms) or a cancel, and `window.__searches` lists the searches asked for.
 */
function fakeKataGo() {
  window.__katago = {
    available: true,
    engine: "KataGo",
    version: "KataGo 1.19.0",
    async: true,
    stream: true,
    models: true,
    build: "eigen",
    fallback: null,
    networks: { standard: "g170-b6c96-s175395328-d26788732", strong: "kata1-b18c384nbt-s9996604416-d4316597426" },
  };
  window.__katagoDelay = 0;
  window.__searches = [];
  const open = new Map();
  window.__katagoAnswer = (command, p) => {
    if (command === "studio.katagoCancel") {
      open.get(p.id)?.({ ok: false, cancelled: true });
      open.delete(p.id);
      return { ok: true };
    }
    window.__searches.push({ engine: p.engine || "standard", visits: p.visits });
    return new Promise((resolve) => {
      open.set(p.id, resolve);
      setTimeout(() => {
        open.delete(p.id);
        resolve({ ok: true, id: p.id, play: "D4", info: `info move D4 visits ${p.visits} winrate 0.5 scoreLead 0 order 0 pv D4` });
      }, window.__katagoDelay);
    });
  };
}

export default async function ({ check, assert, fresh, firstLanding, origin, installedShell }) {
  /** Someone who has used the app (browser preview), with these settings, at Today. */
  async function seededPage(settings = {}, { locale = "en-US", viewport = { width: 1200, height: 800 }, files = {} } = {}) {
    const page = await fresh(locale, viewport);
    await page.addInitScript(
      ([s, extra]) => {
        if (localStorage.getItem("goban9:settings.json")) return;
        localStorage.setItem("goban9:settings.json", JSON.stringify({ v: 13, lang: "en", onboarded: true, experience: "player", playerRank: 12, defaultRules: "japanese", ...s }));
        for (const [k, v] of Object.entries(extra)) localStorage.setItem("goban9:" + k, v);
      },
      [settings, files],
    );
    await page.goto(origin + "/");
    await page.waitForSelector(".today");
    return page;
  }
  const openPane = async (page, id) => {
    if (!(await page.locator(".settings-sheet").count())) await page.keyboard.press("Control+,");
    await page.click(`.settings-tab[data-pane=${id}]`);
    await page.waitForSelector(`.settings-pane[data-pane=${id}]`);
  };
  const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("goban9:settings.json") || "{}"));

  for (const large of [false, true]) {
    await check(`shell settings: no pane scrolls at 1200×800 in four languages${large ? ", with larger text" : ""} — the packaged app at its fullest`, async () => {
      const seen = [];
      for (const [locale, lang] of LOCALES) {
        const page = await fresh(locale, { width: 1200, height: 800 });
        // The packaged app: a download running (and stalled), the other failed, a restore that can be undone.
        await page.addInitScript(fakeHost, {
          "settings.json": JSON.stringify({ v: 13, lang, onboarded: true, experience: "player", playerRank: 12, largeText: large }),
          [`backups/pre-restore-${Date.now() - 3600000}/settings.json`]: "{}",
        });
        await page.addInitScript(() => {
          const invoke = window.zero.invoke;
          window.zero.invoke = async (command, p) => {
            if (command === "studio.modelStatus") {
              return { available: true, human: { status: "downloading", bytes: 40_000_000, total: 99_066_230, idleMs: 60_000, name: "h" }, strong: { status: "failed", bytes: 0, total: 48_038_914, error: "Network", name: "s" } };
            }
            if (command === "studio.revealDataDir") return { ok: true, path: "/data" };
            // KataGo fell back from its faster build; both networks are measured.
            if (command === "studio.katagoStatus") return { ...window.__katago, fallback: "timed-out" };
            if (command === "studio.katagoAnalyzeAsync" || command === "studio.katagoCancel") return window.__katagoAnswer(command, p);
            return invoke(command, p);
          };
        });
        await page.addInitScript(fakeKataGo);
        await page.goto(origin + "/");
        await page.waitForSelector(".today");
        assert((await page.evaluate(() => document.documentElement.dataset.text)) === (large ? "large" : "normal"), "text size");
        await page.keyboard.press("Control+,");
        await page.waitForSelector(".settings-sheet");
        const tabs = await page.locator(".settings-tab").evaluateAll((els) => els.map((el) => el.dataset.pane));
        assert(JSON.stringify(tabs) === JSON.stringify(PANES), `panes: ${tabs}`);
        for (const id of PANES) {
          await openPane(page, id);
          if (id === "engine") await page.waitForSelector(".model-row .progress");
          if (id === "about") await page.waitForSelector("[data-undo-restore]");
          await page.waitForTimeout(40);
          const m = await page.evaluate(() => {
            const pane = document.querySelector(".settings-pane");
            const sheet = document.querySelector(".settings-sheet").getBoundingClientRect();
            const nav = document.querySelector(".settings-nav");
            // The content's own height (scrollHeight never reports less than the room), so the summary shows the margin left.
            const natural = Math.ceil(pane.lastElementChild.getBoundingClientRect().bottom - pane.getBoundingClientRect().top + pane.scrollTop + parseFloat(getComputedStyle(pane).paddingBottom));
            return { content: pane.scrollHeight, natural, room: pane.clientHeight, wide: pane.scrollWidth > pane.clientWidth + 1, sheetFits: sheet.top >= 0 && sheet.bottom <= innerHeight, navFits: nav.scrollHeight <= nav.clientHeight + 1 };
          });
          assert(m.sheetFits, `${locale} ${id}: the sheet does not fit the window`);
          assert(m.navFits, `${locale} ${id}: the list of panes scrolls`);
          assert(!m.wide, `${locale} ${id}: the pane scrolls sideways`);
          if (!large || !MAY_SCROLL.includes(id)) assert(m.content <= m.room, `${locale} ${id}${large ? " (larger text)" : ""}: ${m.content} px of content in ${m.room} px`);
          if (!large || !MAY_SCROLL.includes(id)) seen.push({ px: m.natural, room: m.room, where: `${locale} ${id}` });
        }
        // The fullest states were really on screen.
        await openPane(page, "engine");
        assert((await page.locator(".model-row .btn").count()) === 2, "both downloads have their action");
        await openPane(page, "about");
        assert((await page.locator("[data-reveal]").count()) === 1, "the data folder button");
        assert(page.errors.length === 0, `${locale}: ${page.errors.join("; ")}`);
        await page.close();
      }
      const top = seen.reduce((a, b) => (b.px > a.px ? b : a));
      const playing = seen.filter((x) => x.where.endsWith(" playing")).reduce((a, b) => (b.px > a.px ? b : a));
      if (large) {
        const budget = installedShell ? playing.room - 10 : playing.room - 10;
        assert(playing.px <= budget, `Playing with larger text: ${playing.px} px of content, over its budget of ${budget} px (${playing.where}); shorten the wording or tighten the rows`);
      }
      return `tallest content ${top.px} px in ${top.room} px, ${top.where}; Playing ${playing.px} px, ${playing.where}`;
    });
  }

  await check("human-style model: New game with a kyu opponent offers it in one quiet line; Download starts it; closed, it stays closed", async () => {
    const page = await fresh("en-US", { width: 1200, height: 800 });
    await page.addInitScript(fakeHost, { "settings.json": JSON.stringify({ v: 13, lang: "en", onboarded: true, experience: "player", playerRank: 20 }) });
    await page.addInitScript(() => {
      window.__downloads = [];
      const invoke = window.zero.invoke;
      window.zero.invoke = async (command, p) => {
        const now = () => ({ available: true, human: window.__downloads.length ? { status: "downloading", bytes: 9_906_623, total: 99_066_230, name: "h" } : { status: "absent", bytes: 0, total: 99_066_230, name: "h" }, strong: { status: "absent", bytes: 0, total: 97_898_094, name: "s" } });
        if (command === "studio.modelStatus") return now();
        if (command === "studio.modelDownload") {
          window.__downloads.push(p.kind);
          return { ok: true, models: now() };
        }
        return invoke(command, p);
      };
    });
    await page.goto(origin + "/");
    await page.waitForSelector(".today");
    await page.keyboard.press("Control+n");
    await page.waitForSelector(".sheet .human-hint");
    assert((await page.locator(".human-hint").count()) === 1, "one line");
    assert((await page.locator(".sheet .btn.primary").count()) === 1, "still one primary in the sheet");
    // Two players: no computer, no line.
    await page.click(".sheet .segmented button >> nth=1");
    assert((await page.locator(".human-hint").count()) === 0, "offered for a two-player game");
    await page.click(".sheet .segmented button >> nth=0");
    await page.click(".human-hint .link");
    await page.waitForFunction(() => window.__downloads.length === 1 && window.__downloads[0] === "human");
    await page.waitForFunction(() => /\d+%/.test(document.querySelector(".human-hint")?.textContent || ""));
    // Closed: gone now, and on the next game too.
    await page.click(".human-hint .hint-close");
    await page.waitForFunction(() => !document.querySelector(".human-hint") && window.__state.settings.humanHintDismissed === true);
    // The focus stays in the sheet (on its primary), not lost to the page.
    await page.waitForFunction(() => !!document.activeElement?.closest(".sheet"), null, { timeout: 2000 });
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+n");
    await page.waitForSelector(".sheet .preset");
    assert((await page.locator(".human-hint").count()) === 0, "the line came back after it was closed");
    assert(page.errors.length === 0, page.errors.join("; "));
    await page.close();
  });

  await check("shell settings: before the first game the human-style model is asked about once, and the game starts while it downloads", async () => {
    const page = await fresh("en-US", { width: 1200, height: 800 });
    await page.addInitScript(fakeHost, { "settings.json": JSON.stringify({ v: 13, lang: "en", onboarded: true, experience: "player", playerRank: 12, opponentRank: 12 }) });
    await page.addInitScript(() => {
      window.__downloads = [];
      const one = (bytes) => ({ status: bytes ? "downloading" : "absent", bytes, total: 99_066_230, name: "h" });
      const invoke = window.zero.invoke;
      const now = () => ({ available: true, human: one(window.__downloads.length ? 9_906_623 : 0), strong: { status: "absent", bytes: 0, total: 97_898_094, name: "s" } });
      window.zero.invoke = async (command, p) => {
        if (command === "studio.modelStatus") return now();
        if (command === "studio.modelDownload") {
          window.__downloads.push(p.kind);
          return { ok: true, models: now() };
        }
        return invoke(command, p);
      };
    });
    await page.goto(origin + "/");
    await page.waitForSelector(".today");
    await page.keyboard.press("Control+n");
    await page.waitForSelector(".sheet .human-hint");
    await page.locator(".sheet .btn.primary").click();
    await page.waitForFunction(() => window.__state.sheet?.kind === "humanAsk");
    const said = await page.innerText(".sheet");
    assert(/99 MB/.test(said) && !(await page.evaluate(() => window.__downloads.length)), `asked, with the size, before anything is fetched: ${said}`);
    if (process.env.UI_SHOTS) await page.screenshot({ path: process.env.UI_SHOTS + "/ask.png" });
    await page.locator(".sheet .btn.primary").click();
    await page.waitForFunction(() => window.__downloads[0] === "human" && !window.__state.sheet && window.__state.game?.opponent === "ai");
    assert(page.errors.length === 0, page.errors.join("; "));
    await page.close();
  });

  await check("shell settings: Engine names the KataGo build in plain words and why it fell back; Measure speed times each network in the background; Stop stops it", async () => {
    const page = await fresh("en-US", { width: 1200, height: 800 });
    await page.addInitScript(fakeHost, { "settings.json": JSON.stringify({ v: 13, lang: "en", onboarded: true, experience: "player", playerRank: 12 }) });
    await page.addInitScript(() => {
      const invoke = window.zero.invoke;
      window.zero.invoke = async (command, p) => {
        if (command === "studio.katagoStatus") return window.__katago;
        if (command === "studio.katagoAnalyzeAsync" || command === "studio.katagoCancel") return window.__katagoAnswer(command, p);
        return invoke(command, p);
      };
    });
    await page.addInitScript(fakeKataGo);
    await page.addInitScript(() => (window.__katago.build = "metal"));
    await page.goto(origin + "/");
    await page.waitForSelector(".today");
    await openPane(page, "engine");
    const line = () => page.locator("[data-engine-build]").textContent();
    await page.waitForSelector("[data-engine-build=metal]");
    assert((await line()) === "Engine: KataGo 1.19.0 · Metal (graphics card)", await line());
    assert((await page.locator("[data-engine-fallback]").count()) === 0, "no fallback line while the faster build runs");

    // The faster build is given up while the pane is closed: opened again, it says so.
    await page.evaluate(() => Object.assign(window.__katago, { build: "eigen", fallback: "no-answer" }));
    await openPane(page, "general");
    await openPane(page, "engine");
    await page.waitForSelector("[data-engine-build=eigen]");
    assert((await line()) === "Engine: KataGo 1.19.0 · standard (CPU)", await line());
    const why = await page.locator("[data-engine-fallback]").textContent();
    assert(why.includes("did not answer") && why.includes("standard one"), why);

    // Measure speed: a warm-up and a timed search per network, in that order.
    await page.evaluate(() => (window.__katagoDelay = 20));
    await page.click("[data-measure-speed]");
    await page.waitForFunction(() => /visits\/s.*visits\/s/.test(document.querySelector("[data-engine-speed]")?.textContent || ""));
    const speed = await page.locator("[data-engine-speed]").textContent();
    assert(/^Built-in: [\d,]+ visits\/s · Stronger: [\d,]+ visits\/s$/.test(speed), speed);
    const asked = await page.evaluate(() => window.__searches.map((s) => `${s.engine}:${s.visits}`).join(" "));
    assert(asked === "standard:1 standard:300 strong:1 strong:300", asked);

    // Stop: the search in the host is cancelled and nothing is reported.
    await page.evaluate(() => {
      window.__katagoDelay = 30000;
      window.__searches = [];
    });
    await page.click("[data-measure-speed]");
    await page.waitForFunction(() => window.__searches.length > 0);
    assert((await page.locator("[data-engine-speed]").textContent()) === "Measuring…", "says it is measuring");
    await page.click(".engine-row .btn");
    await page.waitForSelector("[data-measure-speed]");
    assert((await page.locator("[data-engine-speed]").count()) === 0, "a stopped measurement reports nothing");
    assert(page.errors.length === 0, page.errors.join("; "));
    await page.close();
  });

  await check("shell settings: choosing a language in General changes the sidebar, the sheet and every place at once, and is kept after a reload", async () => {
    const page = await seededPage();
    await page.waitForSelector(".today");
    const words = { zh: "今天", ja: "今日", ko: "오늘", en: "Today" };
    await openPane(page, "general");
    for (const id of ["zh", "ja", "ko", "en", "zh"]) {
      await page.click(`.lang-grid button[lang=${id}]`);
      await page.waitForFunction((w) => (document.querySelector("nav")?.textContent || "").includes(w), words[id], { timeout: 3000 });
      assert((await page.locator(`.lang-grid button[lang=${id}]`).getAttribute("aria-checked")) === "true", `${id}: the choice is marked`);
      assert(await page.evaluate((x) => document.documentElement.lang.startsWith(x), id), `${id}: the page's lang`);
    }
    // Every place, after the sheet is closed, in Chinese: no English word left on the page.
    await page.keyboard.press("Escape");
    for (const key of ["1", "2", "3", "4"]) {
      await page.keyboard.press(`Control+${key}`);
      await page.waitForTimeout(300);
      const text = await page.locator("main").first().innerText();
      const english = (text.match(/\b[A-Za-z]{4,}\b/g) || []).filter((w) => !/^(Goban|Studio|KataGo)$/.test(w));
      assert(english.length === 0, `place ${key} still in English: ${english.slice(0, 8).join(" ")}`);
    }
    await page.reload();
    await page.waitForFunction(() => (document.querySelector("nav")?.textContent || "").includes("今天"), null, { timeout: 5000 });
    assert(await page.evaluate(() => window.__state.settings.lang === "zh"), "kept after a reload");
    assert(page.errors.length === 0, page.errors.join("; "));
    await page.close();
  });

  await check("shell settings: the volume has four levels; a change is kept and heard once at the new level; Off is silent; the old sound switch migrates", async () => {
    // A settings file from before the volume: the sound switched off.
    const page = await seededPage({ sound: false });
    // Count what is played and remember the gain nodes (the first one made is the master).
    await page.addInitScript(() => {
      window.__played = 0;
      window.__gains = [];
      const AC = window.AudioContext || window.webkitAudioContext;
      for (const make of ["createBufferSource", "createOscillator"]) {
        const orig = AC.prototype[make];
        AC.prototype[make] = function (...a) {
          window.__played++;
          return orig.apply(this, a);
        };
      }
      const gain = AC.prototype.createGain;
      AC.prototype.createGain = function (...a) {
        const g = gain.apply(this, a);
        window.__gains.push(g);
        return g;
      };
    });
    await page.reload();
    await page.waitForSelector(".today");
    assert(await page.evaluate(() => window.__state.settings.volume === "off" && !("sound" in window.__state.settings)), "sound: false did not become volume: off");
    await openPane(page, "general");
    const seg = page.locator(".settings-pane .segmented.volume button");
    assert(JSON.stringify(await seg.allInnerTexts()) === JSON.stringify(["Off", "Quiet", "Normal", "Loud"]), `levels: ${await seg.allInnerTexts()}`);
    assert((await seg.nth(0).getAttribute("aria-checked")) === "true", "Off is the level shown");
    assert((await page.locator(".settings-pane select, .settings-pane input[type=range]").count()) === 0, "a house control, not a native one");
    // Quiet: kept, and one stone is heard at that level.
    const before = await page.evaluate(() => window.__played);
    await seg.nth(1).click();
    await page.waitForFunction(() => window.__state.settings.volume === "quiet");
    await page.waitForFunction((n) => window.__played > n, before, { timeout: 3000 });
    assert(Math.abs((await page.evaluate(() => window.__gains[0].gain.value)) - 0.25) < 1e-6, "the master gain is the quiet level");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("goban9:settings.json")).volume === "quiet", null, { timeout: 3000 });
    assert(!("sound" in (await stored(page))), "the old switch is not written back");
    // Loud, then Off: the gain follows; Off plays nothing.
    await seg.nth(3).click();
    await page.waitForFunction(() => Math.abs(window.__gains[0].gain.value - 1) < 1e-6);
    const loud = await page.evaluate(() => window.__played);
    await seg.nth(0).click();
    await page.waitForFunction(() => window.__state.settings.volume === "off");
    await page.waitForTimeout(150);
    assert((await page.evaluate(() => window.__played)) === loud, "Off still played a sound");
    // After a restart it is still off, and a stone on the board is silent.
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("goban9:settings.json")).volume === "off", null, { timeout: 3000 });
    await page.reload();
    await page.waitForSelector(".today");
    assert(await page.evaluate(() => window.__state.settings.volume === "off"), "the volume was not kept");
    assert(page.errors.length === 0, page.errors.join("; "));
    await page.close();
  });

  await check("shell settings: General has one row for the level — the estimate with its ± and Change…, which asks again; the daily practice size is kept", async () => {
    const page = await seededPage({ playerRank: 12 }, { files: { "profile.json": JSON.stringify({ v: 13 }) } });
    await openPane(page, "general");
    // One level, one way to change it: no second "rank" control beside the estimate.
    assert((await page.locator(".settings-pane .level-row").count()) === 1, "one level row");
    assert((await page.locator(".settings-pane select").count()) === 0, "no native select");
    const levelText = (await page.textContent(".settings-pane")).match(/kyu|dan/g) || [];
    assert(levelText.length === 1, `the level is said once in the pane: ${levelText.length} times`);
    const shown = (await page.textContent(".level-row .level-now")).trim();
    assert(/^≈ \d+ (kyu|dan) \(±\d+\)$/.test(shown), `the estimate with its ±: "${shown}"`);
    assert((await page.textContent(".settings-pane")).includes("± is the margin"), "what ± means is said under it");
    // Change…: the level question, as in onboarding.
    await page.click("[data-change-level]");
    await page.waitForFunction(() => window.__state.sheet?.kind === "level" && document.activeElement?.matches(".sheet input[type=range]"));
    const start = await page.inputValue(".sheet input[type=range]");
    // Five steps stronger, by keyboard.
    for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
    const want = 30 - (Number(start) + 5);
    const label = (await page.textContent(".sheet .slider-field output")).trim();
    assert(label === (want > 0 ? `≈ ${want} kyu` : `≈ ${1 - want} dan`), `the slider says ${label}, expected rank ${want}`);
    await page.click("[data-save-level]");
    // Back in Settings → General, the estimate starting from the new level.
    await page.waitForFunction(() => window.__state.sheet?.kind === "settings" && !!document.querySelector('.settings-pane[data-pane="general"]'));
    assert(await page.evaluate((r) => window.__state.settings.playerRank === r, want), "the level was not saved");
    const after = (await page.textContent(".level-row .level-now")).trim();
    assert(after.startsWith(want > 0 ? `≈ ${want} kyu` : `≈ ${1 - want} dan`), `the row now says "${after}"`);
    assert(after !== shown, "the estimate did not move");
    await page.waitForFunction((r) => JSON.parse(localStorage.getItem("goban9:settings.json")).playerRank === r, want, { timeout: 3000 });
    // Cancel changes nothing and comes back too.
    await page.click("[data-change-level]");
    await page.waitForSelector(".sheet input[type=range]");
    await page.keyboard.press("ArrowLeft");
    await page.click(".sheet-foot .btn.ghost");
    await page.waitForFunction(() => window.__state.sheet?.kind === "settings");
    assert(await page.evaluate((r) => window.__state.settings.playerRank === r, want), "Cancel changed the level");
    // The daily practice size: 3, 5 or 10.
    const daily = page.locator(".settings-pane .segmented.daily-size button");
    assert(JSON.stringify(await daily.allInnerTexts()) === JSON.stringify(["3 problems", "5 problems", "10 problems"]), `sizes: ${await daily.allInnerTexts()}`);
    assert((await daily.nth(1).getAttribute("aria-checked")) === "true", "5 is the default");
    await daily.nth(2).click();
    await page.waitForFunction(() => window.__state.settings.dailySize === 10);
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("goban9:settings.json")).dailySize === 10, null, { timeout: 3000 });
    assert(page.errors.length === 0, page.errors.join("; "));
    await page.close();
  });

  await check("shell settings: a new profile's games use the rules of its language (onboarding says so); an existing player keeps theirs; Settings changes it", async () => {
    const WANT = { "zh-CN": ["chinese", 7.5, "中国规则"], "ko-KR": ["korean", 6.5, "한국 규칙"], "ja-JP": ["japanese", 6.5, "日本ルール"], "en-US": ["japanese", 6.5, "Japanese rules"], "zh-TW": ["chinese", 7.5, "中国规则"] };
    for (const [locale, [rules, komi, name]] of Object.entries(WANT)) {
      const page = await fresh(locale);
      await page.goto(origin + "/");
      await page.waitForSelector(".ob-card");
      // The system's language is already chosen: the first step asks what the player knows, says the app is offline and which rules new games use.
      await page.waitForSelector(".choice");
      assert((await page.textContent(".ob-welcome")).length > 0 && (await page.getAttribute(".ob-foot", "data-ob-foot")) === "rules", "the first step says the app is offline, then the rules");
      assert((await page.locator(".ob-lang [aria-checked=true]").count()) === 1, `${locale}: one language is chosen in the corner`);
      const foot = (await page.textContent(".ob-foot")).trim();
      assert(foot.includes(name), `${locale}: the last step says which rules new games use: "${foot}"`);
      assert((await page.locator(".ob-foot").count()) === 1 && foot.length < 80, `${locale}: one quiet line (${foot.length} characters)`);
      await page.click(".choice >> nth=1");
      await firstLanding(page);
      await page.click(".today .hero .btn.primary");
      await page.waitForFunction(() => !!window.__state.game);
      const g = await page.evaluate(() => ({ rules: window.__state.game.game.rules, komi: window.__state.game.game.komi, chosen: window.__state.settings.defaultRules, lang: window.__state.settings.lang, html: document.documentElement.lang }));
      assert(g.rules === rules && g.komi === komi, `${locale}: the first game uses ${g.rules}, komi ${g.komi}`);
      assert(g.chosen === null, `${locale}: starting a game chose the rules (${g.chosen})`);
      // A Traditional Chinese system gets the Chinese interface, not English.
      if (locale === "zh-TW") assert(g.lang === "zh" && g.html === "zh-CN", `zh-TW: interface ${g.lang}, <html lang=${g.html}>`);
      assert(page.errors.length === 0, `${locale}: ${page.errors.join("; ")}`);
      await page.close();
    }
    // An existing player in Chinese who has always played Japanese rules keeps them.
    const page = await seededPage({ lang: "zh", defaultRules: "japanese" }, { locale: "zh-CN" });
    await page.keyboard.press("Control+n");
    await page.waitForSelector(".sheet .disclosure");
    assert((await page.textContent(".sheet .disclosure")).includes("日本规则"), "New game does not start from the player's rules");
    await page.keyboard.press("Escape");
    await openPane(page, "playing");
    const seg = page.locator(".settings-pane .segmented.default-rules button");
    assert((await seg.nth(0).getAttribute("aria-checked")) === "true" && (await seg.nth(0).innerText()).trim() === "日本规则", "Settings shows Japanese rules");
    // Chosen in Settings, it is a choice from then on.
    await seg.nth(1).click();
    await page.waitForFunction(() => window.__state.settings.defaultRules === "chinese");
    assert((await page.textContent(".settings-pane")).includes("7.5"), "the pane says what the rules mean");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+n");
    await page.waitForSelector(".sheet .disclosure");
    assert((await page.textContent(".sheet .disclosure")).includes("中国规则"), "New game follows the setting");
    assert(page.errors.length === 0, page.errors.join("; "));
    await page.close();
  });

  await check("shell first run: a beginner lands on Today with nothing started, whose hero starts lesson one or the gentle 9×9 in one click; a player's rank step starts the 19×19", async () => {
    const out = [];
    const WANT = [
      { choice: 0, hero: /Start here[\s\S]*Start lesson one/, after: () => window.__state.space === "practice" && window.__state.practice.view === "lesson" && window.__state.practice.lesson?.index === 0 },
      { choice: 1, hero: /9×9 vs/, after: () => window.__state.space === "play" && window.__state.game?.game.size === 9 && window.__state.settings.opponentRank === 30 && window.__state.game.game.handicap === 0 },
      { choice: 2, hero: null, after: () => window.__state.space === "play" && window.__state.game?.game.size === 19 && window.__state.game.game.handicap === 0 },
    ];
    for (const w of WANT) {
      const page = await fresh("en-US", { width: 1200, height: 800 });
      await page.goto(origin + "/");
      await page.waitForSelector(".ob-card");
      await page.click(`.choice >> nth=${w.choice}`);
      if (w.choice === 2) {
        // Someone who plays: a level in words, and picking one starts the suggested game.
        await page.waitForSelector(".ob-card .rank-anchors");
        assert((await page.locator(".rank-anchor").count()) === 5, "five levels to pick from");
        await page.click(".rank-anchor >> nth=2");
        await page.waitForFunction(w.after, null, { timeout: 5000 });
        await page.waitForFunction(() => JSON.parse(localStorage.getItem("goban9:settings.json") || "{}").onboarded === true, null, { timeout: 3000 });
        assert(page.errors.length === 0, `answer ${w.choice}: ${page.errors.join("; ")}`);
        await page.close();
        out.push("19×19 from the rank step");
        continue;
      }
      await firstLanding(page);
      // Today, as every day: the date, one hero, one primary; nothing was started.
      const st = await page.evaluate(() => ({
        space: window.__state.space,
        game: window.__state.game === null,
        practice: window.__state.practice.view,
        sheet: window.__state.sheet,
        onboarded: window.__state.settings.onboarded,
        primaries: [...document.querySelectorAll(".btn.primary")].filter((el) => el.offsetParent !== null).length,
        heroes: document.querySelectorAll(".today .hero").length,
        board: document.querySelectorAll(".workspace").length,
        current: document.querySelector(".topnav [aria-current=page]")?.textContent.trim(),
      }));
      assert(st.space === "today" && st.current === "Today", `answer ${w.choice}: landed on ${st.space}`);
      assert(st.game && st.practice === "home" && st.board === 0, `answer ${w.choice}: something was started (${JSON.stringify(st)})`);
      assert(st.sheet === null && st.onboarded === true, "onboarding is over");
      assert(st.heroes === 1 && st.primaries === 1, `answer ${w.choice}: ${st.heroes} heroes, ${st.primaries} primary buttons`);
      const hero = await page.innerText(".today .hero");
      assert(w.hero.test(hero), `answer ${w.choice}: the hero says "${hero.replace(/\s+/g, " ")}"`);
      // One click.
      await page.click(".today .hero .btn.primary");
      await page.waitForFunction(w.after, null, { timeout: 5000 });
      if (w.choice === 0) {
        await page.waitForSelector(".steps");
        assert((await page.textContent(".panel")).includes("Step 1"), "lesson one, step one");
      }
      // Onboarding is on disk: a restart does not ask again.
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("goban9:settings.json") || "{}").onboarded === true, null, { timeout: 3000 });
      assert(page.errors.length === 0, `answer ${w.choice}: ${page.errors.join("; ")}`);
      await page.close();
      out.push(hero.split("\n")[1]?.trim());
    }
    return out.join(" | ");
  });

  await check("shell first run: after the first 9×9 games a beginner is offered 13×13, then the hero moves on to it", async () => {
    // A beginner with three finished 9×9 games against the computer.
    const at = Date.UTC(2026, 9, 2);
    const files = {};
    for (let i = 0; i < 3; i++) {
      files[`games/g${i}.json`] = JSON.stringify({ v: 13, id: `g${i}`, createdAt: at + i, updatedAt: at + i, finishedAt: at + i, source: "game", sgf: "(;GM[1]FF[4]SZ[9]KM[6.5]RU[Japanese]RE[B+R];B[cc];W[gg])", meta: { size: 9, rules: "japanese", komi: 6.5, handicap: 0, moves: 2, result: "B+R", date: new Date(at).toISOString(), playerBlack: "You", playerWhite: "KataGo", thumb: ".".repeat(81), name: "", opponent: "ai", humanColor: 1, rank: 30 } });
    }
    const two = { ...files };
    delete two["games/g2.json"];
    const page2 = await seededPage({ experience: "rules", playerRank: 25 }, { files: two });
    assert((await page2.innerText(".today .hero")).includes("9×9"), "two games: still 9×9");
    await page2.close();
    const page = await seededPage({ experience: "rules", playerRank: 25 }, { files });
    const hero = await page.innerText(".today .hero");
    assert(hero.includes("13×13"), `three games: the hero says "${hero.replace(/\s+/g, " ")}"`);
    assert(hero.includes("19×19"), "the next board up is the quieter second offer");
    await page.click(".today .hero .btn.primary");
    await page.waitForFunction(() => window.__state.game?.game.size === 13);
    assert(page.errors.length === 0, page.errors.join("; "));
    await page.close();
  });
}
