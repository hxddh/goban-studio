# Verification

What is checked, by what, and when — and what no machine checks. Product
claims live in the README; this file says how far they are verified.

## Counts

The numbers on this page are in this one table; each command prints its
own exact numbers. `npm run release-check` fails if the content row
disagrees with the content.

<!-- counts -->
| Gate | Command | Count |
| --- | --- | --- |
| Static checks | `npm run lint` | 0 warnings allowed |
| Type checking | `npm run typecheck` | 0 errors allowed |
| Unit and data tests | `npm test` | 806 checks in 82 files |
| Interface tests | `npm run ui-test` | 185 checks, 30 visual baselines |
| Zig tests | `npm run test:native` | 98 pass on Linux, 3 more are skipped there |
| Content | `npm run release-check` | 23 units · 104 lessons · 377 steps · 543 problems in 30 themes · 384 whole-board questions · 20 classics |
<!-- /counts -->

## Where each gate runs

| Gate | Command | Pull request (`checks.yml`) | Release (`release.yml`) |
| --- | --- | --- | --- |
| Static checks | `npm run lint` | Node 24 and 26 | — |
| Type checking | `npm run typecheck` | Node 24 and 26 | — |
| Unit and data tests | `npm test` | Node 24 and 26 | macOS arm64, Windows |
| Content gate | `npm run release-check` | Node 24 and 26 | every platform build, twice (before and after the frontend build) |
| Interface tests | `npm run ui-test` | Chromium on Linux | — (the packaged app has its own checks below) |
| Zig unit tests | `npm run test:native` / `native test` | Linux, SDK null platform; macOS and Windows when the shell changes | macOS (Apple Silicon) and Windows, real platform |
| Zig build | `zig build` / `native build` | Linux null platform; macOS and Windows ReleaseSafe when the shell changes | `native build -Doptimize=ReleaseSafe` per platform |
| Packaged-app self-test | `scripts/selftest-app.mjs` | `package-macos`, `package-windows` (below) | each platform, in the real WebView with KataGo |
| Updater end to end | `scripts/test-updater.mjs` | — | each platform, on the real OS |
| Windows installer end to end | `scripts/test-msi.mjs` (built by `scripts/make-msi.mjs`) | `package-windows` | Windows: install per user, self-test the installed app, open an `.sgf` through the shell, in-app update of the installed folder, upgrade by a newer installer, uninstall leaving nothing |
| Native screenshot tour | `scripts/tour-app.mjs` | — | each platform |

"When the shell changes" is the `native-hosts` job: a pull request that
touches `src/*.zig`, `src/*.m`, `src/updater/`, `build.zig`, `app.zon`,
the workflows, the SDK scripts or `package.json` / `package-lock.json`
compiles the shell and runs its unit tests on a macOS and a Windows
runner. It builds no KataGo, packages nothing and signs nothing.

Since v16 a pull request that touches what the packages are made of
(the shell sources, `src/web/js/selftest.js`, `engine/`, `packaging/`,
`build-macos.yml`, `build-windows.yml`, `release.yml`, or the packaging
scripts) also runs the release's own builds, `package-macos` (Apple
Silicon, Metal and Eigen KataGo) and `package-windows` (AVX2 and plain),
each ending in the packaged app's self-test. No secret is passed, so the
packages are unsigned, and nothing is published. All four faults v15's
release rehearsals found would have failed here. Since v17 the list
includes `src/web/js/selftest-path.js`.

## The packaged app

v16.0.0 shipped a fault no check could see: in the packaged macOS app the
WebView answered `fetch()` of the app's own files with status 0, and the
language switch, the lessons, problems and classics read on demand, the
opening book and the sounds all failed, while every interface test passed
in a browser served over HTTP. Since v17 the packaged app's own interface
is checked on both platforms.

**The self-test** (`scripts/selftest-app.mjs`, the page side in
`src/web/js/selftest.js`) launches the packaged app with
`GOBAN_SELFTEST_OUT` and a temporary profile (`GOBAN_DATA_DIR`,
`GOBAN_MODELS_DIR`, deleted afterwards) and requires every check of the
report: the bridge and the shell; KataGo on 9×9 and 19×19, a handicap
move, analysis off the UI thread (async, stream, incremental, cancel); the
menus; `localFiles` (every content part, the opening book and a sound read
from the package); `languages` (each language's strings read and shown in
the names of the places); and **`userPath`** (`src/web/js/selftest-path.js`): a
player's first minutes walked with the app's own controller, each step
read back from the page — the language changed and changed back, the first
lesson with its first step, the first problem with its goal, the first
classic in review with its record, the openings explorer with book moves,
a new two-player 9×9 game with one move in its list after a move and
every button of the game standing clear in the window, and that game's
review. On Windows the script also measures the window: it must lie inside
the screen's work area, and its smallest size must fit it (the runner's
screen is small; a larger one is reported, not failed). `report.userPath` has each step's time and what it saw, or what
it waited for. The start (language, place, sheet, game) is put back. On
release builds the optional network downloads are checked as well.

