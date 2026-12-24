/**
 * Makes the whole-board questions (src/web/js/content/whole-board.json):
 * a position, three or four lettered points, one of them clearly best.
 *
 *   node scripts/make-whole-board.mjs games  | check | write   (in this order)
 *     --katago <file> --net <shipped> --strong <b18> --human <b18 human>
 *     --work <folder>   where the steps keep what they found (they go on from it)
 *
 *   games   the human-style network plays both sides at five ranks; the
 *           shipped network looks at every position, and explain.js picks the
 *           moves worth studying, as the review does.
 *   check   for each: the lettered points are the better move, the move
 *           played and what people of about that rank also play there. Each
 *           is searched on its own by both networks. A question is kept only
 *           when the better move leads every other by MARGIN points for both,
 *           and the strong network itself finds nothing much better.
 *   write   theme (whole-board.js wholeTheme, the one the review uses), grade
 *           (how often the human-style network finds the answer at each
 *           rank), reason (only when both networks give the same kind) and
 *           the file.
 *
 * `--easy yes` makes questions for beginners (EASY below); `--batch n` adds
 * games to those before. A released question keeps its id and its points.
 *
 * The networks are not in the repository (docs/whole-board.md names them).
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { Game, coordLabel } from "../src/web/js/rules.js";
import { parseVertex } from "../src/web/js/katago.js";
import { describeMistakes, explainMistake } from "../src/web/js/app/explain.js";
import { agreed } from "../src/web/js/app/moment-why.js";
import { packMoves, wholeTheme } from "../src/web/js/play/whole-board.js";

const SIZE = 19;
const KOMI = 6.5;
/** Points the answer must lead every other choice by, for each network. */
export const MARGIN = 3;
/** The strong network's own best move may be at most this much better than the answer. */
const NEAR_BEST = 1.5;
const GAMES = { rank_12k: 8, rank_8k: 10, rank_5k: 10, rank_2k: 10, rank_1d: 10 };
const LENGTH = 130;
const FINDERS = ["rank_15k", "rank_10k", "rank_5k", "rank_1k", "rank_3d", "rank_20k"];
// `--easy yes`: questions for beginners. Games of beginners, a wider lead, and only those whose answer they more often than not see.
const EASY = { games: { rank_20k: 10, rank_18k: 8, rank_15k: 8 }, margin: 5, sees: 0.5 };
const VISITS = { look: 24, small: 150, strong: 40 };

const [step, ...rest] = process.argv.slice(2);
const opt = Object.fromEntries(rest.reduce((a, v, i) => (v.startsWith("--") ? [...a, [v.slice(2), rest[i + 1]]] : a), []));
const file = (n) => path.join(opt.work, n);

function engine(args, threads) {
  const cfg = file(`engine-${args.length}-${path.basename(args[1])}.cfg`);
  fs.writeFileSync(cfg, `numAnalysisThreads=${threads}\nnumSearchThreadsPerAnalysisThread=1\nnnMaxBatchSize=${threads}\nreportAnalysisWinratesAs=BLACK\nanalysisPVLen=8\nlogToStderr=false\nlogAllRequests=false\nlogDir=${opt.work}/log\n`);
  const p = spawn(opt.katago, ["analysis", ...args, "-config", cfg], { env: { ...process.env, APPIMAGE_EXTRACT_AND_RUN: "1" } });
  p.stderr.resume();
  p.on("exit", (code) => code && process.exit(1));
  const waiting = new Map();
  let id = 0;
  readline.createInterface({ input: p.stdout }).on("line", (l) => {
    const j = JSON.parse(l);
    if (j.error) throw new Error(l);
    waiting.get(j.id)?.(j);
    waiting.delete(j.id);
  });
  return {
    ask: (moves, maxVisits, more = {}) =>
      new Promise((resolve) => {
        const q = { id: String(++id), rules: "japanese", komi: KOMI, boardXSize: SIZE, boardYSize: SIZE, maxVisits, moves, ...(moves.length ? {} : { initialPlayer: "B" }), ...more };
        waiting.set(q.id, resolve);
        p.stdin.write(JSON.stringify(q) + "\n");
      }),
    stop: () => p.kill(),
  };
}

const point = (v) => parseVertex(v, SIZE);
const label = (m) => coordLabel(m.x, m.y, SIZE);
/** KataGo's report as the app reads it. */
function read(j) {
  const moves = j.moveInfos.map((m) => ({ ...point(m.move), visits: m.visits, scoreLead: m.scoreLead, order: m.order, pv: m.pv.map(point) })).sort((a, b) => a.order - b.order);
  return { source: "katago", moves, scoreLead: j.rootInfo.scoreLead, best: moves[0], pv: moves[0]?.pv || [], ownership: j.ownership?.map((v) => Math.round(v * 100) / 100) };
}

