import { defineConfig } from 'wxt';
import { MATCH_PATTERNS } from './lib/platforms';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  manifest: ({ browser }) => ({
    version: pkg.version,
    name: 'Ferry 渡 · Take this chat to another AI',
    icons: {
      16: 'icon/16.png',
      32: 'icon/32.png',
      48: 'icon/48.png',
      128: 'icon/128.png',
    },
    action: {
      default_icon: {
        16: 'icon/16.png',
        32: 'icon/32.png',
        48: 'icon/48.png',
        128: 'icon/128.png',
      },
    },
    description: 'Pack up the current AI chat and continue it in another AI. Local only, no accounts, no telemetry.',
    permissions: ['activeTab', 'tabs', 'storage', 'unlimitedStorage', 'contextMenus'],
    // Only where AI sites serve files from another domain, so Ferry can carry them
    // (Gemini: uploads and generated files on contribution.usercontent.google.com,
    // images on lh3.googleusercontent.com, which may redirect to lh3.google.com).
    // Optional, asked only when the user sets up the local summary (Ollama on this computer).
    ...(browser === 'firefox' ? { optional_permissions: ['http://localhost/*', 'http://127.0.0.1/*'] as never } : { optional_host_permissions: ['http://localhost/*', 'http://127.0.0.1/*'] }),
    host_permissions: ['https://*.googleusercontent.com/*', 'https://*.usercontent.google.com/*', 'https://lh3.google.com/*'],
    commands: {
      'ferry-go': {
        suggested_key: { default: 'Alt+Shift+F', mac: 'Alt+Shift+F' },
        description: 'Take this chat to the AI you picked last',
      },
    },
    // The in-page progress card shows Ferry's and the platforms' icons.
    web_accessible_resources:
      browser === 'firefox'
        ? (['icon/*.png', 'platforms/*.png'] as never)
        : [{ resources: ['icon/*.png', 'platforms/*.png'], matches: MATCH_PATTERNS }],
    ...(browser === 'firefox'
      ? { browser_specific_settings: { gecko: { id: 'ferry@ttnan.github.io', strict_min_version: '115.0' } } }
      : {}),
  }),
});
