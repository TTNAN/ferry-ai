/**
 * Optional per-message Ferry button on supported AI sites.
 *
 * Low interference by design: one floating button lives in its own shadow root
 * on <html>, positioned with `position: fixed` next to the message under the
 * pointer. Nothing is inserted into the site's message markup, so its layout,
 * its own buttons and its keyboard shortcuts are untouched, and page re-renders
 * can never duplicate it. Off in Settings; the content script then never calls this.
 */

/** Whole-message elements per platform (best effort; real-site markup changes and is unverified for most). */
export const MESSAGE_SELECTORS: Record<string, string> = {
  chatgpt: '[data-message-author-role]',
  claude: '[data-testid="user-message"], .font-claude-response',
  gemini: 'user-query, model-response',
  deepseek: '.message-item-user, .message-item-assistant',
  doubao: 'div.v_list_row:has([data-target-id*="message-box-target-id"]), div.v_list_row:has([data-copy-telemetry="right_click_copy"])',
  grok: '[data-testid="user-message"], [data-testid="assistant-message"]',
  kimi: '.chat-item-user, .chat-item-assistant',
  yuanbao: '.agent-chat__list__item--human:not(.agent-chat__list__item--human_placeholder), .agent-chat__list__item--ai',
};

export type MsgAction = 'from' | 'only' | 'pick-add' | 'pick-go' | 'project';

export interface MsgButtonsLabels { button: string; from: string; only: string; add: string; added: (n: number) => string; go: (n: number) => string; project: string }

/** Outermost matches only, in document order (nested matches would double-count a message). */
export function messageElements(root: ParentNode, selector: string): Element[] {
  let all: Element[] = [];
  try { all = Array.from(root.querySelectorAll(selector)); } catch { return []; }
  return all.filter((el) => !all.some((o) => o !== el && o.contains(el)));
}

