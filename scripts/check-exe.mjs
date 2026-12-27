/**
 * Does the Windows program carry its icon and this version? Reads the
 * resources of the .exe (build.zig addWindowsResources):
 *   node scripts/check-exe.mjs path/to/goban-studio.exe
 */
import fs from "node:fs";

/** { types: [resource type ids], sizes: [icon sides], strings: { FileVersion, … } } of a Windows program. */
export function exeResources(b) {
  const pe = b.readUInt32LE(0x3c);
  if (b.toString("latin1", pe, pe + 4) !== "PE\0\0") throw new Error("not a Windows program");
  const first = pe + 24 + b.readUInt16LE(pe + 20);
  const sections = Array.from({ length: b.readUInt16LE(pe + 6) }, (_, i) => first + 40 * i);
  const at = sections.find((s) => b.toString("latin1", s, s + 5) === ".rsrc");
  if (at === undefined) return { types: [], sizes: [], strings: {} };
  const rva = b.readUInt32LE(at + 12);
  const base = b.readUInt32LE(at + 20);
  /** Every leaf below a directory: [path of ids, bytes]. */
  const walk = (dir, ids) => {
    const n = b.readUInt16LE(base + dir + 12) + b.readUInt16LE(base + dir + 14);
    return Array.from({ length: n }, (_, i) => base + dir + 16 + 8 * i).flatMap((e) => {
      const to = b.readUInt32LE(e + 4);
      const path = [...ids, b.readUInt32LE(e)];
      if (to & 0x80000000) return walk(to & 0x7fffffff, path);
      const from = base + b.readUInt32LE(base + to) - rva;
      return [[path, b.subarray(from, from + b.readUInt32LE(base + to + 4))]];
    });
  };
  const leaves = walk(0, []);
  const group = leaves.find(([p]) => p[0] === 14)?.[1];
  const sizes = group ? Array.from({ length: group.readUInt16LE(4) }, (_, i) => group[6 + 14 * i] || 256) : [];
  const text = leaves.find(([p]) => p[0] === 16)?.[1].toString("utf16le") || "";
  const strings = Object.fromEntries(["FileDescription", "ProductName", "FileVersion", "ProductVersion"].map((k) => [k, text.match(new RegExp(k + "\0+([^\0]+)"))?.[1] ?? null]));
  return { types: [...new Set(leaves.map(([p]) => p[0]))], sizes, strings };
}

if (process.argv[1]?.endsWith("check-exe.mjs")) {
  const { version } = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const r = exeResources(fs.readFileSync(process.argv[2]));
  console.log(JSON.stringify(r));
  const wrong = [];
  for (const n of [16, 32, 48, 256]) if (!r.sizes.includes(n)) wrong.push(`no ${n}-pixel icon`);
  if (r.strings.FileVersion !== version || r.strings.ProductVersion !== version) wrong.push(`version ${r.strings.FileVersion}, not ${version}`);
  if (r.strings.ProductName !== "Goban Studio") wrong.push("no product name");
  if (wrong.length) {
    console.error("The program's resources: " + wrong.join("; "));
    process.exit(1);
  }
}