**Driving the packaged Windows app from outside** (`scripts/packaged-ui.mjs`,
the steps in `scripts/packaged-ui-steps.mjs`: onboarding, Settings →
General through the four languages, a lesson, a problem, a classic, the
explorer, a two-player 9×9 game, its review) was meant to run after the
self-test. It does not run on CI: WebView2 156–157 on GitHub's runner
ignores both `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` and the
per-executable `AdditionalBrowserArguments` policy (no
`--remote-debugging-port` on its command line, while the profile folder
from `WEBVIEW2_USER_DATA_FOLDER` is used), and passing it through the
environment options would mean changing the Native SDK's host. The
self-test's `userPath` walks the same path inside the real WebView on both
platforms instead. The script stays as a tool for a person on a Windows
machine where the variable is honoured, and runs against a browser with
`GOBAN_PACKAGED_UI_BROWSER`.

Both paths also run in the interface gate against the browser build
(`scripts/ui-tests/shell-packaged.mjs`): the clicked steps on a new
profile, the self-test's user path in English and Chinese with the start
put back, and the user path failing at the lesson and explorer steps when
`content/course.json` and `content/book.json` cannot be read (v16.0.0's
fault). `GOBAN_PACKAGED_UI_BROWSER=<chromium> node scripts/packaged-ui.mjs`
runs the Windows script's DevTools connection and steps against
`frontend/dist` in that Chromium, to check the script without a package.

## Static checks (`npm run lint`)

ESLint with `eslint.config.js`: undefined names, unused variables and
imports, duplicate keys, unreachable code, the hooks rules. No warning is
allowed, and it runs before the tests on every pull request.

## Type checking (`npm run typecheck`)

`tsc --noEmit -p jsconfig.json` checks the page's JavaScript against its
JSDoc types (no TypeScript sources, nothing is emitted). It is part of
`npm run verify`, between the lint and the tests.

## Unit and data tests (`npm test`)

Plain checks in `scripts/tests/`, one file per area, each file in its own
Node process. No browser, no native SDK.

