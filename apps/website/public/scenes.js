// Ferry · scroll scenes: relay, receipt gathering, chart harbours, mobile download, active nav. All optional enhancement.
(function () {
  'use strict';
  var reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var io = 'IntersectionObserver' in window;

  // 03 Relay: the boat hands the context from stop to stop; the window shows what each AI did.
  var relay = document.querySelector('[data-relay]');
  if (relay) {
    var stops = Array.prototype.slice.call(relay.querySelectorAll('.rl-stop'));
    var panes = Array.prototype.slice.call(relay.querySelectorAll('.rl-pane'));
    var doneP = relay.querySelector('.rl-done');
    var cur = 0, timer = 0, touched = false, visible = false;
    var show = function (i) {
      cur = i;
      stops.forEach(function (b, k) { b.setAttribute('aria-selected', String(k === i)); b.classList.toggle('past', k < i); });
      panes.forEach(function (p, k) { p.classList.toggle('on', k === i); });
      relay.style.setProperty('--stop', String(i));
      if (doneP) doneP.style.strokeDashoffset = String(1 - [0.0, 0.5, 1][i]);
    };
    var loop = function () { clearTimeout(timer); if (touched || reduced || !visible) return; timer = setTimeout(function () { show((cur + 1) % stops.length); loop(); }, 3600); };
    stops.forEach(function (b, k) {
      b.addEventListener('click', function () { touched = true; show(k); });
      b.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        var n = (k + (e.key === 'ArrowRight' ? 1 : stops.length - 1)) % stops.length; stops[n].focus(); stops[n].click();
      });
    });
    show(0);
    if (io) new IntersectionObserver(function (en) { visible = en[0].isIntersecting; loop(); }, { threshold: 0.4 }).observe(relay);
  }

  // 04 Receipt: the dots that stand for messages and files gather into the rows when the panel comes into view.
  var gather = document.querySelector('[data-gather]');
  if (gather) {
    if (!io || reduced) gather.classList.add('in');
    else new IntersectionObserver(function (en, o) { if (en[0].isIntersecting) { gather.classList.add('in'); o.disconnect(); } }, { threshold: 0.35 }).observe(gather);
  }

  // 06 Chart: a harbour opens its row in the list next to it (the list is the accessible way in too).
  var ports = Array.prototype.slice.call(document.querySelectorAll('.c-port'));
  var pick = function (id, scroll) {
    ports.forEach(function (p) { p.classList.toggle('on', p.dataset.port === id); p.setAttribute('aria-pressed', String(p.dataset.port === id)); });
    document.querySelectorAll('[data-pm]').forEach(function (d) { var on = d.dataset.pm === id; d.open = on; d.classList.toggle('hl', on); if (on && scroll && matchMedia('(max-width: 900px)').matches) d.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' }); });
  };
  ports.forEach(function (p) { p.addEventListener('click', function () { pick(p.dataset.port, true); }); });
  document.querySelectorAll('[data-pm]').forEach(function (d) { d.addEventListener('toggle', function () { if (d.open) ports.forEach(function (p) { p.classList.toggle('on', p.dataset.port === d.dataset.pm); }); }); });
  if (ports.length) pick('chatgpt', false);

  // 07 Mobile: share or copy the install link instead of pretending a phone can install it.
  var share = document.querySelector('[data-share]');
  if (share && navigator.share) {
    share.hidden = false;
    share.addEventListener('click', function () { navigator.share({ title: share.dataset.shareTitle, url: share.dataset.shareUrl }).catch(function () {}); });
  }
  document.querySelectorAll('[data-copy]').forEach(function (b) {
    b.addEventListener('click', function () {
      var t = b.dataset.copy, old = b.textContent;
      var ok = function () { b.textContent = (document.documentElement.lang || '').indexOf('zh') === 0 ? '已复制' : 'Copied'; setTimeout(function () { b.textContent = old; }, 1600); };
      if (navigator.clipboard) navigator.clipboard.writeText(t).then(ok, ok); else ok();
    });
  });

  // Nav: a light mark on the section in view.
  var links = Array.prototype.slice.call(document.querySelectorAll('.nav a[href*="#"]'));
  if (io && links.length) {
    var map = {};
    links.forEach(function (a) { var id = a.getAttribute('href').split('#')[1]; var el = id && document.getElementById(id); if (el) map[id] = a; });
    Object.keys(map).forEach(function (id) {
      new IntersectionObserver(function (en) { en.forEach(function (e) { map[id].classList.toggle('here', e.isIntersecting); }); }, { rootMargin: '-45% 0px -50% 0px' }).observe(document.getElementById(id));
    });
  }
})();
