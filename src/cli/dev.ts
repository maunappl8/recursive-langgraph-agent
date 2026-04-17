#!/usr/bin/env node
import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local" });
loadEnv({ path: ".env" });
import path from "node:path";
import { Command } from "commander";
import { RecursiveAgent } from "../agent/RecursiveAgent.js";
import { loadDocument } from "./loadDocument.js";

async function main() {
  const program = new Command();
  program
    .name("recursive-langgraph-agent")
    .description("Recursively process large documents with LangGraph.js")
    .requiredOption("--file <path>", "Path to .txt, .md, .html, or .pdf")
    .requiredOption("--question <text>", "Question or task for the document")
    .option("--model <name>", "OpenAI model name", process.env.OPENAI_MODEL)
    .parse();

  const opts = program.opts<{ file: string; question: string; model?: string }>();
  const filePath = path.resolve(opts.file);

  let document: string;
  try {
    document = await loadDocument(filePath);
  } catch (e) {
    console.error("Failed to read file:", e);
    process.exit(1);
  }

  if (!document.trim()) {
    console.error("Document is empty.");
    process.exit(1);
  }

  const base = process.env.OPENAI_BASE_URL ?? "";
  const looksLocal = /localhost|127\.0\.0\.1|0\.0\.0\.0/.test(base);
  if (!process.env.OPENAI_API_KEY && !looksLocal) {
    console.warn("Warning: OPENAI_API_KEY is not set. Set it in .env or the environment.");
  }

  const agent = new RecursiveAgent({ model: opts.model });

  for await (const ev of agent.processStream(document, opts.question)) {
    if (ev.type === "chunk-start") {
      console.log(
        `[${ev.index + 1}/${ev.total}] Processing chunk ${ev.index + 1} (tokens ${ev.tokenRange[0]}–${ev.tokenRange[1]})…`,
      );
    } else if (ev.type === "chunk-complete") {
      console.log(`  → chunk ${ev.index + 1} done (${ev.result.length} chars)`);
    } else if (ev.type === "merge-start") {
      console.log(`[Merge L${ev.level}] Combining ${ev.chunkCount} partial answers…`);
    } else if (ev.type === "merge-complete") {
      console.log(`  → merge L${ev.level} (${ev.result.length} chars)`);
    } else if (ev.type === "final") {
      console.log("\n--- Final answer ---\n");
      console.log(ev.answer);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
