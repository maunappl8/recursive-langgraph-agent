import type { RecursivePrompts } from "./types.js";

export const defaultPrompts: RecursivePrompts = {
  processChunk: (chunk: string, question: string, meta: { index: number; total: number }) =>
    `You are analyzing part ${meta.index + 1} of ${meta.total} of a larger document.
Answer the question using ONLY the excerpt below. If the excerpt does not contain relevant information, reply exactly: IRRELEVANT

Question: ${question}

Excerpt:
${chunk}

Answer:`,

  mergeChunks: (answers: string[], question: string, level: number) =>
    `You are merging partial answers (merge level ${level}) for one question. Use only the information in the partial answers.
Do not add outside knowledge. If some parts say IRRELEVANT, ignore them unless nothing else remains.

Question: ${question}

Partial answers:
${answers.map((a, i) => `[${i + 1}] ${a}`).join("\n\n")}

Single coherent final answer:`,
};
