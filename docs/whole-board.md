# Whole-board questions

"Which point is the biggest?": a position from a whole 19×19 game and three
or four lettered points. After one choice the page says how many points
each is behind the best and shows the moves expected after it.
Content: `src/web/js/content/whole-board.json`; made by
`scripts/make-whole-board.mjs`; shown by `src/web/js/app/whole-ctl.js` and
`src/web/js/practice/whole.jsx`.

## Where they come from

1. **Games.** 48 games of 130 moves that KataGo's human-style network
   played against itself at 12, 8, 5 and 2 kyu and 1 dan. The mistakes in
   them are ones people of that level make.
2. **Mistakes.** The app's own review (`describeMistakes`) picks them. One
   that turns on a tactic is left out: the problem bank teaches those.
3. **The points.** The best move, the move that was played, and up to two
   others the human-style network finds likely for players of 15 kyu to
   3 dan.
4. **Two networks.** The network the app ships (b6c96) and a much stronger
   one (b18c384nbt) each search the position after every point. A question
   is kept only when both put the same point at least **three points** ahead
   of every other, and the strong one finds nothing more than 1.5 points
   better.

## What a question says

- **Points**: the strong network's difference, to the half point. They are
  estimates.
- **A reason** only when both networks lead to the same one
  (`moment-why.js agreed`); otherwise none. Reasons are never written by hand.
- **Kind**: where the best point was compared with the last move and the
  move played (`play/whole-board.js wholeTheme`). The same rule sorts the
  mistakes of your own games, so practice after a mistake is of its kind.
- **Level** (3 to 5): how often the human-style network, imitating players
  of 10 and 5 kyu, chooses the best among the lettered points.

## Rules for changing them

- An id is the name of the player's record of that question. Once released,
  it is never given to another position.
- Whole-board questions say nothing about the solving level and are not in
  the placement quiz: a guess is right a third of the time.

## Not checked

No dan player has gone through them. The levels come from a network that
imitates people, not from people.
