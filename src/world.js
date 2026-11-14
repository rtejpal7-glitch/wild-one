// Battlefield: map themes, collision solids, destructible platforms and layered rendering.
// Static layers are pre-rendered into cached canvases; only animated details draw per frame.
(function (MB) {
  'use strict';
  const W = MB.W, H = MB.H;
  const SX = W / 1000;                    // landmark positions are authored on a 1000-wide grid
  const BG_MX = 520, BG_MY = 230;        // parallax backgrounds extend this far beyond the world
  const LX = (x) => x * SX;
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
    },
    volcano: {
      sky: ['#2c1530', '#8a3346', '#f2914a'], far: '#4a2436', far2: '#5e2c3e', mid: '#3a1e2c', midDark: '#2a1420',
      soil: ['#5a4648', '#3e3034', '#2a2024'], soilBand: 'rgba(255,120,60,.14)', rock: 'rgba(130,105,105,.38)', rockLine: 'rgba(20,8,8,.55)',
      turf: ['#7a6e70', '#5e5456', '#4a4244', '#3a3436'], turfLine: '#9a8e90', blade: ['#3a3036', '#2a2228', '#ff9a3d'],
      plTop: ['#6e6466', '#545052', '#3c3638'], plEarth: ['#3e3034', '#4e3e42', '#2a2024'], plSeam: '#ff6a1f', plStone: '#7a6e70', plHi: '#a09496',
      debris: ['#3e3034', '#6e6466', '#ff6a1f', '#2a2024'], cloud: 'rgba(80,60,70,.75)', ambient: 'ember', water: true, lava: true
    }
  };
  const COL = 8; // ground column width (heightmap resolution)

  let map = null, theme = null, solids = [], platformDirty = true;
  const caches = {};
  let cacheScale = 0;
  let clouds = [], ambient = [], time = 0;
  let springs = [], portals = [], groundDirty = true, wind = 0;
  const moverSprites = new WeakMap();

  // Deterministic hash noise so decoration stays put when platforms are carved.
  function hash(n) { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); }

  function load(def) {
    map = def; theme = THEMES[def.theme];
    solids = [];
    buildGround(def);
    def.platforms.forEach((p, i) => {
      const pl = { x: p.x, y: p.y, w: p.w, h: 18, ox: p.x, ow: p.w, id: i, cutL: false, cutR: false };
      if (p.move) Object.assign(pl, { mover: true, bx: p.x, by: p.y, obx: p.x, mdx: p.move.dx || 0, mdy: p.move.dy || 0, mper: Math.round((p.move.period || 6) * 60), mph: p.move.phase || 0, vxm: 0, vym: 0, style: p.move.style || '' });
      solids.push(pl);
    });
    wind = 0;
    const props = def.props || {};
    (props.barrels || []).forEach((x, i) => { const top = colTop(x) ?? def.groundY; solids.push({ x: x - 11, y: top - 26, w: 22, h: 26, barrel: true, vy: 0, id: 'b' + i }); });
    springs = (props.springs || []).map(x => ({ x: x - 16, w: 32, y: Math.min(...[-16, -8, 0, 8, 16].map(d => colTop(x + d) ?? def.groundY)), squash: 0, vy: 0 }));
    portals = (props.portals || []).map(([ax, ay, bx, by]) => ({ a: { x: ax, y: ay }, b: { x: bx, y: by }, r: 20 }));
    platformDirty = true; groundDirty = true;
    for (const k in caches) delete caches[k];
    clouds = [];
    for (let i = 0; i < 10; i++) clouds.push({ x: hash(i + 3) * (W + 200) - 100, y: 120 + hash(i + 9) * 380, s: 0.55 + hash(i + 13) * 0.6, v: 0.06 + hash(i + 21) * 0.1, layer: i % 2 });
    ambient = [];
    const n = theme.ambient === 'snow' ? 120 : theme.ambient === 'ember' ? 60 : theme.ambient === 'bird' ? 6 : 11;
    for (let i = 0; i < n; i++) ambient.push(newAmbient(true));
  }
  // Rolling heightmap ground made of narrow columns; each column can be cratered.
  function buildGround(def) {
    const hills = def.hills || [];
    for (const g of def.ground) {
      let prev = null;
      for (let x = g.x; x < g.x + g.w; x += COL) {
        const w = Math.min(COL, g.x + g.w - x), cx = x + w / 2;
        let top = def.groundY;
        for (const [amp, per, ph] of hills) top += amp * Math.sin(cx / per * Math.PI * 2 + ph);
        // Rounded shoulders where the ground ends at a gap (beaches / lava banks).
        const dl = cx - g.x, dr = g.x + g.w - cx;
        if (g.x > 0 && dl < 46) top += Math.pow((46 - dl) / 46, 2) * 34;
        if (g.x + g.w < W && dr < 46) top += Math.pow((46 - dr) / 46, 2) * 34;
        if (prev !== null) top = Math.max(prev - 5, Math.min(prev + 5, top)); // keep slopes walkable
        top = Math.round(top * 2) / 2;
        prev = top;
        solids.push({ x, y: top, w, h: H - top + 400, ground: true, col: true, oy: top, bed: def.groundY + 62 });
      }
    }
  }
  function colAt(x) { for (const s of solids) if (s.col && x >= s.x && x < s.x + s.w) return s; return null; }
  function colTop(x) { const c = colAt(x); return c ? c.y : null; }

  function newAmbient(initial) {
    const a = { x: Math.random() * W, y: initial ? Math.random() * H : -10, t: Math.random() * 100, s: 0.6 + Math.random() * 0.8 };
    if (theme.ambient === 'bird') { a.y = 200 + Math.random() * 280; a.x = initial ? Math.random() * W : -30; a.v = 0.6 + Math.random() * 0.5; }
    if (theme.ambient === 'butterfly') { a.y = map.groundY - 240 + Math.random() * 200; a.c = ['#ffd34d', '#ff8fb1', '#9fd8ff'][(Math.random() * 3) | 0]; }
    if (theme.ambient === 'leaf') { a.c = ['#7fd34a', '#c9e05a', '#e8a83a'][(Math.random() * 3) | 0]; }
    if (theme.ambient === 'ember') { a.y = initial ? Math.random() * H : H + 10; a.c = ['#ffb347', '#ff6a1f', '#ffd36e'][(Math.random() * 3) | 0]; }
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
      if (s.barrel) continue;
      if (s.col) {
        // Ground: lower the column to the bottom of the blast circle (never below bedrock).
        const dx = s.x + s.w / 2 - x;
        if (Math.abs(dx) >= rc) continue;
        const bottom = Math.min(s.bed, y + Math.sqrt(rc * rc - dx * dx));
        if (bottom > s.y + 0.5) { s.y = bottom; s.h = H - s.y + 400; carved = true; groundDirty = true; }
        continue;
      }
      if (s.indestructible) continue;
      const dy = y < s.y ? s.y - y : (y > s.y + s.h ? y - (s.y + s.h) : 0);
      if (dy >= rc) continue;
      const half = Math.sqrt(rc * rc - dy * dy);
      const cl = Math.max(s.x, x - half), cr = Math.min(s.x + s.w, x + half);
      if (cr - cl < 6) continue;
      solids.splice(i, 1);
      const lw = cl - s.x, rw = s.x + s.w - cr;
      const off = s.mover ? s.x - s.bx : 0;
      if (lw >= 20) solids.push(Object.assign({}, s, { w: lw, cutR: true }, s.mover ? { bx: s.x - off } : {}));
      if (rw >= 20) solids.push(Object.assign({}, s, { x: cr, w: rw, cutL: true }, s.mover ? { bx: cr - off } : {}));
      carved = true;
    }
    if (carved) platformDirty = true;
    return carved;
  }

  function spawnPoint(slot) {
    const x = map.spawns[slot - 1];
    return { x: x - MB.PLAYER_W / 2, y: (colTop(x) ?? map.groundY) - MB.PLAYER_H };
  }
  // Safe respawn on the nearest solid ground to where the player fell.
  function respawnPoint(fromX) {
    // Nearest ground column with solid ground at least 30px either side (never next to a gap).
    let best = null, bestD = Infinity;
    for (const s of solids) {
      if (!s.col) continue;
      const cx = s.x + s.w / 2;
      if (!colAt(cx - 30) || !colAt(cx + 30)) continue;
      const d = Math.abs(cx - fromX);
      if (d < bestD) { bestD = d; best = { x: cx - MB.PLAYER_W / 2, y: s.y - MB.PLAYER_H - 24 }; }
    }
    return best || { x: W / 2, y: 100 };
  }

  // ------------------------------------------------------------ caching
  function makeCache(name, w, h, fn) {
    // Keep big cached layers within a sane pixel budget (memory) while staying crisp.
    const want = MB.view.scale * (name === 'sky' || name === 'mid' ? 1 : 1.25);
    const sc = Math.min(want, Math.sqrt(5.5e6 / (w * h)));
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
    if (!caches.sky) makeCache('sky', W + 2 * BG_MX, H + 2 * BG_MY, drawSky);
    if (!caches.mid) makeCache('mid', W + 2 * BG_MX, H + 2 * BG_MY, drawMid);
    if (!caches.ground || groundDirty) { makeCache('ground', W, H, drawGround); groundDirty = false; platformDirty = true; }
    if (platformDirty || !caches.platforms) { makeCache('platforms', W, H, (c) => { c.drawImage(caches.ground, 0, 0, W, H); drawPlatformsStatic(c); }); platformDirty = false; }
  }

  // ------------------------------------------------------------ static painters
  function drawSky(c, w, h) {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, theme.sky[0]); g.addColorStop(0.6, theme.sky[1]); g.addColorStop(1, theme.sky[2]);
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    if (theme.sun) {
      const sx = BG_MX + W * 0.66, sy = BG_MY + 360;
      const sg = c.createRadialGradient(sx, sy, 10, sx, sy, 220);
      sg.addColorStop(0, 'rgba(255,240,190,.95)'); sg.addColorStop(0.18, 'rgba(255,214,140,.7)'); sg.addColorStop(1, 'rgba(255,170,120,0)');
      c.fillStyle = sg; c.fillRect(0, 0, w, h);
      c.fillStyle = '#fff1c4'; c.beginPath(); c.arc(sx, sy, 46, 0, Math.PI * 2); c.fill();
    } else {
      const sg = c.createRadialGradient(BG_MX + W * 0.18, BG_MY + 120, 5, BG_MX + W * 0.18, BG_MY + 120, 260);
      sg.addColorStop(0, 'rgba(255,255,240,.75)'); sg.addColorStop(1, 'rgba(255,255,240,0)');
      c.fillStyle = sg; c.fillRect(0, 0, w, h);
    }
    // Distant silhouettes
    const gy = map.groundY + BG_MY;
    c.fillStyle = theme.far2;
    if (theme.snow) {
      for (let i = 0; i < Math.ceil(w / 210) + 1; i++) {
        const mx = i * 210 - 40 + hash(i) * 60, mh = 170 + hash(i + 4) * 90;
        c.fillStyle = theme.far2; c.beginPath(); c.moveTo(mx - 160, gy); c.lineTo(mx, gy - mh); c.lineTo(mx + 170, gy); c.fill();
        c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(mx - 52, gy - mh + 58); c.lineTo(mx, gy - mh); c.lineTo(mx + 54, gy - mh + 60); c.lineTo(mx + 26, gy - mh + 48); c.lineTo(mx + 6, gy - mh + 66); c.lineTo(mx - 20, gy - mh + 46); c.closePath(); c.fill();
      }
    } else if (theme.lava) {
      c.fillStyle = theme.far2; for (let i = 0; i < Math.ceil(w / 220) + 1; i++) { const mx = i * 220 + hash(i) * 60, mh = 90 + hash(i + 2) * 80; c.beginPath(); c.moveTo(mx - 120, gy); c.lineTo(mx - 20, gy - mh); c.lineTo(mx + 20, gy - mh); c.lineTo(mx + 120, gy); c.fill(); }
    } else if (theme.water) {
      for (let i = 0; i < Math.ceil(w / 260) + 1; i++) {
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
    for (let x = 0; x < w; x += 310) c.quadraticCurveTo(x + 155, gy - 200 - hash(x) * 40, x + 310, gy);
    c.lineTo(w, gy); c.closePath(); if (!theme.water) c.fill();
  }

  function drawMid(c, w, h) {
    const gy = map.groundY + BG_MY;
    if (theme.water) {
      // Sea fills the lower band; dynamic waves are drawn per frame.
      c.save(); c.translate(BG_MX, BG_MY); drawLandmarksStatic(c); c.restore();
      const sg = c.createLinearGradient(0, gy - 30, 0, h);
      if (theme.lava) { sg.addColorStop(0, '#ffb347'); sg.addColorStop(0.1, '#ff6a1f'); sg.addColorStop(1, '#a8200e'); }
      else { sg.addColorStop(0, '#f6a77d'); sg.addColorStop(0.08, '#4ea7c9'); sg.addColorStop(1, '#1d5f8e'); }
      c.fillStyle = sg; c.fillRect(0, gy - 26, w, h - gy + 26);
      c.fillStyle = theme.lava ? 'rgba(255,240,170,.35)' : 'rgba(255,220,170,.45)';
      for (let i = 0; i < 26; i++) { const x = w * 0.66 + (hash(i) - 0.5) * 160 * (1 + i / 14), y = gy - 20 + i * 3; c.fillRect(x - 18 + hash(i + 7) * 10, y, 30 - i * 0.6, 1.6); }
      return;
    }
    c.fillStyle = theme.mid;
    c.beginPath(); c.moveTo(0, gy - 127);
    for (let x = 0; x < w; x += 280) c.quadraticCurveTo(x + 140, gy - 185 + hash(x + 3) * 100, x + 280, gy - 127 + (hash(x) - 0.5) * 20);
    c.lineTo(w, gy + 4); c.lineTo(0, gy + 4); c.closePath(); c.fill();
    c.save(); c.translate(BG_MX, BG_MY); drawLandmarksStatic(c); c.restore();
    // Theme silhouettes on the mid layer
    if (theme.snow) {
      for (let i = 0; i < Math.ceil(w / 70); i++) pine(c, 20 + i * 70 + hash(i) * 30, gy - 96 + hash(i + 3) * 40, 26 + hash(i + 1) * 18, theme.midDark);
    } else if (theme.vines) {
      for (let i = 0; i < Math.ceil(w / 125); i++) palm(c, 40 + i * 125 + hash(i) * 40, gy - 100 + hash(i + 2) * 30, 60 + hash(i + 5) * 40, theme.midDark);
      for (let i = 0; i < Math.ceil(w / 38); i++) { c.fillStyle = theme.midDark; c.beginPath(); c.arc(hash(i + 40) * w, gy - 110 + hash(i + 50) * 40, 24 + hash(i + 60) * 24, 0, Math.PI * 2); c.fill(); }
    } else {
      for (let i = 0; i < Math.ceil(w / 160); i++) tree(c, 60 + i * 160 + hash(i) * 70, gy - 118 + hash(i + 3) * 30, 20 + hash(i + 9) * 10, theme.midDark);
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

  // Contiguous runs of ground columns (one per island / landmass).
  function groundRuns() {
    const cols = solids.filter(s => s.col).sort((a, b) => a.x - b.x), runs = [];
    let cur = null;
    for (const c of cols) { if (cur && Math.abs(cur[cur.length - 1].x + cur[cur.length - 1].w - c.x) < 0.5) cur.push(c); else { cur = [c]; runs.push(cur); } }
    return runs;
  }
  // Smooth path along the tops of a run of columns.
  function topPath(c, run, key) {
    const pts = run.map(k => [k.x + k.w / 2, k[key]]);
    pts.unshift([run[0].x, run[0][key] + (run[0].x > 0 ? 6 : 0)]);
    const last = run[run.length - 1];
    pts.push([last.x + last.w, last[key] + (last.x + last.w < W ? 6 : 0)]);
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) { const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2; c.quadraticCurveTo(pts[i][0], pts[i][1], mx, my); }
    c.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
    return pts;
  }

  function drawGround(c) {
    const gy = map.groundY;
    for (const run of groundRuns()) {
      const x0 = run[0].x, x1 = run[run.length - 1].x + run[run.length - 1].w;
      const bed = run[0].bed;
      c.save();
      // Crater back wall: darker soil behind wherever the surface was blasted away.
      if (run.some(k => k.y - k.oy > 1.5)) {
        c.beginPath(); topPath(c, run, 'oy'); c.lineTo(x1, H + 10); c.lineTo(x0, H + 10); c.closePath();
        const wall = c.createLinearGradient(0, gy - 40, 0, gy + 80);
        wall.addColorStop(0, theme.soil[2]); wall.addColorStop(1, '#1a1210');
        c.fillStyle = wall; c.globalAlpha = 0.85; c.fill(); c.globalAlpha = 1;
      }
      // Silhouette following the (possibly cratered) surface.
      c.beginPath(); topPath(c, run, 'y'); c.lineTo(x1, H + 10); c.lineTo(x0, H + 10); c.closePath();
      c.save(); c.clip();
      const soil = c.createLinearGradient(0, gy - 60, 0, H);
      soil.addColorStop(0, theme.soil[0]); soil.addColorStop(0.45, theme.soil[1]); soil.addColorStop(1, theme.soil[2]);
      c.fillStyle = soil; c.fillRect(x0 - 10, gy - 120, x1 - x0 + 20, H - gy + 140);
      // Strata that follow the ORIGINAL surface, so craters cut through them.
      for (let band = 0; band < 3; band++) {
        c.beginPath(); topPath(c, run.map(k => ({ x: k.x, w: k.w, oy: k.oy + 26 + band * 30 + Math.sin(k.x * 0.021 + band * 1.7) * 4 })), 'oy');
        c.lineTo(x1 + 10, H + 10); c.lineTo(x0 - 10, H + 10); c.closePath();
        c.fillStyle = band === 0 ? theme.soilBand : 'rgba(60,35,25,.10)'; c.fill();
      }
      // Bedrock layer (craters stop here).
      c.fillStyle = theme.lava ? '#1e1418' : 'rgba(55,45,48,.88)';
      c.beginPath(); c.moveTo(x0 - 10, bed + 4);
      for (let x = x0 - 10; x <= x1 + 10; x += 16) c.lineTo(x, bed + 4 + Math.sin(x * 0.09) * 3 + hash(x) * 4);
      c.lineTo(x1 + 10, H + 10); c.lineTo(x0 - 10, H + 10); c.closePath(); c.fill();
      c.strokeStyle = 'rgba(255,255,255,.08)'; c.lineWidth = 2;
      for (let x = x0 + 8; x < x1; x += 44) { c.beginPath(); c.moveTo(x, bed + 16 + hash(x) * 10); c.lineTo(x + 18, bed + 22 + hash(x + 1) * 10); c.stroke(); }
      if (theme.lava) { c.strokeStyle = 'rgba(255,106,31,.7)'; c.lineWidth = 2; for (let x = x0 + 20; x < x1; x += 70) { c.beginPath(); c.moveTo(x, bed + 10); c.lineTo(x + 10, bed + 22); c.lineTo(x + 4, bed + 34); c.stroke(); } }
      // Embedded stones and roots
      for (let i = 0; i < (x1 - x0) / 46; i++) {
        const rx = x0 + 20 + hash(i * 7 + x0) * (x1 - x0 - 40), k = colAt(rx); if (!k) continue;
        const ry = k.oy + 30 + hash(i * 3 + x0 + 1) * 34, rw = 26 + hash(i + x0 + 2) * 44, rh = 18 + hash(i + x0 + 5) * 18;
        if (ry - rh / 2 < k.y + 4 || ry > bed) continue;
        c.beginPath(); c.ellipse(rx, ry, rw / 2, rh / 2, (hash(i) - 0.5) * 0.5, 0, Math.PI * 2);
        c.fillStyle = theme.rock; c.fill(); c.strokeStyle = theme.rockLine; c.lineWidth = 2.5; c.stroke();
        c.beginPath(); c.ellipse(rx - rw * 0.1, ry - rh * 0.18, rw * 0.28, rh * 0.14, 0, Math.PI, 0); c.strokeStyle = 'rgba(255,240,210,.32)'; c.lineWidth = 2; c.stroke();
      }
      c.restore();
      // Crater rims: darker scorched soil where the surface was blasted.
      c.lineCap = 'round'; c.lineJoin = 'round';
      for (const k of run) {
        if (k.y - k.oy < 1.5) continue;
        c.strokeStyle = 'rgba(40,24,16,.55)'; c.lineWidth = 5;
        c.beginPath(); c.moveTo(k.x - 0.5, k.y + 1.5); c.lineTo(k.x + k.w + 0.5, k.y + 1.5); c.stroke();
      }
      // Turf only on untouched columns, as one smooth strip per stretch.
      let stretch = [];
      const flush = () => {
        if (stretch.length < 2) { stretch = []; return; }
        c.beginPath(); topPath(c, stretch, 'y');
        const turf = c.createLinearGradient(0, gy - 50, 0, gy + 30);
        turf.addColorStop(0, theme.turf[0]); turf.addColorStop(0.5, theme.turf[1]); turf.addColorStop(1, theme.turf[2]);
        c.strokeStyle = theme.turf[3]; c.lineWidth = 15; c.stroke();
        c.strokeStyle = turf; c.lineWidth = 11; c.stroke();
        c.save(); c.translate(0, -4); c.beginPath(); topPath(c, stretch, 'y'); c.strokeStyle = theme.turfLine; c.lineWidth = 2.5; c.stroke(); c.restore();
        stretch = [];
      };
      for (const k of run) { if (k.y - k.oy < 1.5) stretch.push(k); else flush(); }
      flush();
      // Short grass and flowers on untouched ground
      for (const k of run) {
        if (k.y - k.oy >= 1.5) continue;
        for (let j = 0; j < 2; j++) {
          const x = k.x + 2 + j * 4, hgt = 3 + hash(x * 0.37) * 5, yy = k.y - 3;
          c.strokeStyle = hash(x) > 0.5 ? theme.blade[0] : theme.blade[1]; c.lineWidth = 1.3;
          c.beginPath(); c.moveTo(x, yy + 2); c.lineTo(x + (hash(x + 1) - 0.5) * 4, yy - hgt); c.stroke();
          if (theme.flowers && hash(x * 1.7) > 0.94) { c.fillStyle = theme.flowers[(hash(x * 3.1) * theme.flowers.length) | 0]; c.beginPath(); c.arc(x, yy - hgt - 1, 2.3, 0, Math.PI * 2); c.fill(); c.fillStyle = '#ffe36e'; c.beginPath(); c.arc(x, yy - hgt - 1, 0.9, 0, Math.PI * 2); c.fill(); }
        }
      }
      c.restore();
    }
    // Decorations standing on the ground (skipped once their spot is blasted away).
    for (const d of (map.decor || [])) {
      const k = colAt(d.x); if (!k || k.y - k.oy > 3) continue;
      drawDecor(c, d.type, d.x, k.y - 2, d.s || 1, d.flip ? -1 : 1);
    }
  }

  // ------------------------------------------------------------ decorations (non-colliding)
  function drawDecor(c, type, x, y, s, f) {
    c.save(); c.translate(x, y); c.scale(s * f, s); c.lineJoin = 'round'; c.lineCap = 'round';
    const ol = 'rgba(25,30,40,.75)';
    const blob = (pts, fill) => { c.beginPath(); pts.forEach(([a, b, r]) => c.moveTo(a + r, b) || c.arc(a, b, r, 0, Math.PI * 2)); c.fillStyle = fill; c.fill(); };
    switch (type) {
      case 'bush':
        blob([[-12, -9, 10], [0, -14, 12], [12, -9, 10]], '#4f8f2a'); blob([[-8, -12, 6], [4, -17, 6]], '#7cc23a');
        c.fillStyle = '#ff6b8a'; [[-10, -14], [6, -10], [12, -15]].forEach(([a, b]) => { c.beginPath(); c.arc(a, b, 2, 0, Math.PI * 2); c.fill(); }); break;
      case 'fence':
        c.strokeStyle = '#7a4f2a'; c.lineWidth = 3;
        for (let i = 0; i < 4; i++) { c.fillStyle = '#c8955a'; c.fillRect(i * 16 - 2, -22, 5, 22); c.strokeRect(i * 16 - 2, -22, 5, 22); }
        c.fillStyle = '#b07d45'; c.fillRect(-4, -18, 56, 4); c.fillRect(-4, -9, 56, 4); break;
      case 'sign':
        c.fillStyle = '#8a5a30'; c.fillRect(-2, -26, 4, 26);
        c.fillStyle = '#d9a35f'; c.strokeStyle = '#5a3818'; c.lineWidth = 2; c.beginPath(); c.moveTo(-14, -34); c.lineTo(12, -34); c.lineTo(18, -28); c.lineTo(12, -22); c.lineTo(-14, -22); c.closePath(); c.fill(); c.stroke();
        c.fillStyle = '#5a3818'; c.fillRect(-9, -29.5, 16, 2); break;
      case 'hay':
        c.fillStyle = '#f2c94c'; c.strokeStyle = '#a67c1a'; c.lineWidth = 2; c.beginPath(); c.roundRect(-16, -22, 32, 22, 5); c.fill(); c.stroke();
        c.strokeStyle = '#c99a2a'; c.beginPath(); c.moveTo(-8, -22); c.lineTo(-8, 0); c.moveTo(8, -22); c.lineTo(8, 0); c.stroke(); break;
      case 'fern':
        c.strokeStyle = '#2e7d22'; c.lineWidth = 2.4;
        for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(i * 8, -20, i * 16, -18 + Math.abs(i) * 6); c.stroke(); }
        c.fillStyle = '#4fae2c'; for (let i = -2; i <= 2; i++) { c.beginPath(); c.ellipse(i * 13, -18 + Math.abs(i) * 4, 6, 2.6, i * 0.4, 0, Math.PI * 2); c.fill(); } break;
      case 'totem':
        [['#c0542a', -36], ['#e8a33a', -24], ['#3f8f6a', -12]].forEach(([col, yy]) => { c.fillStyle = col; c.strokeStyle = '#3a2010'; c.lineWidth = 2; c.beginPath(); c.roundRect(-9, yy, 18, 12, 3); c.fill(); c.stroke(); c.fillStyle = '#fff'; c.fillRect(-5, yy + 3, 3, 3); c.fillRect(2, yy + 3, 3, 3); });
        c.fillStyle = '#3f8f6a'; c.beginPath(); c.moveTo(-16, -36); c.lineTo(16, -36); c.lineTo(0, -46); c.closePath(); c.fill(); break;
      case 'palm': {
        c.strokeStyle = '#7a5530'; c.lineWidth = 6; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(10, -40, 2, -78); c.stroke();
        c.strokeStyle = '#a07040'; c.lineWidth = 1.5; for (let i = 1; i < 8; i++) { const yy = -i * 10; c.beginPath(); c.moveTo(-3 + i * 0.8, yy); c.lineTo(4 + i * 0.6, yy - 2); c.stroke(); }
        c.fillStyle = '#3f9a2c';
        for (let k = 0; k < 6; k++) { const a = -Math.PI / 2 + (k - 2.5) * 0.62; c.beginPath(); c.moveTo(2, -78); c.quadraticCurveTo(2 + Math.cos(a) * 26, -78 + Math.sin(a) * 26 - 12, 2 + Math.cos(a) * 40, -78 + Math.sin(a) * 30 + 14); c.quadraticCurveTo(2 + Math.cos(a) * 20, -78 + Math.sin(a) * 18, 2, -78); c.fill(); }
        c.fillStyle = '#6b4423'; [[-2, -74], [5, -73]].forEach(([a, b]) => { c.beginPath(); c.arc(a, b, 3.5, 0, Math.PI * 2); c.fill(); }); break;
      }
      case 'umbrella':
        c.strokeStyle = '#eee'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 0); c.lineTo(2, -36); c.stroke();
        for (let i = 0; i < 4; i++) { c.fillStyle = i % 2 ? '#fff4e0' : '#ff5a6e'; c.beginPath(); c.moveTo(2, -40); c.arc(2, -32, 22, Math.PI + i * Math.PI / 4, Math.PI + (i + 1) * Math.PI / 4); c.closePath(); c.fill(); } break;
      case 'shell':
        c.fillStyle = '#ffd1c2'; c.strokeStyle = '#d68a7a'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-6, 0); c.quadraticCurveTo(0, -12, 6, 0); c.closePath(); c.fill(); c.stroke();
        c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -8); c.moveTo(-3, 0); c.lineTo(-2, -7); c.moveTo(3, 0); c.lineTo(2, -7); c.stroke(); break;
      case 'snowman':
        c.fillStyle = '#fff'; c.strokeStyle = '#9ab5cc'; c.lineWidth = 1.5;
        [[0, -9, 10], [0, -24, 7.5], [0, -35, 5.5]].forEach(([a, b, r]) => { c.beginPath(); c.arc(a, b, r, 0, Math.PI * 2); c.fill(); c.stroke(); });
        c.fillStyle = '#ff8a1f'; c.beginPath(); c.moveTo(1, -35); c.lineTo(9, -34); c.lineTo(1, -33); c.fill();
        c.fillStyle = '#222'; c.fillRect(-3, -38, 2, 2); c.fillRect(2, -38, 2, 2); c.fillRect(-1, -26, 2, 2); c.fillRect(-1, -21, 2, 2);
        c.fillStyle = '#e8414e'; c.fillRect(-7, -31, 14, 3); c.fillRect(3, -31, 3, 9); c.fillStyle = '#2a2a3a'; c.fillRect(-5, -46, 10, 7); c.fillRect(-7, -40, 14, 2); break;
      case 'pine':
        c.fillStyle = '#2f6d55';
        for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(-18 + k * 4, -8 - k * 14); c.lineTo(0, -34 - k * 14); c.lineTo(18 - k * 4, -8 - k * 14); c.fill(); }
        c.fillStyle = '#fff'; for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(-8 + k * 2, -26 - k * 14); c.lineTo(0, -34 - k * 14); c.lineTo(8 - k * 2, -26 - k * 14); c.fill(); }
        c.fillStyle = '#6b4423'; c.fillRect(-3, -8, 6, 8); break;
      case 'crystal':
        [['#9fe8ff', -6, -26, 0.2], ['#c7f3ff', 4, -20, -0.25], ['#7fd6ff', 0, -32, 0]].forEach(([col, a, h, r]) => { c.save(); c.rotate(r); c.fillStyle = col; c.strokeStyle = '#3a8fd1'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(a - 4, 0); c.lineTo(a - 4, h + 6); c.lineTo(a, h); c.lineTo(a + 4, h + 6); c.lineTo(a + 4, 0); c.closePath(); c.fill(); c.stroke(); c.restore(); }); break;
      case 'rock':
        c.fillStyle = theme.plStone; c.strokeStyle = ol; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-14, 0); c.quadraticCurveTo(-12, -14, 0, -15); c.quadraticCurveTo(13, -13, 14, 0); c.closePath(); c.fill(); c.stroke();
        c.strokeStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.moveTo(-6, -10); c.quadraticCurveTo(0, -13, 5, -11); c.stroke(); break;
      case 'lavarock':
        c.fillStyle = '#3a2c30'; c.strokeStyle = '#120a0c'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-16, 0); c.lineTo(-12, -16); c.lineTo(-2, -22); c.lineTo(10, -14); c.lineTo(15, 0); c.closePath(); c.fill(); c.stroke();
        c.strokeStyle = '#ff7a1f'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(-8, -4); c.lineTo(-4, -12); c.lineTo(2, -9); c.lineTo(6, -16); c.stroke(); break;
      case 'skull':
        c.fillStyle = '#efe6d6'; c.strokeStyle = '#6a5a4a'; c.lineWidth = 1.2; c.beginPath(); c.arc(0, -7, 6, Math.PI, 0); c.lineTo(4, -2); c.lineTo(-4, -2); c.closePath(); c.fill(); c.stroke();
        c.fillStyle = '#2a2020'; c.fillRect(-3.5, -8, 2.5, 2.5); c.fillRect(1, -8, 2.5, 2.5); break;
    }
    c.restore();
  }

  // ------------------------------------------------------------ landmarks (background, parallax 0.55)
  function drawLandmarksStatic(c) {
    const gy = map.groundY;
    switch (map.theme) {
      case 'meadow': {
        // Barn
        c.save(); c.translate(LX(150), gy - 112);
        c.fillStyle = '#b84a3a'; c.fillRect(-34, -40, 68, 44); c.fillStyle = '#8f3428'; c.beginPath(); c.moveTo(-40, -38); c.lineTo(0, -66); c.lineTo(40, -38); c.closePath(); c.fill();
        c.fillStyle = '#f4e9d8'; c.fillRect(-12, -18, 24, 22); c.strokeStyle = '#b84a3a'; c.lineWidth = 2; c.beginPath(); c.moveTo(-12, -18); c.lineTo(12, 4); c.moveTo(12, -18); c.lineTo(-12, 4); c.stroke();
        c.fillStyle = '#f4e9d8'; c.fillRect(-6, -52, 12, 9); c.restore();
        // Windmill tower (blades are animated)
        c.save(); c.translate(LX(820), gy - 120);
        c.fillStyle = '#e9e1d2'; c.beginPath(); c.moveTo(-18, 4); c.lineTo(-11, -78); c.lineTo(11, -78); c.lineTo(18, 4); c.closePath(); c.fill();
        c.fillStyle = '#a0564a'; c.beginPath(); c.moveTo(-16, -76); c.quadraticCurveTo(0, -102, 16, -76); c.closePath(); c.fill();
        c.fillStyle = '#7a5a40'; c.fillRect(-5, -14, 10, 18); c.fillStyle = '#9bc7e8'; c.fillRect(-4, -52, 8, 9);
        c.restore();
        break;
      }
      case 'jungle': {
        // Temple ruins with a waterfall pouring over the cliff (water animated)
        c.save(); c.translate(LX(500), gy - 116);
        c.fillStyle = '#5d7a5e'; c.fillRect(-95, -150, 70, 154); c.fillRect(25, -150, 70, 154);
        c.fillStyle = '#4b6650'; for (let i = 0; i < 6; i++) { c.fillRect(-95, -150 + i * 26, 70, 2); c.fillRect(25, -150 + i * 26, 70, 2); }
        c.fillStyle = '#6e8e6c'; c.fillRect(-110, -166, 220, 18); c.fillStyle = '#7f9f7a'; c.fillRect(-80, -190, 160, 26); c.fillRect(-50, -210, 100, 22);
        c.fillStyle = '#3b5240'; c.beginPath(); c.arc(-60, -110, 9, 0, Math.PI * 2); c.arc(60, -110, 9, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#2e7d22'; for (let i = 0; i < 8; i++) { c.beginPath(); c.ellipse(-100 + i * 28, -164 + hash(i) * 6, 14, 6, 0, 0, Math.PI * 2); c.fill(); }
        c.restore();
        break;
      }
      case 'islands': {
        // Lighthouse on a rock and a shipwreck in the bay
        c.save(); c.translate(LX(905), gy - 60);
        c.fillStyle = '#5a3d74'; c.beginPath(); c.ellipse(0, 10, 50, 22, 0, Math.PI, 0); c.fill();
        c.fillStyle = '#f6efe6'; c.beginPath(); c.moveTo(-14, -4); c.lineTo(-9, -110); c.lineTo(9, -110); c.lineTo(14, -4); c.closePath(); c.fill();
        c.fillStyle = '#e8414e'; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(-13 + i * 1.5, -20 - i * 32); c.lineTo(13 - i * 1.5, -20 - i * 32); c.lineTo(12 - i * 1.5, -34 - i * 32); c.lineTo(-12 + i * 1.5, -34 - i * 32); c.closePath(); c.fill(); }
        c.fillStyle = '#3a2a4a'; c.fillRect(-12, -124, 24, 14); c.fillStyle = '#ffe79a'; c.fillRect(-8, -122, 16, 10); c.fillStyle = '#3a2a4a'; c.beginPath(); c.moveTo(-14, -124); c.lineTo(0, -138); c.lineTo(14, -124); c.closePath(); c.fill();
        c.restore();
        c.save(); c.translate(LX(560), gy - 22); c.rotate(-0.12);
        c.fillStyle = '#5a3a2a'; c.beginPath(); c.moveTo(-60, 0); c.lineTo(50, 0); c.lineTo(66, -22); c.lineTo(-50, -18); c.closePath(); c.fill();
        c.strokeStyle = '#5a3a2a'; c.lineWidth = 4; c.beginPath(); c.moveTo(-6, -18); c.lineTo(-10, -86); c.moveTo(-34, -60); c.lineTo(18, -66); c.stroke();
        c.fillStyle = 'rgba(240,230,210,.7)'; c.beginPath(); c.moveTo(-8, -80); c.quadraticCurveTo(18, -60, -6, -30); c.closePath(); c.fill();
        c.restore();
        break;
      }
      case 'winter': {
        // Ice castle and an igloo
        c.save(); c.translate(LX(760), gy - 110);
        c.fillStyle = '#cfe9fb';
        [[-70, -90, 30], [40, -90, 30], [-20, -130, 40]].forEach(([x, y, w]) => { c.fillRect(x, y, w, -y + 4); c.beginPath(); c.moveTo(x - 4, y); c.lineTo(x + w / 2, y - 34); c.lineTo(x + w + 4, y); c.closePath(); c.fill(); });
        c.fillRect(-80, -50, 160, 54);
        c.fillStyle = '#9fcbea'; for (let i = 0; i < 9; i++) c.fillRect(-80 + i * 20, -58, 12, 10);
        c.fillStyle = '#7fb1d6'; c.beginPath(); c.arc(0, 4, 16, Math.PI, 0); c.fill();
        c.fillStyle = 'rgba(255,255,255,.55)'; c.fillRect(-66, -84, 4, 70); c.fillRect(-14, -124, 4, 100);
        c.restore();
        c.save(); c.translate(LX(220), gy - 100);
        c.fillStyle = '#eef7ff'; c.beginPath(); c.arc(0, 0, 34, Math.PI, 0); c.fill();
        c.strokeStyle = '#b8d4ea'; c.lineWidth = 1.5; for (let i = 1; i < 4; i++) { c.beginPath(); c.arc(0, 0, 34, Math.PI + i * 0.1, -i * 0.1); c.stroke(); }
        for (let r = 8; r < 34; r += 9) { c.beginPath(); c.moveTo(-Math.sqrt(34 * 34 - r * r), -r); c.lineTo(Math.sqrt(34 * 34 - r * r), -r); c.stroke(); }
        c.fillStyle = '#5a7a96'; c.beginPath(); c.arc(16, 0, 10, Math.PI, 0); c.fill();
        c.restore();
        break;
      }
      case 'volcano': {
        // Huge volcano with lava rivers (smoke + glow animated)
        c.save(); c.translate(LX(500), gy - 70);
        const g = c.createLinearGradient(0, -260, 0, 0); g.addColorStop(0, '#4a2a34'); g.addColorStop(1, '#2a1620');
        c.fillStyle = g; c.beginPath(); c.moveTo(-330, 10); c.quadraticCurveTo(-150, -150, -60, -250); c.lineTo(60, -250); c.quadraticCurveTo(150, -150, 330, 10); c.closePath(); c.fill();
        c.strokeStyle = '#ff7a1f'; c.lineWidth = 5; c.lineJoin = 'round';
        c.beginPath(); c.moveTo(-20, -248); c.quadraticCurveTo(-60, -170, -40, -110); c.quadraticCurveTo(-20, -60, -80, 0); c.stroke();
        c.beginPath(); c.moveTo(30, -248); c.quadraticCurveTo(70, -150, 120, -80); c.quadraticCurveTo(150, -40, 140, 0); c.stroke();
        c.strokeStyle = '#ffd36e'; c.lineWidth = 2; c.stroke();
        c.fillStyle = '#ff6a1f'; c.beginPath(); c.ellipse(0, -250, 60, 10, 0, 0, Math.PI * 2); c.fill();
        c.restore();
        break;
      }
    }
  }
  // Animated landmark parts, drawn every frame at the mid-layer parallax offset.
  function drawLandmarksDynamic(ctx, ox, oy) {
    const gy = map.groundY, t = time / 60;
    ctx.save(); ctx.translate(ox + BG_MX, oy + BG_MY);
    switch (map.theme) {
      case 'meadow': {
        ctx.save(); ctx.translate(LX(820), gy - 120 - 66); ctx.rotate(t * 0.9);
        for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.fillStyle = '#f4ecdc'; ctx.strokeStyle = '#8a6a4a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.rect(3, -5, 44, 10); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(3, 0); ctx.lineTo(47, 0); ctx.stroke(); }
        ctx.fillStyle = '#6a4a30'; ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.restore(); break;
      }
      case 'jungle': {
        const x0 = LX(500) - 24, y0 = gy - 116 - 150, h = 150;
        const g = ctx.createLinearGradient(0, y0, 0, y0 + h); g.addColorStop(0, '#bff0ff'); g.addColorStop(1, '#6cc8e8');
        ctx.fillStyle = g; ctx.fillRect(x0, y0, 48, h);
        ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 2;
        for (let i = 0; i < 7; i++) { const xx = x0 + 4 + i * 7, off = (t * 90 + i * 37) % 40; for (let yy = y0 - 40 + off; yy < y0 + h; yy += 40) { ctx.beginPath(); ctx.moveTo(xx, Math.max(y0, yy)); ctx.lineTo(xx, Math.min(y0 + h, yy + 18)); ctx.stroke(); } }
        ctx.fillStyle = 'rgba(255,255,255,.7)'; for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(x0 + 6 + i * 8, y0 + h + Math.sin(t * 6 + i) * 2, 6 + Math.sin(t * 4 + i) * 2, 0, Math.PI * 2); ctx.fill(); }
        break;
      }
      case 'islands': {
        const bx = LX(905), by = gy - 60 - 117;
        ctx.save(); ctx.translate(bx, by); ctx.rotate(Math.sin(t * 0.6) * 0.9 + Math.PI);
        const g = ctx.createLinearGradient(0, 0, 260, 0); g.addColorStop(0, 'rgba(255,240,170,.45)'); g.addColorStop(1, 'rgba(255,240,170,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(260, -30); ctx.lineTo(260, 30); ctx.closePath(); ctx.fill();
        ctx.restore(); break;
      }
      case 'winter': {
        ctx.fillStyle = 'rgba(255,255,255,.8)';
        for (let i = 0; i < 4; i++) { const a = t * 2 + i * 1.6; ctx.globalAlpha = 0.5 + 0.5 * Math.sin(a); MB.FX.drawStar(ctx, LX(760) - 70 + i * 45, gy - 110 - 100 + Math.sin(i * 3) * 20, 3.5, '#ffffff', a); }
        ctx.globalAlpha = 1; break;
      }
      case 'volcano': {
        const cx = LX(500), cy = gy - 70 - 252;
        for (let i = 0; i < 7; i++) {
          const k = ((t * 0.18 + i / 7) % 1);
          ctx.fillStyle = 'rgba(70,55,60,' + (0.55 * (1 - k)) + ')';
          ctx.beginPath(); ctx.arc(cx + Math.sin(i * 2.1 + t * 0.5) * 20 * k + k * 60, cy - k * 190, 18 + k * 50, 0, Math.PI * 2); ctx.fill();
        }
        const glow = ctx.createRadialGradient(cx, cy, 5, cx, cy, 90); glow.addColorStop(0, 'rgba(255,160,60,' + (0.55 + 0.2 * Math.sin(t * 3)) + ')'); glow.addColorStop(1, 'rgba(255,90,30,0)');
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, 90, 0, Math.PI * 2); ctx.fill();
        break;
      }
    }
    ctx.restore();
  }

  // Underside depth of a platform at absolute x, defined over its ORIGINAL extents.
  function depthAt(s, xa) {
    const t = Math.max(0, Math.min(1, (xa - s.ox) / s.ow));
    const bump = Math.pow(Math.sin(Math.PI * t), 0.65);
    return 12 + bump * (24 + Math.min(14, s.ow * 0.06)) + (hash(Math.floor(xa / 9) + s.id * 50) - 0.5) * 5 * bump;
  }

  function drawPlatformsStatic(c, list) {
    for (const s of (list || solids)) {
      if (s.indestructible || s.col || s.barrel || (!list && s.mover)) continue;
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
    updateMovers();
    updateProps();
    for (const cl of clouds) { cl.x += cl.v + wind * 25; if (cl.x < -170) cl.x = W + 130; if (cl.x > W + 140) { cl.x = -160; cl.y = 120 + Math.random() * 380; } }
    for (let i = 0; i < ambient.length; i++) {
      const a = ambient[i]; a.t += 0.05;
      if (theme.ambient === 'snow') { a.y += 0.5 * a.s + 0.25; a.x += Math.sin(a.t) * 0.35 + 0.15; if (a.y > H) ambient[i] = newAmbient(false); }
      else if (theme.ambient === 'leaf') { a.y += 0.45 * a.s; a.x += Math.sin(a.t * 0.8) * 0.8; if (a.y > map.groundY + 40) ambient[i] = newAmbient(false); }
      else if (theme.ambient === 'ember') { a.y -= 0.6 * a.s + 0.2; a.x += Math.sin(a.t) * 0.4; if (a.y < -10) ambient[i] = newAmbient(false); }
      else if (theme.ambient === 'bird') { a.x += a.v; a.y += Math.sin(a.t * 0.5) * 0.2; if (a.x > W + 40) ambient[i] = newAmbient(false); }
      else if (theme.ambient === 'butterfly') { a.x += Math.cos(a.t * 0.37) * 0.9; a.y += Math.sin(a.t * 0.51) * 0.6; if (a.x < -20) a.x = W + 10; if (a.x > W + 20) a.x = -10; a.y = Math.max(map.groundY - 300, Math.min(map.groundY - 20, a.y)); }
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
    const px = (f) => -BG_MX + cam.x * f, py = (f) => -BG_MY + cam.y * f;
    // Background layers are soft by design: cheap smoothing keeps big downscales fast.
    const q = ctx.imageSmoothingQuality; ctx.imageSmoothingQuality = 'low';
    ctx.drawImage(caches.sky, px(0.85), py(0.85), W + 2 * BG_MX, H + 2 * BG_MY);
    ctx.fillStyle = theme.cloud;
    for (const cl of clouds) if (cl.layer === 0) drawCloud(ctx, cl.x + cam.x * 0.8, cl.y + cam.y * 0.8, cl.s * 0.8);
    ctx.drawImage(caches.mid, px(0.55), py(0.55), W + 2 * BG_MX, H + 2 * BG_MY);
    ctx.imageSmoothingQuality = q;
    drawLandmarksDynamic(ctx, px(0.55), py(0.55));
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
    ctx.fillStyle = theme.lava ? (front ? 'rgba(255,90,20,.6)' : '#ff7a1f') : (front ? 'rgba(40,130,180,.75)' : '#3b9cc4');
    ctx.beginPath(); ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 20) ctx.lineTo(x, base + (front ? 18 : 0) + Math.sin(x * 0.03 + time * (front ? 0.05 : 0.035)) * 3 + Math.sin(x * 0.011 - time * 0.02) * 2);
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = theme.lava ? 'rgba(255,230,140,.85)' : 'rgba(255,255,255,.55)'; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 20) { const y = base + (front ? 18 : 0) + Math.sin(x * 0.03 + time * (front ? 0.05 : 0.035)) * 3 + Math.sin(x * 0.011 - time * 0.02) * 2; if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.stroke();
    ctx.restore();
  }
  function drawTerrain(ctx) {
    ensureCaches();
    drawWater(ctx, false);
    ctx.drawImage(caches.platforms, 0, 0, W, H); // ground + platforms in one cached layer
    drawMovers(ctx);
    // Swaying tall tufts on ground and platforms (animated, so drawn per frame).
    const sw = time / 60;
    ctx.lineCap = 'round';
    const tufts = [];
    for (let x = 24; x < W; x += 83) { const k = colAt(x); if (k && k.y - k.oy < 1.5) tufts.push([x, k.y - 4, 1]); }
    for (const s of solids) {
      if (s.col || s.barrel) continue;
      for (let x = Math.ceil((s.x + 10) / 61) * 61 + 11; x < s.x + s.w - 8; x += 61) tufts.push([x, s.y + 2, 0.7]);
    }
    for (const [x, yy, tall] of tufts) {
      {
        const sway = Math.sin(sw * 2.1 + x * 0.035) * 3.6;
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
  // ------------------------------------------------------------ moving platforms
  // Positions are a pure function of world time, so the aiming guide can predict them.
  function moverOffset(m, t) { const a = (t / m.mper) * Math.PI * 2 + m.mph; return [m.mdx * Math.sin(a), m.mdy * Math.sin(a)]; }
  function placeMover(m, t) { const [ox, oy] = moverOffset(m, t); m.x = m.bx + ox; m.y = m.by + oy; m.ox = m.obx + ox; }
  function updateMovers() {
    for (const m of solids) {
      if (!m.mover) continue;
      const px = m.x, py = m.y;
      placeMover(m, time);
      m.vxm = m.x - px; m.vym = m.y - py;
    }
  }
  function setMoverTime(t) { for (const m of solids) if (m.mover) placeMover(m, t); }
  function hasMovers() { for (const m of solids) if (m.mover) return true; return false; }
  function drawMovers(ctx) {
    const sc = MB.view.scale;
    for (const m of solids) {
      if (!m.mover) continue;
      let spr = moverSprites.get(m);
      if (!spr || spr.sc !== sc) {
        const c = document.createElement('canvas'), lw = m.w + 40, lh = 110;
        c.width = Math.ceil(lw * sc); c.height = Math.ceil(lh * sc);
        const cx = c.getContext('2d');
        cx.setTransform(sc, 0, 0, sc, -(m.bx - 20) * sc, -(m.by - 30) * sc);
        drawPlatformsStatic(cx, [Object.assign({}, m, { x: m.bx, y: m.by, ox: m.obx })]);
        spr = { c, sc, lw, lh }; moverSprites.set(m, spr);
      }
      const ox = m.x - m.bx, oy = m.y - m.by, t = time / 60;
      // Rig: what holds the platform up (balloons, vines, chains, raft floats).
      ctx.save(); ctx.lineCap = 'round';
      if (m.style === 'balloon') {
        [[0.25, '#ff5a6e'], [0.55, '#ffd23f'], [0.8, '#39b6ff']].forEach(([f, col], k) => {
          const bx = m.x + m.w * f, by = m.y - 58 - k % 2 * 10 + Math.sin(t * 2 + k) * 3;
          ctx.strokeStyle = 'rgba(40,40,60,.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(m.x + m.w * f, m.y + 2); ctx.quadraticCurveTo(bx + 4, by + 30, bx, by + 14); ctx.stroke();
          ctx.fillStyle = col; ctx.strokeStyle = '#13213a'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.ellipse(bx, by, 11, 14, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.beginPath(); ctx.ellipse(bx - 4, by - 5, 3, 4.5, -0.4, 0, Math.PI * 2); ctx.fill();
        });
      } else if (m.style === 'vine' || m.style === 'chain') {
        for (const f of [0.15, 0.85]) {
          const x = m.x + m.w * f;
          const topY = Math.max(-10, m.by - (m.mdy || 0) - 240);
          if (m.style === 'vine') { ctx.strokeStyle = '#2e7d22'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, topY); for (let y = topY; y < m.y; y += 20) ctx.lineTo(x + Math.sin(y * 0.08 + t) * 2, y); ctx.lineTo(x, m.y + 2); ctx.stroke(); ctx.fillStyle = '#4fae2c'; for (let y = topY + 20; y < m.y; y += 34) { ctx.beginPath(); ctx.ellipse(x + 5, y, 5, 2.4, 0.5, 0, Math.PI * 2); ctx.fill(); } }
          else { ctx.strokeStyle = '#5a5458'; ctx.lineWidth = 2.4; ctx.setLineDash([5, 3]); ctx.beginPath(); ctx.moveTo(x, topY); ctx.lineTo(x, m.y + 2); ctx.stroke(); ctx.setLineDash([]); }
        }
      } else if (m.style === 'raft') {
        ctx.fillStyle = 'rgba(255,255,255,.5)'; for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.ellipse(m.x + m.w * (0.2 + k * 0.3), m.y + 40 + Math.sin(t * 3 + k) * 2, 12, 3, 0, 0, Math.PI * 2); ctx.fill(); }
      }
      ctx.restore();
      if (m.style === 'raft') {
        // Wooden log raft bobbing on the waves
        const bob = Math.sin(t * 3 + m.bx) * 1.2;
        ctx.save(); ctx.translate(0, bob);
        const n = Math.max(3, Math.round(m.w / 14)), lw = m.w / n;
        for (let k = 0; k < n; k++) {
          const g = ctx.createLinearGradient(0, m.y, 0, m.y + 14); g.addColorStop(0, '#c8955a'); g.addColorStop(1, '#7a4f2a');
          ctx.fillStyle = g; ctx.strokeStyle = '#4a2c14'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.roundRect(m.x + k * lw + 0.5, m.y, lw - 1, 14, 5); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#e3b57a'; ctx.beginPath(); ctx.ellipse(m.x + k * lw + lw / 2, m.y + 3, lw * 0.3, 1.5, 0, 0, Math.PI * 2); ctx.fill();
        }
        ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 2; for (const f of [0.18, 0.82]) { ctx.beginPath(); ctx.moveTo(m.x + m.w * f, m.y - 1); ctx.lineTo(m.x + m.w * f, m.y + 15); ctx.stroke(); }
        ctx.restore();
      } else ctx.drawImage(spr.c, m.bx - 20 + ox, m.by - 30 + oy, spr.lw, spr.lh);
      // Direction hint arrows at the ends of the path
      ctx.save(); ctx.globalAlpha = 0.35; ctx.fillStyle = '#ffffff';
      if (m.mdx) for (const d of [-1, 1]) { const ex = m.bx + m.w / 2 + d * (m.mdx + m.w / 2 + 10), ey = m.by + 8; ctx.beginPath(); ctx.moveTo(ex + d * 7, ey); ctx.lineTo(ex, ey - 5); ctx.lineTo(ex, ey + 5); ctx.closePath(); ctx.fill(); }
      if (m.mdy) for (const d of [-1, 1]) { const ex = m.bx + m.w + 12, ey = m.by + 8 + d * m.mdy; ctx.beginPath(); ctx.moveTo(ex, ey + d * 7); ctx.lineTo(ex - 5, ey); ctx.lineTo(ex + 5, ey); ctx.closePath(); ctx.fill(); }
      ctx.restore();
    }
  }

  // ------------------------------------------------------------ props
  function updateProps() {
    // Barrels and bounce pads settle onto whatever is below them (craters, broken platforms).
    for (let i = solids.length - 1; i >= 0; i--) {
      const b = solids[i]; if (!b.barrel) continue;
      let top = null;
      for (const o of solids) { if (o === b) continue; if (b.x + b.w > o.x + 1 && b.x < o.x + o.w - 1 && o.y >= b.y + b.h - 1 && (top === null || o.y < top)) top = o.y; }
      if (top === null || b.y + b.h < top - 0.5) { b.vy = Math.min(10, (b.vy || 0) + 0.45); b.y += b.vy; if (top !== null && b.y + b.h > top) { b.y = top - b.h; b.vy = 0; } }
      if (b.y > H + 40) solids.splice(i, 1);
    }
    for (let i = springs.length - 1; i >= 0; i--) {
      const sp = springs[i]; sp.squash = Math.max(0, sp.squash - 0.06);
      const top = MB.Physics.surfaceBelow(sp.x + sp.w / 2, sp.y - 6, solids.filter(o => !o.barrel));
      if (top === null || top > sp.y + 0.5) { sp.vy = Math.min(10, sp.vy + 0.45); sp.y += sp.vy; if (top !== null && sp.y > top) { sp.y = top; sp.vy = 0; } }
      if (sp.y > H + 40) springs.splice(i, 1);
    }
  }
  function drawProps(ctx) {
    const t = time / 60;
    for (const b of solids) {
      if (!b.barrel) continue;
      ctx.save(); ctx.translate(b.x, b.y);
      ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.beginPath(); ctx.ellipse(11, 26, 12, 3, 0, 0, Math.PI * 2); ctx.fill();
      const g = ctx.createLinearGradient(0, 0, 22, 0); g.addColorStop(0, '#b3261e'); g.addColorStop(0.35, '#f04a3a'); g.addColorStop(1, '#8f1b16');
      ctx.fillStyle = g; ctx.strokeStyle = '#2a0c0a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(0, 0, 22, 26, 4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#3a3a44'; ctx.fillRect(-1, 4, 24, 3); ctx.fillRect(-1, 19, 24, 3);
      ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.moveTo(11, 8.5); ctx.lineTo(16.5, 17); ctx.lineTo(5.5, 17); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2a0c0a'; ctx.fillRect(10.2, 11, 1.6, 3.4); ctx.fillRect(10.2, 15, 1.6, 1.2);
      ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(4, 2, 3, 22);
      ctx.restore();
    }
    for (const sp of springs) {
      const q = sp.squash, cx = sp.x + sp.w / 2, y = sp.y;
      ctx.save(); ctx.translate(cx, y);
      if (theme.vines || map.theme === 'meadow') {
        // Bouncy mushroom
        ctx.fillStyle = '#f6e7cf'; ctx.strokeStyle = '#7a5a40'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.roundRect(-5, -10 + q * 4, 10, 10 - q * 4, 3); ctx.fill(); ctx.stroke();
        ctx.save(); ctx.translate(0, -10 + q * 4); ctx.scale(1 + q * 0.25, 1 - q * 0.3);
        ctx.fillStyle = '#e8414e'; ctx.strokeStyle = '#6a1a1a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, 0, 18, 11, 0, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fff'; [[-9, -4, 3], [3, -7, 3.4], [11, -3, 2.2]].forEach(([a, b, r]) => { ctx.beginPath(); ctx.arc(a, b, r, 0, Math.PI * 2); ctx.fill(); });
        ctx.restore();
      } else {
        // Coil spring pad
        const h = 12 - q * 6;
        ctx.strokeStyle = '#9aa8b8'; ctx.lineWidth = 2.4; ctx.beginPath();
        for (let i = 0; i <= 6; i++) ctx.lineTo(i % 2 ? 8 : -8, -i * h / 6);
        ctx.stroke();
        ctx.fillStyle = '#ffd23f'; ctx.strokeStyle = '#7a5a10'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.roundRect(-16, -h - 4, 32, 5, 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#5a6a7a'; ctx.fillRect(-12, -2, 24, 3);
      }
      // little arrow hint
      ctx.globalAlpha = 0.55 + 0.45 * Math.sin(t * 4); ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.moveTo(0, -34 - Math.sin(t * 4) * 2); ctx.lineTo(5, -28); ctx.lineTo(-5, -28); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    for (const pr of portals) for (const [end, hue] of [[pr.a, '#b07bff'], [pr.b, '#39d5ff']]) {
      ctx.save(); ctx.translate(end.x, end.y);
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, pr.r + 8); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.45, hue); g.addColorStop(1, 'rgba(40,10,80,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, pr.r + 8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
      for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(0, 0, pr.r - k * 5, t * (3 + k) + k, t * (3 + k) + k + 3.6); ctx.stroke(); }
      ctx.strokeStyle = hue; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(0, 0, pr.r, pr.r * 1.08, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }

  function drawFront(ctx) {
    drawWater(ctx, true);
    if (theme.ambient === 'snow') {
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      for (const a of ambient) { ctx.beginPath(); ctx.arc(a.x, a.y, 1.2 + a.s, 0, Math.PI * 2); ctx.fill(); }
    } else if (theme.ambient === 'ember') {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const a of ambient) { ctx.globalAlpha = 0.5 + 0.5 * Math.sin(a.t * 3); ctx.fillStyle = a.c; ctx.beginPath(); ctx.arc(a.x, a.y, 1 + a.s, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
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
    const saved = { map, theme, solids, clouds, ambient, springs, portals };
    const savedCaches = Object.assign({}, caches);
    for (const k in caches) delete caches[k];
    const savedScale = MB.view.scale;
    load(def);
    const c = canvas.getContext('2d');
    const s = canvas.width / W;
    MB.view.scale = s;
    c.setTransform(s, 0, 0, s, 0, 0);
    cacheScale = s;
    setMoverTime(0); drawBack(c, { x: 0, y: 0 }); drawTerrain(c); drawProps(c); drawFront(c);
    MB.view.scale = savedScale;
    map = saved.map; theme = saved.theme; solids = saved.solids; clouds = saved.clouds; ambient = saved.ambient; springs = saved.springs; portals = saved.portals; groundDirty = true;
    for (const k in caches) delete caches[k];
    Object.assign(caches, savedCaches);
    cacheScale = savedScale;
  }

  MB.World = {
    load, carve, spawnPoint, respawnPoint, update, drawBack, drawTerrain, drawProps, drawFront, renderThumb, colTop,
    get springs() { return springs; }, get portals() { return portals; },
    get time() { return time; }, setMoverTime, hasMovers,
    get wind() { return wind; }, set wind(v) { wind = v; },
    get barrels() { return solids.filter(o => o.barrel); },
    get solids() { return solids; },
    get map() { return map; },
    get theme() { return theme; },
    get friction() { return map ? map.friction : 1; },
    invalidate() { for (const k in caches) delete caches[k]; },
    physicsWorld() { return { solids, friction: map.friction }; }
  };
})(window.MB);
