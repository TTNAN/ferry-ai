/**
 * @ferry/core - the .aictx interchange format.
 *
 * An .aictx archive is a zip:
 *   manifest.json          - version, source platform, counts, checksums
 *   messages/*.json        - one file per message (role, timestamp, parentId)
 *   branches/*.json        - non-mainline branches (regenerations, edit forks)
 *   attachments/*          - original files where downloadable
 *   attachments/index.json - every attachment, including ones that failed to
 *                            download (marked missing, never silently dropped)
 */

export * from './archive.js';
export * from './handoff.js';

export interface AttachmentRef {
  id: string;
  filename: string;
  mimeType: string;
  byteSize: number | null;
  /** Present when the bytes were captured; absent means the attachment is
   *  recorded but its content could not be fetched. Never silently dropped. */
  archivePath?: string;
  checksumSha256?: string;
}

export interface Message {
  id: string;
  parentId: string | null;
  role: 'user' | 'assistant' | 'system' | 'tool_call' | 'tool_result' | 'reasoning';
  content: string;
  createdAt: string | null;
  model?: string;
  attachments: AttachmentRef[];
  checksumSha256: string;
}

export interface Branch {
  /** Message id where this branch forks from the main line. */
  forkAtMessageId: string;
  messages: Message[];
  kind: 'regeneration' | 'edit_fork' | 'other';
}

export interface Manifest {
  format: 'aictx';
  formatVersion: 1;
  sourcePlatform: string;
  conversationId: string;
  title: string | null;
  messageCount: number;
  attachmentCount: number;
  missingAttachmentCount: number;
  exportedAt: string;
}

export interface Conversation {
  manifest: Manifest;
  messages: Message[];
  branches: Branch[];
}

export interface VerifyReport {
  ok: boolean;
  expectedMessages: number;
  foundMessages: number;
  expectedAttachments: number;
  foundAttachments: number;
  mismatches: string[];
}

/**
 * Verify that a (re-)extracted conversation matches its manifest.
 * This is the code path behind the "42 messages, 3 attachments, verified"
 * badge: the diff is computed, never asserted.
 */
export function verifyAgainstManifest(conv: Conversation): VerifyReport {
  const mismatches: string[] = [];
  if (conv.messages.length !== conv.manifest.messageCount) {
    mismatches.push(
      `message count: expected ${conv.manifest.messageCount}, found ${conv.messages.length}`,
    );
  }
  const attachments = conv.messages.flatMap((m) => m.attachments);
  if (attachments.length !== conv.manifest.attachmentCount) {
    mismatches.push(
      `attachment count: expected ${conv.manifest.attachmentCount}, found ${attachments.length}`,
    );
  }
  for (const m of conv.messages) {
    if (!m.id) mismatches.push('message without id');
  }
  return {
    ok: mismatches.length === 0,
    expectedMessages: conv.manifest.messageCount,
    foundMessages: conv.messages.length,
    expectedAttachments: conv.manifest.attachmentCount,
    foundAttachments: attachments.length,
    mismatches,
  };
}

/** Stable SHA-256 over a message's content, used for round-trip diffs. */
export async function hashContent(content: string): Promise<string> {
  const data = new TextEncoder().encode(content);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
