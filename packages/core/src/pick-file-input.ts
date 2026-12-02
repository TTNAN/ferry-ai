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

const ZIP_FRIENDLY = /zip|aictx|octet-stream|application\/\*|\*\/\*/i;
const IMAGE_ONLY = /^(\s*image\/[*\w+-]+\s*(,\s*image\/[*\w+-]+\s*)*|\.jpe?g|\.png|\.gif|\.webp|\.heic(\s*,\s*\.(jpe?g|png|gif|webp|heic))*)$/i;

export function scoreFileInput(input: FileInputLike): number {
  let score = 0;
  const accept = input.accept.trim();
  if (accept && ZIP_FRIENDLY.test(accept)) score += 4;
  if (accept && IMAGE_ONLY.test(accept)) score -= 4;
  if (!accept) score += 1; // no restriction: might be the real uploader
  if (input.visible) score += 1;
  return score;
}

/** Best candidate wins; disabled inputs are never eligible. */
export function pickFileInput<T extends FileInputLike>(inputs: T[]): T | undefined {
  let best: T | undefined;
  let bestScore = -Infinity;
  for (const input of inputs) {
    if (input.disabled) continue;
    const score = scoreFileInput(input);
    if (score > bestScore) {
      best = input;
      bestScore = score;
    }
  }
  return best;
}
