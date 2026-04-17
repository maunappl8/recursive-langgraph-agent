import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { HumanMessage } from "@langchain/core/messages";
import type { RecursiveHooks, RecursivePrompts } from "./types.js";

export async function mergeHierarchy(params: {
  llm: BaseChatModel;
  prompts: RecursivePrompts;
  answers: string[];
  question: string;
  maxDepth: number;
  mergeBatchSize: number;
  hooks?: RecursiveHooks;
  onProgress?: (level: number, partial: string) => void;
}): Promise<string> {
  const { llm, prompts, answers, question, maxDepth, hooks } = params;
  const mergeBatchSize = Math.max(2, params.mergeBatchSize);
  let level = 0;
  let current = [...answers].filter((a) => a.trim().length > 0);

  if (current.length === 0) {
    return "";
  }
  if (current.length === 1) {
    return current[0]!;
  }

  while (current.length > 1 && level < maxDepth) {
    const batches: string[][] = [];
    for (let i = 0; i < current.length; i += mergeBatchSize) {
      batches.push(current.slice(i, i + mergeBatchSize));
    }

    const merged: string[] = [];
    for (const batch of batches) {
      const prompt = prompts.mergeChunks(batch, question, level);
      const text = await invokeText(llm, prompt);
      merged.push(text);
      params.onProgress?.(level, text);
      if (hooks?.onMerge) {
        await hooks.onMerge(text, level);
      }
    }
    current = merged;
    level += 1;
  }

  if (current.length === 1) {
    return current[0]!;
  }
  return current.join("\n\n---\n\n");
}

export async function invokeText(llm: BaseChatModel, prompt: string): Promise<string> {
  const res = await llm.invoke([new HumanMessage(prompt)]);
  const c = res.content;
  if (typeof c === "string") {
    return c.trim();
  }
  if (Array.isArray(c)) {
    return c
      .map((p) => (typeof p === "object" && p && "text" in p ? String((p as { text: string }).text) : String(p)))
      .join("")
      .trim();
  }
  return String(c ?? "").trim();
}
