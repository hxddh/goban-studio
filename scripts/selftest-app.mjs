/**
 * Launch a packaged Goban Studio and wait for the page's self-test report.
 *
 * The report is written by the real WebView after it has initialized the
 * native bridge, run KataGo's analysis on 9×9 and 19×19, and chosen a move
 * in a handicap game, and checked that analysis runs off the UI thread
 * (async, streaming, incremental, cancellable). This is the step that
 * distinguishes "the executable linked" from "the app a player double-clicks
 * actually starts".
 *
 * The optional downloads are exercised too, end to end against the
 * pinned KataGo URLs (human model 99 MB from GitHub, stronger network 98 MB
 * from media.katagotraining.org:
 * seconds on a GitHub-hosted runner), into a temporary models folder that
 * is deleted afterwards. GOBAN_SELFTEST_MODELS=0 skips them (offline runs).
 *
 * Usage: node scripts/selftest-app.mjs <path-to-executable>
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

const exe = process.argv[2];
if (!exe || !fs.existsSync(exe)) {
  console.error("selftest: missing executable:", exe || "(none)");
  process.exit(1);
}

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "goban-selftest-"));
const reportPath = path.join(temp, "report.json");
const withModels = process.env.GOBAN_SELFTEST_MODELS !== "0";
const modelsDir = path.join(temp, "models");
// The self-test's user path (check userPath) plays a game and opens a
// lesson, a problem and a classic: in a profile of its own, never the
// runner's or a person's.
const dataDir = path.join(temp, "data");
// Below the workflow step's 10-minute limit, so a stall is reported here.
const timeoutMs = Number(process.env.GOBAN_SELFTEST_TIMEOUT_MS || (withModels ? 480000 : 180000));
const child = spawn(path.resolve(exe), [], {
  cwd: path.dirname(path.resolve(exe)),
  env: {
    ...process.env,
    GOBAN_SELFTEST_OUT: reportPath,
    GOBAN_SELFTEST_MODELS: withModels ? "1" : "0",
    GOBAN_MODELS_DIR: modelsDir,
    GOBAN_DATA_DIR: dataDir,
  },
  stdio: "inherit",
});

let exited = null;
child.on("exit", (code, signal) => {
  exited = { code, signal };
});

const deadline = Date.now() + timeoutMs;
let report = null;
while (Date.now() < deadline) {
  if (fs.existsSync(reportPath)) {
    try {
      report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
      break;
    } catch {
      // The writer may be midway through the file; try again next tick.
    }
  }
  if (exited) break;
  await new Promise((resolve) => setTimeout(resolve, 200));
}

// A package that carries the two larger networks (the .dmg, the .msi) moves
// them into the app's data by itself at the first launch (src/models.zig
// importBundled): both must arrive, whole, without the page asking.
const carried = findNetworks(path.resolve(exe));
let missingNetworks = [];
if (carried.length && report && !exited) {
  const arrived = ({ file, size }) => fs.existsSync(path.join(modelsDir, file)) && fs.statSync(path.join(modelsDir, file)).size === size;
  const until = Date.now() + 120000;
  while (!exited && !carried.every(arrived) && Date.now() < until) await new Promise((resolve) => setTimeout(resolve, 500));
  missingNetworks = carried.filter((n) => !arrived(n)).map((n) => n.file);
}

/** The networks in the package the executable belongs to: [{ file, size }]. */
function findNetworks(from) {
  for (let dir = path.dirname(from), k = 0; k < 3; k++, dir = path.dirname(dir)) {
    for (const resources of ["Resources", "resources"]) {
      const folder = path.join(dir, resources, "frontend", "dist", "engine", "networks");
      if (fs.existsSync(folder)) return fs.readdirSync(folder).map((file) => ({ file, size: fs.statSync(path.join(folder, file)).size }));
    }
  }
  return [];
}

/**
 * Windows: where the app's window is, and the part of the screen it may
 * use. The window must lie inside it: on a small screen its foot, with a
 * game's buttons, was under the taskbar (scripts/patch-sdk.mjs). Then the
 * window is asked to be tiny, to read the smallest size it accepts.
 */
