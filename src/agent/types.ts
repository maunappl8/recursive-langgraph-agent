export type RecursiveEvent =
  | {
      type: "chunk-start";
      index: number;
      total: number;
      tokenRange: [number, number];
    }
  | { type: "chunk-complete"; index: number; result: string }
  | { type: "merge-start"; level: number; chunkCount: number }
  | { type: "merge-complete"; level: number; result: string }
  | { type: "final"; answer: string };

export type RecursivePrompts = {
  processChunk: (chunk: string, question: string, chunkMeta: { index: number; total: number }) => string;
  mergeChunks: (answers: string[], question: string, level: number) => string;
};

export type RecursiveHooks = {
  onMerge?: (intermediateAnswer: string, level: number) => Promise<void>;
};
