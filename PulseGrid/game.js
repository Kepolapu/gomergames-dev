import { COLS, CAPACITY, createGame, move, pulse, adjacent, level, pulseInterval } from './engine.js';

const $ = id => document.getElementById(id);
const names = ['Coral circle', 'Mint triangle', 'Blue diamond', 'Lilac cross'];
let mode = 'arcade';
let game = createGame(mode);
let selected = null;
let running = false;
let paused = false;
let remaining = pulseInterval(game);
let currentInterval = remaining;
let lastFrame = null;
let soundOn = false;
let audioContext;
let pointerStart = null;
let ignoreClickUntil = 0;
let focusCell = 0;
const bests = { arcade: readBest('arcade'), practice: readBest('practice') };

function readBest(key) {
  try {
    const value = Number(localStorage.getItem(`pulse-grid-best-${key}`));
    return Number.isSafeInteger(value) && value >= 0 ? value : 0;
  } catch { return 0; }
}
function saveBest() {
  if (game.score <= bests[mode]) return;
  bests[mode] = game.score;
  try { localStorage.setItem(`pulse-grid-best-${mode}`, String(game.score)); } catch { /* Play still works without storage. */ }
}
function beep(match = false) {
  if (!soundOn) return;
  try {
    audioContext ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state === 'suspended') void audioContext.resume().catch(() => {});
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(match ? 520 : 230, audioContext.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(match ? 830 : 190, audioContext.currentTime + .12);
    gain.gain.setValueAtTime(.045, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + .16);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + .17);
  } catch { /* Audio is optional. */ }
}

const cells = Array.from({ length: CAPACITY }, (_, i) => {
  const cell = document.createElement('button');
  cell.type = 'button';
  cell.className = 'cell empty';
  cell.dataset.cell = i;
  cell.tabIndex = i === 0 ? 0 : -1;
  $('board').append(cell);
  return cell;
});