| Area | Files | What they cover |
| --- | --- | --- |
| core | `core-*.mjs`, `course-*.mjs` | rules and scoring under Japanese, Chinese and Korean rules (captures, ko, superko, suicide, seki, territory, dead stones, a side with no living stones); SGF import and export (set-up stones, collections, old property names, charsets and the charset guess, komi and dates, very long records); the solver and every problem it proves; every lesson step; the opening book and its build; the engine scheduler, cancelling a search, KataGo request and reply parsing; the offline engine; strength calibration data; the accessibility helpers |
| data | `data-*.mjs` | the file store (write chains, chunked writes, retries, the key allow-list), the safe state for unreadable files, migrations, saved games and their index, deleting with undo, settings, backups and undoing a restore |
| model | `model-*.mjs` | the player model: rating, games with help left unrated, counting a game again, the solving level from first sight, spaced review and its daily cap, the path over simulated weeks, focus, progress and milestones |
| play | `play-*.mjs` | the game controller, undo and redo, the clock, the opponent ladder and pacing, teaching warnings, explanations, the post-game review and its edit history, the summary, suggestions, unfinished games, import, the explorer |
| practice | `practice-*.mjs` | the beginner path, today's path and session, placement, problem sessions, review transforms, tile status |
| shell | `shell-*.mjs` | the four spaces, first run, settings, toasts and error cards, the status line, board palettes; every string in four languages with the same placeholders, every key the interface uses present and **every key in the table used**; the release and update logic (signing notes, signed sums, the updater's page side, optional networks); the user's files and package READMEs; and the CI and release workflows themselves (`shell-ci.mjs`) |

`shell-ci.mjs` reads the workflow files as data and checks what this page
and `SECURITY.md` promise: actions pinned by commit, read-only tokens
except for the jobs that publish or commit, signing secrets only in
signing steps, the update key only in the `release-signing` environment
and never in a rehearsal, lint and the Zig job on pull requests, the
macOS and Windows compile for shell changes, the Native SDK from the
lockfile, ReleaseSafe builds, the release tag bound to the built commit
and to `package.json`'s version, hash-pinned downloads.

## Content gate (`npm run release-check`)

Fails the build unless:

- the course has at least 20 units, 90 lessons and 310 steps, with 7 or
  more intermediate units and 8 or more advanced units holding 27 or more
  lessons;
- there are at least 500 problems, each with a theme and a grade 1–5;
- there are 20 classics;
- every title, hint and note exists in zh, en, ko and ja;
- the licences, the engine configuration and the SDK patch are present,
  and the committed KataGo network `engine/model/model.txt.gz` has its
  pinned SHA-256 (source: `engine/model/README.md`);
- `package.json`, `app.zon`, `build.zig.zon`, the web `APP_VERSION` and
  `index.html` agree on the version, and release notes exist for it;
- `.nvmrc` is the lowest Node that `engines` allows;
- the README states the real number of units, lessons, steps, problems
  and classics, and no such number in the README, in this version's
  release notes or in the counts table above is a different one; the
  README names no other version and has no heading about a version.

## Interface tests (`npm run ui-test`)

Real Chromium against the built page (`frontend/dist`); `scripts/ui-test.mjs`
is the harness, `scripts/ui-tests/*.mjs` hold each area's checks.

- **Flows**: first run landing on Today and on to lesson one or a game
  (every answer reaches a board in two clicks), a
  two-player game played by keyboard to the count, undo and redo, passing,
  counting again, a trial line kept and discarded, review edits undone, a
  wrong answer and its reset, history back and forward, the explorer,
  placement, problems, the beginner path, the Library (unfinished games,
  sort and filter, paste and multi-file import, collections, delete with
  Undo), reload persistence, one toast for failed writes.
- **Every sheet and every menu** (`shell-sheets.mjs`): each kind of sheet
  and each menu item is opened and used. The check reads the kinds from
  the source and fails until a new one is listed, so no sheet can exist
  that no test has opened. Toast tones, the error card for a screen that
  throws, and loading and Retry states are checked here too.
- **Settings**: every pane, none scrolling at 1200×800 in four languages
  with larger text.
- **Four languages**: every place in zh-CN, en-US, ko-KR and ja-JP, light
  and dark, normal and larger text — no raw keys, no clipping, one primary
  action per screen.
- **Accessibility**: an audit of every place (`scripts/a11y-audit.js`), a
  visible focus ring at every Tab stop, the board's spoken moves, points
  and turn, problem and lesson announcements, radio groups and menus.
- **The quiet game**: over eight moves, with and without clocks, every
  frame's words in the column and where they stand: none moves, and only
  the turn and the clocks change; what is unseen comes and goes with the
  pointer and Ctrl+.
- **Small windows**: at what a 1080p screen leaves at 150 % and 175 %, at
  1366 × 768 at 100 % and 125 %, and at 720 × 600, every button of a game, of the
  places and of New game can be pressed where it stands.
- **The board**: palettes in light, dark and high contrast, thumbnails,
  narrow windows (720 and 800 px wide) with the controls in view.
- **Budgets**: first render 1500 ms, board click to painted stone 60 ms, a
  300-move classic in review 600 ms, place switch 250 ms, plus the area
  budgets in `play-feel.mjs`. The harness judges its own budgets on the
  median of three runs.
- **Visual regression**: Today, Play, Practice, the Library, Settings and
  the post-game review at 1200, 1440 and 1920 px against
  `tests/visual/*.png` (1.2 % pixel tolerance and the mean colour within 1.5 of 255, time-dependent parts masked,
  one pinned font so the runner's fonts do not matter). Diffs are uploaded
  on failure. With `CI` set, a missing baseline fails the run instead of
  being written; locally it is written for you to review and commit
  (`npm run ui-update` rewrites all of them).

The job installs Chromium with `npx playwright install --with-deps` on the
runner image rather than in the Playwright container: the baselines were
taken there, and the container's different system fonts (which the CJK
fallback uses) have not been shown to give identical pictures.

## Zig tests

`zig build test` covers the updater's download address and redirect
allow-list, `SHA256SUMS` parsing, the signature and the version it names,
zip entry checks and extraction, CPU checks, the model downloader's pins,
proxy choice and parsing (environment, `scutil`, registry), resuming a
download, the single-instance lock and inbox, save-path handling, the
JSON writer, the engine's command vocabulary, and which KataGo build
starts (AVX2 detection, the macOS version check, and falling back to the
plain build, with stand-in executables). On Linux they run against
the SDK's null platform (no window system); three are skipped there (one
needs macOS's `codesign`, two the network — `CONTRIBUTING.md` says how to
run those). The `native-hosts` job and the platform builds run them on
macOS and Windows with the real hosts.

