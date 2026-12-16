/**
 * Ferry's crossing: the source AI on the left, the target on the right, an
 * arced route drawn between them and a small sailboat that sails it.
 *
 * The boat never fakes progress. Its position follows the real job status
 * (reading, packing, opening, placing, checking) with a spring, so it moves
 * only when the transfer does, and simply rides the swell while a step takes
 * its time. Arrival sends out a ripple and draws a check; failure stops the
 * boat where it is. With prefers-reduced-motion the boat is placed without
 * motion and nothing loops. Pure DOM + SVG + requestAnimationFrame.
 */

export type RouteStage = 'pending' | 'capturing' | 'packing' | 'opening' | 'uploading' | 'verifying' | 'ready' | 'failed' | 'cancelled';

const AT: Record<RouteStage, number> = { pending: 0.02, capturing: 0.14, packing: 0.32, opening: 0.52, uploading: 0.72, verifying: 0.88, ready: 1, failed: -1, cancelled: -1 };

const W = 320;
const H = 120;
const X0 = 46;
const X1 = W - 46;
const Y = 74;
const LIFT = 46;

export const BOAT_SVG = `<g class="boat"><ellipse cx="0" cy="6" rx="14" ry="2.4" class="b-shadow"/><path d="M0.6 -19 C 5.5 -13 8.6 -6 9.4 1.5 L0.6 1.5Z" class="sail"/><path d="M0.6 -19 C 5.5 -13 8.6 -6 9.4 1.5" class="sail-edge"/><path d="M-0.6 -15 C -4 -10 -6.4 -4.5 -7.6 1 L-0.6 1Z" class="jib"/><path d="M-0.35 -20.5 h0.9 V2 h-0.9z" class="mast"/><path d="M-12 2.6 H12.5 L9.4 6.4 Q0 7.6 -9.2 6.4Z" class="hull"/><path d="M-11 3.3 H11.6" class="hull-hl"/></g>`;

/** A few contour lines of calm water under the route; they drift slowly (CSS transform only). */
const WATER = Array.from({ length: 4 }, (_, i) => {
  const y = 92 + i * 7;
  return `<path class="wl" style="--i:${i}" d="M-40 ${y} q 20 -${2 + i * 0.4} 40 0 t 40 0 t 40 0 t 40 0 t 40 0 t 40 0 t 40 0 t 40 0 t 40 0 t 40 0"/>`;
}).join('');

function pathD(): string {
  return `M${X0} ${Y} Q${W / 2} ${Y - LIFT * 2} ${X1} ${Y}`;
}

