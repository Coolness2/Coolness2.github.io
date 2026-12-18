# King of the Bridge — Alpha

A static, browser-playable Troll Chess variant based on the supplied 11th Edition rule book and achievement guide. This release adds a redesigned bridge table, local multiplayer, a Troll opponent that can cheat, revenge moves, slip-and-help mechanics, gifts, castles, valorite scraps, an evolving rulebook, and a public agent API.

This project is an independent implementation using the supplied game sprites and visual references. It does not include the original game's code. The provided reference images and GIF are kept in `assets/references/`.

## Run

From this directory, run `python3 -m http.server 8000`, then open `http://localhost:8000`. No build step or package install is needed.

Drag pieces onto a square to move; tap a sleeping piece to wake it. Use **Y** to retry and **N** or **Esc** to pause and open the menu. The menu switches between **Play the Troll** and **Local multiplayer**, lets you accuse the Troll and edit the rule pack, and appears automatically when the game ends. Click the left or right half of the rulebook, or use the arrow keys, to cycle through its illustrated pages.

## Alpha rules

- Pawns move one square in the four cardinal directions.
- Knights jump; Kings move one adjacent square.
- Bishops move diagonally and may leave the board.
- Rooks move orthogonally and can eat friendly pieces.
- Queens move like a rook and bishop combined.
- The human may control the Troll's queen.
- A Queen cannot normally capture the opposing King.
- Capturing with the Queen mirrors the board horizontally.
- Bishops leave gifts of knowledge on their starting squares.
- Hidden slippery tiles make pieces sleep until selected and helped.
- Adjacent Rooks form Castles, which generate valorite scraps.
- Pawns reaching the far rank ascend and leave the board.
- The Troll occasionally cheats. Successful accusations unlock revenge play; false accusations lose the game.

The rule pack is in `rules.json` and editable in-game:

```json
{
  "agentSide": "dark",
  "agentDelayMs": 650,
  "allowPawnDoubleStep": true,
  "promotionPiece": "q",
  "cheatFrequency": 0.18
}
```

## Agent API

The game exposes a small API in the page:

```js
const game = window.bridgeGame;
const state = game.getState();
const moves = game.getLegalMoves();
const result = game.submitMove({ from: [6, 4], to: [4, 4] });
const accusation = game.accuseTroll(4);
const wakeResult = game.helpPiece([4, 4]);
const unsubscribe = game.subscribe(nextState => console.log(nextState));
```

Rows are `0..7` from dark's back rank to light's; columns are `0..7` from file `a` to `h`.

## Tests

Run `npm test` with Node.js 20 or newer.
