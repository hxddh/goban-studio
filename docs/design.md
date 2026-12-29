# Goban Studio design specification (v20)

This is the single source of truth for how Goban Studio looks and moves.
Every screen is checked against it before release (see the acceptance
checklist at the end). When the code and this document disagree, one of
them is a bug.

## 1. Principles

1. **The board is the product.** Nothing on screen competes with it:
   no texture, no saturated colour, no decoration near it.
2. **One primary action per screen.** A screen may have many actions, but
   only one is filled (ink). Everything else is a quiet button, a menu item
   or a text link.
3. **Calm by default, detail on demand.** Explanations, numbers and options
   appear when the user asks for them (disclosure, hover, menu), not as
   standing grey text.
4. **One board, one column of words.** Every page is the same picture: a
   board of one size in one place, and one column of text beside it. The
   board shows what the words are about; going from page to page moves
   neither. No sidebar, no toolbar, no cards, no small boards.
5. **Native where it counts.** The system's text face, its menus,
   shortcuts and window controls; headings are the app's own voice.
6. **Honest.** Approximate numbers are marked ≈; the app never pretends.

## 2. Typography

Two voices. Headings, names of things and numbers worth reading twice are
set in a book face, **Goban Serif** (`--serif`): one Latin for every
language (from Source Serif 4) with a Chinese, a Japanese and a Korean
companion (from Noto Serif) cut to each standard's everyday characters. It
is in the package (`src/web/fonts`, made by `scripts/make-fonts.py`, OFL);
a character it does not have falls back to the system's serif. Everything
else — text, buttons, rows' second lines — is in the system's own face
(`--font`):

| Platform | Latin | Chinese | Japanese | Korean |
| --- | --- | --- | --- | --- |
| macOS | SF Pro (`-apple-system`) | PingFang SC | Hiragino Sans | Apple SD Gothic Neo |
| Windows | Segoe UI Variable / Segoe UI | Microsoft YaHei UI | Yu Gothic UI | Malgun Gothic |

The stack is chosen per language with `:lang()` so a Japanese page never
falls back to a Chinese face.

| Token | Size / line | Weight | Face | Use |
| --- | --- | --- | --- | --- |
| `--t-display` | 36 / 48 | 600 | `--serif` | the one heading of a page; the level |
| `--t-title` | 24 / 32 | 600 | `--serif` | panel and sheet titles, the state of the game, a key moment on the board |
| `--t-head` | 17 / 26 | 600 | `--serif` | section headings, the first line of a row |
| `--t-body` | 15 / 24 | 400 | `--font` | everything by default |
| `--t-read` | 16 / 28 | 400 | `--font` | lesson text and explanations (reading): a size up from the interface, for reading |
| `--t-small` | 13 / 20 | 400 | `--font` | secondary text, metadata |
| `--t-caption` | 13 / 18 | 500 | `--font` | eyebrows, chart axes, small choices |
| `--t-label` | 15 / 22 | 500 | `--font` | the one strong line of a row or a name |

A heading breaks between words. Chinese and Japanese are written without
spaces, so `src/web/js/app/words.jsx` finds the words (the system's
segmenter) and a line may end only there: never "对手入／门", never a
bracket or a particle alone at the start of a line.

Rules: weights are 400, 500 (labels, buttons) and 600 (headings) only.
Clocks and years take the serif at 400. Hierarchy comes from face, size and colour (`--text`, `--text-2`, `--text-3`). Numbers that change (clocks, captures, scores, move counts) use
tabular figures. Nothing below 13 px. With **Larger text** every token but
`--t-label` goes one step up (42/54, 27/36, 19/28, 17/27, 18/31, 15/22, 14/20).
A large window (1680 × 940 and more) takes that step by itself, `--t-label`
too, and a wider column; *Larger text* is then one step more.

## 3. Space and layout

An 8 px grid with a 4 px half-step. The three smallest steps are for the
inside of a control (an icon and its label, the track of a segmented
control), never for the distance between two things on a page.

| Token | Value | Use |
| --- | --- | --- |
| `--s-05` | 2 px | between segments, tools and stacked lines of one row |
| `--s-1` | 4 px | inside a control; a menu's inset |
| `--s-15` | 6 px | an icon and its label |
| `--s-2` | 8 px | between controls |
| `--s-25` | 10 px | a control's side padding |
| `--s-3` | 12 px | inside a row or a small card |
| `--s-4` | 16 px | a card's padding; the panel's rhythm |
| `--s-5` | 24 px | a page's side margin; between groups |
| `--s-6` | 32 px | between sections |
| `--s-7` | 48 px | an empty state's breathing room |
| `--s-8` | 64 px | the foot of a page |
| `--name-line` | 30 px | the line of a player's name in a game: one height, large (their turn) or small |

A page is a grid of two columns (`.place`):

| Region | Size | Notes |
| --- | --- | --- |
| The board | `--side`: a square as tall as the window allows, at most what the column leaves | the same rectangle on every page; its near side shows below it |
| The column | `--col`, from 340px | the four places and Settings on one line, then the page's row (the way back, one or two actions) if it has one, then its text |

