import { describe, expect, it } from "vitest";
import { RecursiveAgent } from "../../src/agent/RecursiveAgent.js";
import { FakeChatModel } from "../helpers/fakeLlm.js";

describe("RecursiveAgent", () => {
  it("processes a document with the compiled graph", async () => {
    const llm = new FakeChatModel({});
    const agent = new RecursiveAgent({
      llm,
      chunkSize: 80,
      chunkOverlap: 10,
      concurrency: 2,
      maxMergeDepth: 4,
      mergeBatchSize: 4,
    });
    const doc = "Paragraph one.\n\nParagraph two.\n\n".repeat(40);
    const out = await agent.process(doc, "What is this?");
    expect(out.length).toBeGreaterThan(0);
    expect(out).toMatch(/MERGED|CHUNK/);
  });

  it("does not hang when mergeBatchSize is 1 (clamped like the graph merge)", async () => {
    const llm = new FakeChatModel({});
    const agent = new RecursiveAgent({
      llm,
      chunkSize: 400,
      chunkOverlap: 20,
      mergeBatchSize: 1,
      concurrency: 1,
    });
    const doc = "word ".repeat(500);
    const types: string[] = [];
    for await (const ev of agent.processStream(doc, "Q?")) {
      types.push(ev.type);
    }
    expect(types).toContain("final");
    expect(types[types.length - 1]).toBe("final");
  }, 10_000);

  it("streams events", async () => {
    const llm = new FakeChatModel({});
    const agent = new RecursiveAgent({
      llm,
      chunkSize: 100,
      chunkOverlap: 10,
      concurrency: 1,
    });
    const doc = "A".repeat(2000);
    const events: string[] = [];
    for await (const ev of agent.processStream(doc, "Q?")) {
      events.push(ev.type);
    }
    expect(events).toContain("chunk-start");
    expect(events).toContain("final");
    expect(events[events.length - 1]).toBe("final");
  });
});
