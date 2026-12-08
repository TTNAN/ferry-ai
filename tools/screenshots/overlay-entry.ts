// Bundled by compose.py so the README images use the real overlay markup.
import { overlayHtml, OVERLAY_CSS } from '../../apps/extension/lib/overlay';
import { S } from '../../apps/extension/lib/strings';
(window as any).__ferryOverlay = { overlayHtml, OVERLAY_CSS, S };
