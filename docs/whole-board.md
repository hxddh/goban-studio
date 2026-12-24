# Whole-board questions

"Which point is the biggest?": a position from a whole 19×19 game and three
or four lettered points. After one choice the page says how many points
each is behind the best and shows the moves expected after it.
Content: `src/web/js/content/whole-board.json`; made by
`scripts/make-whole-board.mjs`; shown by `src/web/js/app/whole-ctl.js` and
`src/web/js/practice/whole.jsx`.

## Where they come from

1. **Games.** 88 games of 130 moves that KataGo's human-style network
   played against itself at 12, 8, 5 and 2 kyu and 1 dan. The mistakes in
   them are ones people of that level make.
2. **Mistakes.** The app's own review (`describeMistakes`) picks those of
   four points or more in a game not yet decided. Some also hold a tactic;
   they are asked as a choice on the whole board all the same.
3. **The points.** The best move, the move that was played, and up to two
   others the human-style network finds likely for players of 15 kyu to
   3 dan.
4. **Two networks.** The network the app ships (b6c96) and a much stronger
   one (b18c384nbt) each search the position after every point (150 and 40 visits). A question
   is kept only when both put the same point at least **three points** ahead
   of every other, and the strong one finds nothing more than 1.5 points
   better.

The four kinds are kept level: at most 90 of one, at most nine from a game.

### For beginners (v23)

The first 304 were mistakes of 12 kyu and better, so none was easy. Another
80 come from games at 20, 18 and 15 kyu, by the same rules and two more: the
network imitating 15 kyu finds the answer at least half the time, and the
answer leads by **five points** or more for both networks. At most 40 are of
one kind. Most are nearby points or answers to the last move: that is what
a beginner sees.

## What a question says

- **Points**: the strong network's difference, to the half point. They are
  estimates.
- **A reason** only when both networks lead to the same one
  (`moment-why.js agreed`); otherwise none. Reasons are never written by hand.
- **Kind**: where the best point was compared with the last move and the
  move played (`play/whole-board.js wholeTheme`). The same rule sorts the
  mistakes of your own games, so practice after a mistake is of its kind.
- **Level** (1 to 5): the first of 20, 15, 10 and 5 kyu at which the
  human-style network, imitating such players, mostly chooses the best among
  the lettered points (70 % for the first two, half for the others). The
  first 304 were not asked at 20 kyu, so none of them is level 1; 38 of
  them changed level in v23, nothing else about them did.

## Rules for changing them

- An id is the name of the player's record of that question. Once released,
  it is never given to another position.
- Whole-board questions say nothing about the solving level and are not in
  the placement quiz: a guess is right a third of the time.

## Not checked

No dan player has gone through them. The levels come from a network that
imitates people, not from people.

## A second look

Twenty questions picked at random were searched again by the stronger
network with four times the visits (160 after every point). All twenty kept
their answer, and no difference moved by more than two points.

In v23 every new question got this second look, 83 of them. The best point
stayed the best in all. In three its lead fell below five points, so they
were left out, which leaves 80. In five of those kept a difference moved by
more than four points; the page shows the first figures.
