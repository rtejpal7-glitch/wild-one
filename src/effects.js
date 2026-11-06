// Lightweight combat effects: particles, muzzle flashes, shockwaves, debris,
// floating damage numbers, screen shake and hit-stop. All pooled in plain arrays.
(function (MB) {
  'use strict';
  let parts = [];
  let texts = [];
  let trauma = 0, hitstop = 0;
  const MAX = 700;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = arr => arr[(Math.random() * arr.length) | 0];
  function fxScale() { return MB.Settings.get().reducedFx ? 0.45 : 1; }

  function add(p) {
    if (parts.length >= MAX) parts.splice(0, parts.length - MAX + 1);
    p.age = 0; p.maxLife = p.life;
    parts.push(p);
    return p;
  }

  function burst(x, y, o) {
    const n = Math.round((o.count || 12) * fxScale());
    for (let i = 0; i < n; i++) {
      const a = o.angle !== undefined ? o.angle + rnd(-(o.spread || Math.PI), o.spread || Math.PI) : rnd(0, Math.PI * 2);
      const s = rnd(o.speedMin || 0.6, o.speed || 4);
      add({
        kind: o.kind || 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - (o.lift || 0),
        life: rnd(o.lifeMin || 14, o.life || 32), size: rnd(o.sizeMin || 1.5, o.size || 4),
        color: pick(o.colors || ['#ffd166']), g: o.gravity !== undefined ? o.gravity : 0.12,
        drag: o.drag || 0.96, grow: o.grow || 0, rot: rnd(0, 6.28), vr: rnd(-0.3, 0.3)
      });
    }
  }

  function explosion(x, y, radius, weapon, opts = {}) {
    const big = radius > 40;
    add({ kind: 'flash', x, y, life: big ? 9 : 6, size: radius * 1.05, color: '#fff7d6' });
    add({ kind: 'fireball', x, y, life: big ? 26 : 14, size: radius * 0.62, color: weapon.color });
    add({ kind: 'ring', x, y, life: big ? 20 : 12, size: radius, color: '#fff2b0' });
    burst(x, y, { count: big ? 26 : 8, colors: ['#ffe36e', '#ffb020', '#ff7a1a', '#fff4c2'], speed: big ? 7.5 : 4, speedMin: 2, life: big ? 30 : 18, size: 3.2, gravity: 0.1, drag: 0.93 });
    burst(x, y, { kind: 'fire', count: big ? 14 : 4, colors: ['#ffcf3f', '#ff8a1f', '#ff5a1f'], speed: big ? 3.2 : 1.6, life: big ? 30 : 16, size: big ? 11 : 6, sizeMin: 5, gravity: -0.04, drag: 0.92 });
    burst(x, y, { kind: 'smoke', count: big ? 16 : 5, colors: ['#8d8f92', '#a4a39d', '#6f7477', '#bdb8ad'], speed: big ? 2.4 : 1.2, life: big ? 85 : 45, lifeMin: 40, size: big ? 13 : 7, sizeMin: 6, gravity: -0.035, drag: 0.95, grow: 0.22 });
    if (opts.debris) debris(x, y, opts.debris, big ? 16 : 5);
    shake(weapon.shake * (opts.hitPlayer ? 1.25 : 1));
  }

  function frostBlast(x, y, radius) {
    add({ kind: 'flash', x, y, life: 8, size: radius, color: '#e8fbff' });
    add({ kind: 'ring', x, y, life: 18, size: radius, color: '#bff1ff' });
    burst(x, y, { count: 26, colors: ['#ffffff', '#bff1ff', '#7fd6ff'], speed: 6, speedMin: 2, life: 30, size: 3, gravity: 0.06, drag: 0.92 });
    burst(x, y, { kind: 'debris', count: 12, colors: ['#e8fbff', '#bfe9ff', '#9fd8f5'], speed: 5, life: 60, size: 4, gravity: 0.25 });
    burst(x, y, { kind: 'smoke', count: 10, colors: ['#e8f6ff', '#cfe9ff'], speed: 1.5, life: 60, size: 9, sizeMin: 5, gravity: -0.02, grow: 0.2 });
    shake(0.3);
  }

  function debris(x, y, palette, count) {
    const n = Math.round(count * fxScale());
    for (let i = 0; i < n; i++) {
      const a = rnd(-Math.PI * 0.95, -Math.PI * 0.05);
      const s = rnd(2.5, 7);
      add({ kind: 'debris', x: x + rnd(-6, 6), y: y + rnd(-4, 4), vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rnd(50, 90), size: rnd(2, 5.5), color: pick(palette), g: 0.32, drag: 0.99, rot: rnd(0, 6.28), vr: rnd(-0.35, 0.35), bounces: 0 });
    }
  }

  function muzzle(x, y, angle, weapon) {
    if (weapon.type === 'burst') {
      add({ kind: 'muzzle', x, y, angle, life: 4, size: 11, color: '#fff3a0' });
      burst(x, y, { count: 3, angle, spread: 0.35, colors: ['#fff3a0', '#ffd34d'], speed: 5, life: 8, size: 2, gravity: 0 });
    } else if (weapon.type === 'rocket') {
      add({ kind: 'muzzle', x, y, angle, life: 7, size: 20, color: '#ffe48a' });
      burst(x, y, { kind: 'smoke', count: 8, angle, spread: 0.6, colors: ['#c9c6bd', '#a8a59c'], speed: 2.2, life: 40, size: 7, sizeMin: 4, gravity: -0.02, drag: 0.92, grow: 0.15 });
    }
  }
  function backblast(x, y, angle) {
    burst(x, y, { kind: 'smoke', count: 10, angle, spread: 0.5, colors: ['#d8d4ca', '#b4b0a6', '#8f8c86'], speed: 3, life: 45, size: 8, sizeMin: 4, gravity: -0.02, drag: 0.9, grow: 0.2 });
    burst(x, y, { kind: 'fire', count: 5, angle, spread: 0.3, colors: ['#ffcf3f', '#ff8a1f'], speed: 3, life: 12, size: 6, gravity: 0, drag: 0.85 });
  }
  function rocketTrail(x, y, vx, vy) {
    const a = Math.atan2(-vy, -vx);
    add({ kind: 'fire', x, y, vx: Math.cos(a) * 1.2, vy: Math.sin(a) * 1.2, life: 9, size: 4.5, color: pick(['#ffd34d', '#ff9a2a']), g: 0, drag: 0.85, grow: -0.2 });
    if (Math.random() < 0.8 * fxScale()) add({ kind: 'smoke', x: x + rnd(-2, 2), y: y + rnd(-2, 2), vx: rnd(-0.3, 0.3), vy: rnd(-0.4, 0), life: rnd(35, 55), size: rnd(3, 5), color: pick(['#d9d6cf', '#bfbcb4', '#a9a69e']), g: -0.012, drag: 0.97, grow: 0.16 });
  }
  function grenadeTrail(x, y) {
    if (Math.random() < 0.35 * fxScale()) add({ kind: 'smoke', x, y, vx: 0, vy: 0, life: 22, size: 2.4, color: '#e9f6c9', g: -0.01, drag: 0.95, grow: 0.08 });
  }
  function casing(x, y, facing) {
    add({ kind: 'casing', x, y, vx: -facing * rnd(1, 2.4), vy: rnd(-3.6, -2.2), life: 45, size: 2.4, color: '#ffcf4d', g: 0.3, drag: 0.99, rot: rnd(0, 6), vr: rnd(-0.5, 0.5), bounces: 0 });
  }
  function impactPuff(x, y) {
    burst(x, y, { kind: 'smoke', count: 6, colors: ['#9a9c9d', '#bcbab2'], speed: 1.4, life: 30, size: 5, gravity: -0.02, grow: 0.12 });
    burst(x, y, { count: 5, colors: ['#ffe68a', '#fff'], speed: 3, life: 10, size: 2, gravity: 0 });
  }
  function dust(x, y, amount = 1) {
    burst(x, y, { kind: 'smoke', count: Math.round(5 * amount), angle: -Math.PI / 2, spread: 1.4, colors: ['#e7dcc4', '#d8c9a8', '#f1ead9'], speed: 1.6 * amount, speedMin: 0.4, life: 26, size: 4, sizeMin: 2, gravity: -0.015, drag: 0.9, grow: 0.12 });
  }
  function splash(x, y) {
    burst(x, y, { count: 26, angle: -Math.PI / 2, spread: 0.8, colors: ['#e9fbff', '#9fe3ff', '#5cc4f0'], speed: 7, speedMin: 2.5, life: 40, size: 4, gravity: 0.3, drag: 0.99, kind: 'drop' });
  }
  function pickupBurst(x, y, color) {
    burst(x, y, { count: 16, colors: [color, '#ffffff'], speed: 3.5, life: 26, size: 3, gravity: 0.03 });
    add({ kind: 'ring', x, y, life: 14, size: 26, color });
  }
  function confetti(xmin, xmax, y, n = 90) {
    for (let i = 0; i < n * fxScale(); i++) add({ kind: 'confetti', x: rnd(xmin, xmax), y: y + rnd(-60, 0), vx: rnd(-1.2, 1.2), vy: rnd(0.5, 2.2), life: rnd(140, 240), size: rnd(3, 6), color: pick(['#ff5a6e', '#ffd34d', '#3ddc97', '#39d5ff', '#b07bff', '#ff9ad5']), g: 0.03, drag: 0.995, rot: rnd(0, 6), vr: rnd(-0.2, 0.2) });
  }
  function stars(x, y) { burst(x, y, { kind: 'star', count: 6, colors: ['#ffe36e', '#fff'], speed: 2.4, life: 30, size: 4, gravity: 0.05 }); }

  function damageNumber(x, y, amount, opts = {}) {
    texts.push({ x: x + rnd(-6, 6), y, vy: -1.6, age: 0, life: 62, text: (opts.prefix || '-') + amount, color: opts.color || (amount >= 30 ? '#ff4d5e' : '#ffd34d'), size: opts.size || (amount >= 30 ? 26 : amount >= 15 ? 21 : 16) });
  }
  function floatText(x, y, text, color, size = 15) { texts.push({ x, y, vy: -1.1, age: 0, life: 70, text, color, size }); }

  function shake(amount) { if (MB.Settings.get().screenShake) trauma = Math.min(1, trauma + amount); }
  function addHitstop(steps) { hitstop = Math.max(hitstop, steps); }

  function update(solids) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.age++;
      if (p.age >= p.life) { parts.splice(i, 1); continue; }
      if (p.vx === undefined) continue;
      p.vx *= p.drag; p.vy = p.vy * p.drag + p.g;
      p.x += p.vx; p.y += p.vy;
      if (p.vr) p.rot += p.vr;
      if (p.grow) p.size = Math.max(0.3, p.size + p.grow);
      if ((p.kind === 'debris' || p.kind === 'casing') && p.vy > 0) {
        const top = MB.Physics.surfaceBelow(p.x, p.y - p.vy - 1, solids);
        if (top !== null && p.y >= top - p.size * 0.5) {
          p.y = top - p.size * 0.5;
          if (p.bounces < 2) { p.vy *= -0.35; p.vx *= 0.6; p.bounces++; } else { p.vy = 0; p.vx *= 0.7; p.vr *= 0.5; }
        }
      }
    }
    for (let i = texts.length - 1; i >= 0; i--) {
      const t = texts[i]; t.age++; t.y += t.vy; t.vy *= 0.95;
      if (t.age >= t.life) texts.splice(i, 1);
    }
    trauma = Math.max(0, trauma - 0.022);
  }

  function draw(ctx) {
    for (const p of parts) {
      const k = p.age / p.life, inv = 1 - k;
      switch (p.kind) {
        case 'spark':
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = p.color; ctx.globalAlpha = inv; ctx.lineWidth = p.size * 0.7; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 2.2, p.y - p.vy * 2.2); ctx.stroke();
          ctx.globalCompositeOperation = 'source-over'; break;
        case 'fire':
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = p.color; ctx.globalAlpha = inv * 0.85;
          ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.5, p.size * (0.5 + inv * 0.5)), 0, Math.PI * 2); ctx.fill();
          ctx.globalCompositeOperation = 'source-over'; break;
        case 'smoke':
          ctx.fillStyle = p.color; ctx.globalAlpha = Math.min(1, inv * 1.4) * 0.55;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha *= 0.6; ctx.beginPath(); ctx.arc(p.x - p.size * 0.4, p.y + p.size * 0.15, p.size * 0.7, 0, Math.PI * 2); ctx.fill();
          break;
        case 'debris':
          ctx.globalAlpha = Math.min(1, inv * 3);
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.color;
          ctx.beginPath(); ctx.moveTo(-p.size, -p.size * 0.6); ctx.lineTo(p.size * 0.8, -p.size * 0.8); ctx.lineTo(p.size, p.size * 0.5); ctx.lineTo(-p.size * 0.5, p.size * 0.8); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = 'rgba(40,25,15,.45)'; ctx.lineWidth = 0.8; ctx.stroke(); ctx.restore(); break;
        case 'casing':
          ctx.globalAlpha = Math.min(1, inv * 3);
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.color; ctx.fillRect(-p.size, -p.size * 0.45, p.size * 2, p.size * 0.9); ctx.restore(); break;
        case 'drop':
          ctx.globalAlpha = inv; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.4 + inv * 0.6), 0, Math.PI * 2); ctx.fill(); break;
        case 'flash': {
          ctx.globalCompositeOperation = 'lighter';
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
          g.addColorStop(0, 'rgba(255,255,240,' + (0.95 * inv) + ')'); g.addColorStop(0.4, 'rgba(255,220,120,' + (0.6 * inv) + ')'); g.addColorStop(1, 'rgba(255,160,40,0)');
          ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
          ctx.globalCompositeOperation = 'source-over'; break;
        }
        case 'fireball': {
          const r = p.size * (0.55 + Math.sqrt(k) * 0.65);
          ctx.globalAlpha = inv;
          const g = ctx.createRadialGradient(p.x, p.y - r * 0.15, r * 0.1, p.x, p.y, r);
          g.addColorStop(0, '#fffbe0'); g.addColorStop(0.35, '#ffd34d'); g.addColorStop(0.7, '#ff7a1a'); g.addColorStop(1, 'rgba(200,50,20,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill(); break;
        }
        case 'ring':
          ctx.globalAlpha = inv * 0.9; ctx.strokeStyle = p.color; ctx.lineWidth = 1 + 6 * inv;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.3 + 0.9 * Math.sqrt(k)), 0, Math.PI * 2); ctx.stroke(); break;
        case 'muzzle': {
          ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = inv;
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.angle);
          const s = p.size * (0.7 + inv * 0.5);
          ctx.fillStyle = '#ffb02e';
          ctx.beginPath(); ctx.moveTo(0, -s * 0.38); ctx.lineTo(s * 1.2, 0); ctx.lineTo(0, s * 0.38); ctx.lineTo(s * 0.25, 0); ctx.closePath(); ctx.fill();
          ctx.fillStyle = p.color;
          ctx.beginPath(); ctx.moveTo(0, -s * 0.22); ctx.lineTo(s * 0.8, 0); ctx.lineTo(0, s * 0.22); ctx.closePath(); ctx.fill();
          ctx.beginPath(); ctx.moveTo(s * 0.2, 0); ctx.lineTo(s * 0.5, -s * 0.6); ctx.lineTo(s * 0.45, 0); ctx.lineTo(s * 0.5, s * 0.6); ctx.closePath(); ctx.fill();
          ctx.restore(); ctx.globalCompositeOperation = 'source-over'; break;
        }
        case 'confetti':
          ctx.globalAlpha = Math.min(1, inv * 3);
          ctx.save(); ctx.translate(p.x + Math.sin(p.age * 0.1 + p.rot) * 3, p.y); ctx.rotate(p.rot); ctx.scale(1, Math.cos(p.age * 0.2 + p.rot));
          ctx.fillStyle = p.color; ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66); ctx.restore(); break;
        case 'star':
          ctx.globalAlpha = inv; drawStar(ctx, p.x, p.y, p.size, p.color, p.rot); break;
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawStar(ctx, x, y, r, color, rot = 0) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill(); ctx.restore();
  }

  function drawTexts(ctx) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const t of texts) {
      const k = t.age / t.life;
      const pop = t.age < 6 ? 0.6 + t.age / 6 * 0.7 : (t.age < 10 ? 1.3 - (t.age - 6) / 4 * 0.3 : 1);
      ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      ctx.font = '900 ' + Math.round(t.size * pop) + 'px "Lilita One", "Arial Black", Impact, sans-serif';
      ctx.lineJoin = 'round'; ctx.lineWidth = 4.5; ctx.strokeStyle = '#13213a';
      ctx.strokeText(t.text, t.x, t.y); ctx.fillStyle = t.color; ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  function shakeOffset(t) {
    const s = trauma * trauma;
    if (s <= 0.0005) return { x: 0, y: 0, r: 0 };
    return { x: (Math.sin(t * 0.091) + Math.sin(t * 0.053) * 0.6) * 9 * s, y: (Math.cos(t * 0.083) + Math.sin(t * 0.067) * 0.6) * 7 * s, r: Math.sin(t * 0.041) * 0.012 * s };
  }

  MB.FX = {
    burst, explosion, frostBlast, debris, muzzle, backblast, rocketTrail, grenadeTrail, casing, impactPuff, dust, splash, pickupBurst, confetti, stars,
    damageNumber, floatText, shake, addHitstop, update, draw, drawTexts, shakeOffset, drawStar,
    consumeHitstop() { if (hitstop > 0) { hitstop--; return true; } return false; },
    clear() { parts = []; texts = []; trauma = 0; hitstop = 0; },
    count() { return parts.length; }
  };
})(window.MB);
