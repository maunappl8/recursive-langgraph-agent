# recursive-langgraph-agent

Recursive document Q&A on **arbitrarily long text** using [LangGraph.js](https://langchain-ai.github.io/langgraphjs/): **chunk → process (batched parallel LLM calls) → merge (hierarchical)** with optional **checkpointing** per thread.

[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-blue.svg)](https://www.typescriptlang.org/)
[![LangGraph.js](https://img.shields.io/badge/LangGraph.js-1.2-3178C6)](https://langchain-ai.github.io/langgraphjs/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js](https://img.shields.io/badge/Node.js-20+-green)](https://nodejs.org/)

## What it does

1. **Split** the document into overlapping chunks (token-aware, bounded work per step so huge files stay fast).
2. **Answer** your question per chunk with the LLM (chunks run in parallel within each batch).
3. **Merge** partial answers in rounds until you get one final answer.

The default runtime uses **OpenAI** via `@langchain/openai` (`ChatOpenAI`). You can inject any `BaseChatModel` (tests use a small fake model).

## Requirements

- **Node.js 20+**
- An **OpenAI-compatible API** (OpenAI, Azure OpenAI with base URL, Ollama `/v1`, etc.)

## Quick start

```bash
cd recursive-langgraph-agent
npm install
cp .env.example .env   # add OPENAI_API_KEY
npm run dev -- --file data/sample.txt --question "What is this document about?"
```

## Configuration

Copy `.env.example` to `.env` or `.env.local` (both are loaded by the CLIs).

| Variable | Purpose |
|----------|---------|
| `OPENAI_API_KEY` | API key for OpenAI or compatible servers |
| `OPENAI_MODEL` | Model name (default `gpt-4o-mini`) |
| `OPENAI_BASE_URL` | Optional; e.g. `http://localhost:11434/v1` for Ollama’s OpenAI-compatible API |

Some local OpenAI-compatible stacks require a non-empty API key; use a placeholder like `ollama` if needed.

## Commands

| Command | Description |
|---------|-------------|
| `npm run build` | Compile TypeScript to `dist/` (uses the project’s TypeScript compiler) |
| `npm run dev` | CLI: `--file <path>`, `--question "<text>"`, optional `--model` |
| `npm run repl` | Interactive `load` / `ask` |
| `npm test` | Vitest (fake LLM, no network) |
| `npm run test:watch` | Vitest watch mode |
| `npm run test:large` | Large synthetic document |
| `npm run test:checkpoints` | Checkpoint / resume |

`npm run dev` and `npm run repl` execute TypeScript with `tsx` and do **not** require `npm run build`. Use `npm run build` when you import from `dist/` or publish the package.

## CLI examples

**Streaming progress (stdout):**

```bash
npm run dev -- --file data/sample.txt --question "Summarize this in one sentence."
```

**REPL:**

```bash
npm run repl
> load data/sample.txt
> ask What are the main topics?
```

**PDF:** pass a `.pdf` path; text is extracted with `pdf-parse`.

## Programmatic usage

After `npm run build`, import from the package root (or `dist/index.js`):

```typescript
import { RecursiveAgent } from "recursive-langgraph-agent";
// Local checkout without linking: import { RecursiveAgent } from "./dist/index.js";

const agent = new RecursiveAgent({
  chunkSize: 4096, // target tokens per chunk
  chunkOverlap: 200,
  concurrency: 4, // parallel chunk calls per batch
  maxMergeDepth: 8, // merge rounds (`maxRecursionDepth` is an alias)
  mergeBatchSize: 8, // merged per LLM call (internally clamped to at least 2)
});

const answer = await agent.process(documentText, "Your question?");
```

The package entrypoint also exports chunk helpers (`chunkDocument`, `countTokens`), `buildRecursiveGraph`, `mergeHierarchy`, default prompts, and types — see `src/index.ts`.

### Streaming events

`processStream()` emits the same logical steps as the graph for UI/logging. **Checkpointing** applies to `process()` (LangGraph + checkpointer). For durable resume after crashes, use a persistent checkpointer (e.g. SQLite) instead of the default in-memory saver.

```typescript
for await (const ev of agent.processStream(documentText, "Your question?")) {
  if (ev.type === "final") console.log(ev.answer);
}
```

### Event shape

```typescript
type RecursiveEvent =
  | { type: "chunk-start"; index: number; total: number; tokenRange: [number, number] }
  | { type: "chunk-complete"; index: number; result: string }
  | { type: "merge-start"; level: number; chunkCount: number }
  | { type: "merge-complete"; level: number; result: string }
  | { type: "final"; answer: string };
```

### Resume (same thread)

If the graph already finished, `resume` returns the stored `finalAnswer` (including an empty string when that was the real result).

```typescript
const answer = await agent.process(doc, "Q?", { threadId: "my-thread" });
const again = await agent.resume("my-thread");
```

## Project layout

```text
recursive-langgraph-agent/
├── README.md
├── src/
│   ├── agent/       # RecursiveAgent, chunker, graph, merge, prompts, types
│   ├── cli/         # dev, repl, loadDocument (.txt/.md/.html/.pdf)
│   └── index.ts
├── tests/
├── data/            # sample.txt (add your own files here)
├── .env.example
├── .gitignore
├── package.json
├── package-lock.json
├── tsconfig.json
└── vitest.config.ts
```

`dist/` is produced by `npm run build` and is listed in `.gitignore`.

## License

MIT
