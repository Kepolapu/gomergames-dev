export let W = 400, H = 640;
export const WALL = 14, PUCK = 15, MALLET = 32, WIN = 7;
export let GOAL = 80;
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const settings = { easy: { speed: 245, aim: 30 }, normal: { speed: 355, aim: 16 }, hard: { speed: 470, aim: 5 } };

// Derive the physical rink aspect from the visible area. One uniform draw scale keeps disks round.
export function resizeRink(g, width, height) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return;
  const oldW = W, oldH = H;
  const scale = 400 / Math.min(width, height);
  W = width * scale; H = height * scale; GOAL = W * .2;
  if (!g) return;
  g.railPin = null;
  for (const b of [g.player, g.cpu, g.puck, g.target]) { b.x *= W / oldW; b.y *= H / oldH; }
  for (const b of [g.player, g.cpu]) {
    b.x = clamp(b.x, WALL + MALLET, W - WALL - MALLET);
    b.y = b === g.player ? clamp(b.y, H / 2 + MALLET, H - WALL - MALLET) : clamp(b.y, WALL + MALLET, H / 2 - MALLET);
  }
  g.puck.x = clamp(g.puck.x, WALL + PUCK, W - WALL - PUCK);
  // Resizing mid-goal must neither award nor cancel a point; retain the goal crossing distance.
  if (g.puck.y < 0) g.puck.y = Math.max(-PUCK, g.puck.y);
  if (g.puck.y > H) g.puck.y = Math.min(H + PUCK, g.puck.y);
  setTarget(g, g.target.x, g.target.y);
}
export function createGame(difficulty = 'normal') {
  return { difficulty: settings[difficulty] ? difficulty : 'normal', status: 'ready', scores: { player: 0, cpu: 0 },
    player: { x: W / 2, y: H - 120, vx: 0, vy: 0 }, cpu: { x: W / 2, y: 120, vx: 0, vy: 0 },
    puck: { x: W / 2, y: H / 2, vx: 0, vy: 0 }, target: { x: W / 2, y: H - 120 }, time: 0, idle: 0, countdown: 1.2, lastScorer: null, railPin: null, pinServe: 0 };
}
export function startGame(g) { if (g.status === 'ready') g.status = 'serve'; }
export function setTarget(g, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  g.target = { x: clamp(x, WALL + MALLET, W - WALL - MALLET), y: clamp(y, H / 2 + MALLET, H - WALL - MALLET) };
}
function move(body, x, y, speed, dt) {
  const dx = x - body.x, dy = y - body.y, d = Math.hypot(dx, dy), f = d ? Math.min(1, speed * dt / d) : 0;
  body.vx = dx * f / dt; body.vy = dy * f / dt; body.x += dx * f; body.y += dy * f;
}
function cap(p) {
  const speed = Math.hypot(p.vx, p.vy);
  if (speed > 1050) { p.vx *= 1050 / speed; p.vy *= 1050 / speed; }
}
function contact(p, body, radius, events) {
  const dx = p.x - body.x, dy = p.y - body.y, dist = Math.hypot(dx, dy), size = PUCK + radius;
  if (dist >= size) return;
  const nx = dist > .001 ? dx / dist : 0, ny = dist > .001 ? dy / dist : (p.y < H / 2 ? 1 : -1);
  p.x = body.x + nx * (size + .02); p.y = body.y + ny * (size + .02);
  const incoming = (p.vx - body.vx) * nx + (p.vy - body.vy) * ny;
  if (incoming < 0) {
    p.vx -= 1.94 * incoming * nx; p.vy -= 1.94 * incoming * ny;
    cap(p); events.push('hit');
  }
}
function resetRally(g, scorer) {
  g.scores[scorer]++; g.lastScorer = scorer;
  if (g.scores[scorer] >= WIN) { g.status = 'over'; g.puck.vx = g.puck.vy = 0; return; }
  g.status = 'serve'; g.countdown = 1.4; g.idle = 0; g.railPin = null; g.pinServe = 0;
  Object.assign(g.puck, { x: W / 2, y: H / 2, vx: 0, vy: 0 });
  Object.assign(g.player, { x: W / 2, y: H - 120, vx: 0, vy: 0 });
  Object.assign(g.cpu, { x: W / 2, y: 120, vx: 0, vy: 0 });
  g.target = { x: W / 2, y: H - 120 };
}
function recoverRailPin(g, p, inGoal, dt, events) {
  const margin = WALL + PUCK, near = 9;
  const rail = p.x <= margin + near || p.x >= W - margin - near ||
    (!inGoal && (p.y <= margin + near || p.y >= H - margin - near));
  const nearMallet = [g.player, g.cpu].some(b => Math.hypot(p.x - b.x, p.y - b.y) < PUCK + MALLET + 7);
  if (!rail || !nearMallet) { g.railPin = null; return; }
  if (!g.railPin || Math.hypot(p.x - g.railPin.x, p.y - g.railPin.y) > PUCK * 1.25) {
    g.railPin = { x: p.x, y: p.y, time: 0 }; return;
  }
  if ((g.railPin.time += dt) < .55) return;
  // A high-speed collision can pin the puck against a rail without letting it travel.
  // Restart play in front of the goal on the stuck side, without giving either player a point.
  const top = p.y < H / 2, side = p.x > W / 2 ? 1 : -1;
  const rows = [WALL + 76, WALL + 110, WALL + 145], offsets = [0, side * 56, -side * 56, side * 94, -side * 94];
  for (const row of rows) for (const offset of offsets) {
    const x = W / 2 + offset, y = top ? row : H - row;
    if ([g.player, g.cpu].every(b => Math.hypot(x - b.x, y - b.y) > PUCK + MALLET + 8)) {
      Object.assign(p, { x, y, vx: 0, vy: 0 });
      g.railPin = null; g.idle = 0; g.pinServe = top ? 1 : -1;
      g.status = 'serve'; g.countdown = .68;
      events.push('release'); return;
    }
  }
  g.railPin = null;
}
export function step(g, elapsed) {
  const events = [];
  if (!Number.isFinite(elapsed) || elapsed <= 0 || g.status === 'ready' || g.status === 'over') return events;
  const duration = Math.min(elapsed, .05), count = Math.ceil(duration * 240), dt = duration / count;
  for (let i = 0; i < count; i++) {
    g.time += dt;
    if (g.status === 'serve') {
      g.countdown -= dt;
      if (g.countdown <= 0) {
        g.status = 'play';
        if (g.pinServe) {
          // Recheck after rotation; no mallet moves during this brief restart.
          g.puck.vx = (W / 2 - g.puck.x) * .46;
          g.puck.vy = g.pinServe * 310; g.pinServe = 0;
        } else {
          g.puck.vx = Math.sin(g.time * 2.3) * 110;
          g.puck.vy = g.lastScorer === 'cpu' ? 270 : -270;
        }
        events.push('serve');
      }
      continue;
    }
    move(g.player, g.target.x, g.target.y, 1350, dt);
    const p = g.puck, ai = settings[g.difficulty];
    const attack = p.y < H / 2 + 20;
    let tx = attack ? p.x + p.vx * .1 : W / 2 + (p.x - W / 2) * .4;
    tx += Math.sin(g.time * 2.1) * (attack && ai === settings.easy ? 16 : ai.aim);
    const ty = attack ? p.y - (MALLET + 13) : 115;
    move(g.cpu, clamp(tx, WALL + MALLET, W - WALL - MALLET), clamp(ty, WALL + MALLET, H / 2 - MALLET), ai.speed, dt);
    p.x += p.vx * dt; p.y += p.vy * dt;
    const drag = Math.exp(-.055 * dt); p.vx *= drag; p.vy *= drag;
    contact(p, g.player, MALLET, events); contact(p, g.cpu, MALLET, events);
    for (const y of [WALL, H - WALL]) for (const x of [W / 2 - GOAL, W / 2 + GOAL])
      contact(p, { x, y, vx: 0, vy: 0 }, 4, events);
    if (p.x < WALL + PUCK) { p.x = WALL + PUCK; if (p.vx < 0) { p.vx *= -.97; events.push('wall'); } }
    if (p.x > W - WALL - PUCK) { p.x = W - WALL - PUCK; if (p.vx > 0) { p.vx *= -.97; events.push('wall'); } }
    const inGoal = Math.abs(p.x - W / 2) < GOAL - PUCK - 4;
    if (!inGoal) {
      if (p.y < WALL + PUCK) { p.y = WALL + PUCK; if (p.vy < 0) { p.vy *= -.97; events.push('wall'); } }
      if (p.y > H - WALL - PUCK) { p.y = H - WALL - PUCK; if (p.vy > 0) { p.vy *= -.97; events.push('wall'); } }
    }
    if (p.y < -PUCK || p.y > H + PUCK) {
      resetRally(g, p.y < 0 ? 'player' : 'cpu'); events.push('goal'); break;
    }
    recoverRailPin(g, p, inGoal, dt, events);
    g.idle = Math.hypot(p.vx, p.vy) < 90 ? g.idle + dt : 0;
    if (g.idle > 2.5) { p.vy = p.y < H / 2 ? 200 : -200; p.vx = (W / 2 - p.x) * .6; g.idle = 0; }
    cap(p);
  }
  return events;
}