The board is `--top` from the top and `--edge` from the window's edge;
`--gap` parts it from the column. `--nav` is the height of the places'
line with the air under it, and `--spread` the width of both columns
together: what is left over in a wide window is shared out at both sides.
The first line of the column stands level with the board's top edge and
what belongs to the foot (`.page-foot`, `.panel-foot`: today's practice,
a game's actions) level with its bottom edge. The space between is left
empty on purpose. A column longer than the window scrolls by itself; the
board never does, and the foot of a panel stays in view.

| Token | Value | Use |
| --- | --- | --- |
| `--r-0` | 2 px | the board, keys, small cells |
| `--r-1` | 3 px | controls, a row under the pointer |
| `--r-2` | 6 px | menus, the choices of a sheet |
| `--r-3` | 14 px | sheets |
| `--r-pill` | 999 px | bars and switches: fully round at any height |

What sits above the page is in one of seven layers:

| Token | Value | Use |
| --- | --- | --- |
| `--z-raised` | 1 | a sticky row of actions inside the panel |
| `--z-tip` | 5 | the chart's hover card |
| `--z-menu` | 40 | menus |
| `--z-tooltip` | 45 | a tool's name |
| `--z-sheet` | 50 | a sheet |
| `--z-cover` | 60 | onboarding |
| `--z-toast` | 70 | toasts |

## 4. Colour

A cool paper and ink, so the board is the only warm thing in the window;
one accent, two signals.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--bg` | #ECEEEA | #1A1F1D | the page: a cool paper by day, the dark of a room by night |
| `--surface` | #F7F8F5 | #252B28 | sheets, menus, fields |
| `--fill` | rgba(22,26,24,.05) | rgba(232,235,229,.06) | hover, selected rows, segmented track |
| `--fill-2` | rgba(22,26,24,.1) | rgba(232,235,229,.12) | the selected row, empty tracks |
| `--line` | rgba(22,26,24,.13) | rgba(232,235,229,.13) | hairlines |
| `--line-2` | rgba(22,26,24,.3) | rgba(232,235,229,.3) | the border of a control |
| `--text` | #161A18 | #E8EBE5 | primary text, **primary button** |
| `--text-2` | #4A514D | #B0B6B0 | secondary text |
| `--text-3` | #5D6560 | #959C96 | tertiary text, disabled (≥ 4.5:1 on every background it is used on) |
| `--on-primary` | #F4F6F2 | #1A1F1D | text on the primary button and on a toast |
| `--accent` | #1F4F93 | #8FB2EA | focus ring, selection, progress, board hints |
| `--accent-soft` | rgba(31,79,147,.1) | rgba(143,178,234,.14) | the ground of a selected tool or a line being tried |
| `--good` | #2B6A47 | #7CC49A | correct, won |
| `--good-soft` | rgba(43,106,71,.1) | rgba(124,196,154,.13) | a finished unit's number |
| `--bad` | #B23A22 | #EC8B70 | wrong, lost, mistake markers |
| `--bad-soft` | rgba(178,58,34,.09) | rgba(236,139,112,.13) | the ground of an error notice |
| `--on-bad` | #FFFFFF | #1A1F1D | text on a `--bad` fill (an error toast, the solid danger button): 5.7:1 and 6.8:1 |
| `--inv-good` | #7CC49A | #2B6A47 | the success mark on a toast, whose background is the inverse of the page (`--text`) |
| `--inv-warn` | #E3B04B | #8A5A00 | the warning mark on a toast |

**The primary action is ink, not colour**: a filled `--text` button with
`--surface` text. The accent marks attention (focus, the selected thing, a
hint on the board), never a call to action. At most one accent element
group per screen region.

Elevation is three shadows that lift and a few rings that mark; nothing
else casts a shadow.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--shadow-board` | 0 0 0 1px rgba(68,44,12,.14),0 2px 5px rgba(58,36,10,.12),0 16px 34px -14px rgba(52,32,8,.36) | 0 0 0 1px rgba(154,120,72,.34),0 4px 12px rgba(0,0,0,.45),0 26px 54px -18px rgba(0,0,0,.88) | the board on its stage: close to the table by day, a warm wood bevel stepping into deep dark-room shadow at night |
| `--shadow-pop` | 0 0 0 1px rgba(0,0,0,.06),0 8px 24px -6px rgba(0,0,0,.18) | 0 0 0 1px rgba(255,255,255,.08),0 8px 24px -6px rgba(0,0,0,.6) | menus, toasts, the bar floating over the board |
| `--shadow-raised` | 0 0 0 .5px rgba(0,0,0,.08),0 1px 2px rgba(0,0,0,.08) | none | the selected segment |
| `--shadow-knob` | 0 1px 2px rgba(0,0,0,.25) | 0 1px 2px rgba(0,0,0,.25) | a switch's knob |
| `--ring-selected` | 0 0 0 1px var(--text) | 0 0 0 1px var(--text) | the chosen card (its border, doubled) |
| `--ring-mark` | inset 2px 0 0 var(--text) | inset 2px 0 0 var(--text) | the row whose position is on the board |
| `--ring-line` | 0 0 0 1px var(--line-2) | 0 0 0 1px var(--line-2) | the running clock |
| `--ring-track` | inset 0 0 0 1px var(--line) | 0 0 0 1px rgba(255,255,255,.14) | the win-rate bar |
| `--ring-inset` | inset 0 0 0 1.5px | inset 0 0 0 1.5px | an outlined letter in the explorer; a colour follows |

The board and what is drawn like it have their own colours. The script
(`theme.js`) sets the first six for the theme and the board style in
force; the table gives the light standard palette.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--board` | #E7C289 | #E7C289 | the board's wood (set by the script) |
| `--thumb-board` | #E7C289 | #E7C289 | small boards (set by the script) |
| `--face` | 10px | 10px | how much of the board's near side shows below it |
| `--face-shade` | linear-gradient(rgba(255,238,204,.5) 0 1px,rgba(66,34,6,.24) 1px,rgba(48,22,0,.5)) | linear-gradient(rgba(255,238,204,.5) 0 1px,rgba(66,34,6,.24) 1px,rgba(48,22,0,.5)) | the shade on that side, over the wood: a lit edge, then darker towards the table |
| `--thumb-line` | rgba(60,40,20,.42) | rgba(60,40,20,.42) | their lines (set by the script) |
| `--stone-black` | #1D1D1B | #1D1D1B | a black stone in an SVG mark (set by the script) |
| `--stone-white` | #F7F4EC | #F7F4EC | a white stone in an SVG mark (set by the script) |
| `--stone-rim` | rgba(40,27,12,.5) | rgba(40,27,12,.5) | its rim (set by the script) |
| `--stone-fill-black` | radial-gradient(circle at 34% 30%,#4A4945,#141413 62%,#0A0A09 100%) | radial-gradient(circle at 34% 30%,#52504B,#141413 62%,#0A0A09 100%) | the inline stone beside a name |
| `--stone-fill-white` | radial-gradient(circle at 34% 30%,#FFF,#F5F1E8 66%,#D9D2C2 100%) | radial-gradient(circle at 34% 30%,#FFF,#F5F1E8 66%,#D9D2C2 100%) | the inline stone beside a name |
| `--stone-edge-black` | none | inset 0 0 0 1px rgba(255,255,255,.3) | so a black stone shows on a dark ground |
| `--stone-dot-black` | var(--stone-fill-black) | #050505 | the small stone in the move list: flat black, not a grey that reads as a third colour |
| `--stone-edge-white` | inset 0 0 0 .75px rgba(0,0,0,.22) | inset 0 0 0 .75px rgba(0,0,0,.22) | so a white stone shows on a light ground |
| `--eval-black` | #23221F | #4A4843 | Black's share of the win-rate bar and of the balance chart |
| `--eval-white` | #E9E6DE | #E9E6DE | White's share |
| `--knob` | #FFF | #FFF | a switch's knob |

## 5. The board

* **Surface (Kaya, default).** Straight-grained pale kaya (mean `#E7C289`):
  one picture, `src/web/assets/wood.webp`, computed by
  `scripts/make-assets.mjs wood`, two pixels to a css pixel so the grain has
  one width on every screen. The grain is faint and the light even: it runs
  the way half the lines do, and what shows between the lines takes the eye
  from the stones (`scripts/tests/play-board-quiet.mjs` bounds both). The board is a block: its near side shows
  below it, 10 px, in its own shade. In the dark theme it is the same wood
  in less light (multiplied, mean `#B58F5D`), under 6:1 to the page so it does not glare:
  black stones stand at ≥ 6:1 on it (≥ 7:1 by day), lines and coordinates at ≥ 4.5:1 on both, white stones are
  toned down 3 %. The stones, slate and shell, are shaded per pixel at the
  size they are drawn (`src/web/js/board-material.js`), lit by one large soft
  light at the upper left; thumbnails from 7 px a cell and the exported
  review image use the same ones. Every shadow is drawn before any stone:
  a soft one thrown to the lower right and a tight one under the rim. The
  hover preview is the stone itself at 55 % on the bare wood. All board
  colours live in one place, `src/web/js/theme.js`; the board and the
  small boards read it, and follow the theme live (also when
  *System* switches while the app is open).
* **One board.** A page that is not a game, a review or a problem being
  solved still has its board (`app/stage.jsx`): the game in progress, the
  next problem, the record under the pointer, or an empty board. A single
  move is a stone set down; another position altogether fades in over the
  last one in 180 ms, so nothing blinks.
* **Paper (Settings → Board).** An archival Japanese Go-book print style:
  warm matte paper (`#F2EFE7` light, `#282723` dark) with zero wood grain,
  crisp ink lines and clean flat-matte rimmed stones for long, fatigue-free
  study and reading.
* **High contrast (Settings → Board).** One optional style for bright or
  dim rooms and low vision: a plain near-white (light) or near-black (dark)
  surface, full-strength lines 1.5× as heavy, flat stones with clear rims
  (the white stone's rim on white, the black stone's on black), no sprites
  and no shadows. Used by itself when the system forces colours (Windows
  high contrast).
* **Lines.** Inner lines are whole device pixels (2.2 % of a cell, 1 to
  1.5 css px), snapped to the pixel grid so they never blur. The outer frame
  is half as heavy again. Ink, not black.
* **Star points.** Radius 7 % of a cell, 2 to 4.5 px.
* **Stones.** Diameter 0.964 × cell; a placement jitter of at most 1.5 % of a
  cell, so they lie as if set down by hand.
* **Territory and ownership.** Small squares in the side's own stone colour,
  with that stone's rim where the colour alone would sink into the board.
  Figures on a candidate's disc are white or near-black, whichever reads
  (`inkOn`), at ≥ 4.5:1 on every board.
* **Coordinates.** Outside the grid, 0.3 × cell (11–13 px), `--text-3`-like
  colour, each centred on its line. On by default for 19×19 and 13×13.
* **Marks.** Last move: a thin ring on the stone, 0.4 × cell across, its
  line 5 % of a cell and never under 1.25 px, in the stone's opposite tone
  (light on black, dark on white) — it reads on both colours in every
  palette where a filled dot sat heavily on a white stone; a numbered stone
  carries no ring; Settings → Board can leave it out. Hints, cursor and the
  pending stone use the accent. Mistakes use `--bad`. A mark on a white
  stone uses the light theme's signal colours and on a black stone the dark
  theme's, whatever the board.
* **A window of the board.** A problem or a lesson may show a part of the
  board: always a square, at least eight lines apart, so it fills the same
  frame as a whole board, without coordinates. A whole board has the same
  margins and coordinates on every page, so its lines stay where they are.
* **Small boards.** Only two are left: the chart's hover card (76 px) and
  the key moments of the exported review image. One renderer
  (`src/web/js/thumb.js`) draws them at device pixels in the board's
  colours: cells are whole device pixels; grid lines appear from 4 px a
  cell and star points from 8 px; a white stone always has a hairline rim.

## 6. Components

* **Buttons** — a word that can be pressed: `--t-label` with 12 px of
  reach on each side, a fill only under the pointer. The first of a row
  stands flush with the text above it. One a page is `primary`: ink,
  40 px (32 in a row or a panel's card). `danger` is a word in `--bad`.
* **Danger, solid** — only inside a confirmation of something that cannot
  be undone (clear all data, restore a backup): a `--bad` fill with
  `--on-bad` text. What can be undone is not confirmed: it happens, and a
  toast offers **Undo**.
* **Toasts** — one line at the bottom centre, on the inverse of the page
  (`--text` with `--on-primary`). Four tones: info (no mark), success (a
  check in `--inv-good`), warning (a triangle in `--inv-warn`) and error
  (`--bad` fill, `--on-bad` text). Each has a close button; at most one
  action ("Undo"); at most three on screen. Info, success and warning go
  after a time that follows the length of the text (3 s at least, 8 s with
  an action) and wait while pointed at or focused; an error stays until it
  is closed. A plain message never blocks the board under it.
* **Loading and errors** — nothing for the first 300 ms; then one quiet
  line with a small spinner; on failure one sentence and **Retry**, where
  the click was. A view that cannot be shown is replaced by the error card
  (a sentence, **Try again**, **Go to Today**), never left half drawn.
* **Segmented control** — a `--fill` track; the selected segment is a raised
  surface chip (`--shadow-raised`; a `--fill-2` chip in the dark theme). Used for 2–4 mutually exclusive options.
* **Rows** — a list is rows between hairlines, 56 px, no box: a name in the
  serif, a second line in `--text-3`, and what can be said in a word or in
  dots on the right. The row whose position is on the board is in ink
  (`.shown`).
* **Dots** — progress through up to ten things: one ring each, filled when
  done. Past ten, "20 / 53".
* **Word tabs** — a choice of lists on one page, in words; the one shown is
  in ink, the others in `--text-3`.
* **Choices** — one of a few in words: the chosen one in ink with a thin
  line under it, the others in `--text-3`. No boxes, no fills. The same
  look for a setting, a size, a colour, a clock and a language.
* **Steppers** — a number between a minus and a plus, without a border.
* **Sheets** — everything that opens over a page (New game, Settings, a
  confirmation, an import, the shortcuts) opens in the column beside the
  board (from 861 px), with no scrim and no shadow: the page's own place,
  titled like a page, the board in full light. Nothing the app asks or shows
  covers the board. New game's board is the one the game begins on: its size
  and handicap stones change with the choices. A question's answers stand
  right under its words. In a narrow window a sheet rises from the bottom,
  over the text. One primary action in the footer.
* **Questions of a game** — a pass, a count before the end, a resignation —
  are a line and two buttons under the players: who plays and the clocks
  stay where they are. What cannot be taken back starts on Cancel.
* **More below** — a column or list cut by its lower edge fades out over its
  last lines; at its end it does not (`page-care.js watchMore`).
* **The two lines of a key move** stand whole above the foot however long the
  words are (`.moment-show`); the words scroll behind them. Below 880 px of
  height the spaces and the line of the game give way first.
* **Menus** — surface, `--shadow-pop`, `--r-2`, a `--s-1` inset; items 30 px.
  A menu of choices (an order) opens from a quiet button that names the
  choice in force, and checks it in the list.
* **Icons** — one family (`src/web/js/app/icons.js`): 20 × 20 grid, 1.5 px
  stroke, round caps and joins, solid fills only for stones. 16 px in
  buttons. A label that says it needs no icon beside it.

## 7. Screen compositions

* **The four places.** *Today, Play, Practice, Library* as four words over
  the column, a dot under the one you are in; *Settings* at the end of the
  line, and beside it — only when there is something to say — the status:
  an update ready to install, a download and how far it is. In the
  packaged app on Windows a small menu follows it. On macOS the empty
  strip above the page drags the window and the traffic lights stand over
  the board's margin.
* **The page's row.** Under the places, only on a page inside a place: the
  way back (*← Practice*), where this is, and at most a few quiet tools.
  History back/forward stays on keyboard shortcuts (`⌘[`/`⌘]`) and the Go
  menu.
* **Play: the quiet game.** While a game is being played the window holds
  the board, the two players and four words. A player is a stone, a name,
  level and captures, and the clock in the serif with its byo-yomi under
  it. Whose turn it is is said once: that name is large and in ink
  (`--t-title`), the other small and grey (`--t-label`), on one line height
  (`--name-line`), so nothing under it moves. There is no heading for the
  turn (a screen reader is still told), no dots while the computer thinks,
  no move count. Over a turn nothing in the column changes but the turn,
  the captures and the clocks, and no word changes its place; what appears
  (a hint, a question, a note) appears under the players
  (`scripts/ui-tests/play-quiet.mjs` watches every frame).
  The four places, Settings, the game's facts in one line and the last five
  moves with *All moves* are there but unseen, each in its own place: they
  come when the pointer moves over the column and go 2.5 s after it rests,
  or at once when it is back over the board; the keyboard's focus shows
  them, and `⌘.` keeps them until it is pressed again. A game that is
  paused, being counted or over is not quiet. At the foot the actions as
  words: Pass, Undo, Hint, More.
  The balance and the verdict on each move are off unless Settings →
  Playing turns them on: the review has both. When they are on their lines
  have their places from the first move.
  Pausing a rated timed game veils and isolates the board and hides the
  move list until resumed; byo-yomi scales main time by board size (3 / 5 /
  10 min) with a subtle countdown in the last five seconds.
  *More* holds Redo, Review so far, Count, Save, Export SGF,
  New game and Resign. ← and → do nothing during a game: looking back is
  *Review so far*, chosen from the menu, and that review's one primary is
  *Back to the game*.
* **Undo, redo and the unrated game.** Undo takes back the player's move
  with the computer's reply to it; Redo (the menu, ⇧⌘Z) plays the same
  moves again, the reply included, until a new move is played. An undo
  that is redone leaves no trace. The first undo or hint of a rated game
  says once, in an info toast, that the game will not be rated; the result
  card and the review's result line then say why in one phrase ("Not
  rated: you took back moves").
* **Passing.** No sheet. The first pass of a game is asked in the panel,
  where the actions were: one sentence, *Pass* (the primary, focused) and
  *Cancel*; Esc or a move on the board takes the question away, and the
  shortcut pressed again confirms it. Later passes are played at once: the
  status line says who passed ("You passed · …") and Undo takes it back.
  A pass that answers a pass ends the game, so it is asked the same way;
  the count is then one step away, and *Keep playing* in the count undoes
  it.
* **The count.** The board shows the count itself: a small square of each
  side's colour on every point of its territory, dead stones faded; a
  click on a group marks it dead or alive. When an unsealed border leaves
  neutral points outside seki touching both colours, one quiet line in the
  card names the area. Only wide open ground (a square of four points) is
  tinted, with the advice to resume and close it: a count the app itself
  offered never says it came too early. The card beside it has both
  totals with what they are made of, the result, one line saying what the
  board shows, *Accept result* (the primary) and *Keep playing*. Count
  before the game is decided (Game → Count, with no offer to count on
  screen) asks first, and a game ended that way is not rated. After a game
  that was counted, the review's result line has a small menu with *Count
  again*: the same card over the final position, with *Confirm the new
  count* and *Cancel*; the panel's own primary is hidden meanwhile. The
  new result replaces the stored one and the game's rating step (never a
  second step); a rated game can be counted again only until another game
  on that board size is rated.
* **Review (also the post-game review).** When a game ends, its board
  turns into its review on the same page; a game opened from the history
  opens in the same view. Board left, panel right: the result line (the
  result, the game's facts, the change of the estimate or why the game
  was not rated; one small line while a key move is on the page), then
  three tabs (segmented control), with the key moves' numbers at the end
  of the same row, always there. *Key moves*: up to three, one at a time,
  the costliest first: what went wrong as the heading, why, the move and
  what it cost, and the two lines to look at. The board plays its better line by itself, a
  stone every 0.6 s up to five, as numbered see-through stones (all at once
  with reduced motion), so the better way is seen, not read as coordinates.
  The text is what the move was about, what the better move does, and, with
  an accent rule at its left, one habit for the next game. Each sentence
  needs a fact on the board or in KataGo's ownership
  (`src/web/js/app/moment-why.js`), and that both of KataGo's closer looks
  found it, the second twice as long; where they differ the milder of the
  two readings is said, else only what is sure: where the points went, the
  better move and what it does, and no habit. No key move is shown before
  both looks are done, so none is taken back: until then there are the
  line of the game and the progress. The same thing missed again within
  thirty moves is one key move, and moves of a decided game give way
  (`explain.js`). The step of the line on the board is said in words, with
  a small arrow at each side. An offline estimate shows its turning
  points only, without a loss or a better move. *Whole game*: the balance
  chart (Black's lead above the line in Black's colour, White's below in
  White's; the key moves marked with their numbers, the one on the board in
  the accent), where the game left the book, and the game in three phases
  (only when KataGo analysed it). *Notes*: comment,
  marks, variation tree, and two small Undo / Redo buttons for the edits.
  At the foot, over every tab but *Whole game* (which has the large chart):
  the move, who leads there, and the whole game as one line to move along
  (a range input drawn as the lead, the key moves as dots; hovering a live
  candidate previews its continuation on the board and shows its win rate
  and score delta there). A key move of a
  KataGo-analysed game of your own has *Try again*: the board goes to the
  position before it and the panel shows one card with KataGo's verdict
  (no primary in it). Under the result of a game against the computer,
  and in New game when the opponent is a kyu level, the desktop app
  offers the human-style model in one quiet line (Download, and a close
  button that hides it for good) until it is installed. The one primary
  action is *New game* after a game
  you just played, *Back to the game* in "Review so far", *Continue* for
  an unfinished game looked at from the Library, *Play from here*
  otherwise (opening the setup sheet to pick opponent, colour, strength
  and clock for the branch). A record opens on its final position and moves to the
  costliest key move when the analysis is there, unless the player has already
  moved. A classic opens on its famous move when it has one written for
  it; under its note, those moves are rows in the key-moment style (stone,
  title, move number and point on the right); the one on the board becomes
  the column's heading, with its note. Stepping through the moves is at the
  foot, beside the primary.
* **Review: a line being tried.** A stone played on the review board is
  not an edit: it starts a line being tried, and one quiet bar in the
  panel says so — "Trying a variation · AI reply · Keep · Discard"
  (accent-soft, the variation bar's look). Turning on *AI reply* lets
  KataGo answer each move in the draft variation so a player can test a
  sequence live; ⌘Z takes back both the reply and the move before it.
  ← and → stay inside the line, from the position
  it left to its last move; Esc, Discard or moving anywhere else returns
  to that position and drops it. Keep makes it a variation of the record,
  saved at once. A line that was not kept is never saved. Outside a line
  ← and → follow the main line (or the kept variation the board is in).
* **Review: edits can be undone.** Comments, marks, clearing marks,
  keeping, promoting and deleting a variation go through one edit history:
  ⌘Z / ⇧⌘Z while a review is on screen (in a game ⌘Z is still "undo
  move"), and the two buttons in *Notes*. Removing something is not
  confirmed: it happens, and a toast says "Variation deleted · Undo" or
  "Marks cleared · Undo". A comment is written when its box loses the
  focus and when the app quits, not only on a timer.
* **Review: the tools.** Icon-only tools, each with its own picture and
  its name shown under it on hover (after a third of a second) and on
  keyboard focus (at once), on the inverse of the page like a toast: live
  analysis (sparkle), territory (eye), export image (a picture), Export
  SGF (an arrow out of a box), close (×).
* **Teaching: the warning.** The warning compares the board before and
  after the move as one network sees both, never with the opponent's own
  search. It interrupts only after a closer second look agrees, comes up
  once and complete, and never changes while it is read. It gives a reason
  only when both looks found it; else it says only where the points went,
  or only the number. It never names the better point: *Show better* does.
  A hint that does nothing obvious on the board says what would be lost by
  leaving the point alone, or gives no reason. On a small board it names
  only the part the point is in.
* **Teaching on a small board.** A game of twenty moves cannot stop eight
  times. Only a blunder of 12 points or more stops it: the first, a worse
  one, another only after eight of the player's moves; a move tried again is said once more
  and then let go. The rest is in the review, and Settings says so: no
  stop does not mean a good move.
* **"Shall we count?"** is asked only when counting now gives what KataGo
  expects, within three points: it is sure of a side long before the side
  is fenced, and the count gives unfenced ground to nobody. Nor while a
  stretch of ground (a square of four empty points or more) is still open
  to both. The question stands in the column, where the pass is asked, and
  covers no stone. When four stones or more of a side would be taken for
  dead it says how many and whose: a player may not see that they are.
  *Keep playing* is always the other button.
* **Review: the area lost.** One thin line round the area, at 70 %, with
  round corners; notches and hairs a point wide are smoothed away, and at
  the edge it ends just outside the last line. Nothing is tinted.
* **The free board.** *Open board* at the foot of the Library opens an
  empty board in the review's layout: Black and White alternate, a stone
  is the record itself (no line being tried), stepping back and playing
  elsewhere makes a variation, ⌘Z takes a stone back. The panel: what it
  is in one line, the size (9 / 13 / 19, while the board is empty), the
  position's estimate when live analysis is on, notes and the tree. One
  primary: *Save to Library* (then *Play from here*). A saved board is a
  row of the Library named "Free board"; it is not a game to continue.
* **Today.** The app opens here. The board shows the game in progress;
  else the costliest move of the last game that has not been tried since,
  to play again (a stone on it is the try; problems like it come after);
  else an empty one of the suggested size. Over the heading the date; the
  heading says what the board waits for ("Move 75. Your turn.", or the
  suggested game), one line of facts, the page's one primary and one quiet
  alternative. At the foot, level with the foot of the board: today's
  practice as one row (its next thing, a dot for each, *Start* /
  *Continue*; the placement quiz in its place before the first path), then
  the level as one large number with its ± and, from three rated games,
  its line over the newest forty with the change in words ("up about 2
  ranks over 30 days" — honest ≈, no axis). Behind *Your progress*: this
  week in one line (a part that is zero is not said), what is mastered (a
  thin bar in three parts — mastered, learning, not started — and, on
  click, theme by theme), the last four weeks as 28 dots, a day practised
  or not (never a streak, never a count of days missed), and the newest
  milestones, three at most. What has nothing to show is left out: a new
  player sees no empty chart. A milestone reached is said once, in one
  success toast.
  On the first day too: after onboarding a beginner lands on Today, never
  straight on a board or in a lesson, and the hero is what the onboarding
  answer asked for, one click away: lesson one for someone who never
  played (*Start here*), the gentlest 9×9 game for someone who knows the
  rules. A player has already answered one more question (their level), so
  picking it starts the even 19×19 game itself: every answer reaches a
  board in two clicks. After three finished 9×9
  games a beginner's suggested game is 13×13, and six games there (two for
  someone past the beginner ranks) come before 19×19, which then stays; the quieter second offer beside the hero is the next board
  up (a quick 9×9 beside the full board).
* **Onboarding.** At most two short steps on a plain page, in the
  system's language (four quiet language names in the corner change it):
  *Have you played Go before?* (three answers, under a welcome that says
  the app is offline); for a player, *How do you usually play?* — five
  levels in words (now and then ≈ 18 kyu, regularly ≈ 12 kyu, a club
  player ≈ 5 kyu, around 1 dan, strong dan ≈ 4 dan), no slider; a pick
  starts the game, and the rating finds the level from the games. One
  quiet line at the foot: which rules new games use (those of the
  language: Chinese rules in Chinese, Korean in Korean, Japanese
  otherwise) and that Settings changes it.
* **Small screens.** The window is 1200 × 900 and never larger than the
  screen's work area, where it opens centred; it can be made 720 × 600, or
  as small as the work area if that is smaller. At what 1080p leaves at
  150 % and 175 %, and 1366 × 768 at 100 % and 125 %, every button can be
  pressed where it stands.
* **Narrow windows (720–860 px).** The board on top, centred, at one size on
  every page; the column under it across the window. In a game the two
  players side by side with their clocks, then the actions, and the move
  list behind a disclosure (*Moves*), unseen like the rest while the game
  is quiet. A heading is one step
  smaller; the foot of a panel stays in view when a long text scrolls.
* **Play (v12).** The board. With no game on it: the suggested game (the
  one primary) and *Set up another game* at the foot. v13: "no game on it" is
  literal — with nothing saved, Play opens on that home (the suggested
  game with its handicap), not on a game against the last chosen
  rank; a game restored at launch with no move of the player's yet (only
  the computer moved) also leaves Play on its home, while a game started
  in this session stays on the board. Today's hero and Play's *Continue*
  use the same rule as unfinished games below.
* **The computer's move (v13).** When the engine cannot give one, the
  offline engine plays it; when that fails too, the panel says so and
  offers *Retry* (the one primary). The game is never left waiting on the
  computer with nothing to press.
* **Practice.** One path chosen for you: a short ordered list of rows
  (the next lesson, reviews due, the week's focus, one stretch problem,
  new problems, the beginner bridges). Problems that follow one another
  with the same theme and reason are one row, named after the theme with
  its count ("Ladders · 4 problems") with a dot for each on the right. The
  next thing is on the board and is the page's heading — a problem by its
  goal, a lesson by its name — and a first stone set on the board starts
  it, as *Start* does. Each row says
  why it is there in the model's own terms: *Due for review*, what your
  games showed ("Came up 3 times in your last 4 games"), *A step up*,
  *New at your level*, then how hard it is. Above the rows: the week's
  focus in one line (its evidence there only when no row says it), and
  one quiet line with the review load on the left ("4 to review today ·
  37 mastered", zero parts left out) and the day's size on the right — a
  small segmented control, 3 / 5 / 10. One primary (*Start* / *Continue*)
  plays the rows as one session; at the end a quiet "done for today".
  Below it, on the same page: the course as one group of unit rows, the
  problem topics as rows, the basic shapes as chips. Before the first
  path, someone who knows the rules is offered the placement quiz in its
  place: one card with the one primary (*Start*) and a quiet *Not now*;
  10–12 problems, the page's row saying which one; its result is a
  difficulty and the ranks it is meant for ("You start at Level 2
  (≈ 18–14 kyu)").
* **Library.** Three lists, one at a time (word tabs): *My games*, *Classic
  games*, *Openings and joseki*. The record under the pointer or the focus
  is on the board and its row is in ink; before one is looked at, the
  first. A click opens it. *Import SGF*, *Paste SGF* and *Open board* are
  at the foot; the page has no primary.
  *My games* — first the games left unfinished, a group of their own under
  a small heading (three rows, then *Show all*; each row says *Continue*,
  and its menu has *Look at it*, Export SGF and Delete; with more than
  three, a quiet *Clear unfinished games…* at the heading's right, which
  asks first); then the finished games and records (the first eight until
  *Show all*). From six games on, one line above the list has the filter
  chips, the search field and the order: a quiet button that names the
  order in force and opens a menu (newest, oldest, by result), never a
  native select. A row says the title (the opponent, or the record's
  name), then on one line when ("Today", "Yesterday", "3 days ago" within
  the week, then the date), the board, the moves, who played when the title
  does not say, and — quietly, for a game KataGo analysed — its biggest
  swing; the result on the right.
  *Classic games* — all 20: the year, the name, the players, the result;
  each on the board at its famous move.
  *Openings and joseki* — one line saying what it is, and two rows: the
  whole board, the corner.
  A game or classic opens its review in the Library; Esc or the Library
  again comes back to the list. The player's games are analysed in the
  background by themselves; a row says so only while it is being analysed.
* **Importing.** One record opens in the review. Several files (picked,
  or dropped on the window) are all imported and the Library stays on
  screen: one toast, "Imported 5 games", with *Undo*. A file with several
  games opens a sheet that lists them (players or "Problem 12", date,
  board, moves, result), fifty to a page, each row opening its game, with
  *Import all* as the primary (asked first above fifty). ⌘V on the list,
  or *Paste SGF*, imports a record from the clipboard. Whatever the import
  has to say is all shown: one warning in the toast itself; more, or files
  that could not be read, behind the toast's *Details* — a sheet listing
  each with its file's name, with *Undo import*.
* **The opening explorer.** Board left, panel right; the book's
  continuations carry letters on the board and head the rows of the
  panel. A row says what kind of move it is, and what it loses only when
  that is half a point or more; the win rate only for a move that loses
  something or a live candidate; the search count only while a live
  search runs, never "0". A balance within half a point reads "about
  even".
* **A topic.** Its problems as numbers, level by level (the header says done
  of total): plain when not tried, on a fill once solved, ringed when due
  for review, with a dot when tried and not solved; the same in words for a
  screen reader. The number under the pointer or the focus is in ink, its
  problem on the board exactly as it will open, and at the foot its goal
  with *Start*. Arrow keys move through the grid, which is one tab stop;
  Enter opens.
* **Difficulty.** Five levels, called *Level 1* … *Level 5* (难度 1–5)
  with the five-dot meter, never a word that reads as a rank or a class
  of player; where it helps, the ranks a level is meant for, marked ≈
  (1: 30–19 kyu, 2: 18–14, 3: 13–11, 4: 10–7, 5: 6 kyu and stronger).
* **A problem's name.** The name of a shape or technique is most of the
  answer, so it is not shown before the problem is solved or its answer
  shown: the page's heading is the goal ("Black to play: kill"), and
  lists show the name only of a problem
  the player has solved, and the placement quiz and every review follow
  the same rule. Once solved, the name is the result line ("This problem:
  Straight three"), and its theme joins the
  facts. A hint may name the technique: asking for one is a choice. After
  a miss the panel says when the problem comes back ("It comes back
  tomorrow").
* **Going on.** Nothing in a lesson or a session goes on by itself: a
  solved step keeps its feedback until *Continue* or Enter, and Enter is
  the primary button of a finished problem or drill too (also with the
  board focused). A lesson step with its own goal says it in the goal
  line.
* **Settings.** In the column, its panes in words on one line (arrow keys
  move through them), one shown. No pane is taller than the column — at
  1200 × 800, in four languages, with larger text (`scripts/ui-tests/shell-settings.mjs`); a
  pane that would grow past it is split. Choices are words, switches and buttons, never a
  native select. The panes (older pane ids `"you"`, `"engines"`
  map to the one that holds their settings):
  *General* — language; theme, larger text and sound (Off / Quiet / Normal
  / Loud; a change plays one stone at the new level); one row for your
  level (the estimate with its ±, and *Change…*, which asks the level
  question in a sheet of its own) and daily practice size (3 / 5 / 10).
  *Board* — Standard or High contrast, coordinates, move numbers, the
  last-move mark; confirming moves in games and in problems (one pair,
  phrased alike).
  *Playing* — teaching mode, the balance while playing, live analysis in
  review, matching the opponent to your level; the rules for new games,
  with what they mean in one line.
  *Engine* — the two larger networks (*Human-style play* and *Deep
  review*): there, or their download with its progress; the KataGo build
  that runs, why it fell back if it did, and *Measure speed*.
  *Data* — backup and restore (*Undo the last restore* for 30 days
  or until a backup is exported), *Show data folder* (packaged app only)
  and erase all data.
  *About* — updates; version, the offline line, feedback,
  shortcuts, and the open-source licences, folded.
* **Problems.** A problem window is widened towards the open side to a square
  of at least eight lines, so stones keep a natural size and the corner
  keeps its surroundings.
* **New game.** The recommended game is pre-selected and *Start* is the
  only primary action; the three sizes in the face of the headings, the
  chosen one underlined in ink, each with what it is (19×19, the
  standard board, about an hour; 13×13, about 25 minutes; 9×9, quick, about
  10 minutes); opponent, strength, colour and the clock on one row each;
  handicap, komi and rules under *More options*, whose closed row sums
  them up.

* **Unfinished games.** Nothing replaces a game in progress silently. A
  game without a result that New game, *Play from here* (a review, the
  explorer), onboarding or continuing another game would replace is first
  saved to the Library, in its group of unfinished games, and a toast says
  so. It takes two moves of the player's to be kept: a single stray click
  does not make a row. Opening its row continues it — the same record,
  opponent, colour, clock and rating setting; *Look at it* in the row's
  menu opens it in the review instead, without touching the game on the
  board. A rated game looked at this way is not rated any more, as with
  *Review so far*. Finishing it fills in that record. An unfinished game is not
  rated, does not count in the week, and is not analysed in the background
  until it is finished. This was chosen over a confirmation sheet
  ("Replace the game in progress?"): saving costs the player nothing and
  never interrupts, and a game saved by mistake is one Delete away.
  (Explicitly saved games without a result behave the same way.)
* **Safe state (v13).** When the app's own files cannot be read it shows
  one card in place of the app (no onboarding): what could not be read,
  *Retry* (the one primary, focused), *Continue read-only*, and *Start
  these files over* when the files were only damaged and a copy is kept;
  after *Continue read-only*, one quiet line above the page says changes
  are not saved, with *Retry*. The packaged app without its bridge shows
  the same card with *Retry*. See `docs/storage.md`.
* **Dangerous confirmations (v13).** A sheet that deletes or replaces
  something (delete a game, clear data, restore or undo a restore) opens
  with *Cancel* focused, so Enter alone never confirms it.

* **Less on screen (v8).** Every element has to serve playing or learning.
  The play panel says nothing before the first move but one quiet line;
  the review keeps its status (analysis, where the game left the book) on
  one line; there is no list of background work to manage. A new element in a release comes with one taken away.

## 8. Motion

| Token | Duration | Use |
| --- | --- | --- |
| `--dur-1` | 120 ms | hover, press |
| `--dur-2` | 200 ms | small enter/leave, menus |
| `--dur-3` | 320 ms | place change, sheets |
| `--ease-out` | cubic-bezier(.16,1,.3,1) | every entrance (`--ease` is the same curve) |

Nothing
bounces except a placed stone (140 ms settle). Captured stones lift off
and drift towards the capturer's lid in 260 ms. Everything respects `prefers-reduced-motion`.

## 9. Sound

Stone click on placement (≤ 40 ms attack), a softer click for captures,
nothing for UI. Levels are fixed relative to the stone (captures −6 dB,
result −3 dB). The volume is a setting (Settings → General): Off, Quiet
(about −10 dB), Normal and Loud; changing it plays one stone at the new
level.

## 10. Visual acceptance checklist

Run for every screen at 1200 × 800, 1440 × 900 and 1920 × 1080, light and
dark, in all four languages, before every release:

- [ ] Exactly one filled (primary) button visible.
- [ ] The column's first line stands level with the board's top, its foot with the board's bottom; every row's words start on one edge.
- [ ] Text uses only the type tokens; no bold (700) anywhere.
- [ ] The accent appears at most once per region and never on a button.
- [ ] The board is the same rectangle on every page; the only large empty space is between the column's head and its foot.
- [ ] No explanatory grey text visible that is not needed right now.
- [ ] Board lines are crisp at 1× and 2×; star points and stones to spec.
- [ ] Focus ring visible on every interactive element via keyboard.
- [ ] Contrast: body, secondary and tertiary text ≥ 4.5:1 (large text ≥ 3:1; v13, was 3:1 for tertiary).
- [ ] Windows high contrast (forced colours): focus, buttons and the selected choice stay visible (v13 `@media (forced-colors: active)`).
- [ ] Nothing truncates or wraps awkwardly in Korean, Japanese or Chinese.
- [ ] Reduced motion: nothing animates except opacity.

The automated part (`npm run ui-test`) checks contrast, primary-button
count, layout budgets and pixel baselines; the rest is a human pass.

Since v7 a cross check (`scripts/ui-tests/shell-cross.mjs`) visits every place
and page — Play's home, Learn and a problem, the explorer, a classic in
review (every tab), a finished game's post-game review (every tab), every
Settings pane — in four combinations of language, light/dark and larger text, and
runs the accessibility audit, the raw-key, clipping, sideways-scroll and
one-primary checks on each. A new page joins that list in the same change.
`scripts/ui-tests/shell-audit.mjs` adds the audit of (Play's home for a new player,
the confirm-move switches, *Undo restore*, the safe state, *Retry* and a
problem shown turned, in four languages), and the audit asks 4.5:1 of small text.