export const ROUTE_CSS = `
.route{position:relative;width:${W}px;max-width:100%;height:${H}px;margin:0 auto}
.route svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.route .end{position:absolute;top:${Y - 20}px;width:40px;height:40px;border-radius:12px;background:var(--tilebg);display:grid;place-items:center;box-shadow:0 0 0 1px var(--line2),0 6px 16px -10px rgba(0,0,0,.5);transition:transform .32s cubic-bezier(.2,.8,.2,1),box-shadow .24s}
.route .end img{width:24px;height:24px;border-radius:6px}
.route .end.a{left:${X0 - 20}px}.route .end.b{left:${X1 - 20}px}
.route .end.b.arrived{box-shadow:0 0 0 2px var(--acc),0 6px 16px -10px rgba(0,0,0,.5)}
.route .end.b.failed{box-shadow:0 0 0 2px var(--bad)}
.route .track{fill:none;stroke:var(--line2);stroke-width:1.25;stroke-dasharray:2 5;stroke-linecap:round}
.route .wake{fill:none;stroke:var(--acc);stroke-width:1.75;stroke-linecap:round;opacity:.9}
.route .dot{fill:var(--acc2)}
.route .hull{fill:#10344A}.route .hull-hl{stroke:rgba(163,228,245,.55);stroke-width:.6}
.route .sail{fill:#F5FAFF}.route .sail-edge{fill:none;stroke:#D7EBF4;stroke-width:.6}.route .jib{fill:var(--acc)}.route .mast{fill:#D7EBF4}
.route .b-shadow{fill:var(--acc);opacity:.14}
[data-theme="light"] .route .sail{fill:#fff;stroke:#C9DCE5;stroke-width:.5}
.route.failed .jib{fill:var(--bad)}.route.failed .sail{fill:#E9EEF2}
.route .wl{fill:none;stroke:var(--acc);stroke-opacity:calc(.16 - var(--i) * .03);stroke-width:.8;animation:wl calc(9s + var(--i) * 3s) linear infinite}
@keyframes wl{to{transform:translateX(-40px)}}
.route .wake{filter:drop-shadow(0 0 3px color-mix(in srgb,var(--acc) 55%,transparent))}
@media (prefers-reduced-motion:reduce){.route .wl{animation:none}}
.route .ripple{fill:none;stroke:var(--acc);stroke-width:1.25}
.route .tick{position:absolute;left:${X1 + 8}px;top:${Y - 30}px;width:18px;height:18px;border-radius:50%;background:var(--acc);display:grid;place-items:center;transform:scale(0);transition:transform .24s cubic-bezier(.3,1.6,.5,1)}
.route .tick.on{transform:scale(1)}
.route .tick svg{position:static;width:11px;height:11px}
.route .tick path{stroke:var(--onacc);stroke-width:3.2;fill:none;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:20;stroke-dashoffset:20;transition:stroke-dashoffset .3s .12s ease-out}
.route .tick.on path{stroke-dashoffset:0}
`;

export class FerryRoute {
  readonly el: HTMLElement;
  private path: SVGPathElement;
  private wake: SVGPathElement;
  private boat: SVGGElement;
  private dots: SVGCircleElement[] = [];
  private len = 0;
  private pos = 0;
  private vel = 0;
  private target = 0;
  private raf = 0;
  private t0 = performance.now();
  private reduced: boolean;
  private stage: RouteStage = 'pending';
  private rippled = false;

