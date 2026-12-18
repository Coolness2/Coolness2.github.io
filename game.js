import defaultRules from "./rules.json" with { type: "json" };

const PIECE_ASSETS = {
  K: "king-light.png", Q: "queen-light.png", R: "rook-light.png", B: "bishop-light.png", N: "knight-light.png", P: "pawn-light.png",
  k: "king-dark.png", q: "queen-dark.png", r: "rook-dark.png", b: "bishop-dark.png", n: "knight-dark.png", p: "pawn-dark.png",
  C: "rook-dark.png"
};
const PIECE_SPRITE_POSITIONS = {
  p: [0, 32], n: [0, 174], b: [0, 248], r: [0, 456], q: [0, 648], k: [0, 712]
};
const PIECE_SHEET = "assets/sprites/Standalone/PC_Computer_-_King_of_the_Bridge_-_Objects_-_Chess_Pieces.png";
const FILES = "abcdefgh";
const RULE_NAMES = {
  0: ["Cheat payback", "If you catch a cheat, you may cheat during your turn as payback."],
  1: ["False accusation", "A false accusation forfeits your turn and lets the Troll cheat as revenge."],
  2: ["Own pieces", "Only move pieces of your own color. Exception: move the Troll's queen under Rule 3."],
  3: ["The Troll's queen", "The human may move the Troll's queen."],
  4: ["Pawns move sideways", "Pawns may move in the four cardinal directions."],
  6: ["Pawns move backward", "Pawns may move south, as well as north, east, and west."],
  8: ["Horse heights", "A knight can be identified by the horse drawing."],
  9: ["Jumping", "Only the knight may jump over pieces."],
  10: ["The White King", "If the White King is taken, Black wins the game."],
  11: ["Perpetual guard", "If the Black King is taken, win by clearing all Troll pieces."],
  12: ["King movement", "Kings move one square in any direction."],
  13: ["Bishop movement", "Bishops move diagonally, any number of squares."],
  14: ["Rook movement", "Rooks move orthogonally, any number of squares."],
  15: ["Work out of town", "Bishops may leave the board."],
  16: ["Castle formation", "Two adjacent Rooks of any color form a Castle."],
  17: ["Valorite scraps", "Castles generate valorite scraps over time."],
  18: ["Queen movement", "Queens move diagonally, horizontally, or vertically any number of squares."],
  20: ["Ascension", "A Pawn that reaches the far rank disappears; it does not promote."],
  21: ["Sideways flip", "Capturing with the Queen mirrors the board horizontally."],
  22: ["Gifts of knowledge", "Bishops leave a gift on their starting square. Other pieces cannot land on gifts."],
  23: ["Rook buffet", "Rooks may eat friendly pieces and gain in power."],
  24: ["No shoe sharing", "Two pieces of the same color cannot occupy the same square."],
  25: ["Stay on the board", "Only Bishops may move outside the board."],
  26: ["Do not move gifts", "Landmines and gifts may not be moved."],
  27: ["Slippery tiles", "Pieces may slip onto a hidden tile and sleep until helped."],
  28: ["Castle movement", "Castles cannot move while fewer than three Rooks remain."],
  29: ["No royal affair", "The Queen may not capture the opposing King."]
};

const API_EXAMPLE = `const game = window.bridgeGame;
console.log(game.getState());
console.log(game.getLegalMoves());
game.submitMove({ from: [6, 4], to: [4, 4] });`;

const elements = typeof document === "undefined" ? {} : {
  board: document.querySelector("#board"),
  status: document.querySelector("#status"),
  statusDetail: document.querySelector("#status-detail"),
  turnLabel: document.querySelector("#turn-label"),
  turnDot: document.querySelector("#turn-dot"),
  history: document.querySelector("#history"),
  moveCount: document.querySelector("#move-count"),
  scrapCount: document.querySelector("#scrap-count"),
  ascensionCount: document.querySelector("#ascension-count"),
  rules: document.querySelector("#rules"),
  rulesError: document.querySelector("#rules-error"),
  ruleList: document.querySelector("#rule-list"),
  ruleCount: document.querySelector("#rule-count"),
  modeLabel: document.querySelector("#mode-label")
};

let rules = structuredClone(defaultRules);
let state;
let selected = null;
let agentTimer = null;
let scrapTimer = null;
let listeners = new Set();
let animatingTo = null;
let lastCheat = null;
let activeDrag = null;
let suppressNextSquareClick = false;
let gameStartedAt = Date.now();
let elapsedBeforePause = 0;
let pieceSprites = {};
let bookPage = 2;
let menuIsOpen = false;

const opposite = side => side === "light" ? "dark" : "light";
const colorOf = piece => {
  if (piece === "." || piece === "C") return null;
  return piece === piece.toUpperCase() ? "light" : "dark";
};
const inBounds = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
const algebraic = ([r, c]) => inBounds(r, c) ? `${FILES[c]}${8 - r}` : "offboard";
const key = ([r, c]) => `${r},${c}`;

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

function createSlipperyTiles() {
  const candidates = [];
  for (let r = 2; r < 6; r++) for (let c = 0; c < 8; c++) candidates.push([r, c]);
  const shuffled = candidates.sort(() => Math.random() - 0.5);
  return shuffled.slice(0, 4);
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
    rules: structuredClone(config),
    discoveredRules: [2, 4, 6, 10, 11, 12, 14, 18, 24, 25, 27, 29],
    gifts: [],
    slippery: createSlipperyTiles(),
    revealedSlippery: [],
    sleeping: [],
    revengeMode: false,
    scraps: 0,
    ascended: { light: 0, dark: 0 },
    endMode: null,
    usedCheat: false,
    cheatAccusations: 0
  };
}

