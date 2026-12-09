export let W = 400, H = 640;
export const WALL = 14, PUCK = 15, MALLET = 32, WIN = 7, ROUND_COUNTDOWN = 3;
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
    puck: { x: W / 2, y: H / 2, vx: 0, vy: 0 }, target: { x: W / 2, y: H - 120 }, time: 0, idle: 0, countdown: ROUND_COUNTDOWN, servePhaseRemaining: 1.2, lastScorer: null, railPin: null, pinServe: 0 };
}
export function startGame(g) { if (g.status === 'ready') g.status = 'serve'; }
export const isRoundCountdown = g => g.status === 'serve' && !g.pinServe;
export const canMovePaddle = g => g.status === 'play' || isRoundCountdown(g);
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
// Sweep the puck against linearly moving mallets over the same substep.
const CONTACT_TIE = 1e-6, CONTACT_PAD = .02;
function impactTime(p, b, duration) {
  const dx = p.x - b.x, dy = p.y - b.y, vx = p.vx - b.vx, vy = p.vy - b.vy;
  const r = PUCK + MALLET, c = dx * dx + dy * dy - r * r, d = dx * vx + dy * vy;
  if (c < -1e-6 || (c <= 0 && d < 0)) return 0;
  const a = vx * vx + vy * vy, discriminant = d * d - a * c;
  if (d >= 0 || a <= 1e-8 || discriminant <= 0) return Infinity;
  const t = Math.max(0, c / (-d + Math.sqrt(discriminant)));
  return t <= duration ? t : Infinity;
}
export function advancePuckPastMallets(p, mallets, duration, events) {
  const bodies = mallets.map(b => ({ x: b.x - b.vx * duration, y: b.y - b.vy * duration, vx: b.vx, vy: b.vy }));
  function advance(t) {
    p.x += p.vx * t; p.y += p.vy * t;
    for (const b of bodies) { b.x += b.vx * t; b.y += b.vy * t; }
  }
  const r = PUCK + MALLET;
  let remaining = duration;
  for (let i = 0; i < 6 && remaining > 0; i++) {
    const times = bodies.map(b => impactTime(p, b, remaining));
    const first = Math.min(...times);
    if (!Number.isFinite(first)) break;
    advance(first); remaining -= first;
    const active = bodies.flatMap((b, j) => {
      const dx = p.x - b.x, dy = p.y - b.y, dist = Math.hypot(dx, dy);
      if (times[j] > first + CONTACT_TIE && dist > r + 1e-6) return [];
      const nx = dist > 1e-8 ? dx / dist : 0;
      const ny = dist > 1e-8 ? dy / dist : (b.y < H / 2 ? 1 : -1);
      const vn = (p.vx - b.vx) * nx + (p.vy - b.vy) * ny;
      return [{ nx, ny, depth: Math.max(0, r + CONTACT_PAD - dist), impulse: Math.max(0, -1.94 * vn) }];
    });
    // Compute simultaneous impulses from the same incoming velocity, never from the other result.
    const jx = active.reduce((x, n) => x + n.nx * n.impulse, 0);
    const jy = active.reduce((y, n) => y + n.ny * n.impulse, 0);
    if (active.some(n => n.impulse > 1e-8)) {
      p.vx += jx; p.vy += jy; cap(p); events.push('hit');
    }
    const [a, b] = active;
    let x = a.nx * a.depth, y = a.ny * a.depth;
    if (b) {
      const dot = a.nx * b.nx + a.ny * b.ny;
      if (dot > -.96) {
        const denom = 1 - dot * dot;
        const onlyA = a.depth * dot >= b.depth, onlyB = b.depth * dot >= a.depth;
        if (onlyA && onlyB) { x = (a.nx*a.depth + b.nx*b.depth)/2; y = (a.ny*a.depth + b.ny*b.depth)/2; }
        else if (onlyA) { x = a.nx * a.depth; y = a.ny * a.depth; }
        else if (onlyB) { x = b.nx * b.depth; y = b.ny * b.depth; }
        else if (denom > 1e-8) {
          const da = (a.depth - dot * b.depth) / denom, db = (b.depth - dot * a.depth) / denom;
          x = a.nx * da + b.nx * db; y = a.ny * da + b.ny * db;
        } else {
          const d = Math.max(a.depth, b.depth) / Math.max(1, 1 + dot);
          x = (a.nx + b.nx) * d; y = (a.ny + b.ny) * d;
        }
      } else {
        // Opposed normals can trap the center. Exit perpendicular to the mallet axis;
        // use the existing side/velocity, never a side chosen by paddle array order.
        const [u,v] = bodies, dx = v.x - u.x, dy = v.y - u.y, len = Math.hypot(dx, dy);
        if (len > 1e-8) {
          const nx = -dy / len, ny = dx / len;
          const off = (p.x - (u.x + v.x) / 2) * nx + (p.y - (u.y + v.y) / 2) * ny;
          const toward = p.vx * nx + p.vy * ny;
          const side = Math.abs(off) > 1e-8 ? Math.sign(off) : Math.abs(toward) > 1e-8 ? Math.sign(toward) : 0;
          if (side) {
            const along = ((p.x - u.x) * dx + (p.y - u.y) * dy) / len;
            const lim = Math.max(0, r * r - along * along, r * r - (len - along) ** 2);
            const amount = Math.max(0, Math.sqrt(lim) + CONTACT_PAD - Math.abs(off));
            x = nx * side * amount; y = ny * side * amount;
          } else { x = 0; y = 0; } // Perfect symmetry contains no information for picking a side.
        }
      }
    }
    p.x += x; p.y += y;
    if (first < CONTACT_TIE) {
      const nudge = Math.min(remaining, CONTACT_TIE);
      advance(nudge); remaining -= nudge;
    }
  }
  advance(remaining);
}
function resetRally(g, scorer) {
  g.scores[scorer]++; g.lastScorer = scorer;
  if (g.scores[scorer] >= WIN) { g.status = 'over'; g.puck.vx = g.puck.vy = 0; return; }
  g.status = 'serve'; g.countdown = ROUND_COUNTDOWN; g.servePhaseRemaining = 1.4; g.idle = 0; g.railPin = null; g.pinServe = 0;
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
export function step(g, elapsed, roundElapsed = elapsed) {
  const events = [];
  if (!Number.isFinite(elapsed) || elapsed <= 0 || g.status === 'ready' || g.status === 'over') return events;
  const duration = Math.min(elapsed, .05), count = Math.ceil(duration * 240), dt = duration / count;
  const roundDt = Number.isFinite(roundElapsed) ? Math.max(0, roundElapsed) / count : dt;
  for (let i = 0; i < count; i++) {
    const round = isRoundCountdown(g);
    // Maintain the old opening/next-serve phase, so the longer UI countdown
    // does not change the outgoing puck vector or advance the CPU's aim phase.
    if (!round || g.servePhaseRemaining > 0) {
      g.time += dt;
      if (round) g.servePhaseRemaining -= dt;
    }
    if (g.status === 'serve') {
      if (round) move(g.player, g.target.x, g.target.y, 1350, dt);
      g.countdown -= round ? roundDt : dt;
      if (g.countdown <= (round ? 1e-9 : 0)) {
        if (round) {
          while (g.servePhaseRemaining > 0) { g.servePhaseRemaining -= dt; g.time += dt; }
          g.countdown = 0;
        }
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
    advancePuckPastMallets(p, [g.player, g.cpu], dt, events);
    const drag = Math.exp(-.055 * dt); p.vx *= drag; p.vy *= drag;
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
