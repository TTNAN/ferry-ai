import { browser } from 'wxt/browser';
import { buildHandoffPrompt, buildTranscript, buildArchiveEntries, createZip, exportAs, base64ToBytes, type Conversation } from '@ferry/core';
import { FerryStore, IdbBackend, type HistoryRecord } from '@ferry/storage';
import { jobKey, type TransferJob, type TransferReport } from '@ferry/transfer';
import { renderPopup, POPUP_CSS, type PopupState, type ReceiptModel } from '../../lib/popup-view';
import { platformByUrl, cleanTitle } from '../../lib/platforms';
import { readSettings, writeSettings, orderTargets, defaultTarget, resolvedLang } from '../../lib/settings';
import { nextTheme } from '../../lib/theme';
import { t } from '../../lib/text';
import { FerryRoute, ROUTE_CSS } from '../../lib/ui/route';
import { fmtSize } from '../../lib/estimate';
import type { CaptureReply } from '../../lib/messages';
import { uploadGate } from '../../lib/upload-gate';

const app = document.getElementById('app')!;
const kv = browser.storage.local as never;
const store = new FerryStore(new IdbBackend());

const style = document.createElement('style');
style.textContent = POPUP_CSS + ROUTE_CSS;
document.head.appendChild(style);

const state: PopupState = {
  lang: 'en', theme: 'light', version: ((browser.runtime.getManifest() as { version_name?: string }).version_name ?? browser.runtime.getManifest().version), view: 'home',
  page: null, pageRecord: null, current: null, targets: [], target: 'claude', pinned: [], expanded: false,
  busy: null, job: null, receipt: null, recent: [], toast: null, menu: null, error: null, length: null,
  firstRun: false, shortcut: null, now: Date.now(),
};

let tabId: number | undefined;
let route: FerryRoute | null = null;
let routeJob = '';
/** Answers the open first-upload question (popup notice view). */
let noticeAnswer: ((ok: boolean) => void) | null = null;
let toastTimer: ReturnType<typeof setTimeout> | undefined;

function render() {
  state.now = Date.now();
  const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.focus;
  app.innerHTML = renderPopup(state);
  if (state.view === 'progress' && state.job) {
    if (!route || routeJob !== state.job.id) {
      route?.destroy();
      route = new FerryRoute(
        { icon: `/platforms/${state.job.from}.png`, name: state.job.from },
        { icon: `/platforms/${state.job.to}.png`, name: state.job.to },
      );
      routeJob = state.job.id;
    }
    app.querySelector('[data-route]')?.appendChild(route.el);
    route.setStage(state.job.status as never);
  } else if (route) {
    route.destroy();
    route = null;
    routeJob = '';
  }
  if (focusKey) app.querySelector<HTMLElement>(`[data-focus="${focusKey}"]`)?.focus();
}

function toast(kind: 'ok' | 'bad', text: string) {
  state.toast = { kind, text };
  render();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { state.toast = null; render(); }, 3200);
}

async function refresh() {
  state.recent = await store.records().catch(() => []);
  const { ferryCurrent } = await browser.storage.local.get('ferryCurrent');
  state.current = state.recent.find((r) => r.id === ferryCurrent) ?? state.recent[0] ?? null;
  // A record that is this very chat (same platform and title), to show what was read last time.
  state.pageRecord = state.page ? state.recent.find((r) => r.platform === state.page!.platform && r.title && r.title === state.page!.title) ?? null : null;
}