export function replay(moves) {
  const g = new Game({ size: SIZE, komi: KOMI });
  for (const [, v] of moves) g.play(point(v).x, point(v).y);
  return g;
}

// `--batch n`: games beside those of the batches before, with their own numbers and moves.
const easy = opt.easy === "yes";
const margin = easy ? EASY.margin : MARGIN;
const batch = Number(opt.batch || 0);
const FIRST = batch * 100;
let seed = 20270122 + batch * 7919;
const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;

async function games() {
  const human = engine(["-model", opt.net, "-human-model", opt.human], 4);
  const jobs = Object.entries(easy ? EASY.games : GAMES).flatMap(([rank, n]) => Array.from({ length: batch && !easy ? 8 : n }, () => rank));
  const played = await Promise.all(
    jobs.map(async (rank) => {
      const g = new Game({ size: SIZE, komi: KOMI });
      const moves = [];
      while (moves.length < LENGTH) {
        const { humanPolicy } = await human.ask(moves, 1, { includePolicy: true, overrideSettings: { humanSLProfile: rank } });
        const from = [];
        for (let i = 0; i < SIZE * SIZE; i++) if (humanPolicy[i] > 0.003) from.push([i, humanPolicy[i]]);
        let r = from.reduce((s, c) => s + c[1], 0) * random();
        const pick = from.find((c) => (r -= c[1]) <= 0) || from[0];
        if (!pick) break;
        const at = { x: pick[0] % SIZE, y: Math.floor(pick[0] / SIZE) };
        const colour = g.turn > 0 ? "B" : "W";
        if (!g.play(at.x, at.y).ok) break;
        moves.push([colour, label(at)]);
      }
      return { rank, moves };
    }),
  );
  human.stop();
  console.log("games", played.length);
  const small = engine(["-model", opt.net], 4);
  const found = [];
  await Promise.all(
    played.map(async ({ rank, moves }, n) => {
      const points = await Promise.all(Array.from({ length: moves.length + 1 }, async (_, i) => read(await small.ask(moves.slice(0, i), VISITS.look, { includeOwnership: true }))));
      const g = replay(moves);
      for (const colour of [1, -1])
        for (const m of describeMistakes(g, points, colour, 10).top)
          if (!m.decided && m.loss >= 4 && m.index > 6) found.push({ id: `g${FIRST + n}-${m.index}`, rank, moves: moves.slice(0, m.index - 1), played: label(m.move), best: label(m.best), loss: m.loss });
      console.log("read", n, found.length);
    }),
  );
  small.stop();
  const before = batch && fs.existsSync(file("found.json")) ? JSON.parse(fs.readFileSync(file("found.json"), "utf8")) : [];
  fs.writeFileSync(file("found.json"), JSON.stringify([...before, ...found]));
}

/** The better move, the move played, and up to five points people also play there, none of those beside another. */
function lettered(q, best, policies) {
  const out = [best, point(q.played)];
  const mean = Array.from({ length: SIZE * SIZE }, (_, i) => policies.reduce((s, p) => s + Math.max(0, p[i]), 0));
  const far = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) >= 2;
  if (label(out[0]) === label(out[1])) return null;
  for (const [i] of mean.map((v, k) => [k, v]).sort((a, b) => b[1] - a[1]).slice(0, 25)) {
    const p = { x: i % SIZE, y: Math.floor(i / SIZE) };
    if (out.length < 7 && out.every((o) => far(o, p))) out.push(p);
  }
  return out.map(label);
}

/** Kinds are kept level, and no game gives more than this many. */
const PER_GAME = 9;
const PER_THEME = 90;
const kindOf = (q, best) => wholeTheme({ size: SIZE, best: point(best), played: point(q.played), last: point(q.moves.at(-1)[1]) });