export function mountMessageButtons(platform: string, labels: MsgButtonsLabels, onAction: (a: MsgAction, index: number, picked: number[]) => void, doc: Document = document): () => void {
  const sel = MESSAGE_SELECTORS[platform];
  if (!sel) return () => undefined;
  const host = doc.createElement('ferry-msg');
  host.style.cssText = 'all:initial;position:fixed;z-index:2147483646;top:0;left:0;width:0;height:0';
  const sh = host.attachShadow({ mode: 'closed' });
  sh.innerHTML = `<style>
    .b{position:fixed;display:none;align-items:center;gap:4px;height:26px;padding:0 8px;border-radius:13px;border:0;background:rgba(5,12,22,.86);color:#F2F7FA;font:500 12px/1 system-ui,sans-serif;cursor:pointer;box-shadow:0 0 0 1px rgba(66,232,202,.35),0 6px 18px -8px rgba(0,0,0,.6);opacity:.82;transition:opacity .15s}
    .b:hover,.b:focus-visible{opacity:1;outline:none;box-shadow:0 0 0 1.5px #42E8CA}
    .b svg{width:14px;height:14px}.n{color:#42E8CA}
    .m{position:fixed;display:none;flex-direction:column;min-width:190px;padding:5px;border-radius:12px;background:#0A1724;box-shadow:0 0 0 1px rgba(163,228,245,.16),0 18px 40px -16px rgba(0,0,0,.7);font:13px/1.2 system-ui,sans-serif}
    .m button{all:unset;padding:8px 10px;border-radius:8px;color:#F2F7FA;cursor:pointer}.m button:hover,.m button:focus-visible{background:#10263A}
    @media (prefers-color-scheme: light){.b{background:rgba(255,255,255,.95);color:#0B1C28;box-shadow:0 0 0 1px rgba(11,127,116,.35),0 6px 18px -8px rgba(0,0,0,.25)}.m{background:#fff;box-shadow:0 0 0 1px rgba(16,52,74,.12),0 18px 40px -16px rgba(0,0,0,.25)}.m button{color:#0B1C28}.m button:hover{background:#EEF4F5}.n{color:#0B7F74}}
  </style>
  <button class="b" type="button" aria-haspopup="menu" aria-label="${labels.button}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3v13M12 4l6 11h-6M11 6l-5 9h5M4 18h16l-2 3H6z"/></svg><span class="n"></span></button>
  <div class="m" role="menu"></div>`;
  doc.documentElement.appendChild(host);
  const btn = sh.querySelector('.b') as HTMLButtonElement;
  const menu = sh.querySelector('.m') as HTMLDivElement;
  const count = sh.querySelector('.n') as HTMLSpanElement;
  let current: Element | null = null;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;
  const picked = new Set<number>();
  const indexOf = (el: Element) => messageElements(doc, sel).indexOf(el);
  const place = () => {
    if (!current || !current.isConnected) { btn.style.display = 'none'; return; }
    const r = current.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) { btn.style.display = 'none'; return; }
    btn.style.display = 'inline-flex';
    btn.style.top = `${Math.max(4, r.top + 4)}px`;
    btn.style.left = `${Math.min(innerWidth - 60, r.right - 40)}px`;
  };
  const closeMenu = () => { menu.style.display = 'none'; };
  const over = (ev: Event) => {
    const t = ev.target as Element | null;
    if (!t || t === host) return;
    const m = t.closest?.(sel);
    if (!m) return;
    const outer = messageElements(doc, sel).find((x) => x === m || x.contains(m)) ?? m;
    if (outer !== current) { current = outer; closeMenu(); }
    clearTimeout(hideTimer);
    place();
  };
  const out = () => { clearTimeout(hideTimer); hideTimer = setTimeout(() => { if (menu.style.display !== 'flex') { btn.style.display = 'none'; current = null; } }, 900); };
  btn.addEventListener('mouseenter', () => clearTimeout(hideTimer));
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!current) return;
    const i = indexOf(current);
    const items: Array<[MsgAction, string]> = [['from', labels.from], ['only', labels.only], ['pick-add', picked.has(i) ? labels.added(picked.size) : labels.add], ...(picked.size ? [['pick-go', labels.go(picked.size)] as [MsgAction, string]] : []), ['project', labels.project]];
    menu.innerHTML = items.map(([a, l]) => `<button role="menuitem" data-a="${a}">${l.replace(/[<&]/g, (c) => (c === '<' ? '&lt;' : '&amp;'))}</button>`).join('');
    const r = btn.getBoundingClientRect();
    menu.style.display = 'flex';
    menu.style.top = `${Math.min(innerHeight - 220, r.bottom + 4)}px`;
    menu.style.left = `${Math.max(4, Math.min(innerWidth - 200, r.right - 190))}px`;
    (menu.querySelector('button') as HTMLButtonElement | null)?.focus();
  });
  menu.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest('button')?.dataset.a as MsgAction | undefined;
    if (!a || !current) return;
    const i = indexOf(current);
    if (a === 'pick-add') { if (picked.has(i)) picked.delete(i); else picked.add(i); count.textContent = picked.size ? String(picked.size) : ''; closeMenu(); return; }
    closeMenu();
    onAction(a, i, Array.from(picked).sort((x, y) => x - y));
    if (a === 'pick-go') { picked.clear(); count.textContent = ''; }
  });
  menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeMenu(); btn.focus(); } });
  const docClick = (e: Event) => { if (!e.composedPath().includes(host)) closeMenu(); };
  doc.addEventListener('mouseover', over, { passive: true });
  doc.addEventListener('mouseout', out, { passive: true });
  doc.addEventListener('click', docClick, true);
  addEventListener('scroll', place, { passive: true, capture: true });
  return () => {
    doc.removeEventListener('mouseover', over); doc.removeEventListener('mouseout', out); doc.removeEventListener('click', docClick, true);
    removeEventListener('scroll', place, { capture: true } as never);
    host.remove();
  };
}
