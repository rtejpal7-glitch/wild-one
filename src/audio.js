// Procedural Web Audio sound effects and a light background loop.
// No audio files are needed; every sound is synthesised so it stays tiny and tweakable.
(function (MB) {
  'use strict';
  let ac = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null;
  let musicTimer = null, musicStep = 0, musicNext = 0, muted = false;
  const lastPlayed = Object.create(null);

  function settings() { return MB.Settings ? MB.Settings.get() : MB.DEFAULT_SETTINGS; }

  function ensure() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return true; }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    try { ac = new Ctx(); } catch (e) { return false; }
    master = ac.createGain(); master.connect(ac.destination);
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    sfxBus = ac.createGain(); sfxBus.connect(comp); comp.connect(master);
    musicBus = ac.createGain(); musicBus.connect(master);
    const len = ac.sampleRate * 1.5;
    noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    applyVolumes();
    return true;
  }
  function applyVolumes() {
    if (!ac) return;
    const s = settings();
    master.gain.value = muted ? 0 : s.master;
    sfxBus.gain.value = s.sfx;
    musicBus.gain.value = s.music * 0.5;
  }
  function now() { return ac.currentTime; }

  function env(g, t, a, peak, d, end = 0.0001) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
    g.gain.exponentialRampToValueAtTime(end, t + a + d);
  }
  function tone(freq, dur, opts = {}) {
    const t = now() + (opts.delay || 0);
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = opts.type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
    env(g, t, opts.attack || 0.005, opts.vol || 0.3, dur);
    o.connect(g); g.connect(opts.bus || sfxBus);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, opts = {}) {
    const t = now() + (opts.delay || 0);
    const src = ac.createBufferSource(); src.buffer = noiseBuf;
    const f = ac.createBiquadFilter(); f.type = opts.filter || 'lowpass';
    f.frequency.setValueAtTime(opts.freq || 1200, t);
    if (opts.to) f.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
    f.Q.value = opts.q || 0.8;
    const g = ac.createGain(); env(g, t, opts.attack || 0.004, opts.vol || 0.4, dur);
    src.connect(f); f.connect(g); g.connect(opts.bus || sfxBus);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
  }

  // Throttle identical sounds so bursts and multi-hits do not clip.
  function gate(name, ms) {
    const t = performance.now();
    if (lastPlayed[name] && t - lastPlayed[name] < ms) return false;
    lastPlayed[name] = t; return true;
  }

  const SFX = {
    rocket() { noise(0.45, { freq: 2600, to: 300, vol: 0.32, filter: 'bandpass', q: 0.6 }); tone(140, 0.25, { type: 'triangle', to: 60, vol: 0.4 }); },
    grenadeThrow() { noise(0.22, { freq: 900, to: 2600, vol: 0.18, filter: 'bandpass', q: 1.2 }); tone(300, 0.12, { type: 'triangle', to: 520, vol: 0.12 }); },
    bounce(strength = 1) { if (!gate('bounce', 60)) return; tone(880 + Math.random() * 120, 0.08, { type: 'triangle', vol: 0.12 * strength }); tone(1320, 0.05, { type: 'sine', vol: 0.06 * strength }); },
    minigun() { if (!gate('mg', 40)) return; noise(0.07, { freq: 3800, to: 900, vol: 0.28, filter: 'bandpass', q: 0.9 }); tone(220, 0.05, { type: 'square', to: 110, vol: 0.08 }); },
    spinUp() { tone(160, 0.25, { type: 'sawtooth', to: 520, vol: 0.06 }); },
    explosion(size = 1) {
      noise(0.55 + size * 0.35, { freq: 1800, to: 90, vol: 0.55 * Math.min(1.2, size), q: 0.5 });
      tone(90, 0.45 + size * 0.2, { type: 'sine', to: 32, vol: 0.55 * Math.min(1.2, size) });
      noise(0.12, { freq: 5000, to: 1200, vol: 0.18 * size, filter: 'highpass' });
    },
    smallPop() { if (!gate('pop', 35)) return; noise(0.12, { freq: 1600, to: 300, vol: 0.18 }); tone(180, 0.08, { to: 90, vol: 0.12 }); },
    hit() { if (!gate('hit', 50)) return; tone(260, 0.12, { type: 'square', to: 120, vol: 0.14 }); noise(0.08, { freq: 2200, vol: 0.18 }); },
    shield() { tone(1200, 0.18, { type: 'triangle', to: 700, vol: 0.14 }); tone(1800, 0.12, { type: 'sine', vol: 0.08, delay: 0.03 }); },
    jump() { tone(330, 0.14, { type: 'square', to: 660, vol: 0.07 }); },
    land() { if (!gate('land', 90)) return; noise(0.1, { freq: 500, to: 120, vol: 0.2 }); },
    step() { if (!gate('step', 120)) return; noise(0.04, { freq: 900, to: 300, vol: 0.05 }); },
    empty() { tone(180, 0.06, { type: 'square', vol: 0.12 }); tone(140, 0.06, { type: 'square', vol: 0.1, delay: 0.08 }); },
    pickup() { [660, 880, 1320].forEach((f, i) => tone(f, 0.12, { type: 'triangle', vol: 0.14, delay: i * 0.06 })); },
    uiMove() { if (!gate('uimove', 40)) return; tone(720, 0.05, { type: 'triangle', vol: 0.08 }); },
    uiSelect() { tone(520, 0.08, { type: 'triangle', vol: 0.12 }); tone(780, 0.1, { type: 'triangle', vol: 0.12, delay: 0.06 }); },
    uiBack() { tone(520, 0.08, { type: 'triangle', vol: 0.1 }); tone(380, 0.1, { type: 'triangle', vol: 0.1, delay: 0.06 }); },
    weaponSwitch() { tone(900, 0.04, { type: 'square', vol: 0.06 }); noise(0.05, { freq: 3000, vol: 0.08, filter: 'highpass', delay: 0.03 }); },
    turn() { tone(660, 0.1, { type: 'triangle', vol: 0.12 }); tone(990, 0.16, { type: 'triangle', vol: 0.12, delay: 0.09 }); },
    tick() { tone(1400, 0.04, { type: 'square', vol: 0.06 }); },
    roundStart() { [523, 659, 784].forEach((f, i) => tone(f, 0.18, { type: 'triangle', vol: 0.16, delay: i * 0.12 })); tone(1046, 0.4, { type: 'triangle', vol: 0.18, delay: 0.38 }); },
    fight() { noise(0.3, { freq: 2400, to: 400, vol: 0.2, filter: 'bandpass' }); tone(196, 0.35, { type: 'sawtooth', vol: 0.1 }); tone(392, 0.35, { type: 'square', vol: 0.06 }); },
    roundEnd() { [784, 659, 523].forEach((f, i) => tone(f, 0.16, { type: 'triangle', vol: 0.14, delay: i * 0.1 })); },
    victory() { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(f, i === 5 ? 0.6 : 0.16, { type: 'triangle', vol: 0.16, delay: i * 0.11 })); },
    defeat() { [392, 349, 311, 262].forEach((f, i) => tone(f, i === 3 ? 0.7 : 0.22, { type: 'triangle', vol: 0.15, delay: i * 0.2 })); },
    draw() { [523, 494, 523].forEach((f, i) => tone(f, 0.2, { type: 'triangle', vol: 0.13, delay: i * 0.16 })); },
    splash() { noise(0.6, { freq: 2600, to: 400, vol: 0.3, filter: 'bandpass', q: 0.5 }); tone(200, 0.2, { to: 80, vol: 0.12 }); },
    hurt() { if (!gate('hurt', 120)) return; tone(520, 0.14, { type: 'triangle', to: 300, vol: 0.12 }); },
    ignite() { if (!gate('ignite', 120)) return; noise(0.6, { freq: 600, to: 2400, vol: 0.28, filter: 'bandpass', q: 0.7 }); noise(0.4, { freq: 300, vol: 0.18, delay: 0.1 }); },
    hive() { tone(240, 0.12, { type: 'triangle', to: 120, vol: 0.14 }); noise(0.15, { freq: 1400, vol: 0.12 }); },
    buzz() { if (!gate('buzz', 280)) return; tone(190 + Math.random() * 40, 0.3, { type: 'sawtooth', vol: 0.035 }); tone(260 + Math.random() * 30, 0.3, { type: 'sawtooth', vol: 0.025 }); },
    sting() { if (!gate('sting', 90)) return; tone(1200, 0.06, { type: 'square', to: 600, vol: 0.08 }); },
    boing(strength = 1) { if (!gate('boing', 60)) return; tone(220 + Math.random() * 120, 0.22, { type: 'sine', to: 720 + Math.random() * 300, vol: 0.18 * Math.max(0.5, strength) }); },
    frost() { [1568, 2093, 2637].forEach((f, i) => tone(f, 0.25, { type: 'triangle', vol: 0.08, delay: i * 0.04 })); noise(0.5, { freq: 6000, to: 2500, vol: 0.2, filter: 'highpass' }); },
    portal() { tone(300, 0.35, { type: 'sine', to: 1200, vol: 0.14 }); tone(450, 0.3, { type: 'triangle', to: 1600, vol: 0.08, delay: 0.05 }); },
    specialReady() { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.14, { type: 'triangle', vol: 0.13, delay: i * 0.07 })); },
    specialArm() { tone(220, 0.35, { type: 'sawtooth', to: 880, vol: 0.09 }); tone(440, 0.3, { type: 'triangle', to: 1320, vol: 0.1, delay: 0.05 }); },
    specialFire() { noise(0.5, { freq: 500, to: 3000, vol: 0.25, filter: 'bandpass', q: 0.6 }); tone(110, 0.5, { type: 'sawtooth', to: 55, vol: 0.18 }); tone(880, 0.3, { type: 'triangle', to: 1760, vol: 0.1 }); },
    whoosh() { if (!gate('whoosh', 40)) return; noise(0.12, { freq: 1800, to: 4200, vol: 0.12, filter: 'bandpass', q: 1.4 }); },
    ko() { tone(440, 0.6, { type: 'triangle', to: 110, vol: 0.18 }); }
  };

  function play(name, arg) {
    if (!ac || muted) return;
    const fn = SFX[name];
    if (!fn) return;
    try { fn(arg); } catch (e) { /* audio must never break gameplay */ }
  }

  // Gentle procedural music: bass + plucked arpeggio, scheduled ahead of time.
  const PROG = [[0, 4, 7], [5, 9, 12], [7, 11, 14], [0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14], [7, 11, 14]];
  const ROOT = 220 * Math.pow(2, 3 / 12); // C4-ish
  function scheduleMusic() {
    if (!ac) return;
    const beat = 0.24;
    while (musicNext < ac.currentTime + 0.4) {
      const chord = PROG[Math.floor(musicStep / 8) % PROG.length];
      const i = musicStep % 8;
      const t = musicNext - ac.currentTime;
      if (i % 4 === 0) tone(ROOT / 2 * Math.pow(2, chord[0] / 12), beat * 3.6, { type: 'triangle', vol: 0.22, bus: musicBus, delay: Math.max(0, t) });
      const note = chord[[0, 1, 2, 1, 2, 1, 0, 2][i]] + (i === 4 ? 12 : 0);
      tone(ROOT * Math.pow(2, note / 12), beat * 0.9, { type: 'sine', vol: 0.11, bus: musicBus, delay: Math.max(0, t) });
      musicStep++; musicNext += beat;
    }
  }
  function startMusic() {
    if (!ac || musicTimer) return;
    musicNext = ac.currentTime + 0.1;
    musicTimer = setInterval(scheduleMusic, 120);
  }
  function stopMusic() { clearInterval(musicTimer); musicTimer = null; }

  function unlock() { if (ensure()) startMusic(); }
  ['pointerdown', 'keydown', 'touchstart'].forEach(ev => window.addEventListener(ev, unlock, { passive: true }));

  MB.Audio = {
    play, applyVolumes,
    toggleMute() { muted = !muted; applyVolumes(); return muted; },
    isMuted() { return muted; },
    stopMusic, startMusic
  };
})(window.MB);