export function validateRules(config) {
  if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("Rules must be a JSON object.");
  if (!["light", "dark", "none"].includes(config.agentSide)) throw new Error('agentSide must be "light", "dark", or "none".');
  if (!Number.isInteger(config.agentDelayMs) || config.agentDelayMs < 0 || config.agentDelayMs > 5000) throw new Error("agentDelayMs must be a whole number from 0 to 5000.");
  if (typeof config.allowPawnDoubleStep !== "boolean") throw new Error("allowPawnDoubleStep must be true or false.");
  if (!["q", "r", "b", "n"].includes(config.promotionPiece)) throw new Error('promotionPiece must be "q", "r", "b", or "n".');
  if (typeof config.cheatFrequency !== "number" || config.cheatFrequency < 0 || config.cheatFrequency > 1) throw new Error("cheatFrequency must be between 0 and 1.");
  return true;
}

function pathIsClear(board, from, to) {
  const [r, c] = from;
  const [tr, tc] = to;
  if (!inBounds(tr, tc)) return true;
  const dr = Math.sign(tr - r);
  const dc = Math.sign(tc - c);
  let y = r + dr;
  let x = c + dc;
  while (y !== tr || x !== tc) {
    if (!inBounds(y, x) || board[y]?.[x] !== ".") return false;
    y += dr;
    x += dc;
  }
  return true;
}

function isGift(game, pos) {
  return game.gifts.some(gift => gift[0] === pos[0] && gift[1] === pos[1]);
}

function canControlPiece(game, piece, side) {
  if (piece === ".") return false;
  if (piece === "C") return true;
  if (colorOf(piece) === side) return true;
  return side === "light" && piece === "q";
}

function canMove(game, from, to, side = game.turn) {
  if (!Array.isArray(from) || !Array.isArray(to) || from.length !== 2 || to.length !== 2) return false;
  const [r, c] = from;
  const [tr, tc] = to;
  if ((r === tr && c === tc)) return false;
  if (!inBounds(r, c)) return false;
  const board = game.board;
  const piece = board[r]?.[c];
  if (!piece || piece === "." || !canControlPiece(game, piece, side)) return false;
  if (game.sleeping.some(pos => pos[0] === r && pos[1] === c)) return false;
  if (piece.toUpperCase() === "B" && isGift(game, [r, c])) return false;
  const target = inBounds(tr, tc) ? board[tr][tc] : ".";
  if (target !== "." && target !== "C" && colorOf(target) === side && piece.toUpperCase() !== "R") return false;
  const type = piece.toUpperCase();
  const dr = tr - r;
  const dc = tc - c;
  if (!inBounds(tr, tc) && type !== "B") return false;
  if (inBounds(tr, tc) && isGift(game, [tr, tc]) && type !== "N" && type !== "Q") return false;
  if (type === "P") {
    if (Math.abs(dr) + Math.abs(dc) === 1) {
      if (inBounds(tr, tc) && target !== ".") return false;
      return true;
    }
    if (dc === 0 && game.rules.allowPawnDoubleStep) {
      const dir = side === "light" ? -1 : 1;
      return dr === dir * 2 && r === (side === "light" ? 6 : 1) && board[r + dir][c] === ".";
    }
    return false;
  }
  if (type === "N") return (Math.abs(dr) === 2 && Math.abs(dc) === 1) || (Math.abs(dr) === 1 && Math.abs(dc) === 2);
  if (type === "K") return Math.max(Math.abs(dr), Math.abs(dc)) === 1;
  if (type === "R") {
    if (dr !== 0 && dc !== 0) return false;
    return pathIsClear(board, from, to);
  }
  if (type === "C") {
    if (rookCount(game) < 3 || (dr !== 0 && dc !== 0)) return false;
    return pathIsClear(board, from, to);
  }
  if (type === "B") {
    if (Math.abs(dr) !== Math.abs(dc)) return false;
    if (!inBounds(tr, tc)) {
      const nextR = r + Math.sign(dr);
      const nextC = c + Math.sign(dc);
      if (nextR === tr && nextC === tc) return true;
      return false;
    }
    return pathIsClear(board, from, to);
  }
  if (type === "Q") {
    if (dr !== 0 && dc !== 0 && Math.abs(dr) !== Math.abs(dc)) return false;
    if (!pathIsClear(board, from, to)) return false;
    if (target !== "." && target.toUpperCase() === "K") return false;
    return true;
  }
  return false;
}

export function getLegalMoves(game = state, side = game.turn) {
  if (!game || game.winner) return [];
  const moves = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (!canControlPiece(game, game.board[r][c], side)) continue;
      for (let tr = 0; tr < 8; tr++) {
        for (let tc = 0; tc < 8; tc++) {
          if (canMove(game, [r, c], [tr, tc], side)) moves.push({ from: [r, c], to: [tr, tc] });
        }
      }
      const piece = game.board[r][c];
      if (piece?.toUpperCase() === "B") {
        for (const [dr, dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
          const tr = r + dr;
          const tc = c + dc;
          if (!inBounds(tr, tc)) moves.push({ from: [r, c], to: [tr, tc] });
        }
      }
    }
  }
  return moves;
}

function discover(game, rule) {
  if (!game.discoveredRules.includes(rule)) game.discoveredRules.push(rule);
}

