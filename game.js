import defaultRules from "./rules.json" with { type: "json" };

const PIECES = {
  K: "♔", Q: "♕", R: "♖", B: "♗", N: "♘", P: "♙",
  k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟"
};
const TYPES = ["K", "Q", "R", "B", "N", "P"];
const FILES = "abcdefgh";
const API_EXAMPLE = `const game = window.bridgeGame;
console.log(game.getState());
console.log(game.getLegalMoves()); // [{ from: [row, col], to: [row, col] }, ...]
game.submitMove({ from: [6, 4], to: [4, 4] });`;

const elements = typeof document === "undefined" ? {} : {
  board: document.querySelector("#board"),
  status: document.querySelector("#status"),
  turnLabel: document.querySelector("#turn-label"),
  turnDot: document.querySelector("#turn-dot"),
  history: document.querySelector("#history"),
  moveCount: document.querySelector("#move-count"),
  rules: document.querySelector("#rules"),
  rulesError: document.querySelector("#rules-error")
};

let rules = structuredClone(defaultRules);
let state;
let selected = null;
let agentTimer = null;
let listeners = new Set();
let animatingTo = null;

const opposite = side => side === "light" ? "dark" : "light";
const colorOf = piece => piece === "." ? null : piece === piece.toUpperCase() ? "light" : "dark";
const inBounds = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
const algebraic = ([r, c]) => `${FILES[c]}${8 - r}`;

function initialBoard() {
  return [
    [..."rnbqkbnr"],
    [..."pppppppp"],
    [..."........"],
    [..."........"],
    [..."........"],
    [..."........"],
    [..."PPPPPPPP"],
    [..."RNBQKBNR"]
  ];
}

export function newGame(config = defaultRules) {
  validateRules(config);
  return {
    board: initialBoard(),
    turn: "light",
    moveNumber: 1,
    history: [],
    lastMove: null,
    winner: null,
    result: null,
    rules: structuredClone(config)
  };
}

export function validateRules(config) {
  if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("Rules must be a JSON object.");
  if (!["light", "dark", "none"].includes(config.agentSide)) throw new Error('agentSide must be "light", "dark", or "none".');
  if (!Number.isInteger(config.agentDelayMs) || config.agentDelayMs < 0 || config.agentDelayMs > 5000) throw new Error("agentDelayMs must be a whole number from 0 to 5000.");
  if (typeof config.allowPawnDoubleStep !== "boolean") throw new Error("allowPawnDoubleStep must be true or false.");
  if (!["q", "r", "b", "n"].includes(config.promotionPiece)) throw new Error('promotionPiece must be "q", "r", "b", or "n".');
  return true;
}

function pathIsClear(board, from, to) {
  const [r, c] = from;
  const [tr, tc] = to;
  const dr = Math.sign(tr - r);
  const dc = Math.sign(tc - c);
  let y = r + dr, x = c + dc;
  while (y !== tr || x !== tc) {
    if (board[y][x] !== ".") return false;
    y += dr;
    x += dc;
  }
  return true;
}

function canMove(state, from, to, side = state.turn) {
  if (!Array.isArray(from) || !Array.isArray(to) || from.length !== 2 || to.length !== 2) return false;
  const [r, c] = from, [tr, tc] = to;
  if (!inBounds(r, c) || !inBounds(tr, tc) || (r === tr && c === tc)) return false;
  const board = state.board;
  const piece = board[r][c], target = board[tr][tc];
  if (piece === "." || colorOf(piece) !== side || (target !== "." && colorOf(target) === side)) return false;
  const type = piece.toUpperCase(), dr = tr - r, dc = tc - c;
  if (type === "P") {
    const dir = side === "light" ? -1 : 1;
    if (dc === 0 && target === "." && dr === dir) return true;
    if (dc === 0 && target === "." && dr === dir * 2 && state.rules.allowPawnDoubleStep && r === (side === "light" ? 6 : 1) && board[r + dir][c] === ".") return true;
    return Math.abs(dc) === 1 && dr === dir && target !== "." && colorOf(target) !== side;
  }
  if (type === "N") return (Math.abs(dr) === 2 && Math.abs(dc) === 1) || (Math.abs(dr) === 1 && Math.abs(dc) === 2);
  if (type === "K") return Math.max(Math.abs(dr), Math.abs(dc)) === 1;
  if (type === "R" && dr !== 0 && dc !== 0) return false;
  if (type === "B" && Math.abs(dr) !== Math.abs(dc)) return false;
  if (type === "Q" && dr !== 0 && dc !== 0 && Math.abs(dr) !== Math.abs(dc)) return false;
  return TYPES.includes(type) && pathIsClear(board, from, to);
}

