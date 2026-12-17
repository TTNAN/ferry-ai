/**
 * The in-page progress card Ferry shows on a chat page: on the source page
 * while a shortcut or right-click take-away runs, and on the target page
 * while "Open and continue" places the archive. The popup closes as soon as
 * the target tab opens, so this card is where the user sees what happened.
 * Pure markup builder; content.ts mounts it in a shadow root.
 */
import { esc } from './popup-view';
import { themeCss, FONT_STACK, SERIF_STACK } from './theme';

export type StepState = 'done' | 'active' | 'wait' | 'fail';

export interface OverlayModel {
  tone: 'busy' | 'ok' | 'warn' | 'err';
  title: string;
  sub?: string;
  from?: { name: string; icon: string };
  to?: { name: string; icon: string };
  steps: { label: string; state: StepState; right?: string }[];
  foot?: string;
  /** A question the user must answer (first-upload confirmation): body text and two buttons. */
  ask?: { body: string; ok: string; cancel: string };
  closeLabel: string;
  brandIcon: string;
}

const CHECK = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;
const CROSS = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`;

export function overlayHtml(m: OverlayModel): string {
  const route =
    m.from && m.to
      ? `<div class="route"><span class="lg"><img src="${esc(m.from.icon)}" alt=""></span>
         <span class="ln${m.tone === 'busy' ? ' run' : ''}"></span>
         <span class="lg"><img src="${esc(m.to.icon)}" alt=""></span></div>`
      : '';
  const steps = m.steps
    .map((s) => `<div class="st ${s.state}"><span class="ck">${s.state === 'done' ? CHECK : s.state === 'fail' ? CROSS : ''}</span><span class="lb">${esc(s.label)}</span>${s.right ? `<span class="rt">${esc(s.right)}</span>` : ''}</div>`)
    .join('');
  return `<div class="card ${m.tone}" data-theme="auto" role="${m.ask ? 'alertdialog' : 'status'}" aria-live="polite">
    <div class="hd"><img class="bm" src="${esc(m.brandIcon)}" alt=""><b>Ferry</b><span class="zh">渡</span><span class="sp"></span>
      <button class="x" data-act="close" aria-label="${esc(m.closeLabel)}">${CROSS}</button></div>
    ${route}
    <div class="tt">${esc(m.title)}</div>
    ${m.sub ? `<div class="sub">${esc(m.sub)}</div>` : ''}
    <div class="steps">${steps}</div>
    ${m.ask ? `<div class="ask"><p>${esc(m.ask.body)}</p><div class="acts"><button class="b pri" data-act="ask-ok">${esc(m.ask.ok)}</button><button class="b" data-act="ask-cancel">${esc(m.ask.cancel)}</button></div></div>` : ''}
    ${m.foot ? `<div class="ft">${esc(m.foot)}</div>` : ''}
  </div>`;
}

export const OVERLAY_CSS = `
${themeCss('.card')}
:host{all:initial}
*{box-sizing:border-box}
.card{position:fixed;right:20px;bottom:20px;z-index:2147483647;width:320px;padding:14px 16px 14px;border-radius:16px;
  font:13px/1.45 ${FONT_STACK};color:var(--tx);background:var(--wash);background-color:var(--bg);box-shadow:var(--shadow);
  -webkit-font-smoothing:antialiased;animation:in .28s cubic-bezier(.2,.8,.2,1)}
@keyframes in{from{opacity:0;transform:translateY(12px) scale(.98)}to{opacity:1;transform:none}}
.hd{display:flex;align-items:center;gap:7px;margin-bottom:10px}
.bm{width:20px;height:20px;border-radius:6px}
.hd b{font-weight:700;font-size:13px}
.zh{font-family:${SERIF_STACK};font-weight:700;background:linear-gradient(120deg,var(--acc),var(--acc2));-webkit-background-clip:text;background-clip:text;color:transparent}
.sp{flex:1}
.x{all:unset;cursor:pointer;width:22px;height:22px;border-radius:7px;display:grid;place-items:center;color:var(--tx3)}
.x:hover{background:var(--panel2);color:var(--tx)}
.route{display:flex;align-items:center;gap:8px;margin:2px 0 10px}
.lg{width:30px;height:30px;border-radius:9px;overflow:hidden;background:#fff;box-shadow:0 0 0 1px var(--line);flex:none}
.lg img{width:100%;height:100%;display:block;object-fit:cover}
.ln{flex:1;height:2px;border-radius:2px;background:linear-gradient(90deg,var(--acc),var(--acc2));position:relative}
.ln.run::after{content:"";position:absolute;top:-4px;left:0;width:10px;height:10px;border-radius:50%;background:var(--acc2);
  box-shadow:0 0 0 4px color-mix(in srgb,var(--acc2) 25%,transparent),0 0 14px var(--acc2);animation:go 1.6s ease-in-out infinite}
@keyframes go{0%{left:0}100%{left:calc(100% - 10px)}}
.tt{font-size:14.5px;font-weight:650}
.ok .tt{color:var(--tx)}
.err .tt{color:var(--bad)}
.warn .tt{color:var(--warn)}
.ask{margin-top:8px;display:grid;gap:10px}
.ask p{margin:0;font-size:12.5px;color:var(--tx2);line-height:1.5}
.acts{display:flex;gap:8px}
.b{all:unset;cursor:pointer;height:30px;padding:0 14px;border-radius:9px;display:inline-flex;align-items:center;font-size:12.5px;font-weight:600;color:var(--tx);background:var(--panel);box-shadow:inset 0 0 0 1px var(--line)}
.b:hover{background:var(--panel2)}
.b.pri{color:var(--onacc);background:linear-gradient(110deg,var(--acc),var(--acc2));box-shadow:none}
.b:focus-visible{outline:2px solid var(--acc2);outline-offset:2px}
.sub{font-size:11.5px;color:var(--tx2);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.steps{margin-top:8px;display:flex;flex-direction:column}
.st{display:flex;align-items:center;gap:9px;padding:5px 0;font-size:12.5px}
.ck{width:18px;height:18px;border-radius:50%;display:grid;place-items:center;flex:none}
.done .ck{background:color-mix(in srgb,var(--ok) 18%,transparent);color:var(--ok)}
.active .ck{border:2px solid var(--acc2);border-right-color:transparent;animation:sp .8s linear infinite}
@keyframes sp{to{transform:rotate(360deg)}}
.wait{color:var(--tx3)} .wait .ck{border:1.5px dashed var(--muted)}
.fail{color:var(--bad)} .fail .ck{background:color-mix(in srgb,var(--bad) 16%,transparent);color:var(--bad)}
.lb{flex:1;min-width:0}
.rt{font-size:11px;color:var(--tx3)}
.ft{margin-top:10px;padding-top:9px;border-top:1px solid var(--line);font-size:11px;color:var(--tx2)}
`;
