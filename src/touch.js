// Optional on-screen touch controls. They feed the same action system as the keyboard.
(function (MB) {
  'use strict';
  let root;
  const BTNS = [
    { a: 'left', label: '◀', cls: 'l1' }, { a: 'right', label: '▶', cls: 'l2' }, { a: 'jump', label: '▲', cls: 'l3' }, { a: 'down', label: '▼', cls: 'l4' },
    { a: 'aimUp', label: 'AIM ▲', cls: 'r1' }, { a: 'aimDown', label: 'AIM ▼', cls: 'r2' }, { a: 'fire', label: 'FIRE', cls: 'r3 fire' },
    { a: 'nextWeapon', label: 'Q', cls: 'r4' }, { a: 'arsenal', label: '☰', cls: 'r5' }, { a: 'pause', label: 'II', cls: 'r6' }, { a: 'special', label: '★', cls: 'r7' }
  ];
  function build() {
    root = document.getElementById('touch');
    for (const b of BTNS) {
      const el = document.createElement('button');
      el.type = 'button'; el.className = 'tbtn ' + b.cls; el.textContent = b.label; el.setAttribute('aria-label', b.a);
      const down = (e) => { e.preventDefault(); el.classList.add('down'); MB.Input.setVirtual(b.a, true); };
      const up = (e) => { e.preventDefault(); el.classList.remove('down'); MB.Input.setVirtual(b.a, false); };
      el.addEventListener('pointerdown', down); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', up);
      root.appendChild(el);
    }
    refresh();
  }
  function refresh() {
    if (!root) return;
    const mode = MB.Settings.get().touch;
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    root.classList.toggle('enabled', mode === 'on' || (mode === 'auto' && coarse));
  }
  function update() { if (root) root.classList.toggle('active', MB.Input.getContext() === 'game'); }
  MB.Touch = { build, refresh, update };
})(window.MB);
