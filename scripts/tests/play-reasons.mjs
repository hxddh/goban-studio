/**
 * What the review says of its key moves, against KataGo looking longer.
 *
 * fixtures/key-moves.json.gz holds the key moves of whole games of players of
 * several ranks (moves drawn from the human-style model), each looked at
 * three times by the stronger network: as the review does (60 and 120
 * visits) and once more, 320 visits. The words come from the first two;
 * the third says whether they hold. Real analyses, so a change to a rule of
 * moment-why.js is measured here and not guessed.
 *
 * fixtures/key-moves-small.json.gz holds the same of 9x9 and 13x13 games (the
 * third look 300 visits); `unseen` are those played after the rules for small
 * boards were settled.
 *
 * An ownership map is a string, a character a point: U+0100 + (v + 1) * 100.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { Game, assert, describeMistakes, root, test } from "./helpers.mjs";
import { explainMistake } from "../../src/web/js/app/explain.js";
import { agreed, wordsOf } from "../../src/web/js/app/moment-why.js";

const read = (name) => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(root, "scripts/tests/fixtures", name))).toString("utf8"));
const GAMES = read("key-moves.json.gz");
const SMALL = read("key-moves-small.json.gz");
const COLS = "ABCDEFGHJKLMNOPQRST";
const at = (v, size) => (v === "pass" ? { pass: true } : { x: COLS.indexOf(v[0]), y: size - Number(v.slice(1)) });
const point = ([scoreLead, winrate, pv, own], size) => ({ source: "katago", scoreLead, winrate, best: at(pv.split(" ")[0], size), pv: pv.split(" ").map((v) => at(v, size)), ownership: own ? Array.from(own, (c) => (c.charCodeAt(0) - 256) / 100 - 1) : null });
const look = ([before, after], size) => ({ ...point(after, size), before: point(before, size) });

/** What is said of every key move of a game, and what the longest look finds there. */
function told({ rank = "", size = 19, moves, leads, keys }) {
  const seen = [];
  const game = new Game({ size, komi: 6.5 });
  for (const v of moves.split(" ")) {
    const { x, y } = at(v, size);
    game.play(x, y);
  }
  const all = Object.entries(keys).map(([k, looks]) => ({ k: Number(k), looks: looks.map((l) => look(l, size)) }));
  const points = leads.map(([scoreLead, winrate]) => ({ source: "katago", scoreLead, winrate }));
  // The first pass had its own maps; here the first look's stand for them.
  for (const { k, looks } of all) {
    points[k - 1] = { ...looks[0].before, ...points[k - 1] };
    points[k] = { ...looks[0], ...points[k] };
  }
  const describe = (refined) => new Map(describeMistakes(game, points, null, 99, refined, { every: true }).top.map((m) => [m.index, m]));
  const first = describe(Object.fromEntries(all.map(({ k, looks }) => [k, looks[0]])));
  const facts = (m, l) => m && explainMistake({ ...m, best: l.before.best, pv: l.before.pv }, l.before, points[m.index], { refined: l, line: game.mainLine(), size }).facts;
  const second = describe(Object.fromEntries(all.map(({ k, looks }) => [k, { ...looks[1], first: facts(first.get(k), looks[0]) }])));
  for (const { k, looks } of all) {
    const said = second.get(k);
    const deep = looks[2];
    // The second look can find that it was no mistake after all: then nothing is said of it.
    if (!said) continue;
    seen.push({ at: `${rank} #${k}`, said, longer: facts(said, deep), loss: said.move.color * (deep.before.scoreLead - deep.scoreLead) });
  }
  return seen;
}
const seen = GAMES.flatMap(told);
const holds = (s) => wordsOf(agreed(s.said.facts, s.longer)).title?.key === s.said.why.title.key;
const share = (part, of) => part.length / of.length;
const list = (l) => l.map((s) => s.at).join(", ");

await test(`what a review says: ${seen.length} key moves of ${GAMES.length} games that are shown all have a heading and a better move`, () => {
  assert.ok(seen.length >= 40, `${seen.length} key moves`);
  for (const { at, said } of seen) {
    assert.ok(said.why.title && said.why.goal, at);
  }
});

await test("what a review says: a reason holds when KataGo looks more than three times as long (nine in ten at least)", () => {
  const told = seen.filter((s) => s.said.why.clear);
  const wrong = told.filter((s) => wordsOf(agreed(s.said.facts, s.longer)).title.key !== s.said.why.title.key);
  if (process.env.REPORT) console.log(`${told.length - wrong.length}/${told.length} reasons hold; ${seen.length - told.length}/${seen.length} without one`);
  assert.ok(1 - share(wrong, told) >= 0.9, `${told.length - wrong.length} of ${told.length} hold; not: ${list(wrong)}`);
});

// (With the rules of v25 it was 28 of 81.) A third look for the others was tried: of the five reasons it added, a look of 640 visits took back two.
await test("what a review says: most key moves have a reason; the others say only what is sure", () => {
  const bare = seen.filter((s) => !s.said.why.clear);
  assert.ok(share(bare, seen) <= 0.2, `${bare.length} of ${seen.length} without a reason: ${list(bare)}`);
  assert.ok(bare.every((s) => !s.said.why.rule), "and no habit to take from it");
  const spread = seen.filter((s) => s.said.why.title.key === "why.title.spread");
  assert.ok(spread.filter((s) => !s.longer.spread).length <= 1, `said to be spread out, and found in one place: ${list(spread.filter((s) => !s.longer.spread))}`);
});

await test("what a review says: the better move and the loss are those of the longer look", () => {
  const other = seen.filter((s) => s.said.facts.best !== s.longer.best);
  assert.ok(share(other, seen) <= 0.12, `another better move: ${list(other)}`);
  const off = seen.filter((s) => Math.abs(s.loss - s.said.loss) > 2);
  assert.ok(share(off, seen) <= 0.08, `more than two points off: ${list(off)}`);
});

await test("what a review says on small boards: nine reasons in ten hold, also in the games the rules had not seen, and most key moves have one", () => {
  for (const [name, games] of [["all", SMALL], ["unseen", SMALL.filter((g) => g.unseen)]]) {
    const all = games.flatMap(told);
    const clear = all.filter((s) => s.said.why.clear);
    const good = clear.filter(holds);
    if (process.env.REPORT) console.log(`${name}: ${good.length}/${clear.length} reasons hold; ${all.length - clear.length}/${all.length} without one`);
    assert.ok(all.length >= 80, `${name}: ${all.length} key moves`);
    assert.ok(share(good, clear) >= 0.9, `${name}: ${good.length} of ${clear.length} hold`);
    assert.ok(share(clear, all) >= 0.8, `${name}: ${clear.length} of ${all.length} have a reason`);
  }
});
