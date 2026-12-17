# Bridgekeeper

A self-contained, browser-playable chess-like bridge duel built to be easy to modify and control from a human UI or an agent. It is an original starter, not a reproduction of *King of the Bridge*: exact source-game rules and animations could not be verified, and its visual design and animations are original.

## Run

From this directory, run `python3 -m http.server 8000`, then open `http://localhost:8000`. No build step or package install is needed. The built-in opponent is a lightweight legal-move agent; set `agentSide` to `"none"` for two humans or choose `"light"` / `"dark"` to assign the agent.

## Starter rules

- Light and dark alternate moving one piece.
- Pieces use familiar chess movement; sliding pieces cannot jump.
- Pawns can advance one square, optionally two from their starting rank, and capture diagonally.
- A pawn reaching the far rank promotes to the configured piece.
- Capturing the opposing king wins. Check, checkmate, castling, and en passant are intentionally outside this first variant.

The rule pack is in `rules.json` and editable in-game:

```json
{
  "agentSide": "dark",
  "agentDelayMs": 650,
  "allowPawnDoubleStep": true,
  "promotionPiece": "q"
}
```

`game.js` separates rule validation, move legality, move application, and agent choice so behavior can be extended without changing the board UI. The board and piece glyphs are generic, and the arrival/selection effects are CSS-driven.

## Agent API

The game exposes a small API in the page:

```js
const game = window.bridgeGame;
const state = game.getState();
const moves = game.getLegalMoves(); // { from: [row, col], to: [row, col] }[]
const result = game.submitMove({ from: [6, 4], to: [4, 4] });
const unsubscribe = game.subscribe(nextState => console.log(nextState));
```

Rows are `0..7` from dark's back rank to light's, columns are `0..7` from file `a` to `h`. `submitMove` returns `{ ok: true, state }` or `{ ok: false, error }`; illegal actions do not mutate the game. `getState()` returns a copy, not the live mutable state.

## Tests

Run `npm test` with Node.js 20 or newer.