## Release gates

`release.yml` (see also `docs/signing.md`):

1. **Preflight**: runs only from `main` (or with `rehearse=true`); the tag
   must be `v` + `package.json`'s version; its notes file must exist; it
   must not already be published.
2. **Two builds in parallel**, each on the CPU it ships for (Apple
   Silicon, Windows x64): unit tests, content gate, KataGo
   (built from a pinned commit on macOS; the official Windows release,
   checked against its SHA-256) and a KataGo smoke test, `native validate`,
   `native test`, a ReleaseSafe build, packaging, signing when the secrets
   exist, the packaged self-test in the real WebView (KataGo analysis on
   9×9 and 19×19, a handicap move, the app's own files, the languages, the
   user path, the optional network downloads), on Windows the interface
   checks in the packaged app, the updater tests (swap, rollback, an app that does not quit, the read-only
   fallback), the screenshot tour, and the archive checks.
3. **Assemble** (read-only token, no secret): the five packages must
   exist; `SHA256SUMS` is written with a sixth line that names the
   version; the release notes' "First launch" table is generated from what
   each build really did. `rehearse=true` stops here.
4. **Sign**, in the protected environment `release-signing`: with the
   key, `SHA256SUMS.sig` is written. If the apps were built to require a
   signature and the key is missing, the job fails and nothing is
   published.
5. **Publish**: every package is checked against `SHA256SUMS` once more;
   the tag is created at the built commit (`--target $GITHUB_SHA`), and an
   existing tag elsewhere stops the release; the files go into a draft,
   which is then published. No other job or workflow can write to a
   release.

Supply chain: every action is pinned by commit SHA (Dependabot proposes
updates weekly, for npm too); tokens are read-only except for publishing
and the bot workflows' commit jobs; `npm ci --ignore-scripts` everywhere,
the Native SDK included (an exact devDependency with its hash in the
lockfile; the platform builds run its toolchain install explicitly, and
that is hash-checked); Node versions come from `.nvmrc` (24) plus a 24/26
matrix on pull requests, with `engines` enforced in CI.

## Platform paths and their checks

The page runs in a browser for every interface test, but in the packaged
app some calls behave differently on each platform. v16.0.0 shipped one
such difference: macOS answers a fetch of the app's own files with
status 0 (`local-file.js`). Every path where the platform decides
something is listed here, with what checks it in the packaged app. A row
marked *by hand* is in "What people have not verified" below.

| Path | What differs by platform | Checked in the packaged app by |
| --- | --- | --- |
| The app's own files (strings, lessons, problems, classics, the book, sounds) | macOS answers status 0, Windows 200 (`local-file.js`) | self-test `localFiles`, `languages` and `userPath` (macOS, Windows) |
| Changing the language | the strings are read from the package | self-test `languages`, `userPath` |
| The store (`studio.storeRead/List/Write/Remove`, `studio.store`) | durable writes: `F_FULLFSYNC` on macOS, write-through on Windows | Zig tests (`durable.zig`) on both hosts; the self-test reads and writes settings; *by hand*: a power cut |
| Quitting while the page saves (`studio.flushHook`, `studio.flushDone`) | the window close path | Zig tests; *by hand* |
| KataGo (`studio.katago*`, `studio.katagoHumanPolicy`) | Metal or Eigen on macOS, AVX2 or plain on Windows, and the fallback | self-test (analysis, handicap move, async, stream, incremental, cancel); *by hand*: speed and fallback on real machines |
| Optional networks (`studio.model*`) | download, resume, verify, remove | self-test with `GOBAN_SELFTEST_MODELS` |
| Updates (`studio.updateStatus/Download/Cancel/Apply`, `studio.checkUpdate`) | swap and rollback per platform | updater tests in the release builds; update probe |
| The native menu bar (`studio.setMenus`) | macOS only; on Windows the same menus sit behind the Menu button beside Settings | self-test `menus`; UI test of the page's menu |
| Window chrome, theme and drag (`studio.windowChrome/Theme/Drag`) | macOS title bar, Windows frame | screenshot tour (looked at, not asserted); *by hand*: the title bar following light and dark, on Windows in the page's own colours (`src/win_frame.zig`) |
| Open and save dialogs (`studio.openFileDialog`, `studio.saveFileDialog`), reading and writing a chosen file | system dialogs | Zig tests of the file commands; *by hand*: a dialog cannot be driven on CI |
| Opening a `.sgf` from the system (`studio.takeOpenFiles`, single instance) | Finder and Explorer hand-over | Zig tests; *by hand* |
| Show data folder (`studio.revealDataDir`), release page (`studio.openReleasePage`), issue page (`studio.openFeedback`) | Finder / Explorer, the default browser | Zig tests; *by hand* |
| Recent documents (an opened `.sgf`) | the Dock and File menu on macOS, the jump list on Windows | Zig test of which files go there; *by hand* |
| Paste SGF (`navigator.clipboard.readText`) | WebView permission prompts | *by hand* |
| Sound (`AudioContext`) | WebView autoplay rules | self-test `localFiles` reads a sound; *by hand*: hearing it |
| Light and dark (`matchMedia`) | follows the system | screenshot tour; *by hand* |