function render(effects = {}) {
  for (let i = 0; i < CAPACITY; i++) {
    const color = game.board[i];
    const cell = cells[i];
    cell.className = `cell ${color === null ? 'empty' : `occupied color-${color}`}`;
    if (i === selected) cell.classList.add('selected');
    if (selected !== null && color === null && adjacent(selected, i)) cell.classList.add('destination');
    if (effects.added?.includes(i)) cell.classList.add('new');
    if (effects.cleared?.includes(i)) cell.classList.add('cleared');
    cell.innerHTML = color === null ? '' : `<span class="symbol symbol-${color}" aria-hidden="true"></span>`;
    cell.setAttribute('aria-label', `Row ${Math.floor(i / COLS) + 1}, column ${i % COLS + 1}: ${color === null ? 'empty' : names[color]}`);
    cell.setAttribute('aria-pressed', String(selected === i));
    cell.tabIndex = i === focusCell ? 0 : -1;
  }
  $('score').textContent = game.score.toLocaleString();
  $('best').textContent = bests[mode].toLocaleString();
  $('level').textContent = String(level(game)).padStart(2, '0');
  $('occupancy').textContent = `${game.board.filter(c => c !== null).length} / ${CAPACITY}`;
  $('best-mode').textContent = `/ ${mode.toUpperCase()}`;
  $('queue').replaceChildren(...game.queue.map(color => {
    const tile = document.createElement('span');
    tile.className = `mini-tile color-${color}`;
    tile.title = names[color];
    tile.setAttribute('aria-label', names[color]);
    tile.innerHTML = `<span class="symbol symbol-${color}" aria-hidden="true"></span>`;
    return tile;
  }));
  $('board').inert = !running || paused || game.over;
  $('pause').disabled = !running || game.over;
  $('add').disabled = !running || paused || game.over;
  renderTimer();
}
function renderTimer() {
  const fraction = mode === 'practice' ? 1 : Math.max(0, remaining / currentInterval);
  $('pulse-fill').style.transform = `scaleX(${fraction})`;
  $('pulse-track').setAttribute('aria-valuenow', String(Math.round(fraction * 100)));
  $('pulse-track').classList.toggle('urgent', fraction < .25 && running && !paused);
  $('countdown').textContent = mode === 'practice' ? 'YOUR PACE' : `${(remaining / 1000).toFixed(1)}s`;
  $('pulse-label').textContent = mode === 'practice' ? 'TAKE YOUR TIME' : 'NEXT PULSE';
}
function message(text) { $('feedback').textContent = text; }
function showOverlay(kind) {
  const isPause = kind === 'pause';
  const isOver = kind === 'over';
  $('overlay-kicker').textContent = isPause ? 'TAKE A BREATHER' : isOver ? 'THAT WAS A GOOD RUN' : 'GET INTO THE GROOVE';
  $('overlay-title').textContent = isPause ? 'A little pause.' : isOver ? 'Every space counts.' : 'Room to move.';
  $('overlay-description').textContent = isPause ? 'Your board is right where you left it.' : isOver ? `${game.score.toLocaleString()} points · ${game.cleared} tiles cleared. Ready for another round?` : mode === 'practice' ? 'Slide tiles into lines of three. Use Add tiles whenever you want a new challenge.' : 'Slide tiles into lines of three. Two new tiles arrive with every pulse.';
  $('play').textContent = isPause ? 'Keep going' : isOver ? 'Play again' : "Let's play";
  $('overlay-footnote').textContent = isPause ? 'The clock is paused, too.' : isOver ? 'A fresh board is a fresh start.' : 'Tip: move the lower coral circle up one space.';
  $('overlay').hidden = false;
  if (kind !== 'ready') $('play').focus();
}
function start() {
  game = createGame(mode);
  selected = null;
  remaining = pulseInterval(game);
  currentInterval = remaining;
  lastFrame = null;
  running = true;
  paused = false;
  focusCell = 33;
  $('overlay').hidden = true;
  message('Try the lower coral circle: one space up makes three.');
  render();
  cells[focusCell].focus({ preventScroll: true });
}
function pauseGame() {
  if (!running || paused || game.over) return;
  paused = true;
  render();
  showOverlay('pause');
}
function resume() {
  paused = false;
  lastFrame = null;
  $('overlay').hidden = true;
  render();
  cells[focusCell].focus({ preventScroll: true });
}
function finishResult(result, fromMove = false) {
  saveBest();
  if (selected !== null && game.board[selected] === null) selected = null;
  if (result.cleared.length) {
    message(`${result.cleared.length} cleared. +${result.points.toLocaleString()}${result.combo > 1 ? ` · ×${Math.min(result.combo, 5)} combo!` : ' · Nice breathing room.'}`);
    beep(true);
  } else if (fromMove) {
    message('Keep lining them up. Three matching symbols clear.');
    beep();
  } else {
    message(mode === 'practice' ? 'Two new tiles. Take your time.' : 'Two new tiles. Find your next match.');
  }
  render(result);
  if (game.over) {
    running = false;
    render(result);
    showOverlay('over');
  }
}
function doPulse() {
  if (!running || paused || game.over) return;
  const result = pulse(game);
  remaining = pulseInterval(game);
  currentInterval = remaining;
  finishResult(result);
}
function attemptMove(from, to) {
  if (!running || paused || game.over) return;
  const result = move(game, from, to);
  if (!result.valid) {
    message('Move one space into an empty neighbor.');
    return;
  }
  selected = null;
  focusCell = to;
  finishResult(result, true);
}
function choose(i) {
  if (!running || paused || game.over) return;
  focusCell = i;
  if (game.board[i] !== null) {
    selected = selected === i ? null : i;
    render();
  } else if (selected !== null) {
    attemptMove(selected, i);
  } else {
    message('Choose a tile first, then an empty neighbor.');
  }
}
$('board').addEventListener('click', event => {
  if (event.detail !== 0 && performance.now() < ignoreClickUntil) return;
  const cell = event.target.closest('[data-cell]');
  if (cell) choose(Number(cell.dataset.cell));
});
$('board').addEventListener('keydown', event => {
  const cell = event.target.closest('[data-cell]');
  if (!cell) return;
  const i = Number(cell.dataset.cell);
  const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLS, ArrowDown: COLS };
  if (event.key in offsets) {
    event.preventDefault();
    const next = i + offsets[event.key];
    if (adjacent(i, next)) {
      focusCell = next;
      cells.forEach((button, index) => { button.tabIndex = index === next ? 0 : -1; });
      cells[next].focus();
    }
  }
});
$('board').addEventListener('pointerdown', event => {
  const cell = event.target.closest('[data-cell]');
  if (!cell || !running || paused || !event.isPrimary || event.button !== 0) return;
  pointerStart = { i: Number(cell.dataset.cell), x: event.clientX, y: event.clientY, id: event.pointerId };
  $('board').setPointerCapture(event.pointerId);
});
$('board').addEventListener('pointerup', event => {
  if (!pointerStart || pointerStart.id !== event.pointerId) return;
  const startPoint = pointerStart;
  pointerStart = null;
  const dx = event.clientX - startPoint.x;
  const dy = event.clientY - startPoint.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) {
    // Pointer capture retargets the click to the board; handle the tap here.
    ignoreClickUntil = performance.now() + 350;
    choose(startPoint.i);
    return;
  }
  ignoreClickUntil = performance.now() + 350;
  const offset = Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : Math.sign(dy) * COLS;
  attemptMove(startPoint.i, startPoint.i + offset);
});
$('board').addEventListener('pointercancel', () => { pointerStart = null; });
$('play').addEventListener('click', () => { if (paused) resume(); else start(); });
$('pause').addEventListener('click', pauseGame);
$('restart').addEventListener('click', start);
$('add').addEventListener('click', doPulse);
$('sound').addEventListener('click', () => {
  soundOn = !soundOn;
  $('sound').textContent = soundOn ? 'Sound on' : 'Sound off';
  $('sound').setAttribute('aria-pressed', String(soundOn));
  $('sound').setAttribute('aria-label', `Turn sound ${soundOn ? 'off' : 'on'}`);
  beep(true);
});
document.querySelectorAll('[data-mode]').forEach(button => button.addEventListener('click', () => {
  if (mode === button.dataset.mode) return;
  mode = button.dataset.mode;
  document.body.classList.toggle('practice', mode === 'practice');
  document.querySelectorAll('[data-mode]').forEach(item => {
    item.classList.toggle('active', item === button);
    item.setAttribute('aria-pressed', String(item === button));
  });
  $('mode-description').textContent = mode === 'practice' ? 'No timer. Add tiles when you’re ready. Find your own rhythm.' : 'Two new tiles every pulse. A little faster as you go.';
  game = createGame(mode);
  running = false;
  paused = false;
  selected = null;
  remaining = pulseInterval(game);
  currentInterval = remaining;
  showOverlay('ready');
  render();
  message(mode === 'practice' ? 'Same puzzle. A little more breathing room.' : 'A fresh board. A clear head.');
}));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && running) {
    event.preventDefault();
    if (paused) resume(); else pauseGame();
  }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });
window.addEventListener('blur', () => { pauseGame(); pointerStart = null; });
function frame(now) {
  if (running && !paused && mode === 'arcade') {
    if (lastFrame !== null) remaining -= Math.max(0, now - lastFrame);
    if (remaining <= 0) doPulse();
    renderTimer();
  }
  lastFrame = now;
  requestAnimationFrame(frame);
}
render();
requestAnimationFrame(frame);
