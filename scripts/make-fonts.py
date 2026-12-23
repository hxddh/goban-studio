#!/usr/bin/env python3
"""Make the heading fonts in src/web/fonts (docs/design.md §2).

Run by hand, only when a font package or the character lists change; the
results are committed. Needs `pip install fonttools brotli` and four npm
packages (SIL Open Font License 1.1), unpacked into one directory:

    npm pack @fontsource/source-serif-4@5.3.2 @fontsource/noto-serif-sc@5.3.2 \
             @fontsource/noto-serif-jp@5.3.2 @fontsource/noto-serif-kr@5.3.2
    python3 scripts/make-fonts.py <directory of the .tgz files>

One Latin face for the four languages (regular for years, semibold for
headings) and one semibold face each for Chinese, Japanese and Korean, cut
to the national standard's everyday characters: GB 2312 level 1, JIS X 0208
level 1 with kana, KS X 1001 hangul — and whatever else the interface's own
strings (src/web/js/content-lazy, so run `npm run build` first) and the
content's titles use. A character outside them falls back to the system's
serif. scripts/tests/shell-fonts.mjs checks the headings are covered,
from the list of characters this writes to scripts/assets/serif-chars.json.
"""
import glob, json, os, re, subprocess, sys, tarfile, tempfile
from fontTools import merge, subset
from fontTools.ttLib import TTFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OUT = os.path.join(ROOT, "src/web/fonts")
CJK = re.compile(r"[\u2014\u2018\u2019\u201c\u201d\u2026\u3000-\u30ff\u3400-\u9fff\uac00-\ud7af\uff00-\uffef]")
ENC = {"sc": ("gb2312", 0xB0, 0xD8), "jp": ("euc_jp", 0xB0, 0xD0), "kr": ("euc_kr", 0xB0, 0xC9)}
LANG = {"sc": "zh", "jp": "ja", "kr": "ko"}


def standard(which):
    codec, a, b = ENC[which]
    out = set()
    for row in list(range(0xA1, 0xAA)) + list(range(a, b)):
        for cell in range(0xA1, 0xFF):
            try:
                out.add(bytes([row, cell]).decode(codec))
            except UnicodeDecodeError:
                pass
    return {c for c in out if len(c) == 1 and CJK.match(c)}


def used(which):
    """The interface's strings in this language, and the titles of the content."""
    lazy = os.path.join(ROOT, "src/web/js/content-lazy")
    with open(os.path.join(lazy, f"strings-{LANG[which]}.json"), encoding="utf-8") as f:
        text = f.read()

    def walk(x):
        nonlocal text
        if isinstance(x, dict):
            for k, v in x.items():
                if k in ("title", "blackName", "whiteName", "goalText") and isinstance(v, dict):
                    text += str(v.get(LANG[which], ""))
                walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)

    # From the sources: the built files leave the titles in the start-up script.
    dump = 'Promise.all(["course","problems","classics"].map((n) => import(`./src/web/js/content/${n}.js`))).then((m) => process.stdout.write(JSON.stringify(m)))'
    walk(json.loads(subprocess.run(["node", "-e", dump], cwd=ROOT, check=True, capture_output=True).stdout))
    return set(CJK.findall(text))


def rename(font, family):
    keep = {0, 13, 14}
    name = font["name"]
    name.names = [n for n in name.names if n.nameID in keep]
    for i, v in ((1, family), (2, "Regular"), (4, family), (6, family.replace(" ", ""))):
        name.setName(v, i, 3, 1, 0x409)


def cut(path, chars):
    font = TTFont(path)
    have = chars & {chr(c) for c in font.getBestCmap()}
    if not have:
        return None
    o = subset.Options(layout_features=[], hinting=False, notdef_outline=True, name_IDs=[0, 13, 14], drop_tables=["BASE", "STAT", "GSUB", "GPOS", "GDEF", "vhea", "vmtx", "prep", "gasp"])
    s = subset.Subsetter(o)
    s.populate(text="".join(have))
    s.subset(font)
    return font


def save(font, family, file):
    rename(font, family)
    font.flavor = "woff2"
    path = os.path.join(OUT, file)
    font.save(path)
    print(f"{file}: {len(font.getBestCmap())} characters, {os.path.getsize(path) / 1024:.0f} KB")


def main(src):
    os.makedirs(OUT, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for tgz in glob.glob(os.path.join(src, "*.tgz")):
            with tarfile.open(tgz) as t:
                t.extractall(os.path.join(tmp, os.path.basename(tgz)), filter="data")
        files = lambda pkg, tail: sorted(glob.glob(f"{tmp}/fontsource-{pkg}-[0-9]*/package/files/{pkg}-{tail}"))
        for weight in ("400", "600"):
            f = TTFont(files("source-serif-4", f"latin-{weight}-normal.woff2")[0])
            o = subset.Options(layout_features=["kern", "tnum", "lnum", "liga", "mark"], hinting=False, name_IDs=[0, 13, 14], drop_tables=["STAT", "prep", "gasp"])
            s = subset.Subsetter(o)
            s.populate(unicodes=f.getBestCmap().keys())
            s.subset(f)
            save(f, "Goban Serif", f"goban-serif-{weight}.woff2")
        listed = {}
        for which in ENC:
            chars = standard(which) | used(which)
            parts, seen = [], set()
            for i, path in enumerate(files(f"noto-serif-{which}", "*600-normal.woff2")):
                f = cut(path, chars - seen)
                if f is None:
                    continue
                seen |= {chr(c) for c in f.getBestCmap()}
                f.flavor = None
                part = os.path.join(tmp, f"{which}-{i}.ttf")
                f.save(part)
                parts.append(part)
            save(merge.Merger().merge(parts), f"Goban Serif {which.upper()}", f"goban-serif-{which}.woff2")
            listed[LANG[which]] = "".join(sorted(seen))
            missing = used(which) - seen
            if missing:
                print("  not in the font:", "".join(sorted(missing)))
        with open(os.path.join(ROOT, "scripts/assets/serif-chars.json"), "w", encoding="utf-8") as f:
            json.dump(listed, f, ensure_ascii=False, indent=1)
            f.write("\n")


main(sys.argv[1])
