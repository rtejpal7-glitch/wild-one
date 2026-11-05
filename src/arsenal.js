// Full arsenal panel (DOM overlay). Shows every weapon with art, ammo and stats.
// It reads and writes the same player state as the quick-select deck, so the two
// can never disagree. While open it owns the keyboard ('arsenal' input context).
(function (MB) {
  'use strict';
  let panel, grid, label, open = false, focus = 0, owner = null;

  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }

  function build() {
    panel = document.getElementById('arsenalPanel');
    grid = document.getElementById('arsenalGrid');
    label = document.getElementById('arsenalPlayerLabel');
    document.getElementById('arsenalClose').addEventListener('click', () => { MB.Audio.play('uiBack'); close(); });
    MB.WEAPONS.forEach((w, i) => {
      const card = el('button', 'weapon-card');
      card.type = 'button'; card.tabIndex = -1; card.dataset.index = i;
      card.innerHTML =
        '<span class="wc-key">' + (i + 1) + '</span><span class="wc-tag">EQUIPPED</span>' +
        '<img src="' + w.icon + '" alt="">' +
        '<span class="weapon-name">' + w.name + '</span>' +
        '<span class="weapon-ammo"><img src="' + w.ammoIcon + '" alt=""><b>0</b></span>' +
        '<span class="weapon-desc">' + w.desc + '</span>' +
        '<span class="wc-stats">' + ['power', 'blast', 'range'].map(k => '<span class="wc-stat"><i>' + k + '</i><span class="bar"><span style="width:' + Math.round(w.stats[k] * 100) + '%"></span></span></span>').join('') + '</span>';
      card.addEventListener('click', () => equip(i));
      card.addEventListener('mouseenter', () => { focus = i; refresh(); });
      grid.appendChild(card);
    });
    panel.addEventListener('pointerdown', e => e.stopPropagation());
  }

  function canUse() {
    const G = MB.Game, p = G.active();
    return G.mode !== 'demo' && G.phase === 'turn' && p && !p.isCPU && p.hp > 0 && !p.firedThisTurn && !G.paused;
  }

  function openPanel() {
    if (!canUse()) { if (MB.Game.phase === 'turn' && MB.Game.active().isCPU) MB.Audio.play('empty'); return; }
    owner = MB.Game.active();
    focus = owner.weaponIndex;
    open = true;
    panel.classList.add('visible');
    MB.Input.setContext('arsenal');
    MB.Audio.play('uiSelect');
    refresh();
  }
  function close() {
    if (!open) return;
    open = false; owner = null;
    panel.classList.remove('visible');
    if (document.activeElement && panel.contains(document.activeElement)) document.activeElement.blur();
    if (MB.Input.getContext() === 'arsenal') MB.Input.setContext('game');
  }
  function toggle() { if (open) { MB.Audio.play('uiBack'); close(); } else openPanel(); }

  function equip(i) {
    if (!canUse() || !owner) return;
    MB.Game.selectWeapon(owner, i, 'arsenal');
    MB.Audio.play('uiSelect');
    close();
  }

  function refresh() {
    if (!panel) return;
    const p = owner || MB.Game.active();
    if (!p) return;
    label.textContent = MB.CHARACTERS[p.charId].name + ' · ←/→ browse · Enter or click to equip · 1-3 quick pick · Esc/Tab close';
    grid.querySelectorAll('.weapon-card').forEach(card => {
      const i = +card.dataset.index;
      card.classList.toggle('selected', p.weaponIndex === i);
      card.classList.toggle('keyboard-focused', focus === i);
      card.classList.toggle('empty', p.ammo[i] <= 0);
      card.setAttribute('aria-pressed', p.weaponIndex === i ? 'true' : 'false');
      card.setAttribute('aria-label', MB.WEAPONS[i].name + ', ammo ' + p.ammo[i]);
      card.querySelector('.weapon-ammo b').textContent = p.ammo[i] > 0 ? p.ammo[i] + ' left' : 'EMPTY';
    });
  }

  // Keyboard while the arsenal is open. Returns true when a key was consumed.
  MB.Input.on('arsenal', (actions, e) => {
    const n = MB.WEAPONS.length;
    const code = e.code;
    if (code === 'ArrowLeft' || code === 'ArrowUp') { focus = (focus - 1 + n) % n; MB.Audio.play('uiMove'); refresh(); return true; }
    if (code === 'ArrowRight' || code === 'ArrowDown') { focus = (focus + 1) % n; MB.Audio.play('uiMove'); refresh(); return true; }
    if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') { equip(focus); return true; }
    if (actions.includes('weapon1')) { equip(0); return true; }
    if (actions.includes('weapon2')) { equip(1); return true; }
    if (actions.includes('weapon3')) { equip(2); return true; }
    if (code === 'Escape' || code === 'Tab' || code === 'KeyE') { MB.Audio.play('uiBack'); close(); return true; }
    return true; // swallow everything else so nothing leaks into gameplay
  });

  // Close automatically if the turn moves on while the panel is open.
  function update() {
    if (open && (!canUse() || MB.Game.active() !== owner)) close();
  }

  MB.Arsenal = { build, open: openPanel, close, toggle, refresh, update, isOpen: () => open };
})(window.MB);
