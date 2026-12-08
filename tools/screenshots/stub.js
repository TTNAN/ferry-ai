// Minimal chrome.* stub so the built popup runs in a plain page for screenshots and smoke tests.
// Configure with window.__FERRY_STUB = { lang, theme, tab: {url,title}, storage: {...}, takeAway: {...} } before load.
(() => {
  const cfg = window.__FERRY_STUB || {};
  const store = JSON.parse(JSON.stringify(cfg.storage || {}));
  const pick = (keys) => {
    if (keys == null) return { ...store };
    const ks = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
    const out = {};
    for (const k of ks) if (k in store) out[k] = store[k];
    return out;
  };
  const ev = () => ({ addListener() {}, removeListener() {} });
  window.__sent = [];
  window.chrome = {
    runtime: {
      id: 'ferry-stub',
      getManifest: () => ({ version: cfg.version || '0.1.0' }),
      getURL: (p) => p.replace(/^\//, ''),
      sendMessage: async (m) => { window.__sent.push(m); return { ok: true }; },
      onMessage: ev(), onInstalled: ev(), onStartup: ev(),
    },
    storage: {
      local: {
        get: async (k) => pick(k),
        set: async (o) => { Object.assign(store, o); },
        remove: async (k) => { for (const x of [].concat(k)) delete store[x]; },
      },
      onChanged: ev(),
    },
    tabs: {
      query: async () => [{ id: 7, url: cfg.tab?.url, title: cfg.tab?.title }],
      sendMessage: async (_id, m) => {
        window.__sent.push(m);
        if (m.type === 'ferry:take-away') { await new Promise((r) => setTimeout(r, cfg.takeDelay || 0)); return cfg.takeAway; }
        if (m.type === 'ferry:continue') return { ok: true, archiveUploaded: true, promptPlaced: true, formatUsed: 'zip' };
        return { ok: false };
      },
      create: async () => ({ id: 8 }),
      onUpdated: ev(),
    },
    i18n: { getUILanguage: () => cfg.uiLang || 'zh-CN' },
    commands: { getAll: async () => [{ name: 'ferry-go', shortcut: cfg.shortcut ?? 'Alt+Shift+F' }] },
    contextMenus: { create() {}, removeAll: async () => {}, onClicked: ev() },
  };
  // webextension-polyfill calls chrome.* callback-style: answer both ways.
  const wrap = (obj) => {
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === 'function' && !k.startsWith('add') && !k.startsWith('remove') || k === 'removeAll' || k === 'remove') {
        obj[k] = (...args) => {
          const cb = typeof args[args.length - 1] === 'function' ? args.pop() : null;
          const r = Promise.resolve(v(...args));
          if (cb) { r.then((x) => cb(x)); return undefined; }
          return r;
        };
      } else if (v && typeof v === 'object') wrap(v);
    }
  };
  wrap(window.chrome.storage); wrap(window.chrome.tabs); wrap(window.chrome.commands);
  window.chrome.runtime.sendMessage = ((f) => (...a) => { const cb = typeof a[a.length - 1] === 'function' ? a.pop() : null; const r = f(...a); if (cb) { r.then(cb); return; } return r; })(window.chrome.runtime.sendMessage);
  window.__store = store;
})();