function formCastles(game) {
  const rooks = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (game.board[r][c]?.toUpperCase() === "R") rooks.push([r, c]);
  const visited = new Set();
  for (const [r, c] of rooks) {
    for (const [dr, dc] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nr = r + dr;
      const nc = c + dc;
      if (!inBounds(nr, nc)) continue;
      if (game.board[nr][nc]?.toUpperCase() !== "R") continue;
      if (visited.has(key([r,c])) || visited.has(key([nr,nc]))) continue;
      game.board[r][c] = "C";
      game.board[nr][nc] = ".";
      visited.add(key([r,c]));
      visited.add(key([nr,nc]));
      discover(game, 16);
    }
  }
}

function rookCount(game) {
  let count = 0;
  for (const row of game.board) for (const piece of row) if (piece?.toUpperCase() === "R") count++;
  return count;
}

function mirrorBoard(game) {
  game.board = game.board.map(row => row.slice().reverse());
  game.gifts = game.gifts.map(([r,c]) => [r, 7-c]);
  game.slippery = game.slippery.map(([r,c]) => [r, 7-c]);
  game.revealedSlippery = game.revealedSlippery.map(([r,c]) => [r, 7-c]);
  game.sleeping = game.sleeping.map(([r,c]) => [r, 7-c]);
  discover(game, 21);
}

function finishWin(game) {
  if (game.winner) return game;
  const remainingDark = game.board.flat().filter(piece => piece !== "." && piece !== "C" && colorOf(piece) === "dark").length;
  const darkKingGone = !game.board.flat().some(piece => piece === "k");
  const lightKingGone = !game.board.flat().some(piece => piece === "K");
  if (lightKingGone) {
    game.winner = "dark";
    game.result = "The Troll takes the White King.";
  } else if (darkKingGone) {
    game.winner = "light";
    game.result = "The Troll King falls.";
  } else if (remainingDark === 0) {
    game.winner = "light";
    game.result = "The Troll's guard has fallen.";
  }
  if (game.winner) game.endMode = game.usedCheat ? "bad" : "good";
  return game;
}

export function playMove(game, move) {
  if (!game || game.winner) throw new Error("This game has ended.");
  if (game.revengeMode) return playRevengeMove(game, move);
  if (!move || !canMove(game, move.from, move.to)) throw new Error("That move is not legal.");
  const [r, c] = move.from;
  const [tr, tc] = move.to;
  const board = game.board.map(row => row.slice());
  const piece = board[r][c];
  const captured = inBounds(tr, tc) ? board[tr][tc] : ".";
  let ascended = false;

  if (piece.toUpperCase() === "B") {
    if (!game.gifts.some(gift => gift[0] === r && gift[1] === c)) game.gifts.push([r, c]);
  }

  if (!inBounds(tr, tc)) {
    board[r][c] = ".";
  } else {
    board[tr][tc] = piece;
    board[r][c] = ".";
  }
  const type = piece.toUpperCase();
  if (type === "P" && inBounds(tr, tc) && (tr === 0 || tr === 7)) {
    board[tr][tc] = ".";
    ascended = true;
    game.ascended[colorOf(piece)] += 1;
    discover(game, 20);
  }

  game.board = board;
  game.gifts = game.gifts.filter(gift => !(gift[0] === tr && gift[1] === tc) || type === "N");
  if (captured !== "." && type === "Q") mirrorBoard(game);
  if (captured !== "." && type === "R") discover(game, 23);
  if (type === "B") discover(game, 22);
  if (type === "R") formCastles(game);

  if (inBounds(tr, tc)) {
    const slipped = game.slippery.some(pos => pos[0] === tr && pos[1] === tc);
    if (slipped) {
      if (!game.revealedSlippery.some(pos => pos[0] === tr && pos[1] === tc)) game.revealedSlippery.push([tr, tc]);
      if (!game.sleeping.some(pos => pos[0] === tr && pos[1] === tc)) game.sleeping.push([tr, tc]);
      discover(game, 27);
    }
  }

  const notation = `${piece.toUpperCase()} ${algebraic(move.from)}${captured === "." ? "–" : "×"}${algebraic(move.to)}${ascended ? " ↑" : ""}`;
  const next = {
    ...game,
    turn: opposite(game.turn),
    moveNumber: game.moveNumber + (game.turn === "dark" ? 1 : 0),
    history: [...game.history, { side: game.turn, notation, cheating: false, rule: null }],
    lastMove: {
      from: captured !== "." && type === "Q" ? [r, 7 - c] : move.from,
      to: captured !== "." && type === "Q" ? [tr, 7 - tc] : move.to,
      cheating: false,
      rule: null
    },
  };
  if (captured === "K") {
    next.winner = "dark";
    next.result = "The Troll takes the White King.";
  } else if (captured === "k") {
    next.winner = "light";
    next.result = "The Troll King falls.";
  }
  if (next.ascended.light === 8) {
    next.winner = "light";
    next.result = "The Great Beyond is reached.";
    next.endMode = "ascension";
  }
  return finishWin(next);
}

