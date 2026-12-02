import { defineConfig } from 'wxt';

export default defineConfig({
  manifest: {
    name: 'Ferry - Take this chat to another AI',
    description: 'Pack up the current AI chat and continue it in another AI. Local only, no accounts, no telemetry.',
    permissions: ['activeTab', 'tabs', 'storage', 'unlimitedStorage', 'downloads', 'clipboardWrite'],
    host_permissions: [],
  },
});
