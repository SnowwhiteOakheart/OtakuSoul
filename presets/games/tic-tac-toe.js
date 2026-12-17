// OtakuSoul mini-game: Three in a Row (tic-tac-toe). Ships with the app and doubles as the
// template for your own games: copy it into the games folder (Games → Own games → Open folder),
// give it a new `id` and change the rules.
//
// The script runs in a sandbox (QuickJS) without network, files or access to the app, with a time
// and memory limit per call. It defines one object `game`; the app calls its functions with plain
// JSON values and keeps nothing else between calls, so the whole game lives in `state`.
//
//   id           lower-case letters, digits, - and _ (unique among your games)
//   name, hint   text, or one text per language ({ de: …, en: … })
//   players      2 (you against the chat's character)
//   init()                  → a new state (any JSON value)
//   current(state)          → whose turn: 0 or 1
//   legalMoves(state)       → the moves allowed now (JSON values, e.g. a cell number)
//   apply(state, move)      → the new state (do not change the old one)
//   result(state)           → null while running, else { winner: 0, 1 or null for a draw }
//   view(state)             → what the app draws (see below)
//   describe(before, move, after)  optional: 'move', 'threat', 'block' or 'strong' for the comment
//   evaluate(state, player) optional: how good the state is for `player` (the game AI searches
//                           with it; without it, it only looks for wins and losses)
//   chooseMove(state, style) optional: your own game AI; style.skill and style.risk are 0..1
//
// view(state) returns { cols, rows, cells, tone?, text?, buttons? }:
//   cells   rows × cols entries, row by row: { piece?, label?, mark?, tone?, move? }
//           piece: 0 or 1 (whose piece), label: up to two characters on it,
//           mark: 'last', 'win' or 'hint', tone: 'light' or 'dark' (chequered boards),
//           move: the legal move a click on this cell plays
//   tone    the board: 'wood', 'green', 'blue' or 'slate'
//   text    one short line under the board (e.g. a score)
//   buttons moves without a cell, e.g. [{ label: 'Pass', move: 'pass' }]
//
// Helpers from the app: host.random() returns a number in [0, 1) (repeatable per call).

var LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

function winningLine(board) {
  for (var i = 0; i < LINES.length; i++) {
    var line = LINES[i];
    var first = board[line[0]];
    if (first !== null && board[line[1]] === first && board[line[2]] === first) return line;
  }
  return null;
}

/** Cells where `player` would complete a line at once. */
function threats(board, player) {
  var cells = [];
  for (var i = 0; i < LINES.length; i++) {
    var line = LINES[i];
    var mine = 0;
    var empty = -1;
    for (var j = 0; j < 3; j++) {
      if (board[line[j]] === player) mine++;
      else if (board[line[j]] === null) empty = line[j];
    }
    if (mine === 2 && empty >= 0 && cells.indexOf(empty) < 0) cells.push(empty);
  }
  return cells;
}

// oxlint-disable-next-line no-unused-vars -- the app reads the global `game`
var game = {
  id: 'tic-tac-toe',
  name: { de: 'Drei in einer Reihe', en: 'Three in a Row', ru: 'Крестики-нолики', ja: '三目並べ' },
  hint: {
    de: 'Drei Zeichen in einer Reihe gewinnen – Vorlage für eigene Spiele',
    en: 'Three marks in a row win – template for your own games',
    ru: 'Три знака в ряд побеждают – образец для своих игр',
    ja: '三つ並べたら勝ち – 自作ゲームのひな形',
  },
  players: 2,

  init: function () {
    return { board: [null, null, null, null, null, null, null, null, null], turn: 0, last: null };
  },

  current: function (state) {
    return state.turn;
  },

  legalMoves: function (state) {
    var moves = [];
    for (var i = 0; i < 9; i++) if (state.board[i] === null) moves.push(i);
    return moves;
  },

  apply: function (state, move) {
    var board = state.board.slice();
    board[move] = state.turn;
    return { board: board, turn: 1 - state.turn, last: move };
  },

  result: function (state) {
    var line = winningLine(state.board);
    if (line) return { winner: state.board[line[0]] };
    return state.board.indexOf(null) < 0 ? { winner: null } : null;
  },

  describe: function (before, move, after) {
    var mover = before.turn;
    if (threats(before.board, 1 - mover).indexOf(move) >= 0) return 'block';
    if (threats(after.board, mover).length > 0) return 'threat';
    return move === 4 ? 'strong' : 'move';
  },

  evaluate: function (state, player) {
    // Open lines count: two of mine with a free third is good, the centre a little.
    var score = threats(state.board, player).length * 10 - threats(state.board, 1 - player).length * 10;
    if (state.board[4] === player) score += 3;
    return score;
  },

  view: function (state) {
    var line = winningLine(state.board) || [];
    var running = !line.length && state.board.indexOf(null) >= 0;
    return {
      cols: 3,
      rows: 3,
      tone: 'slate',
      cells: state.board.map(function (piece, cell) {
        return {
          piece: piece === null ? undefined : piece,
          label: piece === 0 ? 'X' : piece === 1 ? 'O' : undefined,
          mark: line.indexOf(cell) >= 0 ? 'win' : cell === state.last ? 'last' : undefined,
          move: running && piece === null ? cell : undefined,
        };
      }),
    };
  },
};
