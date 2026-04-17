import type { BaseMessage } from "@langchain/core/messages";
import { SimpleChatModel } from "@langchain/core/language_models/chat_models";

/** Deterministic stub model for tests (no API key). */
export class FakeChatModel extends SimpleChatModel {
  _llmType(): string {
    return "fake-recursive";
  }

  async _call(messages: BaseMessage[]): Promise<string> {
    const last = messages.at(-1);
    const text = typeof last?.content === "string" ? last.content : "";
    if (text.includes("Partial answers:") || text.includes("merging partial")) {
      return `MERGED:${text.length}`;
    }
    return `CHUNK:${text.length}`;
  }
}
