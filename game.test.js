import test from "node:test";
import assert from "node:assert/strict";
import {
  accuseTroll,
  getLegalMoves,
  helpSleepingPiece,
  newGame,
  playCheatMove,
  playMove,
  validateRules
} from "./game.js";

const rules = {
  agentSide: "none",
  agentDelayMs: 0,
  allowPawnDoubleStep: true,
  promotionPiece: "q",
  cheatFrequency: 0
};

test("starts with all opening pieces and generated hidden tiles", () => {
  const game = newGame(rules);
  assert.equal(game.board.length, 8);
  assert.equal(game.slippery.length, 4);
  assert.ok(getLegalMoves(game).length > 20);
});

test("applies a legal move, alternates sides, and rejects an illegal move", () => {
  const game = newGame(rules);
  const after = playMove(game, { from: [6, 4], to: [5, 4] });
  assert.equal(after.turn, "dark");
  assert.equal(after.board[5][4], "P");
  assert.throws(() => playMove(after, { from: [1, 4], to: [4, 4] }), /not legal/);
});

test("captures the king and ends the crossing", () => {
  const game = newGame(rules);
  game.board = Array.from({ length: 8 }, () => Array(8).fill("."));
  game.board[7][0] = "K";
  game.board[0][7] = "K";
  game.board[1][7] = "r";
  game.turn = "dark";
  const after = playMove(game, { from: [1, 7], to: [0, 7] });
  assert.equal(after.winner, "dark");
  assert.equal(after.result, "The Troll takes the White King.");
  assert.deepEqual(getLegalMoves(after), []);
});

test("validates editable rule packs", () => {
  assert.equal(validateRules(rules), true);
  assert.throws(() => validateRules({ ...rules, agentSide: "both" }), /agentSide/);
  assert.throws(() => validateRules({ ...rules, agentDelayMs: 6000 }), /agentDelayMs/);
});

test("pawns move in all cardinal directions", () => {
  const game = newGame(rules);
  game.board = Array.from({ length: 8 }, () => Array(8).fill("."));
  game.board[4][4] = "P";
  assert.ok(getLegalMoves(game).some(move => move.from[0] === 4 && move.from[1] === 4 && move.to[0] === 3));
  assert.ok(getLegalMoves(game).some(move => move.from[0] === 4 && move.from[1] === 4 && move.to[1] === 5));
  assert.ok(getLegalMoves(game).some(move => move.from[0] === 4 && move.from[1] === 4 && move.to[0] === 5));
});

test("queens cannot normally capture kings but can in a revenge move", () => {
  const game = newGame(rules);
  game.board = Array.from({ length: 8 }, () => Array(8).fill("."));
  game.board[7][0] = "K";
  game.board[0][7] = "k";
  game.board[4][4] = "Q";
  assert.equal(getLegalMoves(game).some(move => move.to[0] === 0 && move.to[1] === 7), false);
  game.revengeMode = true;
  game.turn = "light";
  const after = playMove(game, { from: [4,4], to: [0,7] });
  assert.equal(after.winner, "light");
});

test("revenge queen captures mirror the moved board", () => {
  const game = newGame(rules);
  game.board = Array.from({ length: 8 }, () => Array(8).fill("."));
  game.board[7][0] = "K";
  game.board[0][7] = "k";
  game.board[4][2] = "Q";
  game.board[4][4] = "p";
  game.revengeMode = true;
  game.turn = "light";

  const after = playMove(game, { from: [4, 2], to: [4, 4] });
  assert.equal(after.board[4][3], "Q");
  assert.equal(after.board[4][4], ".");
  assert.equal(after.revengeMode, false);
  assert.deepEqual(after.lastMove, {
    from: [4, 5],
    to: [4, 3],
    cheating: true,
    rule: 0
  });
});

test("normal queen captures track their post-flip squares", () => {
  const game = newGame(rules);
  game.board = Array.from({ length: 8 }, () => Array(8).fill("."));
  game.board[7][0] = "K";
  game.board[0][7] = "k";
  game.board[4][2] = "Q";
  game.board[4][4] = "p";
  const after = playMove(game, { from: [4, 2], to: [4, 4] });
  assert.deepEqual(after.lastMove, {
    from: [4, 5],
    to: [4, 3],
    cheating: false,
    rule: null
  });
});

test("sleeping pieces cannot move until helped", () => {
  const game = newGame(rules);
  game.board = Array.from({ length: 8 }, () => Array(8).fill("."));
  game.board[4][4] = "P";
  game.sleeping = [[4,4]];
  assert.equal(getLegalMoves(game).length, 0);
  helpSleepingPiece(game, [4,4]);
  assert.ok(getLegalMoves(game).length > 0);
});

test("castles are movable rooks only while at least three rooks remain", () => {
  const game = newGame(rules);
  game.board = Array.from({ length: 8 }, () => Array(8).fill("."));
  game.board[7][0] = "K";
  game.board[0][7] = "k";
  game.board[4][4] = "C";
  game.board[0][0] = "R";
  game.board[0][2] = "r";
  assert.equal(getLegalMoves(game).some(({ from, to }) => from[0] === 4 && from[1] === 4 && to[0] === 4 && to[1] === 5), false);

  game.board[2][0] = "R";
  assert.equal(getLegalMoves(game).some(({ from, to }) => from[0] === 4 && from[1] === 4 && to[0] === 4 && to[1] === 5), true);
});

test("catches only matching troll cheats and false accusations lose", () => {
  const game = newGame(rules);
  const cheated = playCheatMove(game, { from:[6,0], to:[5,1], cheatRule:4 });
  assert.equal(accuseTroll(cheated, 4).caught, true);
  assert.equal(cheated.revengeMode, true);
  const falseAccusation = newGame(rules);
  const caught = playMove(falseAccusation, { from:[6,4], to:[5,4] });
  assert.equal(accuseTroll(caught, 9).caught, false);
  assert.equal(caught.winner, "dark");
});