/**
 * Patch the installed Native SDK in two places: the macOS host, so app menus
 * keep the system menus, and the Windows host, so the window fits the screen.
 *
 * macOS. Why: in @native-sdk/cli 0.11.0, and still in 0.11.1,
 * `-[NativeSdkAppKitHost setMenusWithTitles:…]`
 * (src/platform/macos/appkit_host.m) builds a brand-new menu bar holding
 * the application menu plus the app's own menus only. The default bar from
 * `-buildMenuBar` disappears with it: File → Close Window, Edit → Undo/Redo/
 * Cut/Copy/Paste/Select All (responder-chain actions that text fields in the
 * web view rely on), View → Enter Full Screen and Window → Minimize/Zoom.
 *
 * What: `-buildMenuBar` is split, without changing its output, into two
 * helpers — `-gobanAddLeadingSystemMenusToMenu:` (File, Edit) and
 * `-gobanAddTrailingSystemMenusToMenu:` (View, Window). `setMenusWithTitles:`
 * then lays the bar out as
 *
 *     App · File · Edit · <app menus…> · View · Window
 *
 * and turns off auto-enabling on the app menus so each item's `enabled`
 * flag is honoured (every item targets the host, which would otherwise
 * always enable it).
 *
 * Windows. Why: src/platform/windows/webview2_host.cpp opens a window at its
 * declared size wherever the system puts it, and holds it to its declared
 * minimum, also on a screen that is smaller: the foot of the window, with a
 * game's buttons, lay under the taskbar (1080p at 150 % leaves about 640
 * points of height). What: the window opens inside the work area, centred,
 * and the minimum is never larger than the work area of its monitor.
 *
 * How: plain text surgery on exact anchors from SDK 0.11.0 (unchanged in
 * 0.11.1). The script is idempotent (a marker comment records that the
 * file is patched) and fails loudly — non-zero exit, naming the missing anchor — if the SDK source
 * does not look the way this patch expects, so an SDK upgrade cannot
 * silently drop the system menus again.
 *
 * Usage: node scripts/patch-sdk.mjs [<sdk-root>]
 *   <sdk-root> defaults to $SDK_PATH, then `npm root -g`/@native-sdk/cli.
 *   --check   only report whether the file is patched (exit 1 if not).
 */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const MARKER = "/* goban-studio: system menus kept around app menus (scripts/patch-sdk.mjs) */";

const WIN_MARKER = "/* goban-studio: the window fits the work area (scripts/patch-sdk.mjs) */";

function fail(message) {
  console.error(`patch-sdk: ${message}`);
  process.exit(1);
}

function sdkRoot(arg) {
  if (arg) return arg;
  if (process.env.SDK_PATH) return process.env.SDK_PATH;
  try {
    const root = execSync("npm root -g", { encoding: "utf8" }).trim();
    return path.join(root, "@native-sdk", "cli");
  } catch {
    return "";
  }
}

/** Index of `needle` in `text` after `from`; fails if missing. */
function find(text, needle, from, what) {
  const at = text.indexOf(needle, from);
  if (at < 0) fail(`anchor not found: ${what}\n  expected: ${JSON.stringify(needle.slice(0, 120))}`);
  return at;
}