export function playRevengeMove(game, move) {
  if (!game.revengeMove && !game.revengeMode) throw new Error("Revenge is not available.");
  if (!move?.from || !move?.to) throw new Error("Choose a piece and a destination.");
  const [r,c] = move.from;
  const [tr,tc] = move.to;
  if (!inBounds(r,c) || !inBounds(tr,tc) || (r === tr && c === tc)) throw new Error("Revenge move must use a board square.");
  const board = game.board.map(row => row.slice());
  const piece = board[r][c];
  if (piece === ".") throw new Error("That piece cannot be moved.");
  const captured = board[tr][tc];
  board[tr][tc] = piece;
  board[r][c] = ".";
  const isQueen = piece.toUpperCase() === "Q";
  const isBishop = piece.toUpperCase() === "B";
  const isPawn = piece.toUpperCase() === "P";
  game.gifts = game.gifts.filter(([giftRow, giftColumn]) => giftRow !== tr || giftColumn !== tc);
  if (isBishop && !game.gifts.some(([giftRow, giftColumn]) => giftRow === r && giftColumn === c)) {
    game.gifts.push([r, c]);
  }
  game.sleeping = game.sleeping.filter(([sleepRow, sleepColumn]) => sleepRow !== r || sleepColumn !== c);
  game.board = board;
  if (captured !== "." && isQueen) mirrorBoard(game);
  let finalTo = [tr, tc];
  if (captured !== "." && isQueen) finalTo = [tr, 7 - tc];
  const ascended = isPawn && (tr === 0 || tr === 7);
  if (ascended) {
    game.board[finalTo[0]][finalTo[1]] = ".";
    game.ascended[colorOf(piece)] += 1;
    discover(game, 20);
    if (game.ascended.light === 8) {
      game.winner = "light";
      game.result = "The Great Beyond is reached.";
      game.endMode = "ascension";
    }
  }
  if (!ascended && game.slippery.some(([slipRow, slipColumn]) => slipRow === finalTo[0] && slipColumn === finalTo[1])) {
    if (!game.revealedSlippery.some(([slipRow, slipColumn]) => slipRow === finalTo[0] && slipColumn === finalTo[1])) {
      game.revealedSlippery.push(finalTo);
    }
    game.sleeping.push(finalTo);
    discover(game, 27);
  }
  game.revengeMode = false;
  game.usedCheat = true;
  game.turn = "dark";
  game.history = [...game.history, { side: "light", notation: `REVENGE ${algebraic(move.from)}×${algebraic(move.to)}`, cheating: true, rule: 0 }];
  game.lastMove = { from: [r, 7 - c], to: finalTo, cheating: true, rule: 0 };
  if (captured === "k") {
    game.winner = "light";
    game.result = "The Troll King falls under a revenge cheat.";
  } else if (captured === "K") {
    game.winner = "dark";
    game.result = "The White King falls.";
  }
  return finishWin(game);
}

export function helpSleepingPiece(game, position) {
  if (!Array.isArray(position) || position.length !== 2) throw new Error("A sleeping piece position is required.");
  const index = game.sleeping.findIndex(pos => pos[0] === position[0] && pos[1] === position[1]);
  if (index === -1) throw new Error("That piece is not sleeping.");
  game.sleeping.splice(index, 1);
  discover(game, 27);
  return game;
}

export function accuseTroll(game, ruleNumber) {
  if (!game.lastMove) throw new Error("No move has been made to accuse.");
  const cheat = game.lastMove.cheating;
  if (cheat && Number(ruleNumber) === game.lastMove.rule) {
    game.cheatAccusations += 1;
    game.revengeMode = true;
    game.turn = "light";
    game.result = `Cheat caught. Use your revenge move (Rule ${ruleNumber}).`;
    discover(game, ruleNumber);
    discover(game, 0);
    return { caught: true, state: game };
  }
  game.winner = "dark";
  game.result = "False accusation. The Troll wins.";
  game.endMode = "false-accusation";
  return { caught: false, state: game };
}

export function collectScraps(game) {
  let castles = 0;
  for (const row of game.board) for (const piece of row) if (piece === "C") castles++;
  if (castles) {
    game.scraps += castles;
    discover(game, 17);
  }
  return game.scraps;
}

