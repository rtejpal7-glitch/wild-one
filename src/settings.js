// Persistent player settings (volume, accessibility, match options).
(function (MB) {
  'use strict';
  const KEY = 'milo-bao-settings-v1';
  let s = Object.assign({}, MB.DEFAULT_SETTINGS);
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) Object.assign(s, JSON.parse(raw));
  } catch (e) { /* storage may be unavailable (private mode, file://) */ }

  MB.Settings = {
    get() { return s; },
    set(key, value) {
      s[key] = value;
      try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* ignore */ }
      if (MB.Audio) MB.Audio.applyVolumes();
      if (MB.Touch) MB.Touch.refresh();
    }
  };
})(window.MB);
