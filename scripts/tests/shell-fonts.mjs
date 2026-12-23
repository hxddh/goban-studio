/**
 * Shell: the heading fonts of the package (src/web/fonts, scripts/make-fonts.py)
 * have every character the interface's strings and the content's titles use, in
 * the three languages that need one; a missing one would show in another face
 * in the middle of a heading. Run make-fonts.py again when this fails.
 */
import { test, assert, fs, path, root } from "./helpers.mjs";

const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const CJK = /[\u2014\u2018\u2019\u201c\u201d\u2026\u3000-\u30ff\u3400-\u9fff\uac00-\ud7af\uff00-\uffef]/g;

await test("shell fonts: the stylesheet's faces are in the package, under their licence", () => {
  const files = [...read("src/web/styles.css").matchAll(/url\("(fonts\/[^"]+)"\)/g)].map((m) => m[1]);
  assert.equal(files.length, 5);
  for (const f of files) assert.equal(fs.readFileSync(path.join(root, "src/web", f)).toString("latin1", 0, 4), "wOF2", f);
  assert.match(read("src/web/fonts/OFL.txt"), /SIL OPEN FONT LICENSE Version 1\.1/);
  assert.match(read("scripts/sync-dist.mjs"), /Goban-Serif-OFL\.txt/);
});

await test("shell fonts: every character of the interface's strings and the content's titles has a glyph", async () => {
  const have = JSON.parse(read("scripts/assets/serif-chars.json"));
  for (const lang of ["zh", "ja", "ko"]) {
    let text = read(`src/web/js/content-lazy/strings-${lang}.json`);
    const walk = (x) => {
      if (!x || typeof x !== "object") return;
      for (const [k, v] of Object.entries(x)) {
        if (["title", "blackName", "whiteName"].includes(k) && v && typeof v === "object") text += v[lang] || "";
        walk(v);
      }
    };
    // (From the sources: the built files leave the titles in the start-up script.)
    for (const name of ["course", "problems", "classics"]) walk({ ...(await import(`../../src/web/js/content/${name}.js`)) });
    const missing = [...new Set(text.match(CJK) || [])].filter((c) => !have[lang].includes(c));
    // (U+00B7 and the Latin letters are the Latin face's.)
    assert.deepEqual(missing.filter((c) => !/[—‘’“”…]/.test(c)), [], `${lang}: run scripts/make-fonts.py`);
  }
});
