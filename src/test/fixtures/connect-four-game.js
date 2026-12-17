// Connect Four as a game script, for the test that compares it with the built-in game
// (`src/games/connectFour.ts`): same moves, same boards, same winner.
var COLUMNS = 7;
var ROWS = 6;
function at(row, column) { return row * COLUMNS + column; }
function landing(board, column) {
  for (var row = ROWS - 1; row >= 0; row--) if (board[at(row, column)] === null) return row;
  return -1;
}
function line(board) {
  var dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLUMNS; c++) for (var d = 0; d < 4; d++) {
    var er = r + 3 * dirs[d][0], ec = c + 3 * dirs[d][1];
    if (er < 0 || er >= ROWS || ec < 0 || ec >= COLUMNS) continue;
    var cells = [0, 1, 2, 3].map(function (i) { return at(r + i * dirs[d][0], c + i * dirs[d][1]); });
    var first = board[cells[0]];
    if (first !== null && cells.every(function (x) { return board[x] === first; })) return cells;
  }
  return null;
}
// oxlint-disable-next-line no-unused-vars -- the app reads the global `game`
var game = {
  id: 'connect-four-test',
  name: 'Connect Four (test)',
  players: 2,
  init: function () { var b = []; for (var i = 0; i < 42; i++) b.push(null); return { board: b, turn: 0, line: null, last: null }; },
  current: function (s) { return s.turn; },
  legalMoves: function (s) { var m = []; for (var c = 0; c < COLUMNS; c++) if (s.board[c] === null) m.push(c); return m; },
  apply: function (s, column) {
    var board = s.board.slice();
    var cell = at(landing(board, column), column);
    board[cell] = s.turn;
    return { board: board, turn: 1 - s.turn, line: line(board), last: cell };
  },
  result: function (s) {
    if (s.line) return { winner: s.board[s.line[0]] };
    return s.board.indexOf(null) < 0 ? { winner: null } : null;
  },
  view: function (s) {
    var free = !s.line;
    return {
      cols: COLUMNS, rows: ROWS, tone: 'blue',
      cells: s.board.map(function (p, cell) {
        var column = cell % COLUMNS;
        return { piece: p === null ? undefined : p, move: free && s.board[column] === null ? column : undefined };
      }),
    };
  },
};
