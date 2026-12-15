/**
 * Ferry's design tokens, shared by the popup and the in-page overlay.
 * Midnight navy with a teal-to-blue accent taken from the sail logo; a
 * light theme with the same accent. `auto` follows the system setting.
 */
export type Theme = 'auto' | 'dark' | 'light';

export const THEMES: Theme[] = ['auto', 'dark', 'light'];

export function themeFrom(stored: unknown): Theme {
  return stored === 'dark' || stored === 'light' ? stored : 'auto';
}

export function nextTheme(t: Theme): Theme {
  return THEMES[(THEMES.indexOf(t) + 1) % THEMES.length];
}

// Deep harbour at night: near-black blue, one teal accent, a quiet blue second.
const DARK = `
  --bg:#0B1016; --bg2:#10171F; --card:#131B24; --hover:#1A2531; --panel:#131B24; --panel2:#1A2531;
  --line:rgba(148,163,184,.12); --line2:rgba(148,163,184,.22);
  --tx:#F4F7FA; --tx2:#94A3B8; --tx3:#748398;
  --acc:#2DD4BF; --acc2:#60A5FA; --onacc:#04201C; --accsoft:rgba(45,212,191,.12);
  --ok:#34D399; --info:#60A5FA; --violet:#60A5FA; --warn:#FBBF24; --bad:#F87171; --muted:#3B4A5C;
  --glow:0 0 0 1px rgba(45,212,191,.35), 0 8px 24px -12px rgba(45,212,191,.45);
  --shadow:0 24px 48px -20px rgba(0,0,0,.7), 0 0 0 1px rgba(148,163,184,.10);
  --wash:#0B1016; --sea:rgba(96,165,250,.10);
  --tilebg:#ffffff; color-scheme: dark;`;

// Morning harbour: paper white, ink text, a deeper teal for contrast on white.
const LIGHT = `
  --bg:#F7F9F9; --bg2:#FFFFFF; --card:#FFFFFF; --hover:#EEF2F3; --panel:#FFFFFF; --panel2:#EEF2F3;
  --line:#E5E9ED; --line2:#D3DAE1;
  --tx:#101820; --tx2:#5B6B7F; --tx3:#7A8899;
  --acc:#0F9F91; --acc2:#2563EB; --onacc:#FFFFFF; --accsoft:rgba(15,159,145,.10);
  --ok:#059669; --info:#2563EB; --violet:#2563EB; --warn:#B45309; --bad:#DC2626; --muted:#CBD5E1;
  --glow:0 0 0 1px rgba(15,159,145,.35), 0 8px 20px -12px rgba(15,159,145,.5);
  --shadow:0 20px 44px -22px rgba(16,24,32,.28), 0 0 0 1px rgba(16,24,32,.06);
  --wash:#F7F9F9; --sea:rgba(37,99,235,.07);
  --tilebg:#ffffff; color-scheme: light;`;

/** Token CSS for a root selector carrying data-theme. */
export function themeCss(root: string): string {
  return `
  ${root}[data-theme="dark"]{${DARK}}
  ${root}[data-theme="light"], ${root}[data-theme="auto"]{${LIGHT}}
  @media (prefers-color-scheme: dark){ ${root}[data-theme="auto"]{${DARK}} }`;
}

export const FONT_STACK = `'Inter', -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC', system-ui, sans-serif`;
export const SERIF_STACK = `'Songti SC', 'STSong', 'Noto Serif SC', 'Source Han Serif SC', 'SimSun', serif`;
