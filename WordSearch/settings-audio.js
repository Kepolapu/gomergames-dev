(() => {
  'use strict';
  const key = 'wordSearch.audio.v1';
  const prefs = { sound: true, music: false };
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    for (const name of Object.keys(prefs)) if (typeof saved?.[name] === 'boolean') prefs[name] = saved[name];
  } catch {}
  let ctx, musicTimer = 0, beat = 0;
  let ready = false;
  const musicNotes = [196, 246.94, 293.66, 246.94, 220, 261.63, 329.63, 261.63];
  const fields = Object.fromEntries(Object.keys(prefs).map(name => [name, document.getElementById('settings-' + name)]));
  function paint() {
    for (const [name, button] of Object.entries(fields)) {
      button.setAttribute('aria-checked', String(prefs[name]));
      button.firstElementChild.textContent = prefs[name] ? 'On' : 'Off';
    }
  }
  function tone(hz, delay, length, volume) {
    if (!ctx || ctx.state !== 'running' || document.hidden) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = hz;
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(volume, t + .02);
    g.gain.exponentialRampToValueAtTime(.0001, t + length);
    o.connect(g); g.connect(ctx.destination);
    o.onended = () => { o.disconnect(); g.disconnect(); };
    o.start(t); o.stop(t + length + .015);
  }
  function syncMusic() {
    if (!prefs.music || document.hidden || ctx?.state !== 'running') {
      if (musicTimer) clearInterval(musicTimer);
      musicTimer = 0;
    } else if (!musicTimer) {
      const play = () => tone(musicNotes[beat++ % musicNotes.length], 0, .64, .022);
      play(); musicTimer = setInterval(play, 780);
    }
  }
  async function unlock() {
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio || document.hidden || (!prefs.sound && !prefs.music)) return;
      ctx ??= new Audio();
      if (ctx.state !== 'running') await ctx.resume();
      ready = ctx.state === 'running';
      syncMusic();
    } catch { /* Audio is optional and must never interrupt play. */ }
  }
  document.addEventListener('pointerdown', () => { if (!ready) void unlock(); }, { passive: true });
  document.addEventListener('keydown', () => { if (!ready) void unlock(); });
  document.addEventListener('visibilitychange', syncMusic);
  for (const [name, button] of Object.entries(fields)) button.addEventListener('click', () => {
    prefs[name] = !prefs[name];
    try { localStorage.setItem(key, JSON.stringify(prefs)); } catch {}
    paint(); syncMusic(); void unlock();
  });
  paint();
  window.WordSearchAudio = Object.freeze({
    found(bonus) {
      if (!prefs.sound) return;
      try { tone(bonus ? 660 : 523.25, 0, .18, .045); tone(bonus ? 880 : 659.25, .085, .22, .035); } catch {}
    }
  });
})();
