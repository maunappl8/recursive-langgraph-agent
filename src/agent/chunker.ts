import { encode } from "gpt-tokenizer";

export type ChunkerOptions = {
  targetChunkTokens: number;
  overlapTokens: number;
};

const DEFAULTS: ChunkerOptions = {
  targetChunkTokens: 4096,
  overlapTokens: 200,
};

/** Exact token count (cl100k). Prefer not to call on very long strings repeatedly. */
export function countTokens(text: string): number {
  return encode(text).length;
}

/** Cheap heuristic for search / sizing (≈4 chars per token for Latin text). */
function approxTokens(length: number): number {
  return Math.ceil(length / 4);
}

function findSoftBoundary(text: string, start: number, end: number): number {
  const window = text.slice(start, end);
  const idx = Math.max(
    window.lastIndexOf("\n\n"),
    window.lastIndexOf(". "),
    window.lastIndexOf("? "),
    window.lastIndexOf("! "),
    window.lastIndexOf("\n"),
  );
  if (idx >= 0 && idx > window.length * 0.25) {
    if (window.slice(idx, idx + 2) === "\n\n") {
      return start + idx + 2;
    }
    if ([". ", "? ", "! "].includes(window.slice(idx, idx + 2))) {
      return start + idx + 2;
    }
    return start + idx + 1;
  }
  return end;
}

function overlapCharsAtEnd(text: string, end: number, overlapTokens: number): number {
  const maxWindow = Math.min(end, overlapTokens * 8);
  let lo = 0;
  let hi = maxWindow;
  let best = 0;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const segment = text.slice(end - mid, end);
    if (countTokens(segment) <= overlapTokens) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

/**
 * Split text into overlapping chunks. Uses a cheap length heuristic to locate cut points,
 * then refines with exact token counts only on bounded slices (fast on large inputs).
 */
export function chunkDocument(text: string, options: Partial<ChunkerOptions> = {}): string[] {
  const { targetChunkTokens, overlapTokens } = { ...DEFAULTS, ...options };
  const trimmed = text.trim();
  if (!trimmed) {
    return [];
  }

  const maxWindowChars = Math.max(2048, Math.min(16_000, targetChunkTokens * 6));

  if (trimmed.length <= maxWindowChars) {
    if (countTokens(trimmed) <= targetChunkTokens) {
      return [trimmed];
    }
  }

  const chunks: string[] = [];
  let start = 0;

  while (start < trimmed.length) {
    const restLen = trimmed.length - start;
    if (restLen <= maxWindowChars) {
      const rest = trimmed.slice(start);
      if (countTokens(rest) <= targetChunkTokens) {
        chunks.push(rest);
        break;
      }
    }

    const hiLimit = Math.min(trimmed.length, start + maxWindowChars);

    let lo = start + 1;
    let hi = hiLimit;
    let bestEnd = start + 1;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const len = mid - start;
      if (approxTokens(len) <= targetChunkTokens) {
        bestEnd = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    let end = bestEnd;
    const soft = findSoftBoundary(trimmed, start, end);
    if (soft > start) {
      end = soft;
    }

    while (end > start + 1 && countTokens(trimmed.slice(start, end)) > targetChunkTokens) {
      end = Math.floor((start + end) / 2);
    }

    const piece = trimmed.slice(start, end).trim();
    if (piece.length > 0) {
      chunks.push(piece);
    }

    if (end >= trimmed.length) {
      break;
    }

    const oChars = overlapCharsAtEnd(trimmed, end, overlapTokens);
    const nextStart = Math.max(start + 1, end - oChars);
    start = nextStart;
  }

  return chunks;
}
