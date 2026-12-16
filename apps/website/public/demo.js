// Ferry · interactive transfer demo. Sample data only: never reads the visitor's chats, never calls an AI.
(function () {
  'use strict';
  var stage = document.querySelector('[data-demo]');
  var dataEl = document.querySelector('[data-demo-data]');
  if (!stage || !dataEl) return;
  var D = JSON.parse(dataEl.textContent);
  var reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (s, r) { return (r || stage).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || stage).querySelectorAll(s)); };
  var tabs = $$('.mode', document);
  var go = $('[data-demo-go]'), pauseB = $('[data-demo-pause]'), replay = $('[data-demo-replay]');
  var steps = $$('.d-steps li');
  var srcBody = $('[data-src-body]'), srcFiles = $('[data-src-files]');
  var atts = $('[data-demo-atts]'), prompt = $('[data-demo-prompt]');
  var receipt = document.querySelector('[data-demo-receipt]');
  var lane = $('.d-lane'), done = $('.d-done'), boat = $('.d-boat'), dots = $$('.d-dots circle'), ring = $('.d-ring');
  var L = lane.getTotalLength();
  var mode = D.modes[0], run = 0, paused = false, resumeWaiters = [], userTouched = false, autoplayed = false;
  function fill(t, m) {
    return t.replace(/\{src\}/g, D.names[m.src]).replace(/\{dst\}/g, D.names[m.dst]).replace(/\{n\}/g, m.msgs);
  }
  function icon() { return '<svg class="ic" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>'; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function url(sel, id) {
    var el = $(sel); var host = { chatgpt: 'chatgpt.com', claude: 'claude.ai/new', gemini: 'gemini.google.com/app', deepseek: 'chat.deepseek.com', kimi: 'www.kimi.com', grok: 'grok.com', doubao: 'www.doubao.com/chat', yuanbao: 'yuanbao.tencent.com/chat' }[id] || id;
    el.innerHTML = '<span class="pl" style="width:18px;height:18px"><img src="/platforms/' + id + '.png" alt="" width="12" height="12"></span><span>' + esc(host) + '</span>';
  }
  // Boat and context dots on the route; f in [0,1].
  function place(f, t) {
    var p = lane.getPointAtLength(f * L), q = lane.getPointAtLength(Math.min(L, f * L + 1));
    var a = Math.atan2(q.y - p.y, q.x - p.x) * 57.3;
    var bob = reduced ? 0 : Math.sin(t / 420) * 1.2;
    boat.setAttribute('transform', 'translate(' + p.x.toFixed(1) + ' ' + (p.y - 2 + bob).toFixed(1) + ') rotate(' + (a * 0.35).toFixed(1) + ')');
    done.style.strokeDashoffset = String(1 - f);
    dots.forEach(function (d, i) {
      var lag = 0.03 + i * 0.022, g = f - lag;
      if (g <= 0 || f === 0) { d.style.opacity = '0'; return; }
      var pt = lane.getPointAtLength(g * L);
      d.setAttribute('cx', (pt.x + Math.sin(i * 2.3 + t / 300) * 2).toFixed(1));
      d.setAttribute('cy', (pt.y + Math.cos(i * 1.7 + t / 350) * 2).toFixed(1));
      d.style.opacity = String(Math.min(1, g * 6) * (0.45 + (i % 3) * 0.2) * (f >= 1 ? 0 : 1));
    });
  }
  function hold() { return paused ? new Promise(function (r) { resumeWaiters.push(r); }) : Promise.resolve(); }
  function wait(ms, my) {
    return new Promise(function (res, rej) {
      var left = reduced ? 0 : ms, last = performance.now();
      (function tick(now) {
        if (my !== run) return rej('stale');
        if (!paused) left -= (now || performance.now()) - last;
        last = now || performance.now();
        if (left <= 0) return res();
        requestAnimationFrame(tick);
      })(last);
    });
  }
  function sail(from, to, ms, my) {
    return new Promise(function (res, rej) {
      if (reduced) { place(to, 0); return res(); }
      var el = 0, last = performance.now();
      (function tick(now) {
        if (my !== run) return rej('stale');
        if (!paused) el += now - last;
        last = now;
        var k = Math.min(1, el / ms), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        place(from + (to - from) * e, now);
        if (k < 1) requestAnimationFrame(tick); else res();
      })(last);
    });
  }
  function setStep(i, cls) { steps.forEach(function (s, k) { s.classList.toggle('on', cls === 'on' && k === i); if (cls === 'done' && k <= i) s.classList.add('done'); }); }
  function render() {
    var m = mode;
    stage.dataset.modeCur = m.id;
    url('[data-url-src]', m.src); url('[data-url-dst]', m.dst);
    steps[0].textContent = fill(D.t.read, m); steps[1].textContent = D.t.pack.replace('{n}', m.files.length); steps[2].textContent = fill(D.t.sail, m); steps[3].textContent = D.t.place; steps[4].textContent = D.t.check;
    var earlier = srcBody.querySelector('.earlier'); if (earlier) earlier.remove();
    if (m.earlier) { var e = document.createElement('div'); e.className = 'earlier'; e.textContent = D.t.earlier.replace('{n}', m.earlier); srcBody.insertBefore(e, srcBody.firstChild); }
    srcFiles.innerHTML = m.files.map(function (f) { return '<div class="file" data-st="' + f[1] + '">' + icon() + '<span>' + esc(f[0]) + '</span><i class="fs"></i></div>'; }).join('');
    atts.innerHTML = m.placed.map(function (n) { return '<div class="att">' + icon() + '<span>' + esc(n) + '</span></div>'; }).join('');
    prompt.textContent = fill(m.format === 'paste' ? D.t.promptText : D.t.prompt, m);
    receipt.querySelector('[data-r-chip]').className = 'chip ' + m.chip[0];
    receipt.querySelector('[data-r-chip]').textContent = m.chip[1];
    receipt.querySelector('[data-r-head]').textContent = fill(m.head, m);
    receipt.querySelector('[data-r-lines]').innerHTML = m.lines.map(function (l) { return '<li>' + esc(fill(l, m)) + '</li>'; }).join('');
    receipt.querySelector('[data-r-note]').textContent = m.note;
  }
  function reset() {
    run++; paused = false; resumeWaiters.splice(0).forEach(function (r) { r(); });
    stage.classList.remove('done', 'running', 'sent');
    receipt.classList.remove('open');
    steps.forEach(function (s) { s.classList.remove('on', 'done'); });
    $$('.msg', srcBody).forEach(function (x) { x.classList.remove('scan', 'read'); });
    go.hidden = false; pauseB.hidden = true; replay.hidden = true; pauseB.textContent = D.t.pause;
    ring.classList.remove('pulse');
    place(0, 0);
  }
  async function play() {
    reset();
    var my = run;
    stage.classList.add('running'); go.hidden = true; pauseB.hidden = reduced;
    try {
      setStep(0, 'on');
      var msgs = $$('.msg', srcBody);
      for (var i = 0; i < msgs.length; i++) { msgs[i].classList.add('scan'); await wait(260, my); msgs[i].classList.remove('scan'); msgs[i].classList.add('read'); }
      setStep(0, 'done'); setStep(1, 'on');
      var fl = $$('.file', srcFiles);
      for (var j = 0; j < fl.length; j++) { fl[j].classList.add('packing'); await wait(320, my); fl[j].classList.remove('packing'); fl[j].classList.add('packed'); }
      setStep(1, 'done'); setStep(2, 'on');
      await sail(0, 1, 2200, my);
      ring.classList.add('pulse');
      setStep(2, 'done'); setStep(3, 'on');
      stage.classList.add('done');
      await wait(700, my);
      setStep(3, 'done'); setStep(4, 'on');
      receipt.classList.add('open');
      await wait(300, my);
      setStep(4, 'done');
      stage.classList.remove('running'); pauseB.hidden = true; replay.hidden = false;
    } catch (e) { /* replaced by a newer run */ }
  }
  tabs.forEach(function (b) {
    b.addEventListener('click', function () {
      userTouched = true;
      tabs.forEach(function (x) { x.setAttribute('aria-selected', String(x === b)); });
      mode = D.modes.filter(function (m) { return m.id === b.dataset.mode; })[0];
      reset(); render();
    });
  });
  go.addEventListener('click', function () { userTouched = true; play(); });
  replay.addEventListener('click', function () { userTouched = true; play(); });
  pauseB.addEventListener('click', function () {
    userTouched = true;
    paused = !paused;
    pauseB.textContent = paused ? D.t.resume : D.t.pause;
    stage.classList.toggle('paused', paused);
    if (!paused) resumeWaiters.splice(0).forEach(function (r) { r(); });
  });
  $('[data-demo-send]').addEventListener('click', function () {
    if (!stage.classList.contains('done')) return;
    stage.classList.add('sent');
    receipt.querySelector('[data-r-note]').textContent = D.t.sent;
  });
  // Pick a route on the chart. Only the sample conversation is used.
  const from = document.querySelector('[data-end=from]');
  const to = document.querySelector('[data-end=to]');
  const trip = document.querySelector('[data-trial]');
  let pair = [from.value, to.value];
  function changeRoute(changed) {
    if (from.value === to.value) {
      if (changed === from) to.value = pair[0];
      else from.value = pair[1];
    }
    pair = [from.value, to.value];
    [from, to].forEach((field, i) => {
      field.closest('label').querySelector('img').src = '/platforms/' + field.value + '.png';
      document.querySelector(i ? '[data-destination]' : '[data-origin]').textContent = D.names[field.value];
    });
    D.modes[0].src = from.value;
    D.modes[0].dst = to.value;
    tabs[0].click();
  }
  from.onchange = () => changeRoute(from);
  to.onchange = () => changeRoute(to);
  document.querySelector('.reverse').onclick = () => {
    [from.value, to.value] = [to.value, from.value];
    changeRoute();
  };
  trip.onclick = () => {
    changeRoute();
    play();
  };
  stage.classList.add('js-on');
  reset(); render();
  // Play once when the demo scrolls into view, unless the visitor has already taken over.
  if ('IntersectionObserver' in window && !reduced) {
    new IntersectionObserver(function (en, obs) {
      if (en.some(function (e) { return e.isIntersecting; }) && !autoplayed && !userTouched) { autoplayed = true; obs.disconnect(); setTimeout(function () { if (!userTouched) play(); }, 500); }
    }, { threshold: 0.45 }).observe(stage);
  }
  window.__ferryDemo = { play: play, mode: function (id) { var b = tabs.filter(function (x) { return x.dataset.mode === id; })[0]; if (b) b.click(); } };
})();