function download(name: string, data: Uint8Array | string, mime: string) {
  const blob = new Blob([typeof data === 'string' ? data : (data.buffer as ArrayBuffer)], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function exportRecord(id: string, fmt: string) {
  const conv = await store.load(id);
  if (!conv) return toast('bad', t(state.lang, 'noRecord'));
  if (fmt === 'zip' || fmt === 'lite') {
    const zip = createZip(buildArchiveEntries(fmt === 'lite' ? { ...conv, raw: undefined } : conv));
    const name = `${conv.manifest.conversationId}.aictx${fmt === 'lite' ? '.lite' : ''}.zip`;
    download(name, zip, 'application/zip');
    return toast('ok', t(state.lang, 'downloaded', `${name} (${fmtSize(zip.length)})`));
  }
  const f = exportAs(conv, fmt as 'md' | 'json' | 'txt' | 'html');
  download(f.filename, f.text, f.mime);
  toast('ok', t(state.lang, 'downloaded', f.filename));
}

async function copyText(conv: Conversation | undefined) {
  if (!conv) return toast('bad', t(state.lang, 'noRecord'));
  const text = `${buildHandoffPrompt(conv, 'inline', undefined, state.lang)}\n\n${buildTranscript(conv)}`;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  toast('ok', t(state.lang, 'copied'));
}

function receiptFromReport(job: Pick<TransferJob, 'sourcePlatform' | 'targetPlatform' | 'title' | 'id' | 'captureId'>, report: TransferReport, tokens: number): ReceiptModel {
  return { from: job.sourcePlatform, to: job.targetPlatform, title: job.title, report, tokens, fields: [], jobId: job.id, recordId: job.captureId };
}

async function receiptFromRecord(r: HistoryRecord): Promise<ReceiptModel> {
  const report = r.lastReport as TransferReport | undefined;
  if (report?.version === 1) return { from: r.platform, to: r.lastTarget ?? null, title: r.title, report, tokens: r.approxTokens, fields: [], recordId: r.id };
  const conv = await store.load(r.id);
  const atts = conv?.messages.flatMap((m) => m.attachments) ?? [];
  return {
    from: r.platform, to: null, title: r.title, report: null, tokens: r.approxTokens, fields: [], recordId: r.id,
    capture: { messages: r.messageCount, attachments: atts.length, attachmentsRead: atts.filter((a) => a.archivePath).length, branches: conv?.branches.length ?? 0, tokens: r.approxTokens, bytes: conv ? createZip(buildArchiveEntries({ ...conv, raw: undefined })).length : 0, partial: Boolean(r.partial) },
  };
}

/** Follow a job through storage until it finishes. */
function watch(jobId: string) {
  const apply = async (job: TransferJob | undefined) => {
    if (!job || !state.job || state.job.id !== jobId) return;
    state.job = { ...state.job, status: job.status, error: job.error };
    if (job.status === 'ready' || (job.status === 'failed' && job.report)) {
      const snapTokens = state.current?.approxTokens ?? 0;
      state.receipt = receiptFromReport(job, job.report as TransferReport, snapTokens);
      await browser.storage.local.set({ ferryLastSeenJob: job.id });
      // Let the boat arrive before switching to the receipt (skipped instantly when motion is reduced).
      render();
      setTimeout(async () => { state.view = 'receipt'; state.busy = null; await refresh(); render(); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 700);
      return;
    }
    if (job.status === 'failed' || job.status === 'cancelled') state.busy = null;
    render();
  };
  browser.storage.onChanged.addListener((changes) => {
    const c = changes[jobKey(jobId)];
    if (c) void apply(c.newValue as TransferJob);
  });
  void browser.storage.local.get(jobKey(jobId)).then((g) => apply(g[jobKey(jobId)] as TransferJob));
}

/** Show the notice view and wait for "Got it" (true) or Cancel / Back (false). */
function askInPopup(): Promise<boolean> {
  noticeAnswer?.(false);
  state.view = 'notice';
  render();
  return new Promise((resolve) => { noticeAnswer = resolve; });
}
/** The shared first-upload gate (lib/upload-gate): asked here before anything is read or placed. */
async function uploadOk(): Promise<boolean> {
  if (noticeSeen) return true;
  const ok = await uploadGate(kv, askInPopup);
  if (ok) noticeSeen = true;
  return ok;
}
let noticeSeen = true;

async function go() {
  if (!state.page || tabId === undefined) return;
  if (!(await uploadOk())) return;
  state.error = null;
  state.busy = 'go';
  state.view = 'progress';
  state.job = { id: 'pending', status: 'capturing', from: state.page.platform, to: state.target, title: state.page.title };
  render();
  const r = (await browser.runtime.sendMessage({ type: 'ferry:start', sourceTabId: tabId, target: state.target })) as { ok: boolean; jobId?: string; needsConfirm?: boolean; error?: { code: string; detail?: string } };
  if (!r?.ok) {
    state.busy = null;
    state.view = 'home';
    state.job = null;
    state.error = (r?.error as never) ?? { code: 'UNKNOWN' };
    return render();
  }
  if (r.needsConfirm) {
    state.busy = null;
    state.view = 'home';
    state.job = null;
    await refresh();
    return toast('ok', t(state.lang, 'needsConfirm'));
  }
  state.job = { ...state.job, id: r.jobId!, status: 'packing' };
  render();
  watch(r.jobId!);
}

async function startRecord(recordId: string, target: string, targetTabId?: number) {
  const rec = state.recent.find((x) => x.id === recordId);
  state.error = null;
  state.view = 'progress';
  state.busy = 'place';
  state.job = { id: 'pending', status: 'packing', from: rec?.platform ?? '', to: target, title: rec?.title ?? null };
  render();
  const r = (await browser.runtime.sendMessage({ type: 'ferry:start-record', recordId, target, targetTabId })) as { ok: boolean; jobId?: string; error?: { code: string } };
  if (!r?.ok) {
    state.busy = null;
    state.view = 'home';
    state.job = null;
    state.error = (r?.error as never) ?? { code: 'UNKNOWN' };
    return render();
  }
  state.job = { ...state.job, id: r.jobId! };
  render();
  watch(r.jobId!);
}

function openApp(hash: string) {
  void browser.tabs.create({ url: browser.runtime.getURL(`/app.html#${hash}` as never) });
  window.close();
}

const actions: Record<string, (el: HTMLElement, ev: Event) => void | Promise<void>> = {
  async lang() {
    state.lang = state.lang === 'zh' ? 'en' : 'zh';
    await writeSettings(kv, { lang: state.lang });
    render();
  },
  async theme() {
    state.theme = nextTheme(state.theme);
    await writeSettings(kv, { theme: state.theme, themeChosen: true });
    render();
  },
  settings: () => openApp('/settings'),
  history: () => openApp('/history'),
  'view-archive': () => { state.menu = null; const id = state.current?.id; if (id) void openApp(`/view?record=${encodeURIComponent(id)}`); },
  async target(el) {
    state.target = el.dataset.id!;
    render();
    app.querySelector<HTMLElement>(`.tg[data-id="${state.target}"]`)?.focus();
  },
  expand() {
    state.expanded = !state.expanded;
    render();
  },
  async pin(el, ev) {
    ev.stopPropagation();
    const id = el.dataset.id!;
    state.pinned = state.pinned.includes(id) ? state.pinned.filter((x) => x !== id) : [...state.pinned, id];
    const s = await writeSettings(kv, { pinned: state.pinned });
    state.targets = orderTargets(s, state.page?.platform);
    render();
  },
  go: () => go(),
  async save() {
    if (tabId === undefined) return;
    state.busy = 'save';
    state.error = null;
    render();
    const r = (await browser.runtime.sendMessage({ type: 'ferry:capture', sourceTabId: tabId })) as { ok: boolean; record?: HistoryRecord; reply?: CaptureReply; error?: { code: string } };
    state.busy = null;
    if (!r?.ok || !r.record || !r.reply) {
      state.error = (r?.error as never) ?? { code: 'CAPTURE_FAILED' };
      return render();
    }
    await refresh();
    const rp = r.reply;
    const fields = ((rp.receipt as { fields?: never[]; messages?: Array<{ fields: never[] }> } | undefined)?.fields ?? []) as ReceiptModel['fields'];
    const msgFields = ((rp.receipt as { messages?: Array<{ fields: ReceiptModel['fields'] }> } | undefined)?.messages ?? []).flatMap((m) => m.fields).filter((f) => f.status !== 'preserved');
    state.receipt = {
      from: r.record.platform, to: null, title: r.record.title, report: null, tokens: rp.approxTokens ?? 0, recordId: r.record.id,
      fields: [...fields, ...dedupeFields(msgFields)],
      capture: { messages: rp.messageCount ?? 0, attachments: rp.attachmentCount ?? 0, attachmentsRead: rp.attachmentsRead ?? 0, branches: rp.branchCount ?? 0, tokens: rp.approxTokens ?? 0, bytes: rp.archiveBytes ?? 0, partial: Boolean(rp.partial) },
    };
    state.view = 'receipt';
    render();
  },
  choose() {
    if (tabId === undefined) return;
    openApp(`/transfer?tab=${tabId}&target=${encodeURIComponent(state.target)}`);
  },
  async place() {
    if (!state.current || !state.page || tabId === undefined) return;
    if (!(await uploadOk())) return;
    await startRecord(state.current.id, state.page.platform, tabId);
  },
  menu(el) {
    state.menu = state.menu === el.dataset.menu ? null : el.dataset.menu!;
    render();
  },
  async export(el) {
    state.menu = null;
    if (state.current) await exportRecord(state.current.id, el.dataset.fmt!);
  },
  async 'rec-export'(el) {
    await exportRecord(el.dataset.id!, 'zip');
  },
  async copy() {
    state.menu = null;
    const id = state.receipt?.recordId ?? state.current?.id;
    await copyText(id ? await store.load(id) : undefined);
  },
  async preview(el) {
    const r = state.recent.find((x) => x.id === el.dataset.id);
    if (!r) return;
    state.receipt = await receiptFromRecord(r);
    state.view = 'receipt';
    render();
  },
  async again(el) {
    const r = state.recent.find((x) => x.id === el.dataset.id);
    if (!r) return;
    const target = state.target !== r.platform ? state.target : defaultTarget(await readSettings(kv), r.platform);
    if (!(await uploadOk())) return;
    await startRecord(r.id, target);
  },
  async delete(el) {
    const result = await browser.runtime.sendMessage({ type: 'ferry:purge', scope: 'records', ids: [el.dataset.id!] }) as {ok: boolean};
    if (!result.ok) return toast('bad', state.lang === 'zh' ? '删除失败，请重试' : 'Delete failed. Try again.');
    await refresh();
    toast('ok', t(state.lang, 'deleted'));
  },
  back() {
    const answer = noticeAnswer;
    noticeAnswer = null;
    answer?.(false);
    state.view = 'home';
    state.job = null;
    state.receipt = null;
    state.busy = null;
    render();
  },
  dismiss() {
    state.error = null;
    render();
  },
  async 'cancel-job'() {
    if (state.job && state.job.id !== 'pending') await browser.runtime.sendMessage({ type: 'ferry:cancel', jobId: state.job.id });
    state.busy = null;
    if (state.job) state.job = { ...state.job, status: 'cancelled', error: { code: 'TRANSFER_CANCELLED' } };
    render();
  },
  async 'retry-job'() {
    const id = state.job?.id ?? state.receipt?.jobId;
    if (!id || id === 'pending') return go();
    const r = (await browser.runtime.sendMessage({ type: 'ferry:retry', jobId: id })) as { ok: boolean; jobId?: string; error?: { code: string } };
    if (!r?.ok) { state.error = (r?.error as never) ?? { code: 'SNAPSHOT_MISSING' }; state.view = 'home'; return render(); }
    const prev = state.job ?? { from: state.receipt!.from, to: state.receipt!.to ?? '', title: state.receipt!.title };
    state.job = { id: r.jobId!, status: 'packing', from: prev.from, to: prev.to, title: prev.title };
    state.view = 'progress';
    render();
    watch(r.jobId!);
  },
  async 'dl-missing'() {
    const m = state.receipt;
    if (!m?.report || !m.recordId) return;
    const conv = await store.load(m.recordId);
    const missing = m.report.target.attachments.filter((a) => (a.state === 'undelivered' || a.state === 'rejected') && a.saved);
    const byKey = new Map<string, Conversation['messages'][number]['attachments'][number]>(conv?.messages.flatMap((msg) => msg.attachments.map((a, i) => [`${msg.id}/${i}`, a] as [string, typeof a])) ?? []);
    const entries = missing.flatMap((a) => {
      const ref = byKey.get(a.key);
      const b64 = ref?.archivePath ? conv?.files?.[ref.archivePath] : undefined;
      return b64 ? [{ path: a.filename, content: base64ToBytes(b64) }] : [];
    });
    if (!entries.length) return toast('bad', t(state.lang, 'nothingToDownload'));
    if (entries.length === 1) download(entries[0].path, entries[0].content, 'application/octet-stream');
    else download(`${m.recordId.replace(/[^\w.-]+/g, '_')}-missing-files.zip`, createZip(entries), 'application/zip');
  },
  async 'notice-ok'() {
    // uploadGate stores the flag once this resolves true.
    state.view = 'home';
    render();
    const answer = noticeAnswer;
    noticeAnswer = null;
    answer?.(true);
  },
};

function dedupeFields(list: ReceiptModel['fields']): ReceiptModel['fields'] {
  const seen = new Map<string, ReceiptModel['fields'][number] & { n?: number }>();
  for (const f of list) {
    const k = `${f.field}|${f.status}|${f.detail ?? ''}`;
    const cur = seen.get(k);
    if (cur) cur.n = (cur.n ?? 1) + 1;
    else seen.set(k, { ...f });
  }
  return [...seen.values()].map((f) => (f.n ? { ...f, field: `${f.field} ×${f.n}` } : f));
}

app.addEventListener('click', (ev) => {
  const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!el || (el as HTMLButtonElement).disabled) {
    if (state.menu && !(ev.target as HTMLElement).closest('.menu')) { state.menu = null; render(); }
    return;
  }
  if (el.tagName === 'A') return;
  const act = actions[el.dataset.act!];
  if (act) void act(el, ev);
});

// Keyboard: arrows move between targets, Enter continues, Escape closes menus / goes back.
app.addEventListener('keydown', (ev) => {
  const k = ev.key;
  if (k === 'Escape') {
    if (state.menu) { state.menu = null; render(); return; }
    if (state.view !== 'home' && state.view !== 'progress') { actions.back(app, ev); return; }
  }
  const tile = (ev.target as HTMLElement).closest<HTMLElement>('.tg');
  if (tile && ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(k)) {
    ev.preventDefault();
    const tiles = Array.from(app.querySelectorAll<HTMLButtonElement>('.tg:not(:disabled)'));
    const i = tiles.indexOf(tile as HTMLButtonElement);
    const step = k === 'ArrowRight' ? 1 : k === 'ArrowLeft' ? -1 : k === 'ArrowDown' ? 4 : -4;
    const next = tiles[(i + step + tiles.length) % tiles.length];
    if (next) { state.target = next.dataset.id!; render(); app.querySelector<HTMLElement>(`.tg[data-id="${state.target}"]`)?.focus(); }
  }
  if (tile && k === 'Enter' && state.view === 'home') { ev.preventDefault(); void go(); }
});

async function shortcutLabel(): Promise<string | null> {
  try {
    const cmds = await browser.commands.getAll();
    const k = cmds.find((c) => c.name === 'ferry-go')?.shortcut;
    if (!k) return null;
    return /Mac/i.test(navigator.platform) ? k.replace(/Alt\+|⌥/g, '⌥').replace(/Shift\+/g, '⇧').replace(/Command\+|Ctrl\+/g, '⌘') : k;
  } catch {
    return null;
  }
}

async function init() {
  const s = await readSettings(kv);
  state.lang = resolvedLang(s, browser.i18n?.getUILanguage?.());
  state.theme = s.theme;
  state.pinned = s.pinned;
  noticeSeen = s.uploadNoticeSeen;
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  tabId = tab?.id;
  const p = platformByUrl(tab?.url);
  state.page = p ? { platform: p.id, title: cleanTitle(tab?.title) } : null;
  state.targets = orderTargets(s, p?.id);
  state.target = defaultTarget(s, p?.id);
  state.shortcut = await shortcutLabel();
  await refresh();
  state.firstRun = !state.recent.length;
  render();
  // The last transfer finished while the popup was closed: show its receipt once.
  const got = await browser.storage.local.get(['ferryJobs', 'ferryLastSeenJob']);
  const lastId = Array.isArray(got.ferryJobs) ? (got.ferryJobs[0] as string) : undefined;
  if (lastId && lastId !== got.ferryLastSeenJob) {
    const j = (await browser.storage.local.get(jobKey(lastId)))[jobKey(lastId)] as TransferJob | undefined;
    if (j && Date.now() - j.updatedAt < 10 * 60_000 && (j.status === 'ready' || j.status === 'failed')) {
      await browser.storage.local.set({ ferryLastSeenJob: j.id });
      if (j.report) {
        state.receipt = receiptFromReport(j, j.report as TransferReport, state.recent.find((r) => r.id === j.captureId)?.approxTokens ?? 0);
        state.view = 'receipt';
      } else {
        state.job = { id: j.id, status: j.status, from: j.sourcePlatform, to: j.targetPlatform, title: j.title, error: j.error };
        state.view = 'progress';
      }
      render();
    }
  }
}
void init();
