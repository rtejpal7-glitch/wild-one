// In-game HUD (screen space): health panels, three-card weapon deck, round/score/timer
// medallion, turn banners, notices and indicators. Visual designs follow the existing
// approved components; this module fixes their behaviour and adds transitions.
(function (MB) {
  'use strict';
  const W = MB.VW, H = MB.VH, TAU = Math.PI * 2; // HUD works in screen coordinates
  const FONT = '"Lilita One", "Arial Black", Impact, system-ui, sans-serif';
  let hover = null; // {playerId, index}
  const disp = {};   // per-player smoothed HP values

  function rr(ctx, x, y, w, h, r) {
    const q = Math.min(r, w / 2, h / 2);
    ctx.beginPath(); ctx.moveTo(x + q, y); ctx.arcTo(x + w, y, x + w, y + h, q); ctx.arcTo(x + w, y + h, x, y + h, q);
    ctx.arcTo(x, y + h, x, y, q); ctx.arcTo(x, y, x + w, y, q); ctx.closePath();
  }

  // ------------------------------------------------------------------ health panel
  function healthPanel(ctx, x, y, p, alignRight, G) {
    const w = 286, h = 94, slot = MB.SLOT_COLORS[p.id], accent = slot.accent;
    const d = disp[p.id] || (disp[p.id] = { hp: p.hp, ghost: p.hp, ghostHold: 0 });
    // Smooth the bar; the "ghost" trails behind to show recent damage.
    d.hp += (p.hp - d.hp) * 0.25;
    if (p.hp < d.ghost) { if (d.ghostHold > 0) d.ghostHold--; else d.ghost = Math.max(p.hp, d.ghost - 0.9); }
    else { d.ghost = p.hp; d.ghostHold = 30; }
    if (p.hp < d.lastHp) d.ghostHold = 30;
    d.lastHp = p.hp;
    const isActive = G.phase === 'turn' && G.activeId === p.id;
    const low = p.hp > 0 && p.hp <= 25;
    const pulse = low ? (Math.sin(performance.now() / 160) + 1) / 2 : 0;
    ctx.save();
    rr(ctx, x, y, w, h, 13); ctx.fillStyle = '#18243b'; ctx.fill();
    ctx.lineWidth = isActive ? 2 : 1.2; ctx.strokeStyle = isActive ? accent : '#526078'; ctx.stroke();
    if (low) { ctx.globalAlpha = 0.25 * pulse; rr(ctx, x, y, w, h, 13); ctx.fillStyle = '#ff3b5c'; ctx.fill(); ctx.globalAlpha = 1; }
    rr(ctx, x + 3, y + 3, 5, h - 6, 3); ctx.fillStyle = accent; ctx.fill();
    ctx.globalAlpha = 0.17; rr(ctx, x + 10, y + 3, w - 20, 15, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.globalAlpha = 1;
    // Portrait medallion (only the active player's glows)
    const px = alignRight ? x + w - 42 : x + 42, py = y + 40;
    ctx.shadowColor = isActive ? accent : 'transparent'; ctx.shadowBlur = isActive ? 12 : 0;
    ctx.beginPath(); ctx.arc(px, py, 23, 0, TAU); ctx.fillStyle = '#263653'; ctx.fill();
    ctx.shadowBlur = 0; ctx.lineWidth = isActive ? 3 : 2; ctx.strokeStyle = accent; ctx.stroke();
    MB.Rig.drawPortrait(ctx, p.charId, px, py, 19, { dim: p.hp <= 0 ? 0.55 : 0 });
    // Name, tag, HP value
    const tx = alignRight ? x + w - 72 : x + 72;
    ctx.textAlign = alignRight ? 'right' : 'left';
    ctx.fillStyle = '#f8fbff'; ctx.font = '900 15px ' + FONT; ctx.fillText(MB.CHARACTERS[p.charId].name, tx, y + 22);
    const tag = G.mode === 'cpu' ? (p.isCPU ? 'CPU' : 'YOU') : 'P' + p.id;
    const nameW = ctx.measureText(MB.CHARACTERS[p.charId].name).width;
    ctx.font = '900 9px ' + FONT;
    const tagW = ctx.measureText(tag).width + 10, tagX = alignRight ? tx - nameW - 8 - tagW : tx + nameW + 8;
    rr(ctx, tagX, y + 12, tagW, 13, 6); ctx.fillStyle = accent; ctx.fill();
    ctx.fillStyle = '#0b1a30'; ctx.textAlign = 'center'; ctx.fillText(tag, tagX + tagW / 2, y + 22);
    ctx.textAlign = alignRight ? 'right' : 'left';
    if (low) { ctx.fillStyle = 'rgba(255,113,132,' + (0.6 + 0.4 * pulse) + ')'; ctx.font = '900 10px ' + FONT; ctx.fillText('DANGER', tx, y + 37); }
    if (p.hp <= 0) { ctx.fillStyle = '#ff7184'; ctx.font = '900 10px ' + FONT; ctx.fillText('K.O.', tx, y + 37); }
    // Bar
    const bx = alignRight ? x + 12 : x + 72, by = y + 58, bw = w - 84, bh = 13;
    rr(ctx, bx, by, bw, bh, 7); ctx.fillStyle = '#34415a'; ctx.fill(); ctx.strokeStyle = '#526078'; ctx.lineWidth = 1; ctx.stroke();
    ctx.save(); rr(ctx, bx, by, bw, bh, 7); ctx.clip();
    const ratio = Math.max(0, d.hp / 100), gRatio = Math.max(0, d.ghost / 100);
    const fill = (r0, r1) => alignRight ? [bx + bw * (1 - r1), bw * (r1 - r0)] : [bx + bw * r0, bw * (r1 - r0)];
    if (gRatio > ratio) { const [gx, gw] = fill(ratio, gRatio); ctx.fillStyle = '#fff2c4'; ctx.fillRect(gx, by, gw, bh); }
    if (ratio > 0) {
      const col = ratio > 0.5 ? '#5bf0a5' : ratio > 0.25 ? '#ffd166' : '#ff5368';
      const dark = ratio > 0.5 ? '#16a56b' : ratio > 0.25 ? '#d58b20' : '#c72f52';
      const grad = ctx.createLinearGradient(0, by, 0, by + bh);
      grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.14, col); grad.addColorStop(1, dark);
      const [fx, fw] = fill(0, ratio); ctx.fillStyle = grad; ctx.fillRect(fx, by, fw, bh);
      ctx.globalAlpha = 0.32; ctx.fillStyle = '#fff'; ctx.fillRect(fx, by, fw, 3); ctx.globalAlpha = 1;
    }
    ctx.restore();
    ctx.fillStyle = '#ffffff'; ctx.font = '900 22px ' + FONT; ctx.textAlign = alignRight ? 'left' : 'right';
    ctx.fillText(Math.max(0, Math.ceil(p.hp)) + ' HP', alignRight ? bx : bx + bw, y + 48);
    // Special meter (thin bar under the health bar).
    {
      const max = MB.SPECIAL_METER.max, k = Math.min(1, (p.meter || 0) / max), full = k >= 1;
      const mx = alignRight ? x + 12 : x + 72, my = y + 82, mw = w - 84, mh = 8, t = performance.now();
      rr(ctx, mx, my, mw, mh, 4); ctx.fillStyle = '#2a2140'; ctx.fill();
      if (k > 0) {
        ctx.save(); rr(ctx, mx, my, mw, mh, 4); ctx.clip();
        const g = ctx.createLinearGradient(mx, 0, mx + mw, 0);
        g.addColorStop(0, '#ffb347'); g.addColorStop(0.5, '#ff5fa2'); g.addColorStop(1, '#b07bff');
        ctx.fillStyle = g;
        if (alignRight) ctx.fillRect(mx + mw * (1 - k), my, mw * k, mh); else ctx.fillRect(mx, my, mw * k, mh);
        if (full) { const sx = mx + ((t / 6) % (mw + 60)) - 30; const sg = ctx.createLinearGradient(sx - 20, 0, sx + 20, 0); sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,.8)'); sg.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = sg; ctx.fillRect(mx, my, mw, mh); }
        ctx.restore();
      }
      if (full) { ctx.save(); ctx.shadowColor = '#ffd34d'; ctx.shadowBlur = 8 + 4 * Math.sin(t / 150); rr(ctx, mx, my, mw, mh, 4); ctx.strokeStyle = '#ffe680'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore(); }
      ctx.font = '900 9px ' + FONT; ctx.textBaseline = 'middle';
      ctx.textAlign = alignRight ? 'right' : 'left';
      const label = p.specialArmed ? '★ ' + MB.SPECIALS[p.charId].name.toUpperCase() + ' ARMED' : full ? (MB.Touch && MB.Touch.enabled() ? '★ SPECIAL READY — TAP ★' : '★ SPECIAL READY — PRESS F') : 'SPECIAL ' + Math.floor(k * 100) + '%';
      ctx.fillStyle = full ? '#ffe680' : '#b8a8d8';
      ctx.fillText(label, alignRight ? mx + mw : mx, my - 5);
      ctx.textBaseline = 'alphabetic';
    }
    const tags = [];
    if (p.shieldHits > 0) tags.push(['◆ SHIELD ×' + p.shieldHits, '#7de3ff']);
    if (p.status && p.status.burn > 0 && p.hp > 0) tags.push(['🔥 BURNING ' + p.status.burn, '#ff9a3d']);
    if (p.status && (p.status.frozen > 0 || (p.status.frozenActive && G.activeId === p.id && G.phase === 'turn')) && p.hp > 0) tags.push(['❄ FROZEN', '#9fe8ff']);
    if (tags.length) {
      ctx.font = '900 10px ' + FONT; ctx.textAlign = alignRight ? 'right' : 'left';
      let tx2 = alignRight ? bx + bw : bx;
      for (const [txt, col] of tags) { ctx.fillStyle = col; ctx.fillText(txt, tx2, y + 48); const tw = ctx.measureText(txt).width + 8; tx2 += alignRight ? -tw : tw; }
    }
    ctx.restore(); ctx.textAlign = 'left';
  }

  // ------------------------------------------------------------------ weapon deck
  const CARD = { selW: 77, selH: 99.4, sideW: 67.2, sideH: 86.8, off: 44.1, sideDy: 5.6, selDy: -2.8, tilt: 0.14 };
  function deckCenter(p) { return { x: p.id === 1 ? 126 : W - 126, y: 160 }; }
  // Single source of truth for card positions; used by drawing AND hit-testing.
  function deckLayout(p) {
    const c = deckCenter(p);
    const order = p.recent.filter((i, k, a) => i >= 0 && i < MB.WEAPONS.length && a.indexOf(i) === k);
    for (let i = 0; i < MB.WEAPONS.length; i++) if (!order.includes(i)) order.push(i);
    const flank = order.filter(i => i !== p.weaponIndex);
    const out = [];
    if (flank[0] !== undefined) out.push({ index: flank[0], slot: 'left', cx: c.x - CARD.off, cy: c.y + CARD.sideDy, w: CARD.sideW, h: CARD.sideH, angle: -CARD.tilt });
    if (flank[1] !== undefined) out.push({ index: flank[1], slot: 'right', cx: c.x + CARD.off, cy: c.y + CARD.sideDy, w: CARD.sideW, h: CARD.sideH, angle: CARD.tilt });
    out.push({ index: p.weaponIndex, slot: 'center', cx: c.x, cy: c.y + CARD.selDy, w: CARD.selW, h: CARD.selH, angle: 0 });
    return out; // painter's order: side cards first, selected card last (in front)
  }
  function hitDeck(p, x, y) {
    const cards = deckLayout(p).slice().reverse(); // front-most first
    for (const c of cards) {
      const dx = x - c.cx, dy = y - c.cy, cs = Math.cos(-c.angle), sn = Math.sin(-c.angle);
      const lx = dx * cs - dy * sn, ly = dx * sn + dy * cs;
      if (Math.abs(lx) <= c.w / 2 && Math.abs(ly) <= c.h / 2) return c.index;
    }
    return null;
  }

  function weaponCard(ctx, p, card, hovered, dim) {
    const { index } = card, sel = card.slot === 'center';
    const w = card.w, h = card.h, r = 9.1, x = -w / 2, y = -h / 2;
    const ammo = p.ammo[index] || 0;
    ctx.save();
    ctx.translate(card.cx, card.cy); ctx.rotate(card.angle);
    const hs = hovered ? 1.06 : 1; ctx.scale(hs, hs);
    ctx.globalAlpha = dim ? 0.62 : 1;
    ctx.shadowColor = sel ? 'rgba(0,18,45,.48)' : 'rgba(0,12,30,.38)'; ctx.shadowBlur = sel ? 9.8 : 6.3; ctx.shadowOffsetY = sel ? 4.9 : 3.5;
    rr(ctx, x, y, w, h, r);
    const bg = ctx.createLinearGradient(0, y, 0, y + h);
    if (sel) { bg.addColorStop(0, '#20dfff'); bg.addColorStop(0.48, '#087de8'); bg.addColorStop(1, '#0751b5'); }
    else if (card.slot === 'left') { bg.addColorStop(0, '#ff765c'); bg.addColorStop(0.55, '#ed423e'); bg.addColorStop(1, '#a92239'); }
    else { bg.addColorStop(0, '#a15bff'); bg.addColorStop(0.55, '#7439e9'); bg.addColorStop(1, '#4525a7'); }
    ctx.fillStyle = bg; ctx.fill();
    ctx.shadowColor = 'transparent';
    if (sel && !dim) { ctx.save(); ctx.shadowColor = 'rgba(36,243,255,.75)'; ctx.shadowBlur = 10; ctx.lineWidth = 3.15; ctx.strokeStyle = '#24f3ff'; ctx.stroke(); ctx.restore(); }
    else { ctx.lineWidth = sel ? 3.15 : 2.8; ctx.strokeStyle = sel ? '#24f3ff' : '#172b4b'; ctx.stroke(); }
    rr(ctx, x + 3.5, y + 3.5, w - 7, h - 7, 6.3); ctx.lineWidth = sel ? 1.26 : 0.84; ctx.strokeStyle = sel ? 'rgba(255,255,255,.72)' : 'rgba(255,255,255,.34)'; ctx.stroke();
    ctx.save(); rr(ctx, x + 4.9, y + 4.9, w - 9.8, h - 9.8, 5.6); ctx.clip();
    const shine = ctx.createLinearGradient(0, y + 4, 0, y + h * 0.55);
    shine.addColorStop(0, 'rgba(255,255,255,.24)'); shine.addColorStop(0.4, 'rgba(255,255,255,.06)'); shine.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = shine; ctx.fillRect(x + 3.5, y + 3.5, w - 7, h * 0.58); ctx.restore();
    const stripH = sel ? 24.5 : 21.7, stripY = y + h - stripH;
    ctx.beginPath(); ctx.roundRect(x + 1.4, stripY, w - 2.8, stripH - 1.4, [0, 0, 7, 7]);
    const strip = ctx.createLinearGradient(0, stripY, 0, y + h); strip.addColorStop(0, '#18365d'); strip.addColorStop(1, '#0c1d3b');
    ctx.fillStyle = strip; ctx.fill();
    // Weapon art (object-fit: contain)
    const img = MB.Assets.image(MB.WEAPONS[index].icon);
    if (MB.Assets.ready(img)) {
      const box = (sel ? 57.4 : 50.4) * 1.24, sc = Math.min(box / img.naturalWidth, box / img.naturalHeight);
      ctx.save(); ctx.shadowColor = 'rgba(4,12,28,.35)'; ctx.shadowBlur = 3; ctx.shadowOffsetY = 1.5;
      if (ammo <= 0) ctx.globalAlpha *= 0.45;
      ctx.drawImage(img, -img.naturalWidth * sc / 2, y + (h - stripH) * 0.52 - img.naturalHeight * sc / 2, img.naturalWidth * sc, img.naturalHeight * sc);
      ctx.restore();
    }
    // Ammo counter (live)
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 ' + (sel ? 16.1 : 14) + 'px ' + FONT;
    const ammoY = stripY + stripH * 0.49, txt = ammo > 0 ? String(ammo) : 'EMPTY';
    const tw = ctx.measureText(txt).width, iconS = sel ? 13.2 : 11.2, gap = sel ? 4.2 : 3.2;
    const gw = (ammo > 0 ? iconS + gap : 0) + tw, cx0 = sel ? 0 : (card.slot === 'left' ? -w * 0.12 : w * 0.12);
    if (ammo > 0) {
      const ai = MB.Assets.image(MB.WEAPONS[index].ammoIcon);
      if (MB.Assets.ready(ai)) { const s2 = Math.min(iconS / ai.naturalWidth, iconS / ai.naturalHeight); ctx.drawImage(ai, cx0 - gw / 2 + iconS / 2 - ai.naturalWidth * s2 / 2, ammoY - ai.naturalHeight * s2 / 2, ai.naturalWidth * s2, ai.naturalHeight * s2); }
    }
    if (ammo <= 0) { ctx.font = '900 ' + (sel ? 12 : 10) + 'px ' + FONT; ctx.fillStyle = '#ff8a9a'; }
    else ctx.fillStyle = '#ffffff';
    ctx.fillText(txt, cx0 - gw / 2 + (ammo > 0 ? iconS + gap : 0) + tw / 2, ammoY);
    // Hotkey number badge (1-7 select directly)
    ctx.font = '900 10px ' + FONT; ctx.fillStyle = 'rgba(8,24,52,.75)';
    ctx.beginPath(); ctx.arc(x + 9, y + 9, 6.5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e6f6ff'; ctx.fillText(String(index + 1), x + 9, y + 9.5);
    if (sel) {
      ctx.beginPath(); ctx.moveTo(-6.3, y + h - 0.7); ctx.lineTo(0, y + h + 4.9); ctx.lineTo(6.3, y + h - 0.7); ctx.closePath();
      ctx.fillStyle = '#24eaff'; ctx.fill(); ctx.lineWidth = 1.05; ctx.strokeStyle = '#e9ffff'; ctx.stroke();
    }
    ctx.restore();
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  // Gold card shown in front of the deck while a special attack is armed.
  function specialCard(ctx, p, c) {
    const sp = MB.SPECIALS[p.charId], w = 84, h = 108, x = c.x - w / 2, y = c.y - 3 - h / 2, t = performance.now();
    ctx.save();
    ctx.translate(c.x, c.y); ctx.scale(1 + 0.03 * Math.sin(t / 160), 1 + 0.03 * Math.sin(t / 160)); ctx.translate(-c.x, -c.y);
    ctx.shadowColor = 'rgba(255,211,77,.9)'; ctx.shadowBlur = 18;
    rr(ctx, x, y, w, h, 10);
    const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#fff3a0'); g.addColorStop(0.45, '#ffc22e'); g.addColorStop(1, '#d4740e');
    ctx.fillStyle = g; ctx.fill(); ctx.shadowBlur = 0;
    ctx.lineWidth = 3; ctx.strokeStyle = '#fffbe0'; ctx.stroke();
    ctx.save(); rr(ctx, x, y, w, h, 10); ctx.clip();
    const sx = x - 40 + ((t / 5) % (w + 80)); const sg = ctx.createLinearGradient(sx - 20, 0, sx + 20, 0); sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,.6)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sg; ctx.fillRect(x, y, w, h); ctx.restore();
    const img = MB.Assets.image(sp.held.src);
    if (MB.Assets.ready(img)) { const box = 62, sc = Math.min(box / img.naturalWidth, box / img.naturalHeight); ctx.drawImage(img, c.x - img.naturalWidth * sc / 2, y + 40 - img.naturalHeight * sc / 2, img.naturalWidth * sc, img.naturalHeight * sc); }
    ctx.beginPath(); ctx.roundRect(x + 2, y + h - 30, w - 4, 28, [0, 0, 8, 8]); ctx.fillStyle = '#5a2a08'; ctx.fill();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffe680';
    const words = sp.name.toUpperCase().split(' ');
    ctx.font = '900 10px ' + FONT;
    if (words.length > 1) { ctx.fillText(words[0], c.x, y + h - 22); ctx.fillText(words.slice(1).join(' '), c.x, y + h - 10); } else ctx.fillText(words[0], c.x, y + h - 16);
    ctx.font = '900 11px ' + FONT; ctx.fillStyle = '#5a2a08'; ctx.fillText('★ SPECIAL ★', c.x, y + 9);
    ctx.restore(); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  function deck(ctx, p, G) {
    const targets = deckLayout(p);
    // Smooth slot transitions: each weapon card eases from its old slot to its new one.
    const A = p.deckAnim || (p.deckAnim = {});
    const isActive = G.phase === 'turn' && G.activeId === p.id;
    const dim = !isActive && G.phase !== 'intro';
    const drawList = targets.map(t => {
      const a = A[t.index] || (A[t.index] = { cx: t.cx, cy: t.cy, w: t.w, h: t.h, angle: t.angle });
      const k = 0.28;
      a.cx += (t.cx - a.cx) * k; a.cy += (t.cy - a.cy) * k; a.w += (t.w - a.w) * k; a.h += (t.h - a.h) * k; a.angle += (t.angle - a.angle) * k;
      return Object.assign({}, t, { cx: a.cx, cy: a.cy, w: a.w, h: a.h, angle: a.angle });
    });
    for (const c of drawList) weaponCard(ctx, p, c, isActive && hover && hover.playerId === p.id && hover.index === c.index && c.slot !== 'center', dim);
    if (p.specialArmed) specialCard(ctx, p, deckCenter(p));
    if (isActive && !p.isCPU) {
      const c = deckCenter(p);
      ctx.font = '900 10px ' + FONT; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(10,25,50,.55)';
      const touch = MB.Touch && MB.Touch.enabled();
      const label = touch ? 'TAP A CARD OR ◀ ▶ TO SWITCH' + (p.meter >= MB.SPECIAL_METER.max ? ' · ★ SPECIAL' : '') : 'Q / 1-7 SWITCH · TAB ARSENAL' + (p.meter >= MB.SPECIAL_METER.max ? ' · F SPECIAL' : '');
      const tw = ctx.measureText(label).width + 14;
      rr(ctx, c.x - tw / 2, c.y + 60, tw, 15, 7.5); ctx.fill();
      ctx.fillStyle = '#e6f6ff'; ctx.fillText(label, c.x, c.y + 71); ctx.textAlign = 'left';
    }
  }

  // ------------------------------------------------------------------ round HUD
  function roundHud(ctx, G) {
    const hudX = W / 2, hudY = 79;
    ctx.save();
    ctx.translate(hudX, hudY); ctx.scale(0.6, 0.6); ctx.translate(-hudX, -hudY);
    const frame = MB.Assets.image('assets/ui/round-score-frame.svg');
    if (MB.Assets.ready(frame)) ctx.drawImage(frame, hudX - 220, hudY - 65, 440, 180);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 42px ' + FONT; ctx.lineWidth = 3.2; ctx.strokeStyle = 'rgba(5,25,58,.7)';
    ctx.strokeText(String(G.score[1]), hudX - 120, hudY + 10); ctx.fillStyle = '#f7fcff'; ctx.fillText(String(G.score[1]), hudX - 120, hudY + 10);
    ctx.strokeText(String(G.score[2]), hudX + 120, hudY + 10); ctx.fillStyle = '#fff7f5'; ctx.fillText(String(G.score[2]), hudX + 120, hudY + 10);
    ctx.font = '900 17px ' + FONT; ctx.fillStyle = '#f8fbff'; ctx.fillText('ROUND', hudX - 14, hudY - 31);
    ctx.font = '900 19px ' + FONT; ctx.fillStyle = '#ffd34e'; ctx.fillText(String(G.round), hudX + 42, hudY - 31);
    // Active player's portrait in the medallion
    const act = G.active();
    if (act) {
      const slot = MB.SLOT_COLORS[act.id];
      MB.Rig.drawPortrait(ctx, act.charId, hudX, hudY + 17, 30, {});
      ctx.beginPath(); ctx.arc(hudX, hudY + 17, 30, 0, TAU); ctx.lineWidth = 4; ctx.strokeStyle = slot.accent; ctx.stroke();
    }
    // Circular countdown
    const tx = hudX, ty = hudY + 78, tr = 28.5;
    const running = G.phase === 'turn';
    const remaining = Math.max(0, Math.min(1, G.turnTime / G.turnLimit));
    const secs = Math.max(0, Math.ceil(G.turnTime / 1000));
    const urgent = running && G.turnTime <= 3000;
    const col = remaining <= 0.25 ? '#ef4444' : remaining <= 0.5 ? '#f59e0b' : (act ? MB.SLOT_COLORS[act.id].deep : '#0b7fd0');
    ctx.beginPath(); ctx.arc(tx, ty, tr, -Math.PI / 2, -Math.PI / 2 + TAU * remaining);
    ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.strokeStyle = running ? col : 'rgba(120,135,160,.7)'; ctx.stroke();
    const pulse = urgent ? 1 + 0.12 * Math.abs(Math.sin(performance.now() / 120)) : 1;
    ctx.save(); ctx.translate(tx, ty + 1); ctx.scale(pulse, pulse);
    ctx.fillStyle = urgent ? '#d41f3a' : '#172b45'; ctx.font = '900 21px ' + FONT;
    ctx.fillText(G.phase === 'resolving' || G.phase === 'roundEnding' ? '··' : secs + 's', 0, 0);
    ctx.restore();
    ctx.restore(); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  // ------------------------------------------------------------------ world-space overlays
  function worldOverlays(ctx, G) {
    const now = performance.now();
    for (const p of G.players) {
      if (p.hp <= 0) continue;
      const cx = p.x + p.w / 2;
      const isActive = G.phase === 'turn' && G.activeId === p.id;
      if (isActive) {
        const bob = Math.sin(now / 180) * 3, ty = p.y - 34 + bob, col = MB.SLOT_COLORS[p.id].accent;
        ctx.save();
        ctx.fillStyle = col; ctx.strokeStyle = '#132440'; ctx.lineWidth = 2.2; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(cx, ty + 9); ctx.lineTo(cx - 8, ty - 2); ctx.lineTo(cx + 8, ty - 2); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      if (p.notice) {
        ctx.save();
        ctx.font = '900 11px ' + FONT; ctx.textAlign = 'center';
        const tw = ctx.measureText(p.notice).width + 14, ny = p.y - (isActive ? 52 : 34);
        rr(ctx, cx - tw / 2, ny - 11, tw, 16, 8); ctx.fillStyle = 'rgba(14,26,48,.82)'; ctx.fill();
        ctx.fillStyle = p.notice.includes('AMMO') && p.notice.includes('OUT') ? '#ff9aa8' : '#fff7d6'; ctx.fillText(p.notice, cx, ny + 1);
        ctx.restore();
      }
    }
  }

  // Trajectory guide (dotted arc + impact marker + blast radius), drawn in world space.
  function trajectory(ctx, G) {
    const p = G.active();
    if (!p || G.phase !== 'turn' || p.hp <= 0 || p.firedThisTurn) return;
    const mode = MB.Settings.get().guide;
    if (mode === 'off') return;
    if (p.isCPU) return;
    const pr = MB.Combat.preview(p, G);
    const pts = pr.sim.pts, col = MB.SLOT_COLORS[p.id].accent;
    const crazy = pr.weapon.type === 'crazy' && pr.sim.firstBounce > 0;
    let maxN = mode === 'short' ? Math.min(pts.length, 2 * 26) : pts.length;
    if (crazy) maxN = Math.min(maxN, pr.sim.firstBounce + 2);
    ctx.save();
    ctx.setLineDash([5, 7]); ctx.lineDashOffset = -performance.now() / 40;
    ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(19,33,58,.35)';
    const brk = new Set(pr.sim.breaks || []);
    ctx.beginPath(); ctx.moveTo(pts[0], pts[1] + 1.5); for (let i = 2; i < maxN; i += 2) { if (brk.has(i)) ctx.moveTo(pts[i], pts[i + 1] + 1.5); else ctx.lineTo(pts[i], pts[i + 1] + 1.5); } ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.globalAlpha = 0.9;
    ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); for (let i = 2; i < maxN; i += 2) { if (brk.has(i)) ctx.moveTo(pts[i], pts[i + 1]); else ctx.lineTo(pts[i], pts[i + 1]); } ctx.stroke();
    ctx.setLineDash([]);
    if (pr.sim.end.type === 'split' && pr.sim.last) {
      // Banana Barrage: show where the five bananas will fly after the split.
      ctx.setLineDash([3, 6]); ctx.lineWidth = 1.6; ctx.strokeStyle = '#ffe680';
      for (const ch of MB.Combat.splitChildren(pr.sim.last)) {
        const r = MB.Physics.simulate(ch, MB.World.solids, G.players.filter(q => q.id !== p.id && q.hp > 0), 300);
        ctx.beginPath(); ctx.moveTo(r.pts[0], r.pts[1]); for (let i = 2; i < r.pts.length; i += 2) ctx.lineTo(r.pts[i], r.pts[i + 1]); ctx.stroke();
        if (r.end.type !== 'out') { ctx.beginPath(); ctx.arc(r.end.x, r.end.y, 5, 0, TAU); ctx.stroke(); }
      }
      ctx.setLineDash([]);
    } else if (crazy) {
      // Unpredictable after the first bounce: show a wobbling question mark.
      const qx = pts[pr.sim.firstBounce], qy = pts[pr.sim.firstBounce + 1] - 16 + Math.sin(performance.now() / 150) * 2;
      ctx.font = '900 20px ' + FONT; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = '#13213a'; ctx.strokeText('?', qx, qy); ctx.fillStyle = '#ff9ad5'; ctx.fillText('?', qx, qy);
    } else if (mode === 'full') {
      const b = pr.sim.bounces;
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < b.length; i += 2) { ctx.beginPath(); ctx.arc(b[i], b[i + 1], 2.6, 0, TAU); ctx.fill(); }
      const e = pr.sim.end;
      if (e.type !== 'out' && e.type !== 'timeout') {
        const hit = e.type === 'hit';
        ctx.globalAlpha = 0.16; ctx.fillStyle = hit ? '#ef4444' : '#f59e0b';
        ctx.beginPath(); ctx.arc(e.x, e.y, Math.max(pr.weapon.radius, pr.weapon.type === 'hive' ? 34 : pr.weapon.type === 'napalm' ? pr.weapon.patchW / 2 : 0), 0, TAU); ctx.fill();
        ctx.globalAlpha = 0.55; ctx.strokeStyle = hit ? '#ef4444' : '#f59e0b'; ctx.lineWidth = 1.5; ctx.setLineDash([3, 4]);
        ctx.beginPath(); ctx.arc(e.x, e.y, Math.max(pr.weapon.radius, pr.weapon.type === 'hive' ? 34 : pr.weapon.type === 'napalm' ? pr.weapon.patchW / 2 : 0), 0, TAU); ctx.stroke(); ctx.setLineDash([]);
        ctx.globalAlpha = 0.95; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(e.x, e.y, 9, 0, TAU); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(e.x - 14, e.y); ctx.lineTo(e.x + 14, e.y); ctx.moveTo(e.x, e.y - 14); ctx.lineTo(e.x, e.y + 14); ctx.stroke();
      }
    }
    // Aim angle readout near the muzzle
    ctx.globalAlpha = 0.9; ctx.font = '900 10px ' + FONT; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(14,26,48,.7)'; rr(ctx, pts[0] - 15 + p.facing * 14, pts[1] - 22, 30, 13, 6.5); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(Math.round(p.aim) + '°', pts[0] + p.facing * 14, pts[1] - 12);
    ctx.restore();
  }

  // ------------------------------------------------------------------ banners
  function banner(ctx, G) {
    const b = G.banner;
    if (!b) return;
    const k = b.t / b.life;
    const inT = Math.min(1, b.t / 220), outT = k > 0.8 ? (1 - k) / 0.2 : 1;
    const ease = 1 - Math.pow(1 - inT, 3);
    ctx.save();
    ctx.globalAlpha = Math.max(0, outT);
    const y = b.big ? H * 0.42 : 232;
    const sc = b.big ? 0.6 + ease * 0.4 + (b.fight ? Math.sin(Math.min(1, b.t / 300) * Math.PI) * 0.15 : 0) : 1;
    ctx.translate(W / 2 + (b.big ? 0 : (1 - ease) * -60), y); ctx.scale(sc, sc);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const size = b.big ? 64 : 30;
    ctx.font = '900 ' + size + 'px ' + FONT;
    if (!b.big) {
      const tw = ctx.measureText(b.text).width + 48;
      rr(ctx, -tw / 2, -size * 0.75, tw, size * 1.5, size * 0.75);
      const g = ctx.createLinearGradient(0, -size, 0, size); g.addColorStop(0, 'rgba(24,46,86,.92)'); g.addColorStop(1, 'rgba(12,24,48,.92)');
      ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = G.active() ? MB.SLOT_COLORS[G.active().id].accent : '#39d5ff'; ctx.stroke();
    }
    ctx.lineJoin = 'round'; ctx.lineWidth = b.big ? 10 : 0; ctx.strokeStyle = '#13213a';
    if (b.big) ctx.strokeText(b.text, 0, 0);
    const g2 = ctx.createLinearGradient(0, -size / 2, 0, size / 2);
    g2.addColorStop(0, '#fffbe6'); g2.addColorStop(0.5, b.fight ? '#ffd34d' : '#ffffff'); g2.addColorStop(1, b.fight ? '#ff8a1f' : '#cfe9ff');
    ctx.fillStyle = b.big ? g2 : '#ffffff'; ctx.fillText(b.text, 0, b.big ? 0 : 2);
    if (b.sub) { const sy = b.big ? size * 0.75 : size * 1.05; ctx.font = '900 ' + (b.big ? 18 : 13) + 'px ' + FONT; ctx.lineWidth = 5; ctx.strokeStyle = '#13213a'; ctx.strokeText(b.sub, 0, sy); ctx.fillStyle = '#ffd34d'; ctx.fillText(b.sub, 0, sy); }
    ctx.restore();
  }

  // Wind pill under the round medallion: arrows show direction and strength.
  function windHud(ctx, G) {
    const max = MB.World.map && MB.World.map.wind;
    if (!max) return;
    const w = MB.World.wind, n = Math.round(Math.abs(w) / max * 3), x = W / 2, y = 157;
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    rr(ctx, x - 52, y - 10, 104, 20, 10); ctx.fillStyle = 'rgba(14,26,48,.82)'; ctx.fill(); ctx.strokeStyle = '#3b5684'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.font = '900 10px ' + FONT; ctx.fillStyle = '#a9bdd8'; ctx.fillText('WIND', x - 30, y + 1);
    const col = n >= 3 ? '#ff8a5c' : n === 2 ? '#ffd34d' : '#7de3ff';
    if (n === 0) { ctx.fillStyle = '#e6f6ff'; ctx.fillText('CALM', x + 14, y + 1); }
    else {
      const dir = Math.sign(w), t = performance.now() / 300;
      for (let i = 0; i < n; i++) {
        const ax = x + 2 + i * 13 * dir + (dir < 0 ? 26 : 0) + Math.sin(t + i) * 1.2;
        ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(ax + dir * 6, y); ctx.lineTo(ax - dir * 2, y - 6); ctx.lineTo(ax - dir * 2, y + 6); ctx.closePath(); ctx.fill();
      }
    }
    ctx.restore(); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  // Screen-space announcements (e.g. meteor showers), stacked under the scoreboard.
  const toasts = [];
  function toast(text, color) { toasts.push({ text, color: color || '#ffffff', t: 0 }); }
  function drawToasts(ctx) {
    let y = 196;
    for (let i = toasts.length - 1; i >= 0; i--) {
      const q = toasts[i]; q.t += 16.7;
      if (q.t > 2200) { toasts.splice(i, 1); continue; }
      const a = q.t < 200 ? q.t / 200 : q.t > 1800 ? (2200 - q.t) / 400 : 1;
      ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '900 22px ' + FONT; ctx.lineJoin = 'round'; ctx.lineWidth = 6; ctx.strokeStyle = '#13213a';
      ctx.strokeText(q.text, W / 2, y); ctx.fillStyle = q.color; ctx.fillText(q.text, W / 2, y);
      ctx.restore(); y += 28;
    }
  }

  function draw(ctx, G) {
    drawToasts(ctx);
    if (G.mode === 'demo') return;
    windHud(ctx, G);
    healthPanel(ctx, 14, 12, G.players[0], false, G);
    healthPanel(ctx, W - 300, 12, G.players[1], true, G);
    deck(ctx, G.players[0], G); deck(ctx, G.players[1], G);
    roundHud(ctx, G);
    banner(ctx, G);
  }

  // Mouse support for the quick-select deck (canvas coordinates are logical units).
  function pointer(x, y, click, G) {
    hover = null;
    if (G.mode === 'demo' || G.phase !== 'turn') return false;
    const p = G.active();
    if (!p || p.isCPU) return false;
    const idx = hitDeck(p, x, y);
    if (idx === null) return false;
    hover = { playerId: p.id, index: idx };
    if (click) {
      if (MB.Game.selectWeapon(p, idx, 'mouse')) MB.Audio.play('uiMove');
    }
    return true;
  }

  MB.HUD = { draw, toast, worldOverlays, trajectory, pointer, deckLayout, hitDeck, resetRound() { for (const k in disp) delete disp[k]; } };
})(window.MB);