## What people have not verified

No machine can check these, and none has been done yet:

- **Usability with real players.** The protocol in `docs/usability.md`
  (5 beginners + 5 kyu players, SUS ≥ 75, SEQ ≥ 5.5) has not been run.
- **Screen readers on the real platforms.** The accessibility checks run
  in Chromium; VoiceOver on macOS and NVDA on Windows have not been tried
  with the packaged app.
- **Native-speaker review** of the Chinese, Korean and Japanese text
  (`docs/l10n/strings.csv`), and terminology against `docs/glossary.md`.
- **Strong-player review** of the course, the classics' notes and the
  problem grades. Every problem and lesson problem is machine-proved, but
  a grade is an estimate of what a person must read
  (`docs/problems-audit.md`), not a measurement on people. The corrected
  Chinese opening lesson is among the steps waiting
  (`docs/lesson-audit.md`).
- **The lessons KataGo disagrees with** (`docs/lesson-audit.md`, run
  of 2026-11-18 over the whole course): the toy 9×9 shape boards, the 3-3
  joseki's connection and adv-open-urgent, whose position does not show
  its idea, wait for a strong player.
- **Signed builds.** Until the signing secrets exist, macOS builds are
  ad-hoc signed and Windows builds are unsigned; the release notes say so.
  No update signing key is configured either.
- **Platform code by hand.** The single-instance hand-over, the system
  proxy lookup, Show data folder and holding quit until the page has saved
  compile and pass their unit tests on macOS and Windows in CI; nobody has
  tried them on a real Mac or PC.
- **The GTK/Linux desktop host** is not built or shipped; the Linux null
  platform proves that the shell compiles and its tests pass, not that a
  window works.
- **Real touch hardware, Safari outside WKWebView, Windows on ARM.**
- **The faster KataGo builds (v15).** The Windows AVX2 build is
  smoke-tested on GitHub's runner; the Metal build on Apple Silicon is
  built and its `version` checked there, but whether it answers a move on
  the runner's virtual GPU is informational, and neither the speed-up nor
  the fallback on a real Mac or PC has been tried. Nor has the Metal build
  under the hardened runtime of a Developer ID build. Settings → Engine
  shows the build in use, the fallback reason and
  the visits per second, which is what such a check should record.
- **The stronger network (v15).** kata1-b18c384nbt replaces g170e-b15c192.
  v16 measured the top level again on 13×13 (`docs/strength.md`, "v16");
  19×19, 9×9 and the analysis budget (`STRONG_VISIT_SCALE`) have not been
  measured again, and its speed on real machines is unknown.

- **The opponents as people (v24).** The human-style settings were measured
  against the model of people they come from, not against people. The
  strongest opponent's time (2.5 s a move) was measured on one four-core
  Linux machine with the plain CPU build.
- **The networks in the installers (v24).** CI installs them, checks their
  hashes and starts the app; nobody has opened such a `.dmg` or `.msi` on
  their own computer.

## Dependency notes

- Zig stays at 0.16.0: Native SDK 0.11.1 pins that toolchain (0.16.x only).
- macOS 13 is the minimum (v15): the shell is built for it (`build.zig`),
  both KataGo builds target it, and the packaged Info.plist says so (the
  SDK writes 11.0; `build-macos.yml` replaces it before signing).
- Node.js 24 is the floor (the Native SDK's own); CI also runs 26.
- KataGo 1.19.0 is the latest release with official Eigen CPU builds.
- The b6c96 network stays deliberately: larger current networks would make
  the CPU sidecar slow. It is pinned by hash (`engine/model/README.md`).
