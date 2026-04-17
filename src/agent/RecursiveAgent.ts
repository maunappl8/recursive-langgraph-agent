import { ChatOpenAI } from "@langchain/openai";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import type { BaseCheckpointSaver } from "@langchain/langgraph-checkpoint";
import { randomUUID } from "node:crypto";
import { buildRecursiveGraph } from "./graph.js";
import { chunkDocument, countTokens } from "./chunker.js";
import { defaultPrompts } from "./prompts.js";
import { invokeText } from "./merge.js";
import type { RecursiveEvent, RecursiveHooks, RecursivePrompts } from "./types.js";

export type RecursiveAgentOptions = {
  /** OpenAI-style model name (default from env OPENAI_MODEL or gpt-4o-mini) */
  model?: string;
  chunkSize?: number;
  chunkOverlap?: number;
  /** Max merge rounds when combining partial answers (`maxRecursionDepth` is an alias). */
  maxMergeDepth?: number;
  maxRecursionDepth?: number;
  /** Parallel chunk LLM calls per batch (also graph batch size). */
  concurrency?: number;
  /** Answers merged per merge LLM call before hierarchical merge. */
  mergeBatchSize?: number;
  checkpointer?: BaseCheckpointSaver;
  prompts?: Partial<RecursivePrompts>;
  hooks?: RecursiveHooks;
  /** Inject a model (e.g. fake in tests). If set, `model` is ignored. */
  llm?: BaseChatModel;
};

export class RecursiveAgent {
  private readonly llm: BaseChatModel;
  private readonly prompts: RecursivePrompts;
  private readonly chunkSize: number;
  private readonly chunkOverlap: number;
  private readonly concurrency: number;
  private readonly maxMergeDepth: number;
  private readonly mergeBatchSize: number;
  private readonly hooks?: RecursiveHooks;
  private readonly compiled: ReturnType<typeof buildRecursiveGraph>;
  private lastThreadId: string | undefined;

  constructor(options: RecursiveAgentOptions = {}) {
    this.chunkSize = options.chunkSize ?? 4096;
    this.chunkOverlap = options.chunkOverlap ?? 200;
    this.concurrency = Math.max(1, options.concurrency ?? 4);
    this.maxMergeDepth = options.maxMergeDepth ?? options.maxRecursionDepth ?? 8;
    this.mergeBatchSize = options.mergeBatchSize ?? 8;
    this.hooks = options.hooks;
    this.prompts = { ...defaultPrompts, ...options.prompts };

    this.llm =
      options.llm ??
      new ChatOpenAI({
        model: options.model ?? process.env.OPENAI_MODEL ?? "gpt-4o-mini",
        temperature: 0,
        apiKey: process.env.OPENAI_API_KEY,
        configuration: {
          baseURL: process.env.OPENAI_BASE_URL || undefined,
        },
      });

    this.compiled = buildRecursiveGraph({
      llm: this.llm,
      prompts: this.prompts,
      chunkSize: this.chunkSize,
      chunkOverlap: this.chunkOverlap,
      concurrency: this.concurrency,
      maxMergeDepth: this.maxMergeDepth,
      mergeBatchSize: this.mergeBatchSize,
      hooks: this.hooks,
      checkpointer: options.checkpointer,
    });
  }

  async process(document: string, question: string, opts?: { threadId?: string }): Promise<string> {
    const threadId = opts?.threadId ?? randomUUID();
    this.lastThreadId = threadId;
    const result = (await this.compiled.invoke(
      { document, question },
      { configurable: { thread_id: threadId } },
    )) as { finalAnswer?: string };
    return result.finalAnswer ?? "";
  }

  /**
   * Resume the last run for a thread. If the graph already finished, returns the stored final answer.
   */
  async resume(threadId: string): Promise<string> {
    const config = { configurable: { thread_id: threadId } };
    const snap = await this.compiled.getState(config);
    const existing = snap?.values?.finalAnswer;
    // Finished run (including a legitimate empty string); only invoke when still unset.
    if (existing != null) {
      return typeof existing === "string" ? existing : String(existing);
    }
    const out = (await this.compiled.invoke(null, config)) as { finalAnswer?: string };
    return out.finalAnswer ?? "";
  }

  getThreadId(): string | undefined {
    return this.lastThreadId;
  }

  /**
   * Stream progress events (same algorithm as the graph; does not advance checkpoints).
   */
  async *processStream(document: string, question: string): AsyncGenerator<RecursiveEvent> {
    const chunks = chunkDocument(document, {
      targetChunkTokens: this.chunkSize,
      overlapTokens: this.chunkOverlap,
    });
    const total = chunks.length;
    let offset = 0;
    const chunkResults: string[] = [];

    for (let i = 0; i < total; i += this.concurrency) {
      const batch = chunks.slice(i, Math.min(i + this.concurrency, total));
      for (let j = 0; j < batch.length; j++) {
        const index = i + j;
        const piece = batch[j]!;
        const startTok = offset;
        const n = countTokens(piece);
        yield {
          type: "chunk-start",
          index,
          total,
          tokenRange: [startTok, startTok + n],
        };
        offset += n;
      }

      const results = await Promise.all(
        batch.map((chunk, j) => {
          const index = i + j;
          const prompt = this.prompts.processChunk(chunk, question, { index, total });
          return invokeText(this.llm, prompt);
        }),
      );
      for (let j = 0; j < results.length; j++) {
        const index = i + j;
        const result = results[j]!;
        chunkResults.push(result);
        yield { type: "chunk-complete", index, result };
      }
    }

    let mergeLevel = 0;
    let current = chunkResults.filter((a) => a.trim().length > 0);
    if (current.length === 0) {
      yield { type: "final", answer: "" };
      return;
    }
    if (current.length === 1) {
      yield { type: "final", answer: current[0]! };
      return;
    }

    const mergeBatch = Math.max(2, this.mergeBatchSize);
    while (current.length > 1 && mergeLevel < this.maxMergeDepth) {
      const batches: string[][] = [];
      for (let k = 0; k < current.length; k += mergeBatch) {
        batches.push(current.slice(k, k + mergeBatch));
      }
      yield { type: "merge-start", level: mergeLevel, chunkCount: current.length };
      const merged: string[] = [];
      for (const batch of batches) {
        const prompt = this.prompts.mergeChunks(batch, question, mergeLevel);
        const text = await invokeText(this.llm, prompt);
        merged.push(text);
        yield { type: "merge-complete", level: mergeLevel, result: text };
        if (this.hooks?.onMerge) {
          await this.hooks.onMerge(text, mergeLevel);
        }
      }
      current = merged;
      mergeLevel += 1;
    }

    const answer = current.length === 1 ? current[0]! : current.join("\n\n---\n\n");
    yield { type: "final", answer };
  }
}
