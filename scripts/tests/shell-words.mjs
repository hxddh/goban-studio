/**
 * Shell: headings break between words in every language (app/words.jsx).
 */
import { test, assert, fs, path, root } from "./helpers.mjs";
import { build } from "esbuild";

const out = await build({ entryPoints: [path.join(root, "src/web/js/app/words.jsx")], bundle: true, format: "esm", write: false, jsx: "automatic", jsxImportSource: "preact", logLevel: "silent", loader: { ".json": "json" } });
const { pieces } = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

await test("words: Chinese and Japanese headings are cut between words, and nothing is added to or lost from them", () => {
  assert.deepEqual(pieces("对手入门", "zh"), ["对手", "入门"]);
  for (const [text, lang] of [["从第一课开始：棋子、气和提子。", "zh"], ["今天的练习做完了", "zh"], ["あなたの番です。次の一手を選びましょう", "ja"], ["「高川格」対「坂田栄男」", "ja"]]) {
    const parts = pieces(text, lang);
    assert.equal(parts.join(""), text);
    assert.ok(parts.length > 1, text);
    for (const p of parts.slice(1)) assert.doesNotMatch(p, /^[，。、：；？！」』）]/, `${text}: a line would start with ${p}`);
    for (const p of parts.slice(0, -1)) assert.doesNotMatch(p, /[「『（]$/, `${text}: a line would end with ${p}`);
  }
  // A particle is not cut off its word.
  for (const p of pieces("対局を続ける", "ja").slice(1)) assert.doesNotMatch(p, /^[をはがにのでと]/);
});

await test("words: English and Korean are left alone", () => {
  assert.deepEqual(pieces("Play the next game", "en"), ["Play the next game"]);
  assert.deepEqual(pieces("다음 대국을 시작하세요", "ko"), ["다음 대국을 시작하세요"]);
});

await test("words: every heading of a page goes through it", () => {
  for (const dir of ["app", "play", "practice"].map((d) => path.join(root, "src/web/js", d))) {
    for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".jsx"))) {
      for (const line of fs.readFileSync(path.join(dir, f), "utf8").split("\n")) {
        if (/<h[12][ >].*\{.*<\/h[12]>/.test(line) && !/slot-title|section-title|sr-only/.test(line)) assert.match(line, /<Words/, `${f}: ${line.trim()}`);
      }
    }
  }
});
