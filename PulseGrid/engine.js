export const COLS = 6;
export const ROWS = 7;
export const COLORS = 4;
export const CAPACITY = COLS * ROWS;

export function findMatches(board) {
  const matched = new Set();
  for (let i = 0; i < CAPACITY; i++) {
    if (board[i] === null) continue;
    for (const step of [1, COLS]) {
      if (step === 1 && i % COLS > COLS - 3) continue;
      if (step === COLS && i >= CAPACITY - COLS * 2) continue;
      const run = [i];
      for (let j = i + step; j < CAPACITY; j += step) {
        if (step === 1 && Math.floor(j / COLS) !== Math.floor(i / COLS)) break;
        if (board[j] !== board[i]) break;
        run.push(j);
      }
      if (run.length >= 3) run.forEach(cell => matched.add(cell));
    }
  }
  return [...matched];
}

export function createGame(mode = 'arcade', random = Math.random) {
  const board = Array(CAPACITY).fill(null);
  // A readable opening: moving the bottom coral tile up completes a line.
  const opening = [[1,2],[4,1],[6,3],[9,0],[11,2],[14,1],[16,3],
    [18,2],[21,1],[23,0],[25,0],[26,0],[30,1],[33,0],[35,3],[38,2],[40,1]];
  opening.forEach(([cell, color]) => { board[cell] = color; });
  return {
    board, mode, random, score: 0, cleared: 0, combo: 0, moves: 0,
    queue: Array.from({ length: 3 }, () => Math.floor(random() * COLORS)),
    over: false
  };
}

export function level(game) { return 1 + Math.floor(game.cleared / 15); }
export function pulseInterval(game) { return Math.max(2400, 6800 - (level(game) - 1) * 400); }
export function adjacent(a, b) {
  return Number.isInteger(a) && Number.isInteger(b) && a >= 0 && b >= 0 &&
    a < CAPACITY && b < CAPACITY &&
    Math.abs(a % COLS - b % COLS) + Math.abs(Math.floor(a / COLS) - Math.floor(b / COLS)) === 1;
}

function clearMatches(game) {
  const cells = findMatches(game.board);
  if (cells.length) {
    game.combo++;
    const points = cells.length * 100 * Math.min(game.combo, 5);
    cells.forEach(i => { game.board[i] = null; });
    game.cleared += cells.length;
    game.score += points;
    return { cleared: cells, points, combo: game.combo };
  }
  return { cleared: [], points: 0, combo: 0 };
}

export function move(game, from, to) {
  if (game.over || !adjacent(from, to) || game.board[from] === null || game.board[to] !== null) {
    return { valid: false, cleared: [], points: 0 };
  }
  game.board[to] = game.board[from];
  game.board[from] = null;
  game.moves++;
  const result = clearMatches(game);
  if (!result.cleared.length) game.combo = 0;
  return { valid: true, ...result };
}

export function pulse(game) {
  if (game.over) return { added: [], cleared: [], points: 0 };
  const added = [];
  for (let n = 0; n < 2; n++) {
    const empty = game.board.flatMap((color, i) => color === null ? [i] : []);
    if (!empty.length) break;
    const cell = empty[Math.floor(game.random() * empty.length)];
    game.board[cell] = game.queue.shift();
    game.queue.push(Math.floor(game.random() * COLORS));
    added.push(cell);
  }
  const result = clearMatches(game);
  game.over = game.board.every(color => color !== null);
  return { added, ...result };
}