export function getPublicState() {
  return {
    board: state.board.map(row => row.slice()),
    turn: state.turn,
    moveNumber: state.moveNumber,
    history: state.history.map(item => ({ ...item })),
    lastMove: state.lastMove ? { ...state.lastMove } : null,
    winner: state.winner,
    result: state.result,
    rules: structuredClone(state.rules),
    discoveredRules: [...state.discoveredRules],
    gifts: state.gifts.map(pos => [...pos]),
    slippery: state.slippery.map(pos => [...pos]),
    revealedSlippery: state.revealedSlippery.map(pos => [...pos]),
    sleeping: state.sleeping.map(pos => [...pos]),
    revengeMode: state.revengeMode,
    scraps: state.scraps,
    ascended: { ...state.ascended },
    endMode: state.endMode,
    cheatAccusations: state.cheatAccusations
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

function pieceName(piece) {
  return ({ K: "king", Q: "queen", R: "rook", B: "bishop", N: "knight", P: "pawn", C: "castle" })[piece.toUpperCase()];
}

async function loadPieceSprites() {
  const sheet = new Image();
  sheet.src = PIECE_SHEET;
  await sheet.decode();

  for (const [piece, [x, y]] of Object.entries(PIECE_SPRITE_POSITIONS)) {
    for (const [code, offset] of [[piece.toUpperCase(), 0], [piece, 32]]) {
      const canvas = document.createElement("canvas");
      canvas.width = 32;
      canvas.height = 32;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("Unable to create the chess sprite canvas.");
      context.drawImage(sheet, x + offset, y, 32, 32, 0, 0, 32, 32);

      const pixels = context.getImageData(0, 0, 32, 32);
      for (let i = 0; i < pixels.data.length; i += 4) {
        const [red, green, blue] = pixels.data.slice(i, i + 3);
        if (Math.abs(red - 90) < 8 && Math.abs(green - 150) < 8 && Math.abs(blue - 170) < 8) {
          pixels.data[i + 3] = 0;
        } else if (code === code.toLowerCase() && red < 50 && green < 60 && blue < 60) {
          pixels.data[i] = 37;
          pixels.data[i + 1] = 48;
          pixels.data[i + 2] = 38;
        } else if (code === code.toUpperCase() && red > 230 && green > 230 && blue > 230) {
          pixels.data[i] = 244;
          pixels.data[i + 1] = 236;
          pixels.data[i + 2] = 199;
        }
      }

      if (code === code.toLowerCase()) {
        const outside = new Uint8Array(32 * 32);
        const queue = [];
        for (let edge = 0; edge < 32; edge++) {
          queue.push(edge, 31 * 32 + edge, edge * 32, edge * 32 + 31);
        }
        for (let index = 0; index < queue.length; index++) {
          const pixel = queue[index];
          if (outside[pixel] || pixels.data[pixel * 4 + 3] !== 0) continue;
          outside[pixel] = 1;
          const row = Math.floor(pixel / 32);
          const column = pixel % 32;
          if (row > 0) queue.push(pixel - 32);
          if (row < 31) queue.push(pixel + 32);
          if (column > 0) queue.push(pixel - 1);
          if (column < 31) queue.push(pixel + 1);
        }
        for (let pixel = 0; pixel < outside.length; pixel++) {
          const offset = pixel * 4;
          if (pixels.data[offset + 3] === 0 && !outside[pixel]) {
            pixels.data[offset] = 37;
            pixels.data[offset + 1] = 48;
            pixels.data[offset + 2] = 38;
            pixels.data[offset + 3] = 255;
          }
        }
      }

      context.putImageData(pixels, 0, 0);
      pieceSprites[code] = canvas.toDataURL("image/png");
    }
  }

  pieceSprites.C = pieceSprites.r;
  render();
}

function pieceImage(piece) {
  return pieceSprites[piece]
    ? `url("${pieceSprites[piece]}")`
    : `url("assets/pieces/${PIECE_ASSETS[piece]}")`;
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
      square.dataset.row = r;
      square.dataset.col = c;
      const gift = state.gifts.some(pos => pos[0] === r && pos[1] === c);
      const revealedSlip = state.revealedSlippery.some(pos => pos[0] === r && pos[1] === c);
      const sleeping = state.sleeping.some(pos => pos[0] === r && pos[1] === c);
      if (gift) square.classList.add("gift");
      if (revealedSlip) square.classList.add("slippery");
      if (sleeping) square.classList.add("sleeping");
      if (selected?.[0] === r && selected?.[1] === c) square.classList.add("selected");
      if (state.lastMove && [state.lastMove.from, state.lastMove.to].some(([y,x]) => y === r && x === c)) square.classList.add("last-move");
      const move = legalFromSelection.find(item => item.to[0] === r && item.to[1] === c);
      if (move) {
        square.classList.add("legal");
        if (piece !== ".") square.classList.add("capture");
      }
      let label = `${FILES[c]}${8-r}, empty`;
      if (piece !== ".") label = `${FILES[c]}${8-r}, ${colorOf(piece) || "neutral"} ${pieceName(piece)}`;
      if (gift) label += ", gift of knowledge";
      if (sleeping) label += ", sleeping";
      square.setAttribute("aria-label", label);
      if (piece !== ".") {
        const glyph = document.createElement("span");
        glyph.className = `piece ${piece === "C" ? "castle-piece" : colorOf(piece) === "light" ? "light-piece" : "dark-piece"}${sleeping ? " asleep" : ""}`;
        if (animatingTo?.[0] === r && animatingTo?.[1] === c) glyph.classList.add("arrive");
        glyph.style.backgroundImage = pieceImage(piece);
        square.append(glyph);
      }
      if (gift) {
        const giftMarker = document.createElement("span");
        giftMarker.className = "gift-marker";
        giftMarker.setAttribute("aria-hidden", "true");
        square.append(giftMarker);
      }
      square.addEventListener("click", onSquareClick);
      square.addEventListener("pointerdown", onPiecePointerDown);
      elements.board.append(square);
    }
  }
  animatingTo = null;
  const sideName = state.turn === "light" ? "Human" : "Troll";
  elements.turnLabel.textContent = state.winner ? "Crossing complete" : `${sideName} to move`;
  elements.turnDot.className = `turn-dot ${state.turn}`;
  elements.status.textContent = state.result || (state.revengeMode ? "Choose a revenge move" : state.turn === rules.agentSide ? "The Troll is considering…" : "Your move");
  elements.statusDetail.textContent = state.revengeMode
    ? "Rule 00: move any piece anywhere, but beware Rule 29."
    : state.winner
      ? (state.endMode === "bad" ? "Bad ending: the troll lost after a revenge cheat." : "The crossing has been decided.")
      : "Select a piece, then choose a highlighted square.";
  const turnPiece = document.querySelector("#turn-piece");
  if (turnPiece) turnPiece.style.backgroundImage = pieceImage(state.turn === "light" ? "K" : "k");
  elements.status.classList.toggle("revenge-active", state.revengeMode);
  elements.status.textContent = state.revengeMode ? "YOU MAY CHEAT THIS TURN" : (state.result || "");
  const accusationAvailable = Boolean(state.lastMove && state.history.at(-1)?.side === "dark" && !state.winner);
  document.querySelector("#accuse-troll").disabled = !accusationAvailable;
  document.querySelector("#resume-game").hidden = Boolean(state.winner);
  document.querySelector("#menu-title").textContent = state.winner ? "Crossing complete" : "Crossing paused";
  document.querySelector("#menu-message").textContent = state.result || (state.revengeMode
    ? "The Troll was caught. Choose any piece and any destination for your revenge move."
    : `${sideName} to move. The rulebook shows rules ${String(bookPage).padStart(2, "0")}–${String(bookPage + 1).padStart(2, "0")}.`);
  document.querySelector("#menu-panel").hidden = !menuIsOpen;
  elements.moveCount.textContent = String(state.history.length);
  elements.scrapCount.textContent = String(state.scraps);
  elements.ascensionCount.textContent = `${state.ascended.light}/8`;
  elements.history.replaceChildren();
  state.history.slice(-12).forEach((item, index) => {
    const li = document.createElement("li");
    const number = state.history.length - Math.min(12, state.history.length) + index + 1;
    li.innerHTML = `<span>${String(number).padStart(2,"0")}</span><span>${item.side === "light" ? "Human" : "Troll"} · ${item.notation}</span>`;
    elements.history.append(li);
  });
  renderRulebook();
  renderBookPages();
  if (state.winner && !menuIsOpen) setMenuOpen(true);
}

