/** Shared CSS for the popup and the extension pages: type, controls, chips, toasts, motion. */
import { themeCss, FONT_STACK } from '../theme';

export const FONTS_CSS = `
@font-face{font-family:'Inter';font-style:normal;font-weight:400;font-display:swap;src:url('/fonts/inter-latin-400-normal.woff2') format('woff2')}
@font-face{font-family:'Inter';font-style:normal;font-weight:600;font-display:swap;src:url('/fonts/inter-latin-600-normal.woff2') format('woff2')}
@font-face{font-family:'Inter';font-style:normal;font-weight:700;font-display:swap;src:url('/fonts/inter-latin-700-normal.woff2') format('woff2')}`;

export const BASE_CSS = `
${FONTS_CSS}
${themeCss('.ferry')}
*,*::before,*::after{box-sizing:border-box}
html,body{margin:0;padding:0}
.ferry{--r-lg:14px;--r-md:10px;--r-sm:8px;--ease:cubic-bezier(.2,.8,.2,1);--fast:160ms;--mid:220ms;
  font:13px/1.5 ${FONT_STACK};color:var(--tx);background:var(--bg);-webkit-font-smoothing:antialiased;font-feature-settings:'tnum' 1,'cv11' 1;letter-spacing:-.003em}
:where(.ferry) button{font:inherit;color:inherit;cursor:pointer;border:0;background:none;padding:0}
.ferry button:disabled{cursor:not-allowed;opacity:.45}
.ferry a{color:inherit}
.ferry :focus-visible{outline:2px solid var(--acc);outline-offset:2px;border-radius:6px}
.ferry .ic{flex:none;display:block}
.ferry .muted{color:var(--tx2)}.ferry .faint{color:var(--tx3)}
.ferry .eyebrow{font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--tx3)}
.ferry .num{font-variant-numeric:tabular-nums}
.btn{height:36px;padding:0 14px;border-radius:var(--r-md);display:inline-flex;align-items:center;justify-content:center;gap:8px;font-weight:600;font-size:13px;
  background:var(--card);box-shadow:inset 0 0 0 1px var(--line2);transition:background var(--fast) var(--ease),transform var(--fast) var(--ease),box-shadow var(--fast)}
.btn:hover:not(:disabled){background:var(--hover)}
.btn:active:not(:disabled){transform:scale(.98)}
.btn.ghost{box-shadow:none;background:transparent}.btn.ghost:hover:not(:disabled){background:var(--hover)}
.btn.sm{height:30px;padding:0 10px;font-size:12px;border-radius:var(--r-sm)}
.btn.danger{color:var(--bad)}
.btn.primary{height:46px;width:100%;border-radius:12px;background:var(--acc);color:var(--onacc);box-shadow:var(--glow);font-size:14px;letter-spacing:-.01em}
.btn.primary:hover:not(:disabled){background:color-mix(in srgb,var(--acc) 90%,#fff)}
.btn.primary:active:not(:disabled){transform:scale(.985);box-shadow:0 0 0 1px var(--acc)}
.btn.primary .ic{transition:transform var(--mid) var(--ease)}.btn.primary:hover:not(:disabled) .ic{transform:translateX(3px)}
.icon-btn{width:32px;height:32px;border-radius:var(--r-sm);display:grid;place-items:center;color:var(--tx2);transition:background var(--fast),color var(--fast)}
.icon-btn:hover{background:var(--hover);color:var(--tx)}
.chip{display:inline-flex;align-items:center;gap:4px;height:20px;padding:0 7px;border-radius:999px;font-size:11px;font-weight:600;white-space:nowrap}
.chip.ok{color:var(--ok);background:color-mix(in srgb,var(--ok) 14%,transparent)}
.chip.warn{color:var(--warn);background:color-mix(in srgb,var(--warn) 16%,transparent)}
.chip.bad{color:var(--bad);background:color-mix(in srgb,var(--bad) 14%,transparent)}
.chip.info{color:var(--info);background:color-mix(in srgb,var(--info) 14%,transparent)}
.chip.mute{color:var(--tx2);background:var(--hover)}
.dot{width:6px;height:6px;border-radius:50%;display:inline-block;background:currentColor}
.input,.ferry select,.ferry textarea{font:inherit;color:var(--tx);background:var(--card);border:0;box-shadow:inset 0 0 0 1px var(--line2);border-radius:var(--r-sm);padding:8px 10px;width:100%}
.ferry textarea{resize:vertical;min-height:64px;line-height:1.5}
.input:focus,.ferry select:focus,.ferry textarea:focus{outline:none;box-shadow:inset 0 0 0 1.5px var(--acc)}
.toast{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);max-width:calc(100% - 32px);padding:10px 14px;border-radius:10px;background:var(--tx);color:var(--bg);font-size:12.5px;font-weight:500;box-shadow:var(--shadow);z-index:50;animation:toast-in var(--mid) var(--ease)}
.toast.bad{background:var(--bad);color:#fff}
@keyframes toast-in{from{opacity:0;transform:translate(-50%,8px)}to{opacity:1;transform:translate(-50%,0)}}
@keyframes rise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes fade{from{opacity:0}to{opacity:1}}
.rise{animation:rise var(--mid) var(--ease) both}
.skeleton{background:linear-gradient(90deg,var(--hover),var(--card),var(--hover));background-size:200% 100%;animation:sk 1.2s linear infinite;border-radius:6px}
@keyframes sk{to{background-position:-200% 0}}
.draw path{stroke-dasharray:24;stroke-dashoffset:24;animation:draw .36s .05s var(--ease) forwards}
@keyframes draw{to{stroke-dashoffset:0}}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (prefers-reduced-motion: reduce){.ferry *,.ferry *::before,.ferry *::after{animation-duration:1ms!important;animation-iteration-count:1!important;transition-duration:1ms!important}}
`;

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