export function patchSource(src) {
  if (src.includes(MARKER)) return { src, changed: false };

  // 1. Split -buildMenuBar into leading (File, Edit) and trailing (View,
  //    Window) helpers. Its own output stays identical.
  const buildHead =
    "- (void)buildMenuBar {\n" +
    "    NSMenu *mainMenu = [[NSMenu alloc] initWithTitle:@\"\"];\n" +
    "    [NSApp setMainMenu:mainMenu];\n" +
    "    [self addApplicationMenuToMenu:mainMenu];\n";
  const buildStart = find(src, buildHead, 0, "-buildMenuBar prologue");
  const bodyStart = buildStart + buildHead.length;
  const viewAnchor = "    // The View menu carries web items only";
  const viewAt = find(src, viewAnchor, bodyStart, "-buildMenuBar View menu comment");
  const windowsTail = "    [NSApp setWindowsMenu:windowMenu];\n}\n";
  const tailAt = find(src, windowsTail, viewAt, "-buildMenuBar epilogue ([NSApp setWindowsMenu:windowMenu])");
  const leading = src.slice(bodyStart, viewAt);
  const trailing = src.slice(viewAt, tailAt) + "    [NSApp setWindowsMenu:windowMenu];\n";
  if (!leading.includes("@selector(performClose:)") || !leading.includes("@selector(copy:)")) {
    fail("-buildMenuBar no longer builds File/Edit before the View menu");
  }
  if (!trailing.includes("@selector(toggleFullScreen:)") || !trailing.includes("@selector(performMiniaturize:)")) {
    fail("-buildMenuBar no longer builds View/Window after the View comment");
  }
  const helpers =
    MARKER + "\n" +
    "- (void)gobanAddLeadingSystemMenusToMenu:(NSMenu *)mainMenu {\n" +
    leading.replace(/\n+$/, "\n") +
    "}\n\n" +
    "- (void)gobanAddTrailingSystemMenusToMenu:(NSMenu *)mainMenu {\n" +
    trailing +
    "}\n\n";
  const newBuild =
    buildHead +
    "    [self gobanAddLeadingSystemMenusToMenu:mainMenu];\n" +
    "    [self gobanAddTrailingSystemMenusToMenu:mainMenu];\n" +
    "}\n";
  src = src.slice(0, buildStart) + helpers + newBuild + src.slice(tailAt + windowsTail.length);

  // 2. setMenusWithTitles: keep the system menus around the app's menus.
  const setDecl = "- (void)setMenusWithTitles:(const char *const *)menuTitles";
  let defAt = -1;
  for (let at = src.indexOf(setDecl); at >= 0; at = src.indexOf(setDecl, at + 1)) {
    const lineEnd = src.indexOf("\n", at);
    if (src.slice(at, lineEnd).trimEnd().endsWith("{")) {
      defAt = at;
      break;
    }
  }
  if (defAt < 0) fail("anchor not found: -setMenusWithTitles: definition");
  const defEnd = find(src, "\n}\n", defAt, "-setMenusWithTitles: closing brace") + 1;
  let method = src.slice(defAt, defEnd);
  const appMenu = "    [self addApplicationMenuToMenu:mainMenu];\n";
  if (!method.includes(appMenu)) fail("anchor not found: setMenusWithTitles: application menu call");
  method = method.replace(appMenu, appMenu + "    [self gobanAddLeadingSystemMenusToMenu:mainMenu];\n");
  const submenu = "        [topItem setSubmenu:menu];\n";
  if (!method.includes(submenu)) fail("anchor not found: setMenusWithTitles: [topItem setSubmenu:menu]");
  method = method.replace(submenu, submenu + "        menu.autoenablesItems = NO;\n");
  method = method + "    [self gobanAddTrailingSystemMenusToMenu:mainMenu];\n";
  // `method` ended right before the method's closing "}\n"; the trailing
  // call now sits inside it, after the app menus loop.
  src = src.slice(0, defAt) + method + src.slice(defEnd);
  return { src, changed: true };
}

/** `needle` replaced once by `text`; fails when it is missing or there twice. */
function swap(src, needle, text, what) {
  const at = find(src, needle, 0, what);
  if (src.indexOf(needle, at + 1) >= 0) fail(`anchor is not unique: ${what}`);
  return src.slice(0, at) + text + src.slice(at + needle.length);
}