  constructor(from: { icon: string; name: string }, to: { icon: string; name: string }, doc: Document = document) {
    this.reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const el = doc.createElement('div');
    el.className = 'route';
    el.setAttribute('role', 'img');
    el.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" aria-hidden="true">
        <g class="water">${WATER}</g>
        <path class="track" d="${pathD()}"/>
        <path class="wake" d="${pathD()}"/>
        <g class="dots">${'<circle class="dot" r="1.5"/>'.repeat(this.reduced ? 0 : 7)}</g>
        <g class="ripples"></g>
        ${BOAT_SVG}
      </svg>
      <span class="end a"><img alt="" src="${from.icon}"></span>
      <span class="end b"><img alt="" src="${to.icon}"></span>
      <span class="tick"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>`;
    el.setAttribute('aria-label', `${from.name} → ${to.name}`);
    this.el = el;
    this.path = el.querySelector('.track') as SVGPathElement;
    this.wake = el.querySelector('.wake') as SVGPathElement;
    this.boat = el.querySelector('.boat') as SVGGElement;
    this.dots = Array.from(el.querySelectorAll('.dot'));
    this.len = this.measure();
    this.wake.style.strokeDasharray = `${this.len} ${this.len}`;
    this.wake.style.strokeDashoffset = `${this.len}`;
    this.place(0, 0);
    if (!this.reduced) this.loop();
  }

  private measure(): number {
    try { return this.path.getTotalLength() || 260; } catch { return 260; }
  }

  /** Point on the route at fraction f (0..1), computed from the quadratic so it works before layout. */
  private at(f: number) {
    const x0 = X0, y0 = Y, cx = W / 2, cy = Y - LIFT * 2, x1 = X1, y1 = Y;
    const u = 1 - f;
    const x = u * u * x0 + 2 * u * f * cx + f * f * x1;
    const y = u * u * y0 + 2 * u * f * cy + f * f * y1;
    const dx = 2 * u * (cx - x0) + 2 * f * (x1 - cx);
    const dy = 2 * u * (cy - y0) + 2 * f * (y1 - cy);
    return { x, y, angle: (Math.atan2(dy, dx) * 180) / Math.PI };
  }

  private place(f: number, time: number) {
    const p = this.at(Math.max(0, Math.min(1, f)));
    const bob = this.reduced || this.stage === 'failed' ? 0 : Math.sin(time / 520) * 1.6;
    const tilt = this.stage === 'failed' ? 14 : p.angle * 0.35 + (this.reduced ? 0 : Math.sin(time / 760) * 2.2);
    this.boat.setAttribute('transform', `translate(${p.x.toFixed(2)} ${(p.y - 6 + bob).toFixed(2)}) rotate(${tilt.toFixed(2)})`);
    this.wake.style.strokeDashoffset = `${(this.len * (1 - f)).toFixed(2)}`;
    this.dots.forEach((d, i) => {
      const lag = f - 0.028 * (i + 1) - (Math.sin(time / 300 + i) + 1) * 0.004;
      const q = this.at(Math.max(0, lag));
      d.setAttribute('cx', q.x.toFixed(2));
      d.setAttribute('cy', (q.y + Math.sin(time / 240 + i * 1.7) * 1.2).toFixed(2));
      d.style.opacity = lag <= 0 || this.stage === 'ready' || this.stage === 'failed' ? '0' : String(Math.max(0.15, 0.8 - i * 0.1));
    });
  }

  private loop = () => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.t0) / 1000);
    this.t0 = now;
    if (this.stage !== 'failed' && this.stage !== 'cancelled') {
      // Critically damped spring toward the stage's position: eases in and settles without overshoot.
      const k = 38;
      const c = 2 * Math.sqrt(k);
      const acc = k * (this.target - this.pos) - c * this.vel;
      this.vel += acc * dt;
      this.pos += this.vel * dt;
    }
    this.place(this.pos, now);
    if (this.stage === 'ready' && this.pos > 0.985 && !this.rippled) this.arrive();
    if (typeof document === 'undefined' || document.visibilityState !== 'hidden') this.raf = requestAnimationFrame(this.loop);
    else this.raf = window.setTimeout(this.loop, 250) as unknown as number;
  };

  private arrive() {
    this.rippled = true;
    this.el.querySelector('.end.b')?.classList.add('arrived');
    this.el.querySelector('.tick')?.classList.add('on');
    if (this.reduced) return;
    const g = this.el.querySelector('.ripples')!;
    const end = this.at(1);
    for (let i = 0; i < 2; i++) {
      const c = document.createElementNS('http://www.w3.org/2000/svg', 'ellipse');
      c.setAttribute('class', 'ripple');
      c.setAttribute('cx', String(end.x));
      c.setAttribute('cy', String(end.y + 18));
      c.setAttribute('rx', '34');
      c.setAttribute('ry', '7');
      c.style.transformOrigin = `${end.x}px ${end.y + 18}px`;
      g.appendChild(c);
      c.animate(
        [{ transform: 'scale(.12)', opacity: 0.7 }, { transform: 'scale(1)', opacity: 0 }],
        { duration: 900, delay: i * 180, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' },
      ).finished.then(() => c.remove(), () => c.remove());
    }
  }

  setStage(stage: RouteStage) {
    this.stage = stage;
    this.el.classList.toggle('failed', stage === 'failed' || stage === 'cancelled');
    this.el.querySelector('.end.b')?.classList.toggle('failed', stage === 'failed');
    const t = AT[stage];
    if (t >= 0) this.target = t;
    if (this.reduced) {
      if (t >= 0) this.pos = t;
      this.place(this.pos, 0);
      if (stage === 'ready') this.arrive();
    }
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.raf);
    this.el.remove();
  }
}
