import { readFile } from "node:fs/promises";
import path from "node:path";

export async function loadDocument(filePath: string): Promise<string> {
  const ext = path.extname(filePath).toLowerCase();
  const buf = await readFile(filePath);
  if (ext === ".pdf") {
    const pdfParse = (await import("pdf-parse")).default as (b: Buffer) => Promise<{ text: string }>;
    const data = await pdfParse(buf);
    return data.text ?? "";
  }
  return buf.toString("utf-8");
}