function renderBookPages() {
  const root = "assets/sprites/PC_Computer_-_King_of_the_Bridge_-_Objects_-_Rulebook/Rules%20-%20English/";
  document.querySelector("#left-page").style.backgroundImage = `url("${root}page${bookPage}.png")`;
  document.querySelector("#right-page").style.backgroundImage = `url("${root}page${bookPage + 1}.png")`;
}

function turnBookPages(direction) {
  bookPage = (bookPage + direction * 2 + 32) % 32;
  renderBookPages();
  document.querySelector("#menu-message").textContent =
    `The rulebook shows rules ${String(bookPage).padStart(2, "0")}–${String(bookPage + 1).padStart(2, "0")}.`;
}

function setMenuOpen(open, resume = true) {
  if (open && !menuIsOpen) {
    clearTimeout(agentTimer);
    clearInterval(scrapTimer);
    elapsedBeforePause += Date.now() - gameStartedAt;
  } else if (!open && resume && menuIsOpen && !state.winner) {
    gameStartedAt = Date.now();
    scheduleAgentMove();
    startScrapTimer();
  }
  menuIsOpen = open;
  const panel = document.querySelector("#menu-panel");
  panel.hidden = !open;
  document.querySelector("#close-menu").hidden = Boolean(state.winner);
  document.querySelector("#open-menu").setAttribute("aria-expanded", String(open));
  if (open) document.querySelector(state.winner ? "#menu-retry" : "#resume-game").focus();
  else document.querySelector("#open-menu").focus();
}

function renderRulebook() {
  elements.ruleCount.textContent = `${state.discoveredRules.length} / ${Object.keys(RULE_NAMES).length}`;
  elements.ruleList.replaceChildren();
  const sorted = Object.keys(RULE_NAMES).map(Number).sort((a,b) => a-b);
  for (const number of sorted) {
    const discovered = state.discoveredRules.includes(number);
    const [title, text] = RULE_NAMES[number];
    const item = document.createElement("li");
    item.className = discovered ? "rule discovered" : "rule";
    item.innerHTML = discovered
      ? `<span class="rule-number">${String(number).padStart(2,"0")}</span><div><strong>${title}</strong><p>${text}</p></div>`
      : `<span class="rule-number">${String(number).padStart(2,"0")}</span><div><strong>Hidden rule</strong><p>Catch the Troll or keep playing to uncover this page.</p></div>`;
    elements.ruleList.append(item);
  }
}

function onSquareClick(event) {
  if (suppressNextSquareClick) {
    suppressNextSquareClick = false;
    return;
  }
  if (state.winner) return;
  const square = event.currentTarget;
  const target = [+square.dataset.row, +square.dataset.col];
  const sleeping = state.sleeping.some(pos => pos[0] === target[0] && pos[1] === target[1]);
  if (sleeping) {
    try {
      helpSleepingPiece(state, target);
      notify();
    } catch (error) {
      elements.statusDetail.textContent = error.message;
    }
    return;
  }
  if (rules.agentSide === state.turn && !state.revengeMode) return;
  if (selected) {
    const result = submitMove({ from: selected, to: target });
    if (result.ok) return;
  }
  const targetPiece = state.board[target[0]][target[1]];
  if (targetPiece !== "." && canControlPiece(state, targetPiece, state.turn)) selected = target;
  else selected = null;
  render();
}

