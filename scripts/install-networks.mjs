/**
 * Put the two larger KataGo networks into a packaged app, for the packages a
 * person installs from (the .dmg and the .msi). The .zip the in-app updater
 * fetches goes without them: the app copies them into its own data at the
 * first launch (src/models.zig importBundled), where an update leaves them.
 *
 * The addresses, sizes and SHA-256 are the ones the app itself downloads by,
 * read from src/models.zig; a file that does not match is never installed.
 *
 * Usage: node scripts/install-networks.mjs <package-root> <download-folder>
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/** The pinned networks: [{ file, url, size, sha256 }]. */
export function pinnedNetworks(source = fs.readFileSync(path.join(root, "src", "models.zig"), "utf8")) {
  const out = [];
  for (const m of source.matchAll(/\.file = "([^"]+)",\s*\.name = "[^"]+",\s*\.url = "(https:[^"]+)",\s*\.sha256 = "([0-9a-f]{64})",\s*\.size = ([\d_]+)/g)) {
    out.push({ file: m[1], url: m[2], sha256: m[3], size: Number(m[4].replace(/_/g, "")) });
  }
  return out;
}

/** Where a package keeps them: beside the engine's own network (src/engine.zig networksDir). */
export function networksDir(packageRoot) {
  const resources = packageRoot.endsWith(".app") ? path.join(packageRoot, "Contents", "Resources") : path.join(packageRoot, "resources");
  return path.join(resources, "frontend", "dist", "engine", "networks");
}

const sha256 = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

async function fetchNetwork(net, folder) {
  const file = path.join(folder, net.file);
  if (fs.existsSync(file) && fs.statSync(file).size === net.size && sha256(file) === net.sha256) return file;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(net.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
      break;
    } catch (e) {
      if (attempt >= 5) throw new Error(`${net.url}: ${e.message}`);
      await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    }
  }
  if (fs.statSync(file).size !== net.size || sha256(file) !== net.sha256) {
    fs.rmSync(file);
    throw new Error(`${net.url} is not the pinned file`);
  }
  return file;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [packageRoot, folder] = process.argv.slice(2);
  if (!packageRoot || !folder || !fs.existsSync(path.dirname(networksDir(packageRoot)))) {
    console.error("usage: node scripts/install-networks.mjs <package-root> <download-folder>");
    process.exit(2);
  }
  const nets = pinnedNetworks();
  if (nets.length !== 2) throw new Error(`src/models.zig pins ${nets.length} networks, not 2`);
  fs.mkdirSync(folder, { recursive: true });
  const dir = networksDir(packageRoot);
  fs.mkdirSync(dir, { recursive: true });
  for (const net of nets) {
    fs.copyFileSync(await fetchNetwork(net, folder), path.join(dir, net.file));
    console.log(`${net.file} (${net.size} bytes) → ${dir}`);
  }
}
