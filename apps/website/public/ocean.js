/*
 * Ferry · Deep Ocean Voyage — the living sea behind the website.
 *
 * One full-screen WebGL fragment shader draws a calm night ocean (summed directional
 * waves, normals, Fresnel sky reflection, moon glint, fog toward the horizon), the
 * digital layer that follows the real wave height (contour lines, a sparse chart grid
 * that fades with distance), the route between two AI "harbours", the context particles
 * that ride it, the boat's wake and the arrival ripples. The boat itself is an SVG that
 * JavaScript places on the same wave function, so it floats, rolls and pitches with the
 * water it sits on. Harbours are real buttons positioned over their world positions.
 *
 * Quality: high / medium / low (internal resolution, wave count, route samples,
 * particles), chosen from the device and lowered automatically if frames run long.
 * Pauses when the tab is hidden; renders one still frame for prefers-reduced-motion;
 * recovers from a lost WebGL context; without WebGL the page keeps its static art.
 * No dependencies, no network requests, no tracking.
 */
(function () {
  'use strict';
  var canvas = document.querySelector('[data-ocean]');
  if (!canvas) return;
  var root = document.documentElement;
  var reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var boatEl = document.querySelector('[data-boat]');
  var harbourEls = Array.prototype.slice.call(document.querySelectorAll('[data-harbour]'));
  var legEl = document.querySelector('[data-leg]');

  // ------------------------------------------------------------------ world
  // Harbours on the water (x, z): near ones are the voyage's stops, far ones wait on the horizon.
  var HARBOURS = {
    chatgpt: [-3.2, -7.5], claude: [3.4, -9.0], gemini: [-1.2, -15.0], deepseek: [6.8, -17.5],
    kimi: [-8.5, -20.0], grok: [11.0, -26.0], doubao: [-13.5, -27.5], yuanbao: [2.5, -31.0]
  };
  // Portrait phones: the same harbours pulled closer together and nearer the camera, so the voyage
  // sits large in the lower part of the screen under the headline instead of shrinking to the horizon.
  var HARBOURS_WIDE = JSON.parse(JSON.stringify(HARBOURS));
  var HARBOURS_TALL = {
    chatgpt: [-1.05, -5.2], claude: [1.0, -6.4], gemini: [-0.3, -9.5], deepseek: [1.9, -11.5],
    kimi: [-3.2, -13.0], grok: [4.4, -17.0], doubao: [-5.5, -18.5], yuanbao: [0.8, -21.0]
  };
  var layout = 'wide';
  var IDS = Object.keys(HARBOURS);
  var WAVES = [ // direction(x,z), wavelength-ish k, speed w, amplitude
    [0.95, 0.31, 0.62, 0.92, 0.055], [-0.42, 0.91, 1.04, 1.21, 0.032], [0.71, -0.70, 1.73, 1.58, 0.018],
    [0.18, 0.98, 2.61, 2.02, 0.010], [-0.88, -0.47, 3.4, 2.4, 0.006], [0.55, 0.83, 4.7, 2.9, 0.004]
  ];
  function waveH(x, z, t, n) {
    var h = 0;
    for (var i = 0; i < n; i++) { var w = WAVES[i]; h += w[4] * Math.sin((w[0] * x + w[1] * z) * w[2] + t * w[3]); }
    return h;
  }

  // ------------------------------------------------------------------ quality
  var TIERS = {
    high: { scale: 1.0, dprMax: 1.5, waves: 6, route: 28, parts: 14 },
    medium: { scale: 0.75, dprMax: 1.25, waves: 4, route: 18, parts: 9 },
    low: { scale: 0.55, dprMax: 1.0, waves: 3, route: 10, parts: 5 }
  };
  var tierName = (function () {
    var q = new URLSearchParams(location.search).get('quality');
    if (q && TIERS[q]) return q;
    var small = Math.min(screen.width, screen.height) < 700;
    var cores = navigator.hardwareConcurrency || 4;
    return small || cores <= 4 ? 'medium' : 'high';
  })();

  // ------------------------------------------------------------------ shader
  var VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  function fs(t) {
    return [
      '#extension GL_OES_standard_derivatives : enable',
      'precision highp float;',
      '#define NW ' + t.waves, '#define NR ' + t.route, '#define NP ' + t.parts,
      'uniform vec2 uRes;uniform float uCamX,uTime,uLight,uDawn,uCamH,uPitch,uCamZ,uBoatU,uRouteA,uArrive,uSeed;',
      'uniform vec2 uP0,uP1,uC,uBoat,uHead;uniform vec4 uW[6];uniform float uWA[6];',
      'uniform vec2 uHar[8];uniform float uHarOn[8];',
      'float wav(vec2 p){float h=0.;for(int i=0;i<NW;i++){h+=uWA[i]*sin(dot(uW[i].xy,p)*uW[i].z+uTime*uW[i].w);}return h;}',
      'vec2 bez(float u){float v=1.-u;return v*v*uP0+2.*v*u*uC+u*u*uP1;}',
      'vec3 sky(vec3 rd){',
      ' float y=max(rd.y,0.);',
      ' vec3 nightTop=vec3(.012,.03,.058),nightHz=vec3(.04,.10,.16),dawnHz=vec3(.52,.62,.62),dawnTop=vec3(.10,.22,.33);',
      ' vec3 dayTop=vec3(.70,.84,.92),dayHz=vec3(.95,.96,.93);',
      ' vec3 top=mix(mix(nightTop,dawnTop,uDawn),dayTop,uLight),hz=mix(mix(nightHz,dawnHz,uDawn),dayHz,uLight);',
      ' vec3 c=mix(hz,top,pow(y,.42));',
      ' float g=exp(-abs(rd.x-.18)*2.2)*exp(-y*9.);',
      ' c+=g*mix(mix(vec3(.05,.16,.2),vec3(.95,.72,.45),uDawn),vec3(1.,.86,.62),uLight)*(.35+.65*max(uDawn,uLight));',
      ' vec3 md=normalize(vec3(.62,.13,-1.));float mm=max(dot(rd,md),0.);',
      ' c+=vec3(.2,.32,.38)*pow(mm,60.)*.10*(1.-uLight);',
      ' return c;}',
      'void main(){',
      ' vec2 uv=(gl_FragCoord.xy-.5*uRes)/uRes.y;',
      ' vec3 ro=vec3(uCamX,uCamH,uCamZ);',
      ' vec3 f=normalize(vec3(0.,-uPitch,-1.)),r=normalize(cross(f,vec3(0.,1.,0.))),u=cross(r,f);',
      ' vec3 rd=normalize(f+uv.x*r*1.05+uv.y*u*1.05);',
      ' vec3 col;',
      ' if(rd.y>-.002){col=sky(rd);}else{',
      '  float t=-ro.y/rd.y;vec3 p=ro+rd*t;',
      '  float e=.04+t*.012;float h=wav(p.xz);',
      '  vec3 n=normalize(vec3(h-wav(p.xz+vec2(e,0.)),e,h-wav(p.xz+vec2(0.,e))));',
      '  float far=1.-exp(-t*.035);n=normalize(mix(n,vec3(0.,1.,0.),far*.85));',
      '  vec3 rf=reflect(rd,n);rf.y=abs(rf.y);',
      '  float fr=.02+.98*pow(1.-max(dot(-rd,n),0.),5.);',
      '  vec3 deep=mix(mix(vec3(.006,.022,.04),vec3(.02,.07,.09),uDawn),vec3(.42,.62,.68),uLight);',
      '  vec3 sss=mix(vec3(.0,.09,.1),vec3(.25,.55,.55),uLight)*pow(max(h*8.+.4,0.),2.)*.25;',
      '  col=mix(deep+sss,sky(rf),fr);',
      '  vec3 md=normalize(vec3(.62,.13,-1.));col+=vec3(.8,.9,1.)*pow(max(dot(rf,md),0.),700.)*(1.-uLight)*.35*(1.-far);',
      '  vec3 sd=normalize(vec3(.18,.06,-1.));col+=mix(vec3(1.,.75,.5),vec3(1.,.95,.8),uLight)*pow(max(dot(rf,sd),0.),120.)*max(uDawn,uLight*.6);',
      // digital layer: contour lines that ride the waves, and a sparse chart grid
      '  vec3 line=mix(vec3(.26,.91,.79),vec3(.03,.45,.42),uLight);',
      '  float fade=exp(-t*.075);',
      '  #ifdef GL_OES_standard_derivatives',
      '  float c=h*26.+p.z*.02;float fw=fwidth(c);float ld=abs(fract(c)-.5)/max(fw,1e-4);',
      '  float cl=(1.-clamp(ld-(.5/max(fw,1e-4))+1.,0.,1.));',
      '  cl=(1.-smoothstep(0.,1.2,abs(fract(c+.5)-.5)/max(fw,1e-4)))*smoothstep(.55,.12,fw);',
      '  col+=line*cl*.075*fade;',
      '  vec2 g=p.xz/2.5;vec2 gw=fwidth(g);vec2 gd=abs(fract(g+.5)-.5)/max(gw,vec2(1e-4));',
      '  float gl=(1.-smoothstep(0.,1.,min(gd.x,gd.y)))*smoothstep(.45,.08,max(gw.x,gw.y));',
      '  col+=line*gl*.03*exp(-t*.05);',
      '  float dots=(1.-smoothstep(0.,1.5,length(gd)))*smoothstep(.3,.05,max(gw.x,gw.y));col+=line*dots*.09*fade;',
      '  #endif',
      // the route: bright where the boat has been, a soft dashed promise ahead
      '  float best=1e9,bu=0.;vec2 a=bez(0.);',
      '  for(int i=1;i<=NR;i++){float uu=float(i)/float(NR);vec2 b=bez(uu);vec2 pa=p.xz-a,ba=b-a;float k=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);float d=length(pa-ba*k);if(d<best){best=d;bu=(float(i-1)+k)/float(NR);}a=b;}',
      '  float w=.035+t*.0045;float rl=exp(-best*best/(w*w));float halo=exp(-best*best/(w*w*30.));',
      '  float done=step(bu,uBoatU);float dash=step(.45,fract(bu*34.-uTime*.15));',
      '  vec3 rc=mix(vec3(.26,.91,.79),vec3(.02,.5,.46),uLight);',
      '  col+=rc*(rl*mix(.22*dash,.95,done)+halo*mix(.02,.11,done))*uRouteA;',
      // context particles riding behind the boat and settling into it
      '  for(int i=0;i<NP;i++){float fi=float(i);float sp=.05+.035*fract(fi*.618+uSeed);float uu=uBoatU-fract(uTime*sp+fi*.137)*.32;',
      '   if(uu<0.)continue;vec2 q=bez(uu)+vec2(sin(fi*3.1+uTime)*.05,cos(fi*1.7+uTime*.8)*.05);float d=length(p.xz-q);float s=.022+t*.0016;',
      '   col+=rc*exp(-d*d/(s*s))*(.5+.5*fract(fi*.31))*.9*uRouteA;}',
      // wake: a fading V behind the hull, with fine ripples
      '  vec2 lp=p.xz-uBoat;float al=-dot(lp,uHead);float sd2=dot(lp,vec2(-uHead.y,uHead.x));',
      '  if(al>-.05){float v=abs(abs(sd2)-al*.34);float wk=exp(-v*v/.0016)*exp(-al*.9)*(.6+.4*sin(al*40.-uTime*6.));',
      '   float foam=exp(-(sd2*sd2)/.004)*exp(-max(al,0.)*3.)*.6;col+=mix(vec3(.55,.8,.85),vec3(1.),uLight*.5)*(wk*.35+foam*.25)*(1.-far);}',
      // harbours: a soft light on the water under each, brighter for the active pair
      '  for(int i=0;i<8;i++){vec2 d=p.xz-uHar[i];float gl2=exp(-(d.x*d.x)/.03-(d.y*d.y)/.5);float on=uHarOn[i];',
      '   col+=mix(vec3(.2,.6,.6),vec3(.02,.4,.45),uLight)*gl2*(.03+.16*on);}',
      // arrival ripples at the destination
      '  if(uArrive>=0.){float rr=length(p.xz-uP1);float ph=uArrive*1.4;float ring=exp(-pow((rr-ph)*7.,2.))*exp(-uArrive*1.1);col+=rc*ring*.6;}',
      '  col=mix(col,sky(normalize(vec3(rd.x,.001,rd.z))),smoothstep(10.,48.,t));',
      ' }',
      ' float vg=smoothstep(1.25,.25,length(uv*vec2(.9,1.2)));col*=mix(.72,1.,vg);',
      ' float gr=fract(sin(dot(gl_FragCoord.xy+uTime,vec2(12.9898,78.233)))*43758.5453);col+=(gr-.5)*.012*(1.-uLight*.6);',
      ' col=col/(1.+col*.18);',
      ' gl_FragColor=vec4(pow(col,vec3(.97)),1.);}'
    ].join('\n');
  }

  // ------------------------------------------------------------------ voyage state
  var state = {
    from: 'chatgpt', to: 'claude', u: 0, legStart: 0, legDur: 7.5, arriveAt: -1,
    auto: true, idleUntil: 0, routeA: 0, boatPos: [0, 0], heading: [1, 0], scroll: 0
  };
  var PLAN = [['chatgpt', 'claude'], ['claude', 'gemini'], ['gemini', 'deepseek'], ['deepseek', 'chatgpt']];
  var planIx = 0;
  function ctrl(a, b) {
    // Bow the route sideways so it reads as a sea lane, not a ruler line.
    var mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, dx = b[0] - a[0], dz = b[1] - a[1];
    var len = Math.hypot(dx, dz) || 1;
    return [mx - dz / len * len * 0.28, mz + dx / len * len * 0.28 - 0.6];
  }
  function bez(a, c, b, u) {
    var v = 1 - u;
    return [v * v * a[0] + 2 * v * u * c[0] + u * u * b[0], v * v * a[1] + 2 * v * u * c[1] + u * u * b[1]];
  }
  function ease(x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
  function sail(from, to, now, byUser) {
    if (from === to) return;
    state.from = from; state.to = to; state.legStart = now; state.u = 0; state.arriveAt = -1; state.routeA = 0;
    if (byUser) { state.auto = false; state.idleUntil = now + 14; }
    if (legEl) legEl.textContent = legEl.dataset[(root.lang || 'en').indexOf('zh') === 0 ? 'zh' : 'en'].replace('{a}', name(from)).replace('{b}', name(to));
    harbourEls.forEach(function (el) {
      var id = el.dataset.harbour;
      el.classList.toggle('is-from', id === from);
      el.classList.toggle('is-to', id === to);
      el.setAttribute('aria-pressed', String(id === to));
    });
  }
  function name(id) { var el = document.querySelector('[data-harbour="' + id + '"]'); return el ? el.dataset.name : id; }

  // ------------------------------------------------------------------ GL setup
  var gl, prog, U = {}, tier = TIERS[tierName], frameTimes = [], raf = 0, running = false, t0 = performance.now();
  function compile(type, src) {
    var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function build() {
    gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('no webgl');
    gl.getExtension('OES_standard_derivatives');
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fs(tier)));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    ['uRes', 'uCamX', 'uTime', 'uLight', 'uDawn', 'uCamH', 'uPitch', 'uCamZ', 'uBoatU', 'uRouteA', 'uArrive', 'uSeed', 'uP0', 'uP1', 'uC', 'uBoat', 'uHead', 'uW', 'uWA', 'uHar', 'uHarOn']
      .forEach(function (n) { U[n] = gl.getUniformLocation(prog, n) || gl.getUniformLocation(prog, n + '[0]'); });
    var w = [], a = [];
    WAVES.forEach(function (x) { w.push(x[0], x[1], x[2], x[3]); a.push(x[4]); });
    gl.uniform4fv(U.uW, new Float32Array(w)); gl.uniform1fv(U.uWA, new Float32Array(a));
    uploadHarbours();
    gl.uniform1f(U.uSeed, Math.random());
    resize();
  }
  function uploadHarbours() {
    if (!gl) return;
    var hp = []; IDS.forEach(function (id) { hp.push(HARBOURS[id][0], HARBOURS[id][1]); });
    gl.uniform2fv(U.uHar, new Float32Array(hp));
  }
  var W = 0, H = 0;
  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, tier.dprMax) * tier.scale;
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.max(2, Math.round(W * dpr)); canvas.height = Math.max(2, Math.round(H * dpr));
    if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
  }

  // ------------------------------------------------------------------ camera (shared by shader and DOM)
  var cam = { x: 0, h: 1.55, pitch: 0.17, z: 0 };
  function project(x, y, z) {
    var fx = 0, fy = -cam.pitch, fz = -1, fl = Math.hypot(fx, fy, fz); fx /= fl; fy /= fl; fz /= fl;
    var rx = -fz, ry = 0, rz = fx, rl = Math.hypot(rx, rz); rx /= rl; rz /= rl; // cross(f, up)
    var ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
    var vx = x - cam.x, vy = y - cam.h, vz = z - cam.z;
    var dz = vx * fx + vy * fy + vz * fz; if (dz <= 0.05) return null;
    var sx = (vx * rx + vy * ry + vz * rz) / dz / 1.05, sy = (vx * ux + vy * uy + vz * uz) / dz / 1.05;
    return { x: W / 2 + sx * H, y: H / 2 - sy * H, depth: dz };
  }

  // ------------------------------------------------------------------ frame
  var last = 0;
  function frame(nowMs) {
    raf = 0;
    var now = (nowMs - t0) / 1000;
    var dt = Math.min(0.1, now - last); last = now;
    step(now, dt);
    draw(now);
    measure(dt);
    if (running && !reduced) raf = requestAnimationFrame(frame);
  }
  function step(now, dt) {
    // scroll story: from night departure to a dawn arrival; the camera lifts as the chart opens up
    var s = state.scroll, wide = W / Math.max(1, H) > 1.15;
    if ((wide ? 'wide' : 'tall') !== layout) {
      layout = wide ? 'wide' : 'tall';
      var src = wide ? HARBOURS_WIDE : HARBOURS_TALL;
      IDS.forEach(function (id) { HARBOURS[id] = src[id]; });
      uploadHarbours();
    }
    // Wide screens: the voyage sits to the right of the headline. Tall screens: below it.
    var bx = wide ? -3.0 * Math.min(1.4, W / H / 1.6) : 0.1, bh = wide ? 1.7 : (H < 760 ? 2.1 : 1.7), bp = wide ? 0.12 : -0.03, bz = 0;
    cam.x = bx * (1 - Math.min(1, s * 1.6));
    cam.h = bh + Math.max(0, s - 0.55) * 5.5;
    cam.pitch = bp + Math.max(0, s - 0.55) * 0.55;
    cam.z = bz - s * 2.5;
    var leg = Math.min(1, (now - state.legStart) / state.legDur);
    state.routeA = Math.min(1, state.routeA + dt * 1.6);
    state.u = (reduced ? 0.62 : ease(Math.min(1, leg * 1.05))) * 0.9;
    if (leg >= 1 && state.arriveAt < 0) state.arriveAt = now;
    if (state.arriveAt >= 0 && now - state.arriveAt > 2.8 && (state.auto || now > state.idleUntil) && !reduced) {
      state.auto = true;
      planIx = (planIx + 1) % PLAN.length;
      var nxt = PLAN[planIx][1] === state.to ? PLAN[(planIx + 1) % PLAN.length] : PLAN[planIx];
      sail(state.to, nxt[1], now, false);
    }
  }
  function draw(now) {
    if (!gl) return;
    var a = HARBOURS[state.from], b = HARBOURS[state.to], c = ctrl(a, b);
    var p = bez(a, c, b, state.u), p2 = bez(a, c, b, Math.min(1, state.u + 0.01));
    var hx = p2[0] - p[0], hz = p2[1] - p[1], hl = Math.hypot(hx, hz);
    if (hl > 1e-5) { state.heading = [hx / hl, hz / hl]; }
    state.boatPos = p;
    var light = root.dataset.themeResolved === 'light' ? 1 : 0;
    var dawn = Math.max(0, Math.min(1, (state.scroll - 0.72) / 0.28));
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform1f(U.uTime, now);
    gl.uniform1f(U.uLight, light); gl.uniform1f(U.uDawn, dawn);
    gl.uniform1f(U.uCamX, cam.x); gl.uniform1f(U.uCamH, cam.h); gl.uniform1f(U.uPitch, cam.pitch); gl.uniform1f(U.uCamZ, cam.z);
    gl.uniform1f(U.uBoatU, state.u); gl.uniform1f(U.uRouteA, state.routeA);
    gl.uniform1f(U.uArrive, state.arriveAt >= 0 ? now - state.arriveAt : -1);
    gl.uniform2f(U.uP0, a[0], a[1]); gl.uniform2f(U.uP1, b[0], b[1]); gl.uniform2f(U.uC, c[0], c[1]);
    gl.uniform2f(U.uBoat, p[0], p[1]); gl.uniform2f(U.uHead, state.heading[0], state.heading[1]);
    var on = IDS.map(function (id) { return id === state.to ? 1 : id === state.from ? 0.6 : 0; });
    gl.uniform1fv(U.uHarOn, new Float32Array(on));
    if (!window.__ferrySkipDraw) gl.drawArrays(gl.TRIANGLES, 0, 3); // recorder fast-forward skips GPU work, state still advances
    placeDom(now, p);
  }
  // The boat sits on the same waves: height under the hull, roll from port/starboard, pitch from bow/stern.
  function placeDom(now, p) {
    var n = tier.waves, hd = state.heading, side = [-hd[1], hd[0]];
    var hc = waveH(p[0], p[1], now, n);
    var hb = waveH(p[0] + hd[0] * 0.25, p[1] + hd[1] * 0.25, now, n), hs = waveH(p[0] - hd[0] * 0.25, p[1] - hd[1] * 0.25, now, n);
    var hp = waveH(p[0] + side[0] * 0.15, p[1] + side[1] * 0.15, now, n), hq = waveH(p[0] - side[0] * 0.15, p[1] - side[1] * 0.15, now, n);
    var bp = project(p[0], hc, p[1]);
    var turn = Math.abs(state.u - 0.5) < 0.45 ? 0 : 0;
    if (boatEl && bp) {
      var sc = layout === 'tall' ? Math.max(0.3, Math.min(1.05, 5.2 / bp.depth)) * Math.min(1, H / 820) : Math.max(0.4, Math.min(2.2, 8.5 / bp.depth)) * Math.max(0.6, Math.min(1.2, H / 1000));
      var right = project(p[0] + hd[0], hc, p[1] + hd[1]);
      var flip = right && right.x < bp.x ? -1 : 1;
      var roll = Math.atan2(hp - hq, 0.3) * 57 * 1.6 + turn;
      var pitch = Math.atan2(hb - hs, 0.5) * 57;
      boatEl.style.transform = 'translate3d(' + bp.x.toFixed(1) + 'px,' + bp.y.toFixed(1) + 'px,0) scale(' + (sc * flip).toFixed(3) + ',' + sc.toFixed(3) + ') rotate(' + (roll * flip - pitch * 0.6).toFixed(2) + 'deg)';
      boatEl.style.setProperty('--sail', (Math.sin(now * 0.9) * 0.5 + 0.5).toFixed(3));
      boatEl.classList.add('on');
    }
    harbourEls.forEach(function (el) {
      var w = HARBOURS[el.dataset.harbour]; if (!w) return;
      var q = project(w[0], 0.02, w[1]);
      if (!q || q.y > H + 40) { el.style.opacity = '0'; return; }
      var s = Math.max(0.5, Math.min(1.15, 9 / q.depth));
      // Keep a harbour's label on screen on narrow phones (it may sit a few pixels off its light).
      var qx = Math.max(42, Math.min(W - 42, q.x));
      el.style.transform = 'translate3d(' + qx.toFixed(1) + 'px,' + q.y.toFixed(1) + 'px,0) scale(' + s.toFixed(3) + ')';
      // On phones only the current pair and the nearest harbours show; the rest would crowd the headline.
      var id = el.dataset.harbour, busy = id === state.from || id === state.to;
      // Phones: only the current pair and nearby harbours. Wide screens: nothing behind the headline column.
      var hide = !busy && ((layout === 'tall' && (q.depth > 10.5 || q.y < H * 0.72)) || (layout === 'wide' && q.x < W * 0.5));
      el.style.opacity = hide ? '0' : '';
      el.style.pointerEvents = el.style.opacity === '0' ? 'none' : '';
      el.style.zIndex = String(100 - Math.round(q.depth));
    });
  }
  // Automatic quality: frames that run long for a couple of seconds step down a tier.
  function measure(dt) {
    if (reduced || document.hidden) return;
    frameTimes.push(dt);
    if (frameTimes.length < 90) return;
    var avg = frameTimes.reduce(function (s, x) { return s + x; }, 0) / frameTimes.length;
    frameTimes = [];
    var next = avg > 0.024 && tierName === 'high' ? 'medium' : avg > 0.03 && tierName === 'medium' ? 'low' : null;
    if (next) { tierName = next; tier = TIERS[next]; root.dataset.quality = next; try { build(); } catch (e) { fail(); } }
  }
  function start() {
    if (running) return;
    running = true;
    if (!raf) raf = requestAnimationFrame(frame);
  }
  function stop() { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
  function fail() { stop(); root.classList.add('no-gl'); }

  // ------------------------------------------------------------------ wiring
  try { build(); } catch (e) { fail(); return; }
  root.classList.add('gl'); root.dataset.quality = tierName;
  sail('chatgpt', 'claude', 0, false);
  harbourEls.forEach(function (el) {
    el.addEventListener('click', function () {
      var now = (performance.now() - t0) / 1000;
      var id = el.dataset.harbour;
      if (id === state.to) return;
      // Sail on from wherever the boat is now: a fresh leg from the harbour it was heading to (or left).
      sail(state.u > 0.5 ? state.to : state.from, id, now, true);
      if (reduced) draw(now);
    });
  });
  addEventListener('resize', function () { resize(); if (reduced) draw((performance.now() - t0) / 1000); }, { passive: true });
  var ticking = false;
  addEventListener('scroll', function () {
    if (ticking) return; ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      var max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
      state.scroll = Math.min(1, scrollY / max);
      if (reduced) draw((performance.now() - t0) / 1000);
    });
  }, { passive: true });
  document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else if (!reduced) start(); });
  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); stop(); }, false);
  canvas.addEventListener('webglcontextrestored', function () { try { build(); start(); } catch (e) { fail(); } }, false);
  new MutationObserver(function () { if (reduced) draw((performance.now() - t0) / 1000); }).observe(root, { attributes: true, attributeFilter: ['data-theme-resolved'] });
  // Deterministic time for recordings: ?clock=manual then window.__ferryOcean.at(seconds).
  window.__ferryOcean = {
    at: function (sec) { stop(); last = sec; t0 = performance.now() - sec * 1000; step(sec, 1 / 60); draw(sec); },
    sail: function (a, b) { sail(a, b, (performance.now() - t0) / 1000, true); },
    quality: function () { return tierName; }
  };
  if (reduced) { state.routeA = 1; draw(1.5); }
  else if (new URLSearchParams(location.search).get('clock') !== 'manual') {
    // Let the page's text and buttons become interactive first; the static sea shows until the first frame.
    var go = function () { (window.requestIdleCallback || function (f) { return setTimeout(f, 60); })(start, { timeout: 900 }); };
    if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true });
  }
})();
