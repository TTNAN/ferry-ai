import { defineContentScript } from 'wxt/sandbox';
import { MATCH_PATTERNS } from '../lib/platforms';

/**
 * Page-world helper for file cards that have no link (e.g. a zip Gemini
 * generated): the page builds the file in its own script and saves it through
 * a temporary <a download>. While Ferry is reading the chat it presses the
 * card's download button with this hook armed; the hook catches that one
 * download and posts the bytes back to the content script instead of saving
 * a file. Disarmed, it changes nothing. Nothing leaves the page.
 */
export default defineContentScript({
  matches: MATCH_PATTERNS,
  world: 'MAIN',
  runAt: 'document_start',
  include: ['chrome', 'edge'],
  main() {
    const w = window as unknown as { __ferryHook?: boolean };
    if (w.__ferryHook) return;
    w.__ferryHook = true;
    document.documentElement?.setAttribute('data-ferry-hook', '1');
    let armed: { token: string; until: number } | null = null;
    const blobs = new Map<string, Blob>();

    const createObjectURL = URL.createObjectURL;
    URL.createObjectURL = function (obj: Blob | MediaSource) {
      const url = createObjectURL.call(URL, obj);
      if (obj instanceof Blob) {
        blobs.set(url, obj);
        setTimeout(() => blobs.delete(url), 120_000);
      }
      return url;
    };
    const revoke = URL.revokeObjectURL;
    URL.revokeObjectURL = function (url: string) {
      // Keep the blob for us a moment longer when we are about to read it.
      if (armed || pending.has(url)) setTimeout(() => revoke.call(URL, url), 30_000);
      else revoke.call(URL, url);
    };
    const pending = new Set<string>();

    const take = (): string | null => {
      if (!armed || Date.now() > armed.until) return null;
      const t = armed.token;
      armed = null;
      return t;
    };
    const send = async (token: string, href: string, name: string) => {
      pending.add(href);
      try {
        let blob = blobs.get(href);
        if (!blob) {
          const res = await fetch(href, { credentials: 'include' });
          if (!res.ok) throw new Error(String(res.status));
          blob = await res.blob();
        }
        const buf = await blob.arrayBuffer();
        window.postMessage({ ferryHook: 'file', token, name, type: blob.type, buf }, '*', [buf]);
      } catch {
        window.postMessage({ ferryHook: 'fail', token, href }, '*');
      } finally {
        pending.delete(href);
      }
    };
    const catchAnchor = (a: HTMLAnchorElement): boolean => {
      // While armed, any link the page opens is the file: never let it become a real download or navigation.
      if (!a.href || a.href.startsWith('javascript:')) return false;
      const token = take();
      if (!token) return false;
      void send(token, a.href, a.getAttribute('download') ?? '');
      return true;
    };

    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      if (catchAnchor(this)) return;
      return click.call(this);
    };
    const dispatch = EventTarget.prototype.dispatchEvent;
    EventTarget.prototype.dispatchEvent = function (this: EventTarget, ev: Event) {
      if (ev.type === 'click' && this instanceof HTMLAnchorElement && catchAnchor(this)) return false;
      return dispatch.call(this, ev);
    };
    window.addEventListener('click', (ev) => {
      const a = (ev.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (a && catchAnchor(a)) ev.preventDefault();
    }, true);
    // Some pages download through a hidden iframe.
    const srcDesc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'src');
    if (srcDesc?.set) {
      Object.defineProperty(HTMLIFrameElement.prototype, 'src', {
        ...srcDesc,
        set(this: HTMLIFrameElement, v: string) {
          if (armed && v && !String(v).startsWith('about:')) {
            const token = take();
            if (token) { void send(token, new URL(String(v), location.href).href, ''); return; }
          }
          srcDesc.set!.call(this, v);
        },
      });
    }
    const open = window.open;
    window.open = function (url?: string | URL, ...rest: unknown[]) {
      if (url && armed) {
        const token = take();
        if (token) {
          void send(token, new URL(String(url), location.href).href, '');
          return null;
        }
      }
      return (open as (...a: unknown[]) => Window | null).call(window, url, ...rest);
    } as typeof window.open;

    window.addEventListener('message', (ev) => {
      const d = ev.data;
      if (ev.source !== window || !d || typeof d.ferryHook !== 'string') return;
      if (d.ferryHook === 'arm') {
        armed = { token: String(d.token), until: Date.now() + 12_000 };
        window.postMessage({ ferryHook: 'armed', token: armed.token }, '*');
      }
      else if (d.ferryHook === 'disarm' && armed?.token === d.token) armed = null;
    });
  },
});
