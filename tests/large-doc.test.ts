import { describe, expect, it } from "vitest";
import { RecursiveAgent } from "../src/agent/RecursiveAgent.js";
import { FakeChatModel } from "./helpers/fakeLlm.js";

describe("large document path", () => {
  it("handles a few hundred KB of text with fake LLM", async () => {
    const llm = new FakeChatModel({});
    const agent = new RecursiveAgent({
      llm,
      chunkSize: 12_000,
      chunkOverlap: 100,
      concurrency: 4,
      maxMergeDepth: 12,
      mergeBatchSize: 8,
    });
    const doc = "x".repeat(120_000);
    const out = await agent.process(doc, "Summarize");
    expect(out.length).toBeGreaterThan(0);
  }, 60_000);
});
