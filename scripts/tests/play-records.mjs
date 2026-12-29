/**
 * Play: the Library's records say what they are. A draw is a draw, a game is
 * found by the title its row shows, the same file twice is one record, and
 * a file that is no Go record is not made one.
 */
import { test, assert, bundle } from "./helpers.mjs";

const { store, C, Lib, Library, state, setLang, t, tn, loadSGF, P, PM } = await bundle([
  'export { store } from "./src/web/js/data/store.js";',
  'export * as C from "./src/web/js/app/controller.js";',
  'export * as Lib from "./src/web/js/data/games.js";',
  'export * as Library from "./src/web/js/play/library.jsx";',
  'export * as P from "./src/web/js/data/settings.js";',
  'export * as PM from "./src/web/js/model/player.js";',
  'export { state } from "./src/web/js/app/store.js";',
  'export { setLang, t, tn } from "./src/web/js/i18n.js";',
  'export { loadSGF } from "./src/web/js/sgf.js";',
]);
await store.open();
setLang("en");
state.settings = { ...P.DEFAULT_SETTINGS, lang: "en", onboarded: true, experience: "player" };
state.profile = PM.newProfile();
state.engine = { kind: "offline", available: false };
const clear = () => {
  if (state.review) C.dropReview();
  for (const r of Lib.listGames()) Lib.deleteGame(r.id);
  state.toasts = [];
  state.sheet = null;
};
const GAME = "(;GM[1]FF[4]SZ[9]PB[Shusaku]PW[Gennan]RE[B+2];B[cc];W[gg]C[a note];B[gc])";
const played = (result, meta = {}) => ({ source: "game", opponent: "ai", humanColor: 1, rank: 20, result, ...meta });
const file = (name, text) => ({ name, arrayBuffer: async () => new TextEncoder().encode(text).buffer });

await test("play records: a draw is neither won nor lost, in the row, the filters and the order", () => {
  for (const result of ["Draw", "0", "Void"]) {
    assert.equal(Lib.playerWon(played(result)), null, result);
    const o = Library.outcome(played(result));
    assert.equal(o.label, C.resultText(result));
    assert.equal(o.cls, "");
    assert.deepEqual(Lib.filterGames([played(result)], { kind: "won" }).concat(Lib.filterGames([played(result)], { kind: "lost" })), []);
  }
  assert.equal(Library.outcome(played("B+R")).label, t("library.won"));
  assert.equal(Library.outcome(played("B+R", { humanColor: -1 })).label, t("library.lost"));
  assert.equal(Library.outcome(played("W+0.5", { source: "import" })).cls, "");
});

await test("play records: the search finds a game by what its row says, in every language", () => {
  const g = played("B+R");
  for (const lang of ["zh", "en", "ko", "ja"]) {
    setLang(lang);
    const title = Library.recordTitle(g);
    assert.ok(title);
    assert.deepEqual(Lib.filterGames([g], { query: title, said: Library.rowText }), [g], lang);
  }
  setLang("en");
  assert.deepEqual(Lib.filterGames([g], { query: "nobody", said: Library.rowText }), []);
});

await test("play records: the same file again opens the record that is there; a copy with other notes is its own record", async () => {
  clear();
  const first = await C.importSGFText(GAME, "castle.sgf");
  assert.equal(Lib.listGames().length, 1);
  C.dropReview();
  const again = await C.importSGFText(GAME, "castle (1).sgf");
  assert.equal(again.id, first.id);
  assert.equal(Lib.listGames().length, 1);
  assert.equal(state.review.meta.recordId, first.id, "and it is open");
  assert.ok(state.toasts.some((x) => x.message === t("import.already")));
  await C.importSGFText(GAME.replace("a note", "another note"), "castle.sgf");
  assert.equal(Lib.listGames().length, 2);
  // Several at once: what was there is counted apart, and Undo does not take it.
  const sum = await C.importSources([
    { name: "a.sgf", read: async () => GAME },
    { name: "b.sgf", read: async () => GAME.replace("Gennan", "Shuwa") },
  ]);
  assert.deepEqual([sum.imported, sum.already, sum.failed], [1, 1, 0]);
  assert.ok(!sum.ids.includes(first.id));
  assert.ok(state.toasts.some((x) => x.message.includes(tn("import.alreadyN", 1))));
});

await test("play records: files that are not Go records are refused, and files left out of a drop are said", async () => {
  clear();
  const bad = ["(;)", "(;GM[2]FF[4]SZ[8];B[d3])", "<html><script>for (;;) { b(x); } </script></html>", "\u0089PNG(;\u0000\u0001)", "(;C[hello])"];
  for (const text of bad) assert.equal(await C.importSGFText(text, "x.sgf"), null, text);
  assert.equal(Lib.listGames().length, 0);
  for (const text of ["(;GM[1])", "(;SZ[9])", "(;B[cc])", "(;AB[cc])", "(;C[intro];B[cc])"]) assert.ok(loadSGF(text).game, text);
  await C.importFiles([file("a.sgf", GAME), file("photo.png", "x"), file("notes.txt", "y")]);
  assert.equal(Lib.listGames().length, 1);
  assert.ok(state.toasts.some((x) => x.message === tn("import.leftOut", 2)));
});