/** webview2_host.cpp: open inside the work area; a minimum no larger than it. */
export function patchWindowsSource(src) {
  if (src.includes(WIN_MARKER)) return { src, changed: false };
  const dpi = "static UINT systemDpi();\n";
  src = swap(
    src,
    dpi,
    dpi +
      "\n" +
      WIN_MARKER +
      "\n" +
      "static bool gobanWorkArea(HWND hwnd, RECT *area) {\n" +
      "    MONITORINFO info = {};\n" +
      "    info.cbSize = sizeof(info);\n" +
      "    const POINT origin = { 0, 0 };\n" +
      "    HMONITOR monitor = hwnd ? MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST) : MonitorFromPoint(origin, MONITOR_DEFAULTTOPRIMARY);\n" +
      "    if (!monitor || !GetMonitorInfoW(monitor, &info)) return false;\n" +
      "    *area = info.rcWork;\n" +
      "    return area->right > area->left && area->bottom > area->top;\n" +
      "}\n",
    "systemDpi declaration",
  );
  src = swap(
    src,
    "                    if (window.min_width > 0) info->ptMinTrackSize.x = outer_width;\n",
    "                    RECT goban_area;\n" +
      "                    if (gobanWorkArea(hwnd, &goban_area)) {\n" +
      "                        if (outer_width > goban_area.right - goban_area.left) outer_width = goban_area.right - goban_area.left;\n" +
      "                        if (outer_height > goban_area.bottom - goban_area.top) outer_height = goban_area.bottom - goban_area.top;\n" +
      "                    }\n" +
      "                    if (window.min_width > 0) info->ptMinTrackSize.x = outer_width;\n",
    "WM_GETMINMAXINFO floor",
  );
  const create = "    HWND hwnd = CreateWindowExW(\n        windowExtendedStyle(window),\n        L\"NativeSdkWindowsHost\",\n        title.c_str(),\n        style,\n";
  src = swap(
    src,
    create + "        CW_USEDEFAULT,\n        CW_USEDEFAULT,\n",
    "    int goban_x = CW_USEDEFAULT;\n" +
      "    int goban_y = CW_USEDEFAULT;\n" +
      "    RECT goban_area;\n" +
      "    if (gobanWorkArea(nullptr, &goban_area)) {\n" +
      "        const LONG room_x = goban_area.right - goban_area.left;\n" +
      "        const LONG room_y = goban_area.bottom - goban_area.top;\n" +
      "        if (outer_width > room_x) outer_width = room_x;\n" +
      "        if (outer_height > room_y) outer_height = room_y;\n" +
      "        goban_x = (int)(goban_area.left + (room_x - outer_width) / 2);\n" +
      "        goban_y = (int)(goban_area.top + (room_y - outer_height) / 2);\n" +
      "    }\n" +
      create +
      "        goban_x,\n        goban_y,\n",
    "CreateWindowExW of the app window",
  );
  return { src, changed: true };
}

function main() {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  const root = sdkRoot(args.find((a) => !a.startsWith("--")));
  if (!root) fail("cannot locate the Native SDK (pass its root or set SDK_PATH)");
  const file = path.join(root, "src", "platform", "macos", "appkit_host.m");
  const winFile = path.join(root, "src", "platform", "windows", "webview2_host.cpp");
  for (const f of [file, winFile]) if (!fs.existsSync(f)) fail(`missing ${f}`);
  const before = fs.readFileSync(file, "utf8");
  // The SDK's files may be checked out with either line ending.
  const winBefore = fs.readFileSync(winFile, "utf8").replace(/\r\n/g, "\n");
  if (check) {
    let ok = true;
    for (const [f, there] of /** @type {[string, boolean][]} */ ([[file, before.includes(MARKER)], [winFile, winBefore.includes(WIN_MARKER)]])) {
      console.log(`patch-sdk: ${f} is ${there ? "patched" : "NOT patched"}`);
      ok &&= there;
    }
    process.exit(ok ? 0 : 1);
  }
  const win = patchWindowsSource(winBefore);
  if (win.changed) fs.writeFileSync(winFile, win.src);
  console.log(`patch-sdk: ${win.changed ? "patched" : "already patched:"} ${winFile}`);
  const { src, changed } = patchSource(before);
  if (!changed) {
    console.log(`patch-sdk: already patched: ${file}`);
    return;
  }
  // Sanity: the result must define both helpers once and call them from
  // both menu builders.
  const count = (needle) => src.split(needle).length - 1;
  if (count("- (void)gobanAddLeadingSystemMenusToMenu:") !== 1 || count("- (void)gobanAddTrailingSystemMenusToMenu:") !== 1) {
    fail("helper definitions are not unique after patching");
  }
  if (count("[self gobanAddLeadingSystemMenusToMenu:mainMenu]") !== 2 || count("[self gobanAddTrailingSystemMenusToMenu:mainMenu]") !== 2) {
    fail("helpers are not called from both -buildMenuBar and -setMenusWithTitles:");
  }
  fs.writeFileSync(file, src);
  console.log(`patch-sdk: patched ${file}`);
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("patch-sdk.mjs")) main();