function windowPlace(pid) {
  const ps = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System; using System.Runtime.InteropServices;
public struct R { public int L, T, R2, B; }
public static class W {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int t, uint f);
}
"@
[void][W]::SetProcessDPIAware()
$h = (Get-Process -Id ${pid}).MainWindowHandle
$a = [System.Windows.Forms.Screen]::FromHandle($h).WorkingArea
$r = New-Object R; [void][W]::GetWindowRect($h, [ref]$r)
[void][W]::SetWindowPos($h, [IntPtr]::Zero, 0, 0, 100, 100, 0x16)
$m = New-Object R; [void][W]::GetWindowRect($h, [ref]$m)
@{ handle = [int64]$h; area = @($a.Left, $a.Top, $a.Right, $a.Bottom); window = @($r.L, $r.T, $r.R2, $r.B); smallest = @(($m.R2 - $m.L), ($m.B - $m.T)) } | ConvertTo-Json -Compress`;
  const run = spawnSync("powershell", ["-NoProfile", "-Command", ps], { encoding: "utf8", timeout: 60000 });
  try {
    return JSON.parse(run.stdout.trim().split(/\r?\n/).pop());
  } catch {
    return { error: (run.stderr || run.stdout || String(run.error || "no output")).slice(0, 600) };
  }
}
let windowTrouble = null;
if (process.platform === "win32" && report && !exited) {
  const place = windowPlace(child.pid);
  console.log("selftest: window " + JSON.stringify(place));
  if (place.error || !place.handle) windowTrouble = `the window could not be measured: ${place.error || "no window handle"}`;
  else {
    const [l, t, r, b] = place.area;
    const [wl, wt, wr, wb] = place.window;
    if (wl < l || wt < t || wr > r || wb > b) windowTrouble = `the window (${place.window}) is not inside the screen's work area (${place.area})`;
    else if (place.smallest[0] > r - l || place.smallest[1] > b - t) windowTrouble = `the smallest window (${place.smallest}) does not fit the work area (${place.area})`;
    // The declared window is 900 high: on a taller screen this says nothing about a small one.
    if (b - t >= 900) console.log(`::warning title=small screen::the runner's work area is ${r - l}×${b - t}; the window was not checked on a small screen`);
  }
}

// The app must quit when asked (SIGTERM → [NSApp terminate:] on macOS,
// where the page first gets a bounded chance to flush its writes). A quit
// that does not finish within 15 s is a failure, reported as such, and the
// process is then killed so the step never hangs.
let quitStuck = false;
if (!exited) {
  child.kill();
  const until = Date.now() + 15000;
  while (!exited && Date.now() < until) await new Promise((resolve) => setTimeout(resolve, 100));
  if (!exited) {
    quitStuck = true;
    child.kill("SIGKILL");
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  // Give WebView2 / WKWebView a moment to tear down before the next step.
  await new Promise((resolve) => setTimeout(resolve, 500));
}

// The downloaded networks and the test's profile never outlive the test.
fs.rmSync(modelsDir, { recursive: true, force: true });
fs.rmSync(dataDir, { recursive: true, force: true });

if (quitStuck) {
  console.error("selftest: the packaged app did not quit within 15 s of SIGTERM");
  process.exit(1);
}

if (!report) {
  console.error("selftest: no report from the packaged app");
  const progress = reportPath + ".progress";
  if (fs.existsSync(progress)) console.error("selftest: last progress mark:\n" + fs.readFileSync(progress, "utf8"));
  process.exit(1);
}

if (windowTrouble) {
  console.error("selftest: " + windowTrouble);
  process.exit(1);
}
if (missingNetworks.length) {
  console.error("selftest: the package's networks did not reach the app's data:", missingNetworks.join(", "));
  process.exit(1);
}
if (carried.length) console.log(`selftest: ${carried.length} networks moved in from the package`);

const checks = report.checks || {};
const failed = Object.entries(checks).filter(([, value]) => value !== true).map(([key]) => key);
// analyze19/analyze9/handicapMove: KataGo answers on both board sizes and
// plays in a handicap game. async/stream/incremental/cancel: the search
// runs off the UI thread (no frame gap ≥ 250 ms), reports partial results,
// re-syncs a one-move change with one `play`, and stops within 1 s.
// languages/localFiles: the app's own files read from the package;
// userPath: a language change, a lesson, a problem, a classic, the
// explorer, a move and its review, each read back from the page
// (report.userPath has every step).
// modelsResume/modelsHuman/modelsStrong/modelsLine/modelsRemove: the pinned
// downloads stop, resume, verify, run on their own KataGo processes and are
// removed again.
const required = ["bridge", "ui", "analyze19", "analyze9", "handicapMove", "async", "stream", "incremental", "cancel", "menus", "languages", "localFiles", "userPath"];
if (withModels) required.push("modelsResume", "modelsHuman", "modelsStrong", "modelsLine", "modelsRemove");
const ok = report.ok === true && report.boardSize === 19 && required.every((k) => checks[k] === true) && failed.length === 0 && report.modelsChecked === withModels;
console.log(JSON.stringify(report, null, 2));
if (!ok) {
  console.error("selftest: failed checks:", failed.join(", ") || "report.ok/boardSize/engine");
  process.exit(1);
}
console.log(`selftest: packaged app analysed 9×9 and 19×19 with KataGo off the UI thread (max frame gap ${report.timings?.asyncMaxFrameGapMs} ms, cancel ${report.timings?.cancelMs} ms) and played ${report.engineMove} in a handicap game`);
