import test from "node:test";
import assert from "node:assert/strict";
import { getLegalMoves, newGame, playMove, validateRules } from "./game.js";

const rules = {
  agentSide: "none",
  agentDelayMs: 0,
  allowPawnDoubleStep: true,
  promotionPiece: "q"
};

test("starts with twenty legal opening moves", () => {
  assert.equal(getLegalMoves(newGame(rules)).length, 20);
});

test("applies a legal move, alternates sides, and rejects an illegal move", () => {
  const game = newGame(rules);
  const after = playMove(game, { from: [6, 4], to: [4, 4] });
  assert.equal(after.turn, "dark");
  assert.equal(after.board[4][4], "P");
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
  assert.equal(after.result, "Dark claims the crossing.");
  assert.deepEqual(getLegalMoves(after), []);
});

test("validates editable rule packs", () => {
  assert.equal(validateRules(rules), true);
  assert.throws(() => validateRules({ ...rules, agentSide: "both" }), /agentSide/);
  assert.throws(() => validateRules({ ...rules, agentDelayMs: 6000 }), /agentDelayMs/);
});