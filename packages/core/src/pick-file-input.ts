/**
 * Pick the right file input for archive upload. Chat sites usually keep
 * their real upload input hidden, so visibility must not be a requirement -
 * it is only a tiebreak. Avatar/photo pickers (accept="image/*") are ranked
 * down, zip-friendly inputs ranked up.
 */

export interface FileInputLike {
  disabled: boolean;
  visible: boolean;
  accept: string;
}

export function scoreFileInput(input: FileInputLike, ext = '.zip'): number {
  let score = 0;
  const accept = input.accept.trim();
  if (accept && acceptAllowsExt(accept, ext)) score += 4;
  if (accept && !acceptAllowsExt(accept, ext)) score -= 4; // e.g. an image-only avatar picker
  if (!accept) score += 1; // no restriction: might be the real uploader
  if (input.visible) score += 1;
  return score;
}

/** Best candidate wins; disabled inputs are never eligible. */
export function pickFileInput<T extends FileInputLike>(inputs: T[], ext = '.zip'): T | undefined {
  let best: T | undefined;
  let bestScore = -Infinity;
  for (const input of inputs) {
    if (input.disabled) continue;
    const score = scoreFileInput(input, ext);
    if (score > bestScore) {
      best = input;
      bestScore = score;
    }
  }
  return best;
}

/** Does an input's accept attribute allow a file with this extension? */
export function acceptAllowsExt(accept: string, ext: string): boolean {
  const a = accept.trim();
  if (!a) return true; // no restriction
  const tokens = a.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
  const table: Record<string, RegExp> = {
    '.zip': /^(\.zip|\.aictx|application\/(zip|x-zip-compressed|octet-stream|\*)|\*\/\*)$/,
    '.md': /^(\.md|\.markdown|text\/(markdown|x-markdown)|text\/\*|\*\/\*)$/,
    '.txt': /^(\.txt|text\/(plain|markdown|x-markdown)|text\/\*|\*\/\*)$/,
  };
  const re = table[ext.toLowerCase()];
  if (!re) return tokens.some((t) => t === ext.toLowerCase() || t === '*/*');
  return tokens.some((t) => re.test(t));
}

export type UploadPlan =
  | { format: 'zip' }
  | { format: 'transcript-md' }
  | { format: 'transcript-txt' }
  | { format: 'paste' };

/**
 * Decide what to hand the target: the .aictx zip when some input accepts
 * it, otherwise a single Markdown (or plain-text) transcript, otherwise
 * paste the whole transcript into the composer as text. Some chat sites
 * reject .zip uploads; this keeps the handoff working there.
 */
export function chooseUploadPlan(inputs: FileInputLike[]): UploadPlan {
  const eligible = inputs.filter((i) => !i.disabled);
  if (eligible.some((i) => acceptAllowsExt(i.accept, '.zip'))) return { format: 'zip' };
  if (eligible.some((i) => acceptAllowsExt(i.accept, '.md'))) return { format: 'transcript-md' };
  if (eligible.some((i) => acceptAllowsExt(i.accept, '.txt'))) return { format: 'transcript-txt' };
  return { format: 'paste' };
}
