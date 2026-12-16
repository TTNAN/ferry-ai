/**
 * User preferences, kept in browser storage (small, synced to nothing).
 * Big data (history, files, projects) lives in IndexedDB via @ferry/storage.
 * Pure module over a minimal KV so it is unit-tested without a browser.
 */
import type { RetentionPolicy } from '@ferry/storage';
import { PLATFORMS, DEFAULT_TARGET, platformById } from './platforms';
import type { Lang } from './strings';
import type { Theme } from './theme';

export interface Settings {
  lang: Lang | 'auto';
  theme: Theme;
  retention: RetentionPolicy;
  /** Platforms pinned to the front of the target row, in order. */
  pinned: string[];
  /** Most recent targets first. */
  recentTargets: string[];
  /** The user has seen the note that a target site may upload files as soon as they are attached. */
  uploadNoticeSeen: boolean;
  /** Offer the sensitive-content check before each transfer. */
  scanBeforeTransfer: boolean;
  /** Extra words the scan always flags. */
  customSensitiveWords: string[];
  /** Ask before transferring long chats (the check only appears for long ones). */
  lengthCheck: boolean;
  /** Include the platform's raw payload when placing an archive (off: it may hold fields the chat never showed). */
  includeRawOnPlace: boolean;
  /** Memory set placed before every transfer, if any. */
  defaultMemorySet: string | null;
  /** When this browser session started (for the "clear when the browser closes" retention). */
  sessionStart: number;
  /** Small Ferry buttons next to each message on supported sites (hover to see). */
  messageButtons: boolean;
  /** Optional local summary through a model on this computer (Ollama). Off until the user sets it up. */
  localSummary: { enabled: boolean; endpoint: string; model: string };
  /** The welcome steps were finished or skipped. */
  onboarded: boolean;
  /** The theme was picked by hand; until then Ferry is light. */
  themeChosen?: boolean;
}

export const DEFAULTS: Settings = {
  lang: 'auto',
  theme: 'light',
  retention: 'last30',
  pinned: [],
  recentTargets: [],
  uploadNoticeSeen: false,
  scanBeforeTransfer: false,
  customSensitiveWords: [],
  lengthCheck: true,
  includeRawOnPlace: false,
  defaultMemorySet: null,
  sessionStart: 0,
  messageButtons: true,
  localSummary: { enabled: false, endpoint: 'http://localhost:11434', model: '' },
  onboarded: false,
};

export const SETTINGS_KEY = 'ferrySettings';

export interface KV {
  get(key: string | string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

export async function readSettings(kv: KV): Promise<Settings> {
  const got = await kv.get([SETTINGS_KEY, 'ferryLang', 'ferryTheme', 'ferryTarget']);
  const stored = (got[SETTINGS_KEY] ?? {}) as Partial<Settings>;
  const s: Settings = { ...DEFAULTS, ...stored };
  // Carry over 0.1.x preferences once.
  if (!got[SETTINGS_KEY]) {
    if (got.ferryLang === 'zh' || got.ferryLang === 'en') s.lang = got.ferryLang;
    if (got.ferryTheme === 'dark' || got.ferryTheme === 'light') { s.theme = got.ferryTheme; s.themeChosen = true; }
    if (typeof got.ferryTarget === 'string' && platformById(got.ferryTarget)) s.recentTargets = [got.ferryTarget];
  }
  // Light is the default until the theme is picked by hand.
  if (!s.themeChosen) s.theme = 'light';
  s.pinned = s.pinned.filter((id) => platformById(id));
  s.recentTargets = s.recentTargets.filter((id) => platformById(id));
  return s;
}

export async function writeSettings(kv: KV, patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await readSettings(kv)), ...patch };
  await kv.set({ [SETTINGS_KEY]: next });
  return next;
}

/** Remember a target as most recently used. */
export function pushRecent(list: string[], id: string, max = 5): string[] {
  return [id, ...list.filter((x) => x !== id)].slice(0, max);
}

/**
 * The target row: pinned first, then recent, then the rest in the default
 * order. The source platform is moved to the end (it is shown disabled).
 */
export function orderTargets(s: Pick<Settings, 'pinned' | 'recentTargets'>, source?: string): string[] {
  const all = PLATFORMS.map((x) => x.id);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of [...s.pinned, ...s.recentTargets, ...all]) {
    if (seen.has(id) || !platformById(id)) continue;
    seen.add(id);
    out.push(id);
  }
  if (source && out.includes(source)) return [...out.filter((x) => x !== source), source];
  return out;
}

/** The target to preselect: the most recent one that is not the source. */
export function defaultTarget(s: Pick<Settings, 'pinned' | 'recentTargets'>, source?: string): string {
  const list = orderTargets(s, source).filter((x) => x !== source);
  return list[0] ?? (source === DEFAULT_TARGET ? 'chatgpt' : DEFAULT_TARGET);
}

export function resolvedLang(s: Pick<Settings, 'lang'>, ui: string | undefined): Lang {
  if (s.lang === 'zh' || s.lang === 'en') return s.lang;
  return (ui ?? 'en').toLowerCase().startsWith('zh') ? 'zh' : 'en';
}