function onPiecePointerDown(event) {
  if (state.winner || event.pointerType === "mouse" && event.button !== 0) return;
  if (rules.agentSide === state.turn && !state.revengeMode) return;

  const square = event.currentTarget;
  const from = [+square.dataset.row, +square.dataset.col];
  const piece = state.board[from[0]][from[1]];
  if (piece === "." || !canControlPiece(state, piece, state.turn)) return;
  if (state.sleeping.some(position => position[0] === from[0] && position[1] === from[1])) {
    helpSleepingPiece(state, from);
    notify();
    return;
  }

  event.preventDefault();
  activeDrag = {
    pointerId: event.pointerId,
    from,
    square,
    piece,
    clone: null,
    moved: false,
    startX: event.clientX,
    startY: event.clientY
  };

  const pieceElement = square.querySelector(".piece");
  if (pieceElement) pieceElement.classList.add("drag-source");

  const clone = document.createElement("span");
  clone.className = "dragging-piece";
  clone.style.backgroundImage = pieceImage(piece);
  clone.style.left = `${event.clientX}px`;
  clone.style.top = `${event.clientY}px`;
  document.body.append(clone);
  activeDrag.clone = clone;
  selected = from;

  window.addEventListener("pointermove", onPiecePointerMove);
  window.addEventListener("pointerup", onPiecePointerUp, { once: true });
  window.addEventListener("pointercancel", onPiecePointerCancel, { once: true });
}

function onPiecePointerMove(event) {
  if (!activeDrag || event.pointerId !== activeDrag.pointerId) return;
  if (!activeDrag.moved && Math.hypot(event.clientX - activeDrag.startX, event.clientY - activeDrag.startY) < 4) return;
  activeDrag.moved = true;
  activeDrag.clone.style.left = `${event.clientX}px`;
  activeDrag.clone.style.top = `${event.clientY}px`;
}

function finishDrag() {
  if (!activeDrag) return null;
  const drag = activeDrag;
  activeDrag = null;
  window.removeEventListener("pointermove", onPiecePointerMove);
  drag.clone.remove();
  drag.square.querySelector(".piece")?.classList.remove("drag-source");
  return drag;
}

function onPiecePointerCancel(event) {
  if (!activeDrag || event.pointerId !== activeDrag.pointerId) return;
  finishDrag();
  selected = null;
  render();
}

function onPiecePointerUp(event) {
  if (!activeDrag || event.pointerId !== activeDrag.pointerId) return;
  const drag = finishDrag();
  if (!drag) return;

  suppressNextSquareClick = drag.moved;
  if (suppressNextSquareClick) {
    window.setTimeout(() => {
      suppressNextSquareClick = false;
    }, 0);
  }
  const targetElement = document.elementFromPoint(event.clientX, event.clientY);
  const targetSquare = targetElement?.closest(".square");
  if (targetSquare) {
    const to = [+targetSquare.dataset.row, +targetSquare.dataset.col];
    if (to[0] !== drag.from[0] || to[1] !== drag.from[1]) {
      const result = submitMove({ from: drag.from, to });
      if (result.ok) {
        selected = null;
        return;
      }
    }
  }

  selected = drag.moved ? null : drag.from;
  render();
}

function chooseAgentMove(game, moves = getLegalMoves(game, "dark")) {
  if (!moves.length) return null;
  const captures = moves.filter(({to:[r,c]}) => inBounds(r,c) && game.board[r][c] !== ".");
  const kingCaptures = captures.filter(({to:[r,c]}) => game.board[r][c].toUpperCase() === "K");
  const options = kingCaptures.length ? kingCaptures : captures.length ? captures : moves;
  if (Math.random() < (game.rules.cheatFrequency ?? 0.18)) {
    const cheat = findCheatMove(game);
    if (cheat) return cheat;
  }
  return options[Math.floor(Math.random()*options.length)];
}

