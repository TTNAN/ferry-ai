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

})();
