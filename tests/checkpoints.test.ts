import { describe, expect, it } from "vitest";
import { MemorySaver } from "@langchain/langgraph";
import { RecursiveAgent } from "../src/agent/RecursiveAgent.js";
import { FakeChatModel } from "./helpers/fakeLlm.js";

describe("checkpoints", () => {
  it("stores final answer in graph state for a thread", async () => {
    const checkpointer = new MemorySaver();
    const llm = new FakeChatModel({});
    const agent = new RecursiveAgent({
      llm,
      checkpointer,
      chunkSize: 200,
      chunkOverlap: 20,
      concurrency: 1,
    });
    const doc = "Section.\n\n".repeat(100);
    const tid = "test-thread-1";
    const a1 = await agent.process(doc, "Q?", { threadId: tid });
    expect(a1).toMatch(/MERGED|CHUNK/);

    const a2 = await agent.resume(tid);
    expect(a2).toBe(a1);
  });
});
