import { Annotation, END, MemorySaver, START, StateGraph } from "@langchain/langgraph";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import type { BaseCheckpointSaver } from "@langchain/langgraph-checkpoint";
import { chunkDocument } from "./chunker.js";
import { mergeHierarchy, invokeText } from "./merge.js";
import type { RecursiveHooks, RecursivePrompts } from "./types.js";

const replace = <T>() =>
  ({
    reducer: (_l: T, r: T) => r,
  }) as const;

export const RecursiveState = Annotation.Root({
  document: Annotation<string>(),
  question: Annotation<string>(),
  chunks: Annotation<string[]>({
    ...replace<string[]>(),
    default: () => [],
  }),
  chunkResults: Annotation<string[]>({
    ...replace<string[]>(),
    default: () => [],
  }),
  nextChunkIndex: Annotation<number>({
    ...replace<number>(),
    default: () => 0,
  }),
  finalAnswer: Annotation<string | undefined>({
    ...replace<string | undefined>(),
    default: () => undefined,
  }),
});

export type RecursiveStateType = typeof RecursiveState.State;

export type BuildGraphParams = {
  llm: BaseChatModel;
  prompts: RecursivePrompts;
  chunkSize: number;
  chunkOverlap: number;
  concurrency: number;
  maxMergeDepth: number;
  mergeBatchSize: number;
  hooks?: RecursiveHooks;
  checkpointer?: BaseCheckpointSaver;
};

export function buildRecursiveGraph(params: BuildGraphParams) {
  const {
    llm,
    prompts,
    chunkSize,
    chunkOverlap,
    concurrency,
    maxMergeDepth,
    mergeBatchSize,
    hooks,
    checkpointer = new MemorySaver(),
  } = params;

  const split = async (state: RecursiveStateType) => {
    const chunks = chunkDocument(state.document, {
      targetChunkTokens: chunkSize,
      overlapTokens: chunkOverlap,
    });
    return {
      chunks,
      chunkResults: [] as string[],
      nextChunkIndex: 0,
    };
  };

  const processBatch = async (state: RecursiveStateType) => {
    const { chunks, question, nextChunkIndex } = state;
    const total = chunks.length;
    const end = Math.min(nextChunkIndex + Math.max(1, concurrency), total);
    const slice = chunks.slice(nextChunkIndex, end);
    const metaBase = nextChunkIndex;
    const results = await Promise.all(
      slice.map((chunk, i) => {
        const idx = metaBase + i;
        const prompt = prompts.processChunk(chunk, question, { index: idx, total });
        return invokeText(llm, prompt);
      }),
    );
    const chunkResults = [...state.chunkResults, ...results];
    return {
      chunkResults,
      nextChunkIndex: end,
    };
  };

  const merge = async (state: RecursiveStateType) => {
    const answer = await mergeHierarchy({
      llm,
      prompts,
      answers: state.chunkResults,
      question: state.question,
      maxDepth: maxMergeDepth,
      mergeBatchSize,
      hooks,
    });
    return { finalAnswer: answer };
  };

  const routeAfterProcess = (state: RecursiveStateType): "process" | "merge" => {
    if (state.nextChunkIndex < state.chunks.length) {
      return "process";
    }
    return "merge";
  };

  const graph = new StateGraph(RecursiveState)
    .addNode("split", split)
    .addNode("process", processBatch)
    .addNode("merge", merge)
    .addEdge(START, "split")
    .addEdge("split", "process")
    .addConditionalEdges("process", routeAfterProcess, {
      process: "process",
      merge: "merge",
    })
    .addEdge("merge", END);

  return graph.compile({ checkpointer });
}
