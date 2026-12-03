import { defineConfig } from 'wxt';

export default defineConfig({
  manifest: {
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
    permissions: ['activeTab', 'tabs', 'storage', 'unlimitedStorage'],
    host_permissions: [],
  },
});
