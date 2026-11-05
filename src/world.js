// Battlefield: map themes, collision solids, destructible platforms and layered rendering.
// Static layers are pre-rendered into cached canvases; only animated details draw per frame.
(function (MB) {
  'use strict';
  const W = MB.W, H = MB.H;
  const THEMES = {
    meadow: {
      sky: ['#7fd4ff', '#c4efff', '#fff0d9'], far: '#a7d6c2', far2: '#8cc7ad', mid: '#6db18f', midDark: '#5a9c7b',
      soil: ['#9b7549', '#805d3b', '#60452f'], soilBand: 'rgba(239,205,148,.25)', rock: 'rgba(239,213,169,.38)', rockLine: 'rgba(139,103,66,.42)',
      turf: ['#c4db43', '#9fbd2e', '#7c9e25', '#698722'], turfLine: '#d9e96b', blade: ['#4f7920', '#347b20', '#a5d83a'],
      plTop: ['#83a91f', '#6f941b', '#4f7418'], plEarth: ['#765638', '#987347', '#6b4c30'], plSeam: '#725438', plStone: '#c4a16a', plHi: '#a5c936',
      debris: ['#80502f', '#2f6f31', '#9b7549', '#6f941b', '#c4a16a'], cloud: 'rgba(255,255,255,.85)', ambient: 'butterfly', flowers: ['#ffd34d', '#ff8fb1', '#ffffff']
    },
    jungle: {
      sky: ['#78d0c4', '#b8ecd2', '#f1f6c8'], far: '#5fae8c', far2: '#4c9a78', mid: '#2f7d5a', midDark: '#24684a',
      soil: ['#8a5a36', '#6d4428', '#4e301d'], soilBand: 'rgba(222,170,110,.22)', rock: 'rgba(214,170,120,.32)', rockLine: 'rgba(110,70,40,.45)',
      turf: ['#7fd34a', '#4fae2c', '#36861f', '#2b6c1a'], turfLine: '#b6ee6a', blade: ['#1f5c18', '#2e7d22', '#9ee35a'],
      plTop: ['#5dbb33', '#41962a', '#2c6e1d'], plEarth: ['#6e4428', '#8d5a34', '#5a3720'], plSeam: '#5d3a22', plStone: '#b88a58', plHi: '#9be05a',
      debris: ['#6d4428', '#2e7d22', '#8a5a36', '#4fae2c'], cloud: 'rgba(255,255,255,.7)', ambient: 'leaf', flowers: ['#ff5a8a', '#ffb02e', '#ffffff'], vines: true
    },
    islands: {
      sky: ['#5a4aa0', '#e8708a', '#ffc879'], far: '#8a5f9e', far2: '#a46a96', mid: '#6b4a86', midDark: '#5a3d74',
      soil: ['#e9c27c', '#d9a95e', '#b88445'], soilBand: 'rgba(255,240,200,.28)', rock: 'rgba(255,230,190,.35)', rockLine: 'rgba(160,110,60,.4)',
      turf: ['#b9d94a', '#8fbf30', '#6f9d26', '#5c8420'], turfLine: '#e4f38a', blade: ['#4a7a1e', '#3f7020', '#c4e25a'],
      plTop: ['#9cc83a', '#78a62c', '#5a8422'], plEarth: ['#8a6a54', '#a8826a', '#6e5240'], plSeam: '#6e5240', plStone: '#d8b894', plHi: '#c8e86a',
      debris: ['#d9a95e', '#78a62c', '#a8826a', '#e9c27c'], cloud: 'rgba(255,214,200,.75)', ambient: 'bird', flowers: ['#ff8fb1', '#ffd34d'], water: true, sun: true, sand: true
    },
    winter: {
      sky: ['#9fd3f2', '#d9f0ff', '#f7fbff'], far: '#d6e8f5', far2: '#bcd6ea', mid: '#8fb5cf', midDark: '#7aa2bf',
      soil: ['#8fa8be', '#6f8aa3', '#56708a'], soilBand: 'rgba(255,255,255,.25)', rock: 'rgba(230,242,252,.4)', rockLine: 'rgba(90,120,150,.4)',
      turf: ['#ffffff', '#f1f8ff', '#dcebf7', '#c9dced'], turfLine: '#ffffff', blade: ['#a9c7dd', '#c9e0f0', '#ffffff'],
      plTop: ['#ffffff', '#eaf4fc', '#cfe2f1'], plEarth: ['#62809f', '#7f9cb9', '#4f6a87'], plSeam: '#4a6481', plStone: '#cfe6f7', plHi: '#ffffff',
      debris: ['#ffffff', '#cfe6f7', '#98b0c6', '#7c95ad'], cloud: 'rgba(255,255,255,.9)', ambient: 'snow', snow: true, ice: true
    }
  };

  let map = null, theme = null, solids = [], platformDirty = true;
  const caches = {};
  let cacheScale = 0;
  let clouds = [], ambient = [], time = 0;

  // Deterministic hash noise so decoration stays put when platforms are carved.
  function hash(n) { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); }

  function load(def) {
    map = def; theme = THEMES[def.theme];
    solids = [];
    for (const g of def.ground) solids.push({ x: g.x, y: def.groundY, w: g.w, h: H - def.groundY + 400, indestructible: true, ground: true });
    def.platforms.forEach((p, i) => solids.push({ x: p.x, y: p.y, w: p.w, h: 18, ox: p.x, ow: p.w, id: i, cutL: false, cutR: false }));
    platformDirty = true;
    for (const k in caches) delete caches[k];
    clouds = [];
    for (let i = 0; i < 6; i++) clouds.push({ x: hash(i + 3) * (W + 200) - 100, y: 40 + hash(i + 9) * 170, s: 0.55 + hash(i + 13) * 0.6, v: 0.06 + hash(i + 21) * 0.1, layer: i % 2 });
    ambient = [];
    const n = theme.ambient === 'snow' ? 70 : theme.ambient === 'bird' ? 4 : 7;
    for (let i = 0; i < n; i++) ambient.push(newAmbient(true));
  }
  function newAmbient(initial) {
    const a = { x: Math.random() * W, y: initial ? Math.random() * H : -10, t: Math.random() * 100, s: 0.6 + Math.random() * 0.8 };
    if (theme.ambient === 'bird') { a.y = 70 + Math.random() * 150; a.x = initial ? Math.random() * W : -30; a.v = 0.6 + Math.random() * 0.5; }
    if (theme.ambient === 'butterfly') { a.y = 250 + Math.random() * 200; a.c = ['#ffd34d', '#ff8fb1', '#9fd8ff'][(Math.random() * 3) | 0]; }
    if (theme.ambient === 'leaf') { a.c = ['#7fd34a', '#c9e05a', '#e8a83a'][(Math.random() * 3) | 0]; }
    return a;
  }

  // ------------------------------------------------------------ destruction
  // Carve a circular bite out of floating platforms. Pieces keep their original
  // extents (ox/ow) so their silhouettes stay stable instead of re-shaping.
  function carve(x, y, radius) {
    const rc = Math.max(20, radius * 0.62);
    let carved = false;
    for (let i = solids.length - 1; i >= 0; i--) {
      const s = solids[i];
      if (s.indestructible) continue;
      const dy = y < s.y ? s.y - y : (y > s.y + s.h ? y - (s.y + s.h) : 0);
      if (dy >= rc) continue;
      const half = Math.sqrt(rc * rc - dy * dy);
      const cl = Math.max(s.x, x - half), cr = Math.min(s.x + s.w, x + half);
      if (cr - cl < 6) continue;
      solids.splice(i, 1);
      const lw = cl - s.x, rw = s.x + s.w - cr;
      if (lw >= 20) solids.push(Object.assign({}, s, { w: lw, cutR: true }));
      if (rw >= 20) solids.push(Object.assign({}, s, { x: cr, w: rw, cutL: true }));
      carved = true;
    }
    if (carved) platformDirty = true;
    return carved;
  }

  function spawnPoint(slot) {
    const x = map.spawns[slot - 1];
    return { x: x - MB.PLAYER_W / 2, y: map.groundY - MB.PLAYER_H };
  }
  // Safe respawn on the nearest solid ground to where the player fell.
  function respawnPoint(fromX) {
    let best = null, bestD = Infinity;
    for (const s of solids) {
      if (!s.ground) continue;
      const cx = Math.max(s.x + 30, Math.min(fromX, s.x + s.w - 30));
      const d = Math.abs(cx - fromX);
      if (d < bestD) { bestD = d; best = { x: cx - MB.PLAYER_W / 2, y: s.y - MB.PLAYER_H - 24 }; }
    }
    return best || { x: W / 2, y: 100 };
  }

  // ------------------------------------------------------------ caching
  function makeCache(name, w, h, fn) {
    const sc = MB.view.scale;
    const c = document.createElement('canvas');
    c.width = Math.ceil(w * sc); c.height = Math.ceil(h * sc);
    const cx = c.getContext('2d');
    cx.setTransform(sc, 0, 0, sc, 0, 0);
    fn(cx, w, h);
    caches[name] = c;
    return c;
  }
  function ensureCaches() {
    if (cacheScale !== MB.view.scale) { for (const k in caches) delete caches[k]; cacheScale = MB.view.scale; platformDirty = true; }
    if (!caches.sky) makeCache('sky', W + 120, H, drawSky);
    if (!caches.mid) makeCache('mid', W + 120, H, drawMid);
    if (!caches.ground) makeCache('ground', W, H, drawGround);
    if (platformDirty || !caches.platforms) { makeCache('platforms', W, H, (c) => { c.drawImage(caches.ground, 0, 0, W, H); drawPlatformsStatic(c); }); platformDirty = false; }
  }

  // ------------------------------------------------------------ static painters
  function drawSky(c, w, h) {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, theme.sky[0]); g.addColorStop(0.6, theme.sky[1]); g.addColorStop(1, theme.sky[2]);
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    if (theme.sun) {
      const sx = w * 0.66, sy = 300;
      const sg = c.createRadialGradient(sx, sy, 10, sx, sy, 220);
      sg.addColorStop(0, 'rgba(255,240,190,.95)'); sg.addColorStop(0.18, 'rgba(255,214,140,.7)'); sg.addColorStop(1, 'rgba(255,170,120,0)');
      c.fillStyle = sg; c.fillRect(0, 0, w, h);
      c.fillStyle = '#fff1c4'; c.beginPath(); c.arc(sx, sy, 46, 0, Math.PI * 2); c.fill();
    } else {
      const sg = c.createRadialGradient(w * 0.18, 60, 5, w * 0.18, 60, 180);
      sg.addColorStop(0, 'rgba(255,255,240,.75)'); sg.addColorStop(1, 'rgba(255,255,240,0)');
      c.fillStyle = sg; c.fillRect(0, 0, w, h);
    }
    // Distant silhouettes
    const gy = map.groundY;
    c.fillStyle = theme.far2;
    if (theme.snow) {
      for (let i = 0; i < 6; i++) {
        const mx = i * 210 - 40 + hash(i) * 60, mh = 170 + hash(i + 4) * 90;
        c.fillStyle = theme.far2; c.beginPath(); c.moveTo(mx - 160, gy); c.lineTo(mx, gy - mh); c.lineTo(mx + 170, gy); c.fill();
        c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(mx - 52, gy - mh + 58); c.lineTo(mx, gy - mh); c.lineTo(mx + 54, gy - mh + 60); c.lineTo(mx + 26, gy - mh + 48); c.lineTo(mx + 6, gy - mh + 66); c.lineTo(mx - 20, gy - mh + 46); c.closePath(); c.fill();
      }
    } else if (theme.water) {
      for (let i = 0; i < 5; i++) {
        const mx = i * 260 + hash(i) * 80, mh = 60 + hash(i + 2) * 70;
        c.beginPath(); c.ellipse(mx, gy + 10, 140 + hash(i + 5) * 60, mh, 0, Math.PI, 0); c.fill();
      }
    } else {
      c.beginPath(); c.moveTo(0, gy);
      for (let x = 0; x <= w; x += 40) c.lineTo(x, gy - 150 - Math.sin(x * 0.006 + 1) * 50 - Math.sin(x * 0.017) * 18);
      c.lineTo(w, gy); c.closePath(); c.fill();
    }
    c.fillStyle = theme.far;
    c.beginPath(); c.moveTo(0, gy);
    c.quadraticCurveTo(145, gy - 230, 300, gy); c.quadraticCurveTo(455, gy - 210, 610, gy); c.quadraticCurveTo(800, gy - 225, 1000, gy); c.quadraticCurveTo(1070, gy - 120, w, gy);
    c.closePath(); if (!theme.water) c.fill();
  }

  function drawMid(c, w, h) {
    const gy = map.groundY;
    if (theme.water) {
      // Sea fills the lower band; dynamic waves are drawn per frame.
      const sg = c.createLinearGradient(0, gy - 30, 0, h);
      sg.addColorStop(0, '#f6a77d'); sg.addColorStop(0.08, '#4ea7c9'); sg.addColorStop(1, '#1d5f8e');
      c.fillStyle = sg; c.fillRect(0, gy - 26, w, h - gy + 26);
      c.fillStyle = 'rgba(255,220,170,.45)';
      for (let i = 0; i < 26; i++) { const x = w * 0.66 + (hash(i) - 0.5) * 160 * (1 + i / 14), y = gy - 20 + i * 3; c.fillRect(x - 18 + hash(i + 7) * 10, y, 30 - i * 0.6, 1.6); }
      return;
    }
    c.fillStyle = theme.mid;
    c.beginPath(); c.moveTo(0, gy - 127);
    c.quadraticCurveTo(130, gy - 182, 265, gy - 126); c.quadraticCurveTo(410, gy - 82, 560, gy - 132); c.quadraticCurveTo(760, gy - 192, 1000, gy - 127); c.quadraticCurveTo(1060, gy - 110, w, gy - 120);
    c.lineTo(w, gy + 4); c.lineTo(0, gy + 4); c.closePath(); c.fill();
    // Theme silhouettes on the mid layer
    if (theme.snow) {
      for (let i = 0; i < 16; i++) pine(c, 20 + i * 70 + hash(i) * 30, gy - 96 + hash(i + 3) * 40, 26 + hash(i + 1) * 18, theme.midDark);
    } else if (theme.vines) {
      for (let i = 0; i < 9; i++) palm(c, 40 + i * 125 + hash(i) * 40, gy - 100 + hash(i + 2) * 30, 60 + hash(i + 5) * 40, theme.midDark);
      for (let i = 0; i < 26; i++) { c.fillStyle = theme.midDark; c.beginPath(); c.arc(hash(i + 40) * w, gy - 110 + hash(i + 50) * 40, 24 + hash(i + 60) * 24, 0, Math.PI * 2); c.fill(); }
    } else {
      for (let i = 0; i < 7; i++) tree(c, 60 + i * 160 + hash(i) * 70, gy - 118 + hash(i + 3) * 30, 20 + hash(i + 9) * 10, theme.midDark);
    }
  }
  function pine(c, x, y, s, col) {
    c.fillStyle = col;
    for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(x - s * (0.9 - k * 0.2), y + s * (1.2 - k * 0.55)); c.lineTo(x, y - s * (0.2 + k * 0.5)); c.lineTo(x + s * (0.9 - k * 0.2), y + s * (1.2 - k * 0.55)); c.fill(); }
    c.fillStyle = 'rgba(255,255,255,.75)';
    c.beginPath(); c.moveTo(x - s * 0.3, y - s * 0.55); c.lineTo(x, y - s * 1.2); c.lineTo(x + s * 0.3, y - s * 0.55); c.fill();
  }
  function tree(c, x, y, r, col) {
    c.fillStyle = col; c.fillRect(x - 3, y, 6, 30);
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.arc(x - r * 0.7, y + 6, r * 0.7, 0, Math.PI * 2); c.arc(x + r * 0.7, y + 6, r * 0.7, 0, Math.PI * 2); c.fill();
  }
  function palm(c, x, y, h, col) {
    c.strokeStyle = col; c.lineWidth = 6; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x, y + h * 0.8); c.quadraticCurveTo(x + 10, y + h * 0.3, x + 4, y); c.stroke();
    c.fillStyle = col;
    for (let k = 0; k < 6; k++) {
      const a = -Math.PI / 2 + (k - 2.5) * 0.55;
      c.beginPath(); c.moveTo(x + 4, y);
      c.quadraticCurveTo(x + 4 + Math.cos(a) * h * 0.4, y + Math.sin(a) * h * 0.4 - 10, x + 4 + Math.cos(a) * h * 0.55, y + Math.sin(a) * h * 0.55 + 14);
      c.quadraticCurveTo(x + 4 + Math.cos(a) * h * 0.3, y + Math.sin(a) * h * 0.3, x + 4, y); c.fill();
    }
  }

  function drawGround(c) {
    const gy = map.groundY;
    for (const s of solids) {
      if (!s.ground) continue;
      const x0 = s.x, x1 = s.x + s.w;
      c.save();
      // Silhouette: rounded beach ends on island maps, full slab otherwise.
      c.beginPath();
      if (theme.water) {
        c.moveTo(x0 - (x0 > 0 ? 6 : 0), H); c.lineTo(x0 - (x0 > 0 ? 6 : 0), gy + 20);
        c.quadraticCurveTo(x0, gy - 2, x0 + 14, gy); c.lineTo(x1 - 14, gy); c.quadraticCurveTo(x1, gy - 2, x1 + (x1 < W ? 6 : 0), gy + 20); c.lineTo(x1 + (x1 < W ? 6 : 0), H);
      } else c.rect(x0, gy, s.w, H - gy);
      c.closePath(); c.clip();
      const soil = c.createLinearGradient(0, gy, 0, H);
      soil.addColorStop(0, theme.soil[0]); soil.addColorStop(0.38, theme.soil[1]); soil.addColorStop(1, theme.soil[2]);
      c.fillStyle = soil; c.fillRect(x0 - 10, gy - 4, s.w + 20, H - gy + 10);
      for (let band = 0; band < 3; band++) {
        const base = gy + 27 + band * 32;
        c.beginPath(); c.moveTo(x0 - 10, base);
        for (let x = x0 - 10; x <= x1 + 10; x += 34) {
          const yy = base + Math.sin(x * 0.021 + band * 1.7) * 5 + Math.sin(x * 0.047 + band) * 2;
          c.quadraticCurveTo(x + 10, yy - 3, x + 17, yy); c.quadraticCurveTo(x + 25, yy + 3, x + 34, base + Math.sin((x + 34) * 0.021 + band * 1.7) * 5);
        }
        c.lineTo(x1 + 10, H); c.lineTo(x0 - 10, H); c.closePath();
        c.fillStyle = band === 0 ? theme.soilBand : 'rgba(90,60,40,.10)'; c.fill();
      }
      // Stones, pebbles and roots embedded in the soil.
      for (let i = 0; i < s.w / 40; i++) {
        const rx = x0 + 20 + hash(i * 7 + x0) * (s.w - 40), ry = gy + 34 + hash(i * 3 + x0 + 1) * 40, rw = 30 + hash(i + x0 + 2) * 60, rh = 22 + hash(i + x0 + 5) * 24;
        if (i % 2 === 0) {
          c.beginPath(); c.moveTo(rx - rw * 0.48, ry - rh * 0.12);
          c.quadraticCurveTo(rx - rw * 0.46, ry - rh * 0.58, rx - rw * 0.08, ry - rh * 0.5);
          c.quadraticCurveTo(rx + rw * 0.36, ry - rh * 0.62, rx + rw * 0.48, ry - rh * 0.08);
          c.quadraticCurveTo(rx + rw * 0.42, ry + rh * 0.42, rx + rw * 0.08, ry + rh * 0.48);
          c.quadraticCurveTo(rx - rw * 0.42, ry + rh * 0.34, rx - rw * 0.48, ry - rh * 0.12); c.closePath();
          c.fillStyle = theme.rock; c.fill(); c.strokeStyle = theme.rockLine; c.lineWidth = 2.5; c.stroke();
          c.beginPath(); c.moveTo(rx - rw * 0.25, ry - rh * 0.17); c.quadraticCurveTo(rx, ry - rh * 0.31, rx + rw * 0.22, ry - rh * 0.12);
          c.strokeStyle = 'rgba(255,240,210,.35)'; c.lineWidth = 2; c.stroke();
        } else {
          c.strokeStyle = 'rgba(70,45,25,.35)'; c.lineWidth = 2.2; c.lineCap = 'round';
          c.beginPath(); c.moveTo(rx, gy + 10); c.bezierCurveTo(rx + 8, gy + 22, rx - 6, gy + 30, rx + 4, gy + 44); c.moveTo(rx + 2, gy + 26); c.quadraticCurveTo(rx + 12, gy + 30, rx + 16, gy + 38); c.stroke();
        }
        c.fillStyle = 'rgba(60,40,25,.25)'; c.beginPath(); c.ellipse(rx + 20, gy + 14 + hash(i + 11) * 8, 4, 2.2, -0.2, 0, Math.PI * 2); c.fill();
      }
      // Turf lip
      c.beginPath(); c.moveTo(x0 - 10, gy + 9); c.lineTo(x0 - 10, gy - 3);
      for (let x = x0 - 10; x < x1 + 10; x += 28) {
        const y = gy - 3 + Math.sin(x * 0.035) * 2.2 + Math.sin(x * 0.071) * 1.1;
        c.quadraticCurveTo(x + 6, y - 3, x + 13, y); c.quadraticCurveTo(x + 21, y + 5 + Math.sin(x * 0.09) * 2, x + 28, gy - 2 + Math.sin((x + 28) * 0.035) * 2.2);
      }
      c.lineTo(x1 + 10, gy + 10); c.closePath();
      const turf = c.createLinearGradient(0, gy - 8, 0, gy + 12);
      turf.addColorStop(0, theme.turf[0]); turf.addColorStop(0.35, theme.turf[1]); turf.addColorStop(0.78, theme.turf[2]); turf.addColorStop(1, theme.turf[3]);
      c.fillStyle = turf; c.fill();
      c.strokeStyle = theme.turfLine; c.lineWidth = 2.5; c.beginPath(); c.moveTo(x0 - 10, gy - 3);
      for (let x = x0 - 10; x <= x1 + 10; x += 14) c.lineTo(x, gy - 3 + Math.sin(x * 0.035) * 2.2 + Math.sin(x * 0.071) * 1.1);
      c.stroke();
      if (theme.ice) { c.fillStyle = 'rgba(160,210,240,.35)'; for (let x = x0; x < x1; x += 90) c.fillRect(x + hash(x) * 40, gy + 4, 36, 2); }
      // Short static grass texture and flowers along the lip.
      for (let x = x0 + 6; x < x1 - 4; x += 9) {
        const hgt = 3 + hash(x * 0.37) * 5, yy = gy - 2 + Math.sin(x * 0.035) * 2.2;
        c.strokeStyle = hash(x) > 0.5 ? theme.blade[0] : theme.blade[1]; c.lineWidth = 1.3;
        c.beginPath(); c.moveTo(x, yy + 2); c.lineTo(x + (hash(x + 1) - 0.5) * 4, yy - hgt); c.stroke();
        if (theme.flowers && hash(x * 1.7) > 0.93) { c.fillStyle = theme.flowers[(hash(x * 3.1) * theme.flowers.length) | 0]; c.beginPath(); c.arc(x, yy - hgt - 1, 2.2, 0, Math.PI * 2); c.fill(); c.fillStyle = '#ffe36e'; c.beginPath(); c.arc(x, yy - hgt - 1, 0.9, 0, Math.PI * 2); c.fill(); }
      }
      c.restore();
    }
  }

  // Underside depth of a platform at absolute x, defined over its ORIGINAL extents.
  function depthAt(s, xa) {
    const t = Math.max(0, Math.min(1, (xa - s.ox) / s.ow));
    const bump = Math.pow(Math.sin(Math.PI * t), 0.65);
    return 12 + bump * (24 + Math.min(14, s.ow * 0.06)) + (hash(Math.floor(xa / 9) + s.id * 50) - 0.5) * 5 * bump;
  }

  function drawPlatformsStatic(c) {
    for (const s of solids) {
      if (s.indestructible) continue;
      const x = s.x, y = s.y, w = s.w, top = 10;
      // Soft cast shadow on the background, then the rocky underside.
      c.fillStyle = 'rgba(30,50,40,.13)';
      c.beginPath(); c.ellipse(x + w / 2, y + 52, w * 0.44, 7, 0, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.moveTo(x, y + top);
      const stepX = 6;
      for (let xa = x; xa <= x + w; xa += stepX) c.lineTo(xa, y + depthAt(s, xa));
      c.lineTo(x + w, y + depthAt(s, x + w));
      c.lineTo(x + w, y + top);
      c.closePath();
      const earth = c.createLinearGradient(0, y + top, 0, y + 50);
      earth.addColorStop(0, theme.plEarth[0]); earth.addColorStop(0.48, theme.plEarth[1]); earth.addColorStop(1, theme.plEarth[2]);
      c.fillStyle = earth; c.fill();
      c.save(); c.clip();
      // Seams, stones and roots
      c.lineCap = 'round'; c.lineJoin = 'round';
      for (let xa = Math.ceil(x / 38) * 38; xa < x + w; xa += 38) {
        const r1 = hash(xa * 0.13 + s.id), r2 = hash(xa * 0.29 + 3);
        const py = y + top + 5 + r1 * 6, ey = y + depthAt(s, xa) - 6;
        c.strokeStyle = theme.plSeam; c.lineWidth = 3.2; c.beginPath(); c.moveTo(xa, py); c.bezierCurveTo(xa - 7, py + 8, xa + 8 * (r2 - 0.5) * 2, (py + ey) / 2, xa + (r2 - 0.5) * 14, ey); c.stroke();
        c.strokeStyle = 'rgba(255,230,180,.28)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(xa - 2, py + 1); c.quadraticCurveTo(xa - 4, (py + ey) / 2, xa + (r2 - 0.5) * 14 - 2, ey - 2); c.stroke();
        const bx = xa + 16 + r2 * 8, by = y + top + 10 + r1 * 8;
        c.fillStyle = theme.plStone; c.beginPath(); c.moveTo(bx - 8, by); c.quadraticCurveTo(bx - 4, by - 6, bx + 4, by - 4); c.quadraticCurveTo(bx + 11, by + 2, bx + 5, by + 8); c.quadraticCurveTo(bx - 5, by + 10, bx - 8, by); c.fill();
      }
      c.restore();
      // Jagged broken edges where explosions carved the platform.
      if (s.cutL) { c.fillStyle = 'rgba(40,25,15,.35)'; c.beginPath(); c.moveTo(x, y + 2); for (let k = 0; k <= 5; k++) c.lineTo(x + (k % 2 ? 4 : 0), y + 2 + (depthAt(s, x) - 2) * k / 5); c.lineTo(x + 6, y + depthAt(s, x)); c.lineTo(x + 6, y + 2); c.fill(); }
      if (s.cutR) { c.fillStyle = 'rgba(40,25,15,.35)'; c.beginPath(); c.moveTo(x + w, y + 2); for (let k = 0; k <= 5; k++) c.lineTo(x + w - (k % 2 ? 4 : 0), y + 2 + (depthAt(s, x + w) - 2) * k / 5); c.lineTo(x + w - 6, y + depthAt(s, x + w)); c.lineTo(x + w - 6, y + 2); c.fill(); }
      // Hanging roots / vines / icicles under the island.
      for (let xa = Math.ceil(x / 29) * 29; xa < x + w - 6; xa += 29) {
        const r = hash(xa * 0.71 + s.id * 3);
        if (r < 0.45) continue;
        const d = y + depthAt(s, xa) - 2, len = 6 + r * (theme.vines ? 30 : 12);
        if (theme.ice) { c.fillStyle = 'rgba(220,240,255,.9)'; c.beginPath(); c.moveTo(xa - 3, d); c.lineTo(xa, d + len); c.lineTo(xa + 3, d); c.fill(); }
        else {
          c.strokeStyle = theme.vines ? '#2f7d22' : 'rgba(92,62,38,.85)'; c.lineWidth = theme.vines ? 2 : 1.6;
          c.beginPath(); c.moveTo(xa, d); c.bezierCurveTo(xa - 4, d + len * 0.4, xa + 4, d + len * 0.7, xa - 1, d + len); c.stroke();
          if (theme.vines) { c.fillStyle = '#4fae2c'; c.beginPath(); c.ellipse(xa + 2, d + len * 0.55, 3, 1.7, 0.6, 0, Math.PI * 2); c.fill(); }
        }
      }
      // Turf cap with scalloped overhang
      c.beginPath(); c.moveTo(x, y + 3);
      const segs = Math.max(3, Math.round(w / 16));
      for (let i = 0; i <= segs; i++) {
        const xx = x + w * i / segs, dip = (hash(Math.floor(xx) * 0.31) - 0.5) * 4;
        c.lineTo(xx, y + 1 + dip);
      }
      c.lineTo(x + w, y + top + 3);
      for (let i = segs; i >= 0; i--) { const xx = x + w * i / segs; c.quadraticCurveTo(xx + w / segs / 2, y + top + 8 + hash(xx) * 3, xx, y + top + 3 + hash(xx + 1) * 2); }
      c.closePath();
      const grass = c.createLinearGradient(0, y - 1, 0, y + top + 8);
      grass.addColorStop(0, theme.plTop[0]); grass.addColorStop(0.45, theme.plTop[1]); grass.addColorStop(1, theme.plTop[2]);
      c.fillStyle = grass; c.fill();
      c.strokeStyle = theme.plHi; c.lineWidth = 2; c.beginPath(); c.moveTo(x + 3, y + 1); c.quadraticCurveTo(x + w * 0.3, y - 1, x + w * 0.52, y + 1); c.quadraticCurveTo(x + w * 0.78, y + 3, x + w - 3, y + 1); c.stroke();
      if (theme.snow) { c.fillStyle = 'rgba(255,255,255,.95)'; for (let xa = x + 4; xa < x + w - 4; xa += 14) { c.beginPath(); c.arc(xa, y + top + 2 + hash(xa) * 2, 3 + hash(xa + 2) * 2, 0, Math.PI); c.fill(); } }
      // Short grass texture and small flowers
      for (let xa = Math.ceil(x / 7) * 7 + 3; xa < x + w - 3; xa += 7) {
        const hh = 2 + hash(xa * 0.53) * 4;
        c.strokeStyle = hash(xa) > 0.5 ? theme.blade[0] : theme.blade[1]; c.lineWidth = 1.2;
        c.beginPath(); c.moveTo(xa, y + 3); c.lineTo(xa + (hash(xa + 2) - 0.5) * 3, y + 1 - hh); c.stroke();
        if (theme.flowers && hash(xa * 2.3 + 1) > 0.9) { c.fillStyle = theme.flowers[(hash(xa * 4.1) * theme.flowers.length) | 0]; c.beginPath(); c.arc(xa, y - hh, 1.9, 0, Math.PI * 2); c.fill(); }
      }
      // Small rock clusters sitting on top at the ends.
      if (w > 60 && !s.cutL && hash(s.id + 0.5) > 0.4) { c.fillStyle = theme.plStone; c.strokeStyle = 'rgba(60,40,25,.45)'; c.lineWidth = 1.2; c.beginPath(); c.ellipse(x + 12, y + 1, 6, 4, 0, Math.PI, 0); c.fill(); c.stroke(); }
    }
  }

  // ------------------------------------------------------------ dynamic layers
  function update() {
    time++;
    for (const cl of clouds) { cl.x += cl.v; if (cl.x > W + 140) { cl.x = -160; cl.y = 40 + Math.random() * 170; } }
    for (let i = 0; i < ambient.length; i++) {
      const a = ambient[i]; a.t += 0.05;
      if (theme.ambient === 'snow') { a.y += 0.5 * a.s + 0.25; a.x += Math.sin(a.t) * 0.35 + 0.15; if (a.y > H) ambient[i] = newAmbient(false); }
      else if (theme.ambient === 'leaf') { a.y += 0.45 * a.s; a.x += Math.sin(a.t * 0.8) * 0.8; if (a.y > map.groundY) ambient[i] = newAmbient(false); }
      else if (theme.ambient === 'bird') { a.x += a.v; a.y += Math.sin(a.t * 0.5) * 0.2; if (a.x > W + 40) ambient[i] = newAmbient(false); }
      else if (theme.ambient === 'butterfly') { a.x += Math.cos(a.t * 0.37) * 0.9; a.y += Math.sin(a.t * 0.51) * 0.6; if (a.x < -20) a.x = W + 10; if (a.x > W + 20) a.x = -10; a.y = Math.max(200, Math.min(map.groundY - 20, a.y)); }
    }
  }

  function drawCloud(c, x, y, s) {
    c.beginPath();
    c.arc(x, y, 17 * s, 0, Math.PI * 2); c.arc(x + 19 * s, y - 7 * s, 21 * s, 0, Math.PI * 2);
    c.arc(x + 39 * s, y, 15 * s, 0, Math.PI * 2); c.arc(x + 20 * s, y + 6 * s, 16 * s, 0, Math.PI * 2);
    c.fill();
  }

  // cam: {x, y} offset of the camera centre from the world centre (for parallax).
  function drawBack(ctx, cam) {
    ensureCaches();
    const px = (f) => -60 + cam.x * f, py = (f) => cam.y * f;
    ctx.drawImage(caches.sky, px(0.85), py(0.85), W + 120, H);
    ctx.fillStyle = theme.cloud;
    for (const cl of clouds) if (cl.layer === 0) drawCloud(ctx, cl.x + cam.x * 0.8, cl.y + cam.y * 0.8, cl.s * 0.8);
    ctx.drawImage(caches.mid, px(0.55), py(0.55), W + 120, H);
    for (const cl of clouds) if (cl.layer === 1) drawCloud(ctx, cl.x + cam.x * 0.6, cl.y + cam.y * 0.6, cl.s);
    if (theme.ambient === 'bird') {
      ctx.strokeStyle = 'rgba(60,30,60,.55)'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
      for (const a of ambient) { const f = Math.sin(a.t * 2.4) * 4; ctx.beginPath(); ctx.moveTo(a.x - 7, a.y - f); ctx.quadraticCurveTo(a.x - 3, a.y - 2, a.x, a.y); ctx.quadraticCurveTo(a.x + 3, a.y - 2, a.x + 7, a.y - f); ctx.stroke(); }
    }
  }
  function drawWater(ctx, front) {
    if (!theme.water) return;
    const base = map.groundY + 24;
    ctx.save();
    ctx.globalAlpha = front ? 0.55 : 1;
    ctx.fillStyle = front ? 'rgba(40,130,180,.75)' : '#3b9cc4';
    ctx.beginPath(); ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 20) ctx.lineTo(x, base + (front ? 18 : 0) + Math.sin(x * 0.03 + time * (front ? 0.05 : 0.035)) * 3 + Math.sin(x * 0.011 - time * 0.02) * 2);
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 20) { const y = base + (front ? 18 : 0) + Math.sin(x * 0.03 + time * (front ? 0.05 : 0.035)) * 3 + Math.sin(x * 0.011 - time * 0.02) * 2; if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.stroke();
    ctx.restore();
  }
  function drawTerrain(ctx) {
    ensureCaches();
    drawWater(ctx, false);
    ctx.drawImage(caches.platforms, 0, 0, W, H); // ground + platforms in one cached layer
    // Swaying tall tufts on ground and platforms (animated, so drawn per frame).
    const sw = time / 60;
    ctx.lineCap = 'round';
    for (const s of solids) {
      const yb = s.ground ? s.y - 2 : s.y + 2;
      const stepX = s.ground ? 83 : 61;
      for (let x = Math.ceil((s.x + 10) / stepX) * stepX + (s.ground ? 24 : 11); x < s.x + s.w - 8; x += stepX) {
        const yy = yb + (s.ground ? Math.sin(x * 0.035) * 2.2 : 0), sway = Math.sin(sw * 2.1 + x * 0.035) * 3.6;
        const tall = s.ground ? 1 : 0.7;
        ctx.strokeStyle = theme.blade[0]; ctx.lineWidth = 1.8; ctx.beginPath();
        ctx.moveTo(x - 2, yy + 1); ctx.quadraticCurveTo(x - 9 + sway * 0.3, yy - 9 * tall, x - 12 + sway, yy - 17 * tall);
        ctx.moveTo(x + 2, yy + 1); ctx.quadraticCurveTo(x + 7 + sway * 0.3, yy - 10 * tall, x + 12 + sway * 1.1, yy - 19 * tall);
        ctx.moveTo(x, yy + 1); ctx.quadraticCurveTo(x - 2 + sway * 0.2, yy - 8 * tall, x + 1 + sway, yy - 15 * tall); ctx.stroke();
        ctx.strokeStyle = theme.blade[2]; ctx.lineWidth = 1.1; ctx.beginPath();
        ctx.moveTo(x - 1, yy); ctx.quadraticCurveTo(x - 5 + sway * 0.3, yy - 5 * tall, x - 4 + sway * 0.8, yy - 11 * tall);
        ctx.moveTo(x + 1, yy); ctx.quadraticCurveTo(x + 4 + sway * 0.3, yy - 5 * tall, x + 5 + sway * 0.8, yy - 12 * tall); ctx.stroke();
      }
    }
  }
  function drawFront(ctx) {
    drawWater(ctx, true);
    if (theme.ambient === 'snow') {
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      for (const a of ambient) { ctx.beginPath(); ctx.arc(a.x, a.y, 1.2 + a.s, 0, Math.PI * 2); ctx.fill(); }
    } else if (theme.ambient === 'leaf') {
      for (const a of ambient) { ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(Math.sin(a.t) * 0.9); ctx.fillStyle = a.c; ctx.beginPath(); ctx.ellipse(0, 0, 4 * a.s, 2 * a.s, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
    } else if (theme.ambient === 'butterfly') {
      for (const a of ambient) {
        const f = Math.abs(Math.sin(a.t * 3)) * 3.5 + 0.5;
        ctx.fillStyle = a.c; ctx.beginPath(); ctx.ellipse(a.x - f * 0.6, a.y, f, 3, -0.3, 0, Math.PI * 2); ctx.ellipse(a.x + f * 0.6, a.y, f, 3, 0.3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#3a2a2a'; ctx.fillRect(a.x - 0.5, a.y - 2, 1, 4);
      }
    }
  }

  // Small preview render for the map-select screen.
  function renderThumb(def, canvas) {
    const saved = { map, theme, solids, clouds, ambient };
    const savedCaches = Object.assign({}, caches);
    for (const k in caches) delete caches[k];
    const savedScale = MB.view.scale;
    load(def);
    const c = canvas.getContext('2d');
    const s = canvas.width / W;
    MB.view.scale = s;
    c.setTransform(s, 0, 0, s, 0, 0);
    cacheScale = s;
    drawBack(c, { x: 0, y: 0 }); drawTerrain(c); drawFront(c);
    MB.view.scale = savedScale;
    map = saved.map; theme = saved.theme; solids = saved.solids; clouds = saved.clouds; ambient = saved.ambient;
    for (const k in caches) delete caches[k];
    Object.assign(caches, savedCaches);
    cacheScale = savedScale;
  }

  MB.World = {
    load, carve, spawnPoint, respawnPoint, update, drawBack, drawTerrain, drawFront, renderThumb,
    get solids() { return solids; },
    get map() { return map; },
    get theme() { return theme; },
    get friction() { return map ? map.friction : 1; },
    invalidate() { for (const k in caches) delete caches[k]; },
    physicsWorld() { return { solids, friction: map.friction }; }
  };
})(window.MB);
