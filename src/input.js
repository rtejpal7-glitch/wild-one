// Keyboard (and touch) input manager.
// - Uses KeyboardEvent.code, so Shift/CapsLock/layout never break bindings.
// - Exactly one context receives key presses at a time: 'game', 'arsenal' or 'menu'.
//   This prevents menus from leaking keys into gameplay and vice versa.
// - Held actions (movement/aim) are polled; edge actions (jump/fire/switch) are queued
//   and consumed inside the fixed simulation step so each press acts exactly once.
(function (MB) {
  'use strict';
  const held = new Set();          // physical codes currently down
  const virtualHeld = new Set();   // actions held through touch controls
  const codeToActions = Object.create(null);
  let context = 'menu';
  const handlers = Object.create(null);
  let gameQueue = [];

  for (const action in MB.BINDINGS) {
    for (const code of MB.BINDINGS[action]) (codeToActions[code] = codeToActions[code] || []).push(action);
  }
  const HOLD_ACTIONS = new Set(['left', 'right', 'aimUp', 'aimDown', 'down']);

  function isFormField(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
  }

  function onKeyDown(e) {
    const actions = codeToActions[e.code] || [];
    // Global, context-free shortcuts.
    if (e.ctrlKey && e.code === 'KeyI') { e.preventDefault(); dispatch('help', e); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return; // leave browser shortcuts alone
    const inField = isFormField(e.target);

    if (context === 'game') {
      // Gameplay owns these keys: stop page scrolling, focus moves and button activation.
      if (actions.length || e.code === 'Tab') e.preventDefault();
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
      held.add(e.code);
      if (e.repeat) return;
      for (const a of actions) {
        if (a === 'down') { gameQueue.push('downPress'); continue; } // quick taps still count
        if (HOLD_ACTIONS.has(a)) continue;
        if (a === 'pause' || a === 'help' || a === 'mute' || a === 'arsenal') dispatch(a, e);
        else gameQueue.push(a);
      }
      return;
    }
    // Menus and the arsenal: never record held movement, so the character cannot
    // start running when a menu closes.
    if (inField && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) return; // sliders keep native left/right
    if (e.code.startsWith('Arrow') || e.code === 'Space' || e.code === 'Backspace') e.preventDefault();
    if (e.repeat && !e.code.startsWith('Arrow')) return;
    const h = handlers[context];
    if (h) {
      const consumed = h(actions, e);
      if (consumed) { e.preventDefault(); return; }
    }
    for (const a of actions) if (a === 'mute' || a === 'help') dispatch(a, e);
  }
  function onKeyUp(e) { held.delete(e.code); }
  function clearHeld() { held.clear(); virtualHeld.clear(); gameQueue = []; }

  function dispatch(action, e) {
    const g = handlers.global;
    if (g) g(action, e);
  }

  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', clearHeld);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearHeld(); });

  MB.Input = {
    setContext(c) {
      if (c === context) return;
      context = c;
      clearHeld();
    },
    getContext() { return context; },
    on(ctx, fn) { handlers[ctx] = fn; },
    isHeld(action) {
      if (context !== 'game') return false;
      if (virtualHeld.has(action)) return true;
      if (virtualHeld.has(action)) return true;
      const codes = MB.BINDINGS[action];
      for (let i = 0; i < codes.length; i++) if (held.has(codes[i])) return true;
      return false;
    },
    consume() { const q = gameQueue; gameQueue = []; return q; },
    clear: clearHeld,
    // Touch controls
    setVirtual(action, down) {
      if (context !== 'game') return;
      if (HOLD_ACTIONS.has(action)) { if (down) virtualHeld.add(action); else virtualHeld.delete(action); }
      else if (action === 'jump') { if (down) { virtualHeld.add('jump'); gameQueue.push('jump'); } else virtualHeld.delete('jump'); }
      else if (down) {
        if (action === 'arsenal' || action === 'pause') dispatch(action);
        else gameQueue.push(action);
      }
    }
  };
})(window.MB);
