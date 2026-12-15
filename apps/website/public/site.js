// Progressive enhancement only: every page reads fine without this file.
(() => {
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // (early.js already set the js class and a saved theme before first paint.)
  const toggle = document.querySelector('[data-theme-toggle]');
  if (toggle) {
    toggle.hidden = false;
    // Deep Ocean → Morning Voyage → follow the system → Deep Ocean.
    const order = ['dark', 'light', 'system'];
    const label = () => { const t = root.dataset.theme || 'dark'; toggle.dataset.mode = t; toggle.setAttribute('aria-label', toggle.dataset['label' + t[0].toUpperCase() + t.slice(1)] || t); };
    const resolve = (t) => (t === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : t);
    label();
    toggle.addEventListener('click', () => {
      const t = order[(order.indexOf(root.dataset.theme || 'dark') + 1) % order.length];
      root.dataset.theme = t;
      root.dataset.themeResolved = resolve(t);
      try { localStorage.setItem('ferry-theme', t); } catch { /* private mode */ }
      label();
    });
    matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (root.dataset.theme === 'system') root.dataset.themeResolved = resolve('system'); });
  }

  // The voyage layer (harbours, boat) belongs to the hero; hide it once the hero has scrolled away.
  const voyage = document.querySelector('[data-voyage]');
  const hero = document.querySelector('.hero');
  if (voyage && hero && 'IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => voyage.classList.toggle('away', e.intersectionRatio < 0.35), { threshold: [0, 0.35, 1] }).observe(hero);
  }

  // Header hairline once the page scrolls.
  const top = document.querySelector('[data-top]');
  const onScroll = () => top && top.classList.toggle('scrolled', scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Highlight the download for this browser; all three stay available.
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'edge' : /Firefox\//.test(ua) ? 'firefox' : /Chrome\//.test(ua) ? 'chrome' : '';
  if (browser) document.querySelector(`[data-browser="${browser}"]`)?.classList.add('rec-on');

  // Close the mobile menu after picking a link.
  document.querySelectorAll('.menu-p a').forEach((a) => a.addEventListener('click', () => a.closest('details')?.removeAttribute('open')));

  // ---------------- interactive demo ----------------
  const stage = document.querySelector('[data-demo]');
  if (!stage) return;
  const names = {};
  stage.querySelectorAll('select option').forEach((o) => (names[o.value] = o.textContent));
  const src = stage.querySelector('[data-demo-src]');
  const dst = stage.querySelector('[data-demo-dst]');
  const go = stage.querySelector('[data-demo-go]');
  const replay = stage.querySelector('[data-demo-replay]');
  const steps = [...stage.querySelectorAll('.d-steps li')];
  const boat = stage.querySelector('.r-boat');
  const wake = stage.querySelector('.r-wake');
  const receipt = document.querySelector('[data-demo-receipt]');
  const composerText = stage.querySelector('[data-demo-composer] p');
  const baseText = composerText ? composerText.textContent : '';
  const srcLogo = src.closest('.sel').querySelector('img');
  const dstLogo = dst.closest('.sel').querySelector('img');

  // Point on the route's quadratic curve.
  const at = (f) => {
    const u = 1 - f;
    const x = u * u * 46 + 2 * u * f * 160 + f * f * 274;
    const y = u * u * 74 + 2 * u * f * -18 + f * f * 74;
    const dx = 2 * u * (160 - 46) + 2 * f * (274 - 160);
    const dy = 2 * u * (-18 - 74) + 2 * f * (74 - -18);
    return { x, y, a: (Math.atan2(dy, dx) * 180) / Math.PI };
  };
  let pos = 0, raf = 0, running = false, timers = [], autoplayed = false, userTouched = false;
  const place = (f, t = 0) => {
    const p = at(f);
    const bob = reduced ? 0 : Math.sin(t / 500) * 1.4;
    boat.setAttribute('transform', `translate(${p.x.toFixed(1)} ${(p.y - 6 + bob).toFixed(1)}) rotate(${(p.a * 0.35).toFixed(1)})`);
    wake.style.strokeDashoffset = String(1 - f);
  };
  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const sailTo = (to, ms) => new Promise((res) => {
    if (reduced) { pos = to; place(pos); return res(); }
    const from = pos, t0 = performance.now();
    const tick = (now) => {
      const k = Math.min(1, (now - t0) / ms);
      pos = from + (to - from) * ease(k);
      place(pos, now);
      if (k < 1) raf = requestAnimationFrame(tick); else res();
    };
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
  });
  const wait = (ms) => new Promise((r) => timers.push(setTimeout(r, reduced ? 0 : ms)));
  const mark = (i, cls) => steps.forEach((s, k) => s.classList.toggle(cls, cls === 'done' ? k <= i : k === i));

  function reset() {
    timers.forEach(clearTimeout); timers = [];
    cancelAnimationFrame(raf);
    running = false; pos = 0; place(0);
    stage.classList.remove('done');
    steps.forEach((s) => s.classList.remove('on', 'done'));
    go.hidden = false; replay.hidden = true;
    if (receipt) receipt.open = false;
  }
  async function run() {
    if (running) return;
    reset();
    running = true;
    go.hidden = true;
    mark(0, 'on'); await sailTo(0.3, 900); mark(0, 'done'); await wait(150);
    mark(1, 'on'); await sailTo(0.65, 900); steps[1].classList.add('done'); await wait(150);
    mark(2, 'on'); await sailTo(1, 900); steps.forEach((s) => { s.classList.remove('on'); s.classList.add('done'); });
    stage.classList.add('done');
    replay.hidden = false;
    running = false;
    if (receipt) receipt.open = true;
  }
  function relabel() {
    const s = src.value, d = dst.value === s ? [...dst.options].find((o) => o.value !== s).value : dst.value;
    dst.value = d;
    [...dst.options].forEach((o) => (o.disabled = o.value === s));
    srcLogo.src = `/platforms/${s}.png`;
    dstLogo.src = `/platforms/${d}.png`;
    if (composerText) composerText.textContent = baseText.replace(/ChatGPT/g, names[s]);
    reset();
  }
  stage.classList.add('js-on');
  place(0);
  relabel();
  go.addEventListener('click', () => { userTouched = true; run(); });
  replay.addEventListener('click', () => { userTouched = true; run(); });
  src.addEventListener('change', () => { userTouched = true; relabel(); });
  dst.addEventListener('change', () => { userTouched = true; relabel(); });
  // Play once by itself when the demo scrolls into view, unless the visitor already took over.
  if ('IntersectionObserver' in window && !reduced) {
    new IntersectionObserver((entries, obs) => {
      if (entries.some((e) => e.isIntersecting) && !autoplayed && !userTouched) { autoplayed = true; obs.disconnect(); setTimeout(() => !userTouched && run(), 600); }
    }, { threshold: 0.5 }).observe(stage);
  }
})();
