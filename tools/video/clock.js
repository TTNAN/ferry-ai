// Virtual clock for frame-exact recordings: every frame is a real render at an exact time step,
// so a 60 fps video has 60 distinct, evenly spaced frames per second (no duplicated frames).
// Overrides performance.now / Date.now / rAF / timers, and drives CSS + Web Animations from the same clock.
(() => {
  let vt = 0; const t0 = Date.now();
  let seq = 0; const timers = new Map(); let rafs = [];
  const realPerf = performance.now.bind(performance);
  performance.now = () => vt;
  const RealDate = Date;
  Date.now = () => t0 + vt;
  window.requestAnimationFrame = (cb) => { const id = ++seq; rafs.push([id, cb]); return id; };
  window.cancelAnimationFrame = (id) => { rafs = rafs.filter((r) => r[0] !== id); };
  window.setTimeout = (cb, ms = 0, ...a) => { const id = ++seq; timers.set(id, { at: vt + Math.max(0, +ms || 0), cb, a, every: 0 }); return id; };
  window.setInterval = (cb, ms = 0, ...a) => { const id = ++seq; const every = Math.max(1, +ms || 1); timers.set(id, { at: vt + every, cb, a, every }); return id; };
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(id); };
  const started = new WeakMap();
  function syncAnimations() {
    for (const an of document.getAnimations()) {
      if (!started.has(an)) { started.set(an, vt - (an.currentTime || 0)); an.pause(); }
      const eff = an.effect && an.effect.getComputedTiming ? an.effect.getComputedTiming() : null;
      let t = vt - started.get(an);
      if (eff && isFinite(eff.endTime) && eff.endTime > 0 && t > eff.endTime) t = eff.endTime;
      try { an.currentTime = t; } catch (e) { /* finished */ }
    }
  }
  window.__clock = {
    now: () => vt,
    step(ms) {
      const target = vt + ms;
      for (;;) {
        let next = null;
        for (const [id, t] of timers) if (t.at <= target && (!next || t.at < next[1].at)) next = [id, t];
        if (!next) break;
        const [id, t] = next; vt = Math.max(vt, t.at);
        if (t.every) t.at += t.every; else timers.delete(id);
        try { t.cb(...t.a); } catch (e) { console.error(e); }
      }
      vt = target;
      const list = rafs; rafs = [];
      for (const [, cb] of list) { try { cb(vt); } catch (e) { console.error(e); } }
      syncAnimations();
    },
    real: realPerf,
  };
  document.documentElement && (document.documentElement.style.scrollBehavior = 'auto');
  addEventListener('DOMContentLoaded', () => { document.documentElement.style.scrollBehavior = 'auto'; });
})();
