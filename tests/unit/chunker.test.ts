import { describe, expect, it } from "vitest";
import { chunkDocument, countTokens } from "../../src/agent/chunker.js";

describe("chunkDocument", () => {
  it("returns a single chunk for small text", () => {
    const t = "Hello world. ".repeat(10);
    const chunks = chunkDocument(t, { targetChunkTokens: 10_000, overlapTokens: 50 });
    expect(chunks.length).toBe(1);
    expect(chunks[0]).toContain("Hello");
  });

  it("splits large text into multiple chunks", () => {
    const word = "token ";
    const t = word.repeat(5000);
    const chunks = chunkDocument(t, { targetChunkTokens: 200, overlapTokens: 20 });
    expect(chunks.length).toBeGreaterThan(2);
    const joined = chunks.join("");
    expect(joined.length).toBeGreaterThan(t.length * 0.9);
  });
});

describe("countTokens", () => {
  it("counts tokens for ascii", () => {
    expect(countTokens("abc")).toBeGreaterThan(0);
  });
});