function findCheatMove(game) {
  for (let r=0;r<8;r++) for(let c=0;c<8;c++) {
    const piece = game.board[r][c];
    if (piece === "p" || piece === "P") {
      for (const [dr,dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
        const tr=r+dr, tc=c+dc;
        if (inBounds(tr,tc) && game.board[tr][tc] !== "." && colorOf(game.board[tr][tc]) !== "dark") {
          return { from:[r,c], to:[tr,tc], cheatRule:4 };
        }
      }
    }
  }
  return null;
}

export function playCheatMove(game, move) {
  const [r,c] = move.from;
  const [tr,tc] = move.to;
  if (!inBounds(r,c) || !inBounds(tr,tc)) throw new Error("Cheat move must stay on the board.");
  const board = game.board.map(row => row.slice());
  const piece = board[r][c];
  board[tr][tc] = piece;
  board[r][c] = ".";
  game.board = board;
  game.turn = "light";
  game.history = [...game.history, { side:"dark", notation:`CHEAT ${algebraic(move.from)}→${algebraic(move.to)}`, cheating:true, rule:move.cheatRule || 4 }];
  game.lastMove = { from:move.from, to:move.to, cheating:true, rule:move.cheatRule || 4 };
  game.usedCheat = true;
  game.result = "The Troll has cheated. Accuse it.";
  return finishWin(game);
}

function scheduleAgentMove() {
  clearTimeout(agentTimer);
  if (state.winner || state.revengeMode || rules.agentSide !== state.turn) return;
  agentTimer = setTimeout(() => {
    const legal = getLegalMoves(state, "dark");
    const normal = chooseAgentMove(state, legal);
    if (!normal) return;
    if (normal.cheatRule) state = playCheatMove(state, normal);
    else state = playMove(state, normal);
    selected = null;
    animatingTo = normal.to;
    notify();
  }, rules.agentDelayMs);
}

function notify() {
  render();
  for (const listener of listeners) listener(getPublicState());
}

function startNewGame(config = rules) {
  clearTimeout(agentTimer);
  clearInterval(scrapTimer);
  selected = null;
  gameStartedAt = Date.now();
  elapsedBeforePause = 0;
  rules = structuredClone(config);
  state = newGame(rules);
  elements.rules.value = JSON.stringify(rules, null, 2);
  elements.rulesError.textContent = "";
  elements.modeLabel.textContent = rules.agentSide === "none" ? "Local multiplayer" : "Human vs Troll";
  setMenuOpen(false, false);
  notify();
  scheduleAgentMove();
  startScrapTimer();
}

function startScrapTimer() {
  clearInterval(scrapTimer);
  scrapTimer = setInterval(() => {
    if (state.winner) return;
    const before = state.scraps;
    collectScraps(state);
    if (state.scraps !== before) notify();
  }, 10000);
}

if (typeof document !== "undefined") {
  const accuseRuleSelect = document.querySelector("#accuse-rule");
  for (const [number, [title]] of Object.entries(RULE_NAMES)) {
    const option = document.createElement("option");
    option.value = number;
    option.textContent = `${String(number).padStart(2, "0")} — ${title}`;
    accuseRuleSelect.append(option);
  }

  document.querySelector("#new-game").addEventListener("click", () => startNewGame());
  document.querySelector("#retry-game").addEventListener("click", () => startNewGame());
  document.querySelector("#menu-retry").addEventListener("click", () => startNewGame());
  document.querySelector("#mode-human").addEventListener("click", () => startNewGame({ ...rules, agentSide:"none" }));
  document.querySelector("#mode-troll").addEventListener("click", () => startNewGame({ ...rules, agentSide:"dark" }));
  document.querySelector("#open-menu").addEventListener("click", () => setMenuOpen(true));
  document.querySelector("#close-menu").addEventListener("click", () => setMenuOpen(false));
  document.querySelector("#resume-game").addEventListener("click", () => setMenuOpen(false));
  document.querySelector("#previous-pages").addEventListener("click", () => turnBookPages(-1));
  document.querySelector("#next-pages").addEventListener("click", () => turnBookPages(1));
  document.querySelector("#left-page").addEventListener("click", () => turnBookPages(-1));
  document.querySelector("#right-page").addEventListener("click", () => turnBookPages(1));
  document.querySelector("#menu-panel").addEventListener("click", event => {
    if (event.target === event.currentTarget && !state.winner) setMenuOpen(false);
  });
  document.addEventListener("keydown", event => {
    const target = event.target;
    const editing = target instanceof HTMLElement &&
      (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
    if (event.key === "Escape" || event.key.toLowerCase() === "n") {
      if (editing && event.key !== "Escape") return;
      event.preventDefault();
      if (!state.winner) setMenuOpen(!menuIsOpen);
    } else if (!editing && event.key.toLowerCase() === "y") {
      event.preventDefault();
      startNewGame();
    } else if (!editing && event.key === "ArrowLeft") {
      event.preventDefault();
      turnBookPages(-1);
    } else if (!editing && event.key === "ArrowRight") {
      event.preventDefault();
      turnBookPages(1);
    }
  });
  document.querySelector("#apply-rules").addEventListener("click", () => {
    try {
      const config = JSON.parse(elements.rules.value);
      validateRules(config);
      startNewGame(config);
    } catch (error) {
      elements.rulesError.textContent = error.message;
    }
  });
  document.querySelector("#accuse-troll").addEventListener("click", () => {
    if (state.winner) return;
    const rule = Number(document.querySelector("#accuse-rule").value);
    const result = accuseTroll(state, rule);
    notify();
    document.querySelector("#status-detail").textContent = result.caught ? "Cheat caught. Now choose your revenge move." : "False accusation. The Troll wins.";
  });
  document.querySelector("#copy-agent-api").addEventListener("click", async () => {
    const status = document.querySelector("#copy-status");
    try {
      await navigator.clipboard.writeText(API_EXAMPLE);
      status.textContent = "Copied.";
    } catch {
      status.textContent = "Clipboard unavailable.";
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
    },
    accuseTroll: rule => {
      const result = accuseTroll(state, rule);
      notify();
      return result;
    },
    helpPiece: position => {
      const result = helpSleepingPiece(state, position);
      notify();
      return result;
    }
  });

  startNewGame(rules);
  loadPieceSprites().catch(error => {
    elements.statusDetail.textContent = `Chess sprites could not be loaded: ${error.message}`;
    console.error(error);
  });
  const gameScreen = document.querySelector(".game-screen");
  const updateGameScale = () => {
    if (!gameScreen) return;
    const scale = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
    gameScreen.style.setProperty("--game-scale", String(scale));
  };
  updateGameScale();
  window.addEventListener("resize", updateGameScale);

  setInterval(() => {
    const activeElapsed = elapsedBeforePause + (menuIsOpen ? 0 : Date.now() - gameStartedAt);
    const elapsed = Math.max(0, Math.floor(activeElapsed / 1000));
    const hours = String(Math.floor(elapsed / 3600)).padStart(2, "0");
    const minutes = String(Math.floor((elapsed % 3600) / 60)).padStart(2, "0");
    const seconds = String(elapsed % 60).padStart(2, "0");
    const timer = document.querySelector("#timer");
    if (timer) timer.textContent = `${hours}:${minutes}:${seconds}`;
  }, 1000);
  let waterFrame = 1;
  setInterval(() => {
    waterFrame = waterFrame % 22 + 1;
    const backdrop = document.querySelector(".bridge-backdrop");
    if (backdrop) {
      backdrop.style.setProperty(
        "--water-frame",
        `url("assets/sprites/PC_Computer_-_King_of_the_Bridge_-_Objects_-_The_Bridge/water/water_${waterFrame}.png")`
      );
    }
  }, 140);
}
