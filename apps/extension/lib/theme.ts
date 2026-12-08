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

const DARK = `
  --bg:#070d1c; --bg2:#0f1b34; --panel:rgba(255,255,255,.045); --panel2:rgba(255,255,255,.08);
  --line:rgba(255,255,255,.08); --line2:rgba(255,255,255,.16);
  --tx:#eef2fb; --tx2:#9aa6c0; --tx3:#66728d;
  --acc:#35e0c2; --acc2:#3aa0ff; --onacc:#04121a;
  --ok:#35e0c2; --info:#3aa0ff; --violet:#a78bfa; --warn:#f5b84a; --bad:#ff6b7d; --muted:#56637f;
  --glow:0 10px 28px -10px rgba(53,224,194,.5), 0 4px 14px -6px rgba(58,160,255,.5);
  --shadow:0 24px 60px -18px rgba(0,0,0,.65), 0 0 0 1px rgba(255,255,255,.07);
  --wash:radial-gradient(120% 60% at 100% 0%, rgba(58,160,255,.16), transparent 60%),
         radial-gradient(90% 50% at 0% 0%, rgba(53,224,194,.12), transparent 60%),
         linear-gradient(180deg,#0a1328 0%,#070d1c 60%);
  --tilebg:#ffffff; color-scheme: dark;`;

const LIGHT = `
  --bg:#f6f7fb; --bg2:#ffffff; --panel:#ffffff; --panel2:#eef1f7;
  --line:#e4e8f0; --line2:#cfd6e4;
  --tx:#0b1530; --tx2:#566179; --tx3:#949db2;
  --acc:#0fb89c; --acc2:#2f7cf6; --onacc:#ffffff;
  --ok:#0ea88e; --info:#2f7cf6; --violet:#7c5cf0; --warn:#c98510; --bad:#e04a5f; --muted:#b9c1d2;
  --glow:0 10px 24px -10px rgba(20,130,170,.55);
  --shadow:0 24px 60px -22px rgba(20,35,80,.3), 0 0 0 1px rgba(15,30,70,.06);
  --wash:radial-gradient(120% 50% at 100% 0%, rgba(47,124,246,.10), transparent 60%),
         radial-gradient(90% 45% at 0% 0%, rgba(15,184,156,.10), transparent 60%), #f6f7fb;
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