export function getLegalMoves(game = state, side = game.turn) {
  if (!game || game.winner) return [];
  const moves = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (colorOf(game.board[r][c]) !== side) continue;
      for (let tr = 0; tr < 8; tr++) {
        for (let tc = 0; tc < 8; tc++) {
          if (canMove(game, [r, c], [tr, tc], side)) moves.push({ from: [r, c], to: [tr, tc] });
        }
      }
    }
  }
  return moves;
}

export function playMove(game, move) {
  if (!game || game.winner) throw new Error("This game has ended.");
  if (!move || !canMove(game, move.from, move.to)) throw new Error("That move is not legal.");
  const [r, c] = move.from, [tr, tc] = move.to;
  const board = game.board.map(row => row.slice());
  const piece = board[r][c];
  const captured = board[tr][tc];
  const isPromotion = piece.toUpperCase() === "P" && (tr === 0 || tr === 7);
  board[tr][tc] = isPromotion
    ? (colorOf(piece) === "light" ? game.rules.promotionPiece.toUpperCase() : game.rules.promotionPiece)
    : piece;
  board[r][c] = ".";
  const notation = `${piece.toUpperCase()} ${algebraic(move.from)}${captured === "." ? "–" : "×"}${algebraic(move.to)}${isPromotion ? `=${game.rules.promotionPiece.toUpperCase()}` : ""}`;
  const next = {
    ...game,
    board,
    turn: opposite(game.turn),
    moveNumber: game.moveNumber + (game.turn === "dark" ? 1 : 0),
    history: [...game.history, { side: game.turn, notation }],
    lastMove: { from: move.from, to: move.to },
    winner: captured.toUpperCase() === "K" ? game.turn : null,
    result: captured.toUpperCase() === "K" ? `${game.turn === "light" ? "Light" : "Dark"} claims the crossing.` : null
  };
  return next;
}

function notify() {
  render();
  for (const listener of listeners) listener(getPublicState());
}

function getPublicState() {
  return {
    board: state.board.map(row => row.slice()),
    turn: state.turn,
    moveNumber: state.moveNumber,
    history: state.history.map(item => ({ ...item })),
    lastMove: state.lastMove,
    winner: state.winner,
    result: state.result,
    rules: structuredClone(state.rules)
  };
}

function submitMove(move) {
  try {
    state = playMove(state, move);
    selected = null;
    animatingTo = move.to;
    notify();
    scheduleAgentMove();
    return { ok: true, state: getPublicState() };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

function render() {
  const legalFromSelection = selected ? getLegalMoves(state).filter(move => move.from[0] === selected[0] && move.from[1] === selected[1]) : [];
  elements.board.replaceChildren();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = state.board[r][c];
      const square = document.createElement("button");
      square.type = "button";
      square.className = `square ${(r + c) % 2 === 0 ? "light" : "dark"}`;
      square.setAttribute("role", "gridcell");
      square.setAttribute("aria-label", `${FILES[c]}${8 - r}${piece === "." ? ", empty" : `, ${colorOf(piece)} ${pieceName(piece)}`}`);
      square.dataset.row = r;
      square.dataset.col = c;
      if (selected?.[0] === r && selected?.[1] === c) square.classList.add("selected");
      if (state.lastMove && ([state.lastMove.from, state.lastMove.to].some(([y, x]) => y === r && x === c))) square.classList.add("last-move");
      const move = legalFromSelection.find(item => item.to[0] === r && item.to[1] === c);
      if (move) {
        square.classList.add("legal");
        if (piece !== ".") square.classList.add("capture");
      }
      if (piece !== ".") {
        const glyph = document.createElement("span");
        glyph.className = `piece ${colorOf(piece) === "light" ? "light-piece" : "dark-piece"}`;
        if (animatingTo?.[0] === r && animatingTo?.[1] === c) glyph.classList.add("arrive");
        glyph.textContent = PIECES[piece];
        square.append(glyph);
      }
      square.addEventListener("click", onSquareClick);
      elements.board.append(square);
    }
  }
  animatingTo = null;
  const sideName = state.turn === "light" ? "Light" : "Dark";
  elements.turnLabel.textContent = state.winner ? "Crossing claimed" : `${sideName} to move`;
  elements.turnDot.className = state.turn;
  elements.status.textContent = state.result || (state.turn === rules.agentSide ? "The keeper considers…" : "Your move");
  elements.moveCount.textContent = String(state.history.length);
  elements.history.replaceChildren();
  state.history.slice(-12).forEach((item, index) => {
    const li = document.createElement("li");
    const number = state.history.length - Math.min(12, state.history.length) + index + 1;
    const indexLabel = document.createElement("span");
    indexLabel.textContent = String(number).padStart(2, "0");
    const description = document.createElement("span");
    li.append(indexLabel, description);
    description.textContent = `${item.side === "light" ? "Light" : "Dark"} · ${item.notation}`;
    elements.history.append(li);
  });
}

