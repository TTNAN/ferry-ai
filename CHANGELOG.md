# Changelog

## 0.3.0-dev (preview)

- Browse history, projects, memories and presets in the redesigned extension workspace.
- Try an optional message shortcut and local Ollama summaries. Signed-in platform checks are pending.
- Clear abandoned drafts and discard retry copies when history is disabled.
- Browser packages use numeric version 0.2.90 with the label “0.3.0 Preview”, so the stable 0.3.0 can update them.
- Website rebuilt on the design first previewed at ferry-preview.space.fast (dark, serif headlines, the real popup in the hero): working language switch on every screen size, Ferry icon as favicon, real download / GitHub / install links, a 0.3 preview section and an install page. The Deep Ocean WebGL site was dropped.

## 0.2.0 (unreleased, branch feat/ferry-next)

### Reliability
- Every transfer is its own job with a frozen snapshot; only the tab it opened can take it, once. Fixes transfers picking up the wrong chat when several run at once or the history selection changes.
- Cancel, retry, timeout, closing the target tab, and recovery after the background restarts.
- Delivery tries the full archive, then Markdown, then TXT, then text; a site that refuses files goes straight to text; a draft already in the message box is kept.
- Upload results are watched on the page: shown, pending, rejected (by type, size or sign-in). A file in the upload control is never reported as delivered by itself, and text-only delivery never reports files as delivered.
- One length check for the popup button, shortcut, right-click menu and history.
- Standard error codes with plain explanations in Chinese and English and a redacted diagnostic line.

### Storage
- History, files, projects, memory and presets move to IndexedDB. Identical files are stored once and deleted when no record uses them.
- 0.1.x history migrates automatically; the old data is removed only after the new copy is read back and checked.
- Nine retention settings, storage usage, import and export, permanent delete with confirmation.

### Interface
- New popup: design tokens, light/dark/system, pinned and recent targets, keyboard navigation, export menu, recent transfers with status.
- Sailboat crossing animation driven by the real job status; respects reduced motion.
- Three-stage receipt (read, saved, delivered) with each file's state and reason; problems open automatically.
- New extension pages: history search and filters, conversation view, choose content (ranges, roles, files, branches, lite mode, privacy check), archive viewer, projects, memory sets, presets, settings, import of exported chats, coding-agent handoff (HANDOFF.md).
- Privacy wording now reads "Processed locally · No Ferry servers · You control sending", and the first transfer explains that the target site may upload a file as soon as it is attached.

### Website
- New static, bilingual website in `apps/website` with an interactive demo, receipt sample, privacy flow and a platform matrix generated from the extension's capability list.

## 0.1.3
- Gemini reads its own history API for every message and file link, with the page as fallback; files Gemini removed are named with the reason.

## 0.1.2
- Attachments and generated files travel inside the archive; the receipt only lists fields the source actually has.

## 0.1.1
- Gemini capture fixes, partial-capture receipt, the target is never the source platform.

## 0.1.0
- Redesigned popup, visual receipt, in-page progress card, Alt+Shift+F shortcut, right-click menu, recent captures, long-chat warning, light/dark themes, Edge and Firefox packages.