async function check() {
  const found = JSON.parse(fs.readFileSync(file("found.json"), "utf8"));
  const log = file("checked.jsonl");
  const done = fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  const seen = new Set(done.map((q) => q.id));
  const have = {};
  const count = (q) => !q.no && (have[kindOf(q, q.choices[0])] = (have[kindOf(q, q.choices[0])] || 0) + 1);
  done.forEach(count);
  const keep = (o) => {
    fs.appendFileSync(log, JSON.stringify(o) + "\n");
    count(o);
  };
  // One game after another gives its next question, so an early stop still has all ranks.
  const turn = new Map();
  const order = found.map((q) => { const g = q.id.split("-")[0]; const k = turn.get(g) || 0; turn.set(g, k + 1); return [k, q]; }).sort((a, b) => a[0] - b[0]).map(([, q]) => q).filter((q) => !seen.has(q.id));
  // The commonest kind last, and only until there are enough of it.
  const local = (q) => kindOf(q, q.best) === "local";
  order.sort((a, b) => local(a) - local(b));
  const small = engine(["-model", opt.net], 3);
  const human = engine(["-model", opt.net, "-human-model", opt.human], 2);
  const strong = engine(["-model", opt.strong], 4);
  let kept = 0;
  const one = async (q) => {
    if (have[kindOf(q, q.best)] > PER_THEME + 20) return;
    const c = q.moves.length % 2 ? -1 : 1;
    const colour = c > 0 ? "B" : "W";
    const policies = await Promise.all(FINDERS.map(async (r) => (await human.ask(q.moves, 1, { includePolicy: true, overrideSettings: { humanSLProfile: r } })).humanPolicy));
    // The answer is the deeper look's, not the one the game was read with.
    const smallRoot = read(await small.ask(q.moves, VISITS.small, { includeOwnership: true }));
    if (smallRoot.best.pass) return keep({ id: q.id, no: "pass" });
    let choices = lettered(q, smallRoot.best, policies);
    if (!choices) return keep({ id: q.id, no: "same" });
    // Whether a beginner sees it can be asked before anything is searched.
    const share = (k, list) => { const p = list.map((v) => Math.max(0, policies[k][point(v).y * SIZE + point(v).x])); return p[0] / (p.reduce((x, y) => x + y, 0) || 1); };
    if (easy && share(0, choices.slice(0, 4)) < EASY.sees) return keep({ id: q.id, no: "hard" });
    const after = async (e, visits, list) => Promise.all(list.map(async (v) => read(await e.ask([...q.moves, [colour, v]], visits, { includeOwnership: true }))));
    const s = await after(small, VISITS.small, choices);
    // A point people play that is nearly as good as the answer is no wrong choice: it is left out.
    let room = 4;
    const fits = choices.map((_, i) => (i === 0 || c * (s[0].scoreLead - s[i].scoreLead) >= margin) && room-- > 0);
    if (!fits[1] || fits.filter(Boolean).length < 3) return keep({ id: q.id, no: "small" });
    choices = choices.filter((_, i) => fits[i]);
    const sm = s.filter((_, i) => fits[i]);
    // The answer and the move played first: most that fail, fail here.
    const two = await after(strong, VISITS.strong, choices.slice(0, 2));
    if (c * (two[0].scoreLead - two[1].scoreLead) < margin) return keep({ id: q.id, no: "strong" });
    const root = read(await strong.ask(q.moves, VISITS.strong, { includeOwnership: true }));
    if (c * (root.scoreLead - two[0].scoreLead) > NEAR_BEST) return keep({ id: q.id, no: "better" });
    const st = [...two, ...(await after(strong, VISITS.strong, choices.slice(2)))];
    const behind = st.map((a) => c * (st[0].scoreLead - a.scoreLead));
    const good = choices.map((_, i) => i === 0 || behind[i] >= margin);
    if (!good[1] || good.filter(Boolean).length < 3) return keep({ id: q.id, no: "strong" });
    const pick = (a) => a.filter((_, i) => good[i]);
    const slim = (a) => ({ ...a, moves: a.moves.slice(0, 3) });
    const at = (v) => point(v).y * SIZE + point(v).x;
    keep({
      ...q,
      choices: pick(choices),
      behind: pick(behind).map((v) => Math.round(v * 10) / 10),
      behindSmall: pick(sm.map((a) => Math.round(c * (sm[0].scoreLead - a.scoreLead) * 10) / 10)),
      lines: pick(st).map((a) => a.pv.slice(0, 5).map((m) => (m.pass ? "pass" : label(m)))),
      finds: FINDERS.map((_, k) => { const p = pick(choices).map((v) => Math.max(0, policies[k][at(v)])); return Math.round((p[0] / (p.reduce((x, y) => x + y, 0) || 1)) * 100) / 100; }),
      strong: { before: slim(root), after: slim(pick(st)[1]) },
      small: { before: slim(smallRoot), after: slim(pick(sm)[1]) },
    });
    console.log("kept", ++kept, q.id);
  };
  const queue = order.slice();
  await Promise.all(Array.from({ length: 5 }, async () => { for (let q = queue.shift(); q; q = queue.shift()) await one(q); }));
  for (const e of [small, human, strong]) e.stop();
}