function pieceName(piece) {
  return ({ K: "king", Q: "queen", R: "rook", B: "bishop", N: "knight", P: "pawn" })[piece.toUpperCase()];
}

function onSquareClick(event) {
  if (state.winner || rules.agentSide === state.turn) return;
  const square = event.currentTarget;
  const target = [+square.dataset.row, +square.dataset.col];
  const targetPiece = state.board[target[0]][target[1]];
  if (selected) {
    const result = submitMove({ from: selected, to: target });
    if (result.ok) return;
  }
  if (targetPiece !== "." && colorOf(targetPiece) === state.turn) selected = target;
  else selected = null;
  render();
}

function scheduleAgentMove() {
  clearTimeout(agentTimer);
  if (state.winner || rules.agentSide !== state.turn) return;
  agentTimer = setTimeout(() => {
    const moves = getLegalMoves(state);
    if (!moves.length) return;
    const move = chooseAgentMove(state, moves);
    submitMove(move);
  }, rules.agentDelayMs);
}

export function chooseAgentMove(game, moves = getLegalMoves(game)) {
  if (!moves.length) return null;
  const captures = moves.filter(({ to: [r, c] }) => game.board[r][c] !== ".");
  const kingCaptures = captures.filter(({ to: [r, c] }) => game.board[r][c].toUpperCase() === "K");
  const options = kingCaptures.length ? kingCaptures : captures.length ? captures : moves;
  return options[Math.floor(Math.random() * options.length)];
}

function startNewGame(config = rules) {
  clearTimeout(agentTimer);
  selected = null;
  rules = structuredClone(config);
  state = newGame(rules);
  elements.rules.value = JSON.stringify(rules, null, 2);
  elements.rulesError.textContent = "";
  notify();
  scheduleAgentMove();
}

if (typeof document !== "undefined") {
  document.querySelector("#new-game").addEventListener("click", () => startNewGame());
  document.querySelector("#apply-rules").addEventListener("click", () => {
    try {
      const config = JSON.parse(elements.rules.value);
      validateRules(config);
      startNewGame(config);
    } catch (error) {
      elements.rulesError.textContent = error.message;
    }
  });
  document.querySelector("#copy-agent-api").addEventListener("click", async () => {
    const status = document.querySelector("#copy-status");
    try {
      await navigator.clipboard.writeText(API_EXAMPLE);
      status.textContent = "Copied. Paste into the browser console.";
    } catch {
      status.textContent = "Clipboard unavailable; see the API example in README.md.";
    }
  });

  window.bridgeGame = Object.freeze({
    getState: getPublicState,
    getLegalMoves: (side = state.turn) => getLegalMoves(state, side),
    submitMove,
    subscribe(listener) {
      if (typeof listener !== "function") throw new TypeError("Listener must be a function.");
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  });

  startNewGame(rules);
}
