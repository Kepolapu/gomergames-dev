import { W, H, WALL, GOAL, PUCK, MALLET, WIN, createGame, startGame, setTarget, step, resizeRink, isRoundCountdown, canMovePaddle } from './engine.mjs?v=15cb919da31e';

const $ = id => document.getElementById(id);
const canvas = $('rink'), ctx = canvas.getContext('2d');
let game = createGame(), paused = false, sound = false, audio, pointer = null, last = 0, accumulator = 0, trail = [], flash = 0;
let landscape = false, seenWidth = 0, seenHeight = 0, roundCredit = 0, announced = 0, goUntil = 0;
const goalSide = () => landscape ? 'right' : 'bottom';
const keys = new Set(), reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const colors = { mint: '#bbf2c3', coral: '#ef8c76', line: '#bdd0c4', dark: '#173c3d' };
function tone(kind) {
  if (!sound) return;
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') void audio.resume().catch(() => {});
    const o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime;
    o.connect(v); v.connect(audio.destination); o.type = 'sine';
    o.frequency.setValueAtTime(kind === 'goal' ? 660 : kind === 'hit' ? 280 : 160, t);
    o.frequency.exponentialRampToValueAtTime(kind === 'goal' ? 990 : 90, t + .12);
    v.gain.setValueAtTime(.055, t); v.gain.exponentialRampToValueAtTime(.001, t + .16);
    o.start(t); o.stop(t + .17);
  } catch { /* Audio is optional. */ }
}
function overlay(kicker, title, copy, button) {
  $('overlay-kicker').textContent = kicker; $('overlay-title').textContent = title;
  $('overlay-copy').textContent = copy; $('start').textContent = button; $('overlay').hidden = false;
}
function update() {
  $('player-score').textContent = game.scores.player; $('cpu-score').textContent = game.scores.cpu;
  $('pause').disabled = game.status === 'ready' || game.status === 'over';
  $('pause').textContent = paused ? 'Resume' : 'Pause';
  $('difficulty').disabled = game.status !== 'ready' && game.status !== 'over';
  if (game.status === 'over') {
    const won = game.scores.player >= WIN;
    overlay('THAT’S A MATCH', won ? 'Your table.' : 'Rematch?', `${won ? 'You win' : 'Computer wins'}, ${game.scores.player}–${game.scores.cpu}. ${won ? 'Nicely played.' : 'There’s always another angle.'}`, 'Play again');
    $('status').textContent = `${won ? 'You win!' : 'Computer wins.'} Final score: you ${game.scores.player}, computer ${game.scores.cpu}.`;
    $('start').focus({ preventScroll: true });
  }
}
function newMatch(start = false) {
  game = createGame($('difficulty').value); paused = false; keys.clear(); pointer = null; trail = []; flash = 0; accumulator = 0; roundCredit = 0; announced = 0; goUntil = 0; last = 0; $('countdown-status').textContent = "";
  $('overlay').hidden = start;
  if (start) { startGame(game); $('status').textContent = 'First to 7. Your goal is at the ' + goalSide() + '.'; canvas.focus({ preventScroll: true }); }
  else { overlay('YOUR TABLE IS READY', 'Got a good angle?', 'Take on the computer. Protect your goal. Make it count.', "Let's play"); $('status').textContent = 'Pick your difficulty, then hit the table.'; }
  update();
}
function pause() {
  if (game.status === 'ready' || game.status === 'over' || paused) return;
  paused = true; keys.clear(); pointer = null; accumulator = 0; roundCredit = 0; announced = 0; goUntil = 0; last = 0; $('countdown-status').textContent = "";
  overlay('TAKE A BREATHER', 'Table on hold.', 'Your match will be right here.', 'Keep playing');
  $('status').textContent = 'Paused. Select Keep playing to resume.'; update(); $('start').focus({ preventScroll: true });
}
function resume() { paused = false; accumulator = 0; roundCredit = 0; last = 0; $('overlay').hidden = true; $('status').textContent = 'First to 7. Defend your goal and find an angle.'; update(); canvas.focus({ preventScroll: true }); }
$('start').addEventListener('click', () => { tone('hit'); if (paused) resume(); else newMatch(true); });
$('restart').addEventListener('click', () => { newMatch(); $('start').focus({ preventScroll: true }); });
$('difficulty').addEventListener('change', () => newMatch());
$('pause').addEventListener('click', () => paused ? resume() : pause());
$('sound').addEventListener('click', () => { sound = !sound; $('sound-label').textContent = sound ? 'Sound on' : 'Sound off'; $('sound-icon').textContent = sound ? '♪' : '♫'; $('sound').setAttribute('aria-pressed', String(sound)); tone('hit'); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
window.addEventListener('blur', pause);
function position(event) {
  const r = canvas.getBoundingClientRect();
  const x = (event.clientX - r.left) / r.width, y = (event.clientY - r.top) / r.height;
  return landscape ? [(1-y) * W, x * H] : [x * W, y * H];
}
function aim(event) { setTarget(game, ...position(event)); }
canvas.addEventListener('pointerdown', event => {
  if (event.button !== 0 || pointer !== null || paused || !canMovePaddle(game)) return;
  if (position(event)[1] < H / 2) return;
  pointer = event.pointerId; canvas.setPointerCapture(pointer); canvas.focus({ preventScroll: true }); aim(event);
});
canvas.addEventListener('pointermove', event => {
  if (paused || !canMovePaddle(game)) return;
  if (event.pointerId === pointer || (event.pointerType === 'mouse' && pointer === null && position(event)[1] >= H / 2)) aim(event);
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(name, event => { if (event.pointerId === pointer) pointer = null; });
const movement = ['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'w', 'a', 's', 'd'];
canvas.addEventListener('keydown', event => {
  const k = event.key.toLowerCase();
  if (movement.includes(k)) { event.preventDefault(); if (!paused) keys.add(k); }
  if ((event.code === 'Space' || event.key === 'Escape') && !event.repeat) { event.preventDefault(); paused ? resume() : pause(); }
});
window.addEventListener('keyup', event => keys.delete(event.key.toLowerCase()));
function circle(x, y, radius, fill, stroke, width = 1) {
  ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
}
function line(x1, y1, x2, y2, color, width = 2) {
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
}
function drawMallet(body, color) {
  circle(body.x, body.y + 5, MALLET + 2, '#092d3240');
  circle(body.x, body.y, MALLET, color, '#143d3b', 2);
  circle(body.x, body.y - 1, MALLET - 6, null, '#143d3b40', 2);
  circle(body.x, body.y - 2, 9, '#ffffff35', '#143d3b66', 1.5);
  ctx.beginPath(); ctx.arc(body.x, body.y - 2, 16, 3.5, 5.5); ctx.strokeStyle = '#ffffff66'; ctx.lineWidth = 2; ctx.stroke();
}
function draw() {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width || !height) return;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const px = Math.round(width * dpr), py = Math.round(height * dpr);
  if (width !== seenWidth || height !== seenHeight) {
    seenWidth = width; seenHeight = height; landscape = width > height;
    resizeRink(game, landscape ? height : width, landscape ? width : height);
    trail = [];
    canvas.dataset.orientation = landscape ? 'landscape' : 'portrait';
    canvas.setAttribute('aria-label', 'Air hockey table. Arrow keys or WASD move your mint paddle. Space pauses. Your goal is at the ' + goalSide() + '.');
  }
  if (canvas.width !== px || canvas.height !== py) { canvas.width = px; canvas.height = py; }
  if (landscape) ctx.setTransform(0, -py / W, px / H, 0, 0, py);
  else ctx.setTransform(px / W, 0, 0, py / H, 0, 0);
  ctx.fillStyle = '#eaf0e3'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#c6d7c8';
  for (let y = 34; y < H; y += 16) for (let x = 24; x < W; x += 16) { ctx.beginPath(); ctx.arc(x, y, .65, 0, 7); ctx.fill(); }
  ctx.fillStyle = '#e7b6a745'; ctx.fillRect(W / 2 - GOAL, 0, GOAL * 2, WALL);
  ctx.fillStyle = '#8dd1a755'; ctx.fillRect(W / 2 - GOAL, H - WALL, GOAL * 2, WALL);
  line(WALL, H / 2, W - WALL, H / 2, colors.line, 2);
  circle(W / 2, H / 2, 58, null, colors.line, 2); circle(W / 2, H / 2, 5, colors.line);
  for (const y of [WALL + 64, H - WALL - 64]) circle(W / 2, y, 45, null, colors.line, 1.5);
  ctx.strokeStyle = colors.dark; ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(W / 2 - GOAL, WALL); ctx.lineTo(WALL + 10, WALL); ctx.quadraticCurveTo(WALL, WALL, WALL, WALL + 10); ctx.lineTo(WALL, H - WALL - 10); ctx.quadraticCurveTo(WALL, H - WALL, WALL + 10, H - WALL); ctx.lineTo(W / 2 - GOAL, H - WALL); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W / 2 + GOAL, WALL); ctx.lineTo(W - WALL - 10, WALL); ctx.quadraticCurveTo(W - WALL, WALL, W - WALL, WALL + 10); ctx.lineTo(W - WALL, H - WALL - 10); ctx.quadraticCurveTo(W - WALL, H - WALL, W - WALL - 10, H - WALL); ctx.lineTo(W / 2 + GOAL, H - WALL); ctx.stroke();
  ctx.lineCap = 'butt';
  line(W / 2 - GOAL, WALL, W / 2 + GOAL, WALL, colors.coral, 4);
  line(W / 2 - GOAL, H - WALL, W / 2 + GOAL, H - WALL, '#69ad85', 4);
  // Leave end labels upright in wide view.
  ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = '#526c61';
  for (const [label,x,y] of [['CPU',W-58,42],['YOU',58,H-38]]) {
    ctx.save(); ctx.translate(x,y); if (landscape) ctx.rotate(Math.PI/2);
    ctx.fillText(label,0,0); ctx.restore();
  }
  if (!reduced) trail.forEach((p, i) => circle(p.x, p.y, PUCK * i / trail.length, `rgba(41,78,74,${i / trail.length * .12})`));
  const p = game.puck;
  ctx.save();
  if (game.pinServe && !reduced) ctx.globalAlpha = .55 + .45 * Math.abs(Math.cos(game.countdown * Math.PI / .68));
  circle(p.x, p.y + 3, PUCK + 1, '#123a3a30'); circle(p.x, p.y, PUCK, '#244b49', '#153836', 2); circle(p.x - 2, p.y - 3, 3, '#66847a');
  ctx.restore();
  drawMallet(game.cpu, colors.coral); drawMallet(game.player, colors.mint);
  if (flash > 0 && !reduced) { ctx.fillStyle = `rgba(187,242,195,${flash * .15})`; ctx.fillRect(0, 0, W, H); }
  const digit = !paused && isRoundCountdown(game) ? Math.max(1, Math.ceil(game.countdown - 1e-9)) : 0;
  $('rally').textContent = digit ? String(digit) : !paused && game.status === 'play' && game.time < goUntil ? 'Go!' : '';
  if (digit && digit !== announced) $('countdown-status').textContent = digit === 3 ? 'Round starts in 3. Move your paddle now.' : String(digit);
  else if (!digit && announced) $('countdown-status').textContent = paused ? '' : 'Go!';
  announced = digit;
}
function frame(time) {
  const realElapsed = last ? (time - last) / 1000 : 0; last = time;
  const elapsed = Math.min(realElapsed, .05);
  if (!paused && game.status !== 'ready' && game.status !== 'over') {
    accumulator += elapsed;
    if (isRoundCountdown(game)) roundCredit += realElapsed;
    const events = [];
    while (accumulator >= 1 / 120) {
      if (canMovePaddle(game) && keys.size) {
        let dx = Number(keys.has('arrowright') || keys.has('d')) - Number(keys.has('arrowleft') || keys.has('a'));
        let dy = Number(keys.has('arrowdown') || keys.has('s')) - Number(keys.has('arrowup') || keys.has('w'));
        if (landscape) [dx, dy] = [-dy, dx];
        const length = Math.hypot(dx, dy) || 1;
        setTarget(game, game.player.x + dx / length * 4.5, game.player.y + dy / length * 4.5);
      }
      const round = isRoundCountdown(game);
      const result = step(game, 1 / 120, round ? roundCredit : 0);
      if (round) roundCredit = 0;
      if (round && result.includes('serve')) goUntil = game.time + .45;
      events.push(...result); accumulator -= 1 / 120;
      if (game.status === 'over') break;
    }
    if (events.includes('release')) { trail = []; $('status').textContent = 'Puck reset in front of the goal. No point awarded.'; }
    if (events.includes('goal')) {
      tone('goal'); trail = []; flash = 1;
      $('status').textContent = `${game.lastScorer === 'player' ? 'You score!' : 'CPU scores!'} You ${game.scores.player}, computer ${game.scores.cpu}.`; update();
    } else if (events.includes('hit')) tone('hit'); else if (events.includes('wall')) tone('wall');
    if (!reduced && game.status === 'play') { trail.push({ x: game.puck.x, y: game.puck.y }); if (trail.length > 9) trail.shift(); }
  }
  flash = Math.max(0, flash - elapsed * 2.5); draw(); requestAnimationFrame(frame);
}
update(); requestAnimationFrame(frame);