/** What a question may say about why, found the same by both networks (moment-why.js), or nothing. */
function reason(q, game, answer, played) {
  const node = game.current;
  const c = game.turn;
  const next = replay([...q.moves, [c > 0 ? "B" : "W", q.played]]);
  const why = (e) => {
    const m = { index: q.moves.length + 1, node: next.current, move: { ...played, color: c }, best: answer, pv: [answer, ...(e.before.best && label(e.before.best) === q.choices[0] ? e.before.pv.slice(1) : [])], before: node, loss: q.behind[1] };
    return explainMistake(m, e.before, e.after, { refined: e.after, size: SIZE }).why;
  };
  const w = agreed(why(q.strong), why(q.small), answer, SIZE);
  return w.clear ? { why: w.stake, ...(w.goal ? { aim: w.goal } : {}), ...(w.rule ? { rule: w.rule } : {}) } : {};
}

/**
 * How often the human-style network finds the answer among the points: the
 * first level whose players mostly do. 20 kyu was not asked for the first
 * 304, so none of them is called level 1.
 */
const gradeOf = ([k15, k10, k5, , , k20]) => (k20 >= 0.7 ? 1 : k15 >= 0.7 ? 2 : k10 >= 0.5 ? 3 : k5 >= 0.5 ? 4 : 5);
const PER_THEME_EASY = 40;
const FILE = new URL("../src/web/js/content/whole-board.json", import.meta.url);
const checkedIn = (dir) => fs.readFileSync(path.join(dir, "checked.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((q) => !q.no);
const lead = (q) => Math.min(...q.behind.slice(1), ...q.behindSmall.slice(1));

/**
 * Questions once released keep their id and what they ask; only their level
 * may change (`--graded <folder>`: where they were checked). New ones come after them.
 */
function write() {
  const released = JSON.parse(fs.readFileSync(FILE, "utf8"));
  if (opt.graded) {
    const finds = new Map(checkedIn(opt.graded).map((q) => [packMoves(q.moves.map(([, v]) => point(v))), q.finds]));
    for (const q of released) if (finds.has(q.moves)) q.grade = gradeOf(finds.get(q.moves));
  }
  const asked = new Set(released.map((q) => q.moves));
  const kept = checkedIn(opt.work);
  const out = [];
  const perGame = {};
  const perTheme = {};
  const seen = new Set();
  // The clearest first: where the answer leads by most of what both networks say.
  for (const q of kept.sort((a, b) => lead(b) - lead(a))) {
    const g = q.id.split("-")[0];
    const game = replay(q.moves);
    const answer = point(q.choices[0]);
    const theme = wholeTheme({ size: SIZE, best: answer, played: point(q.played), last: game.current.move });
    const moves = packMoves(q.moves.map(([, v]) => point(v)));
    // The same place asked a few moves later is the same question.
    const n = q.moves.length;
    if (asked.has(moves) || [...seen].some((k) => { const [kg, kb, kn] = k.split(" "); return kg === g && kb === q.choices[0] && Math.abs(kn - n) < 30; })) continue;
    if ((perGame[g] || 0) >= PER_GAME || (perTheme[theme] || 0) >= (easy ? PER_THEME_EASY : PER_THEME)) continue;
    seen.add(`${g} ${q.choices[0]} ${n}`);
    perGame[g] = (perGame[g] || 0) + 1;
    perTheme[theme] = (perTheme[theme] || 0) + 1;
    out.push({ theme, grade: gradeOf(q.finds), moves, choices: q.choices, behind: q.behind, lines: q.lines, ...reason(q, game, answer, point(q.played)), finds: q.finds });
  }
  // From the easiest found to the hardest; the ids are the player's records' names, so they never change once released.
  out.sort((a, b) => a.grade - b.grade || b.finds[2] - a.finds[2]);
  const list = [...released, ...out.map(({ finds: _, ...q }, i) => ({ id: `whole-${String(released.length + i + 1).padStart(3, "0")}`, ...q }))];
  fs.writeFileSync(opt.out || FILE, `[\n${list.map((q) => JSON.stringify(q)).join(",\n")}\n]\n`);
  const count = (k) => JSON.stringify(list.reduce((n, q) => ({ ...n, [q[k]]: (n[q[k]] || 0) + 1 }), {}));
  console.log(`whole-board questions: ${list.length} (${out.length} new of ${kept.length} kept) · grades ${count("grade")} · kinds ${count("theme")} · with a reason ${list.filter((q) => q.why).length}`);
}

if (step === "games") await games();
if (step === "check") await check();
if (step === "write") write();
