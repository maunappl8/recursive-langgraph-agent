#!/usr/bin/env node
import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local" });
loadEnv({ path: ".env" });
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { RecursiveAgent } from "../agent/RecursiveAgent.js";
import { loadDocument } from "./loadDocument.js";

async function main() {
  const rl = createInterface({ input, output });
  let document = "";
  const agent = new RecursiveAgent();

  console.log("recursive-langgraph-agent REPL — commands: load <file>, ask <question>, clear, quit\n");

  try {
    while (true) {
      const line = (await rl.question("> ")).trim();
      if (!line) {
        continue;
      }
      const [cmd, ...rest] = line.split(/\s+/);

      if (cmd === "quit" || cmd === "exit") {
        break;
      }
      if (cmd === "clear") {
        document = "";
        console.log("Document cleared.");
        continue;
      }
      if (cmd === "load") {
        const arg = rest.join(" ").trim();
        if (!arg) {
          console.log("Usage: load path/to/file.txt");
          continue;
        }
        try {
          const p = path.resolve(arg);
          document = await loadDocument(p);
          console.log(`Loaded ${document.length} characters from ${p}`);
        } catch (e) {
          console.error("Load failed:", e);
        }
        continue;
      }
      if (cmd === "ask") {
        if (!document.trim()) {
          console.log("Load a document first: load data/your.txt");
          continue;
        }
        const question = line.startsWith("ask ") ? line.slice(4).trim() : "";
        if (!question) {
          console.log('Usage: ask your question here');
          continue;
        }
        const answer = await agent.process(document, question);
        console.log("\n" + answer + "\n");
        continue;
      }
      console.log("Unknown command. Use load, ask, clear, or quit.");
    }
  } finally {
    rl.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
