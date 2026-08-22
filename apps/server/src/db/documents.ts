import OpenAI from "openai";
import { supabase } from "./supabase.js";
import { config } from "../config/index.js";
import { createLogger } from "../logger.js";

const log = createLogger("DB");

// Initialize OpenAI here since this is the DAO for embeddings
const openai = new OpenAI({ apiKey: config.OPENAI_API_KEY });

// ── Simple text chunker ───────────────────────────────────────
function chunkText(
  text: string,
  chunkSize = 500,
  chunkOverlap = 50
): string[] {
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    const end = Math.min(start + chunkSize, text.length);
    chunks.push(text.slice(start, end).trim());
    start += chunkSize - chunkOverlap;
  }
  return chunks.filter((c) => c.length > 0);
}

export interface RawFile {
  filename: string;
  buffer: Buffer;
}

export interface SeedResult {
  success: boolean;
  chunksSeeded?: number;
  filesProcessed?: number;
  error?: string;
}

/**
 * Deletes existing documents for the given business (if businessId is provided),
 * parses raw files (handling PDFs via pdf-parse), chunks the text,
 * generates OpenAI embeddings, and batches inserts them into Supabase.
 */
export async function processAndSeedDocuments(
  businessId: string | null,
  rawFiles: RawFile[]
): Promise<SeedResult> {
  if (rawFiles.length === 0) {
    return { success: false, error: "No files uploaded" };
  }

  // Delete all existing document rows for this business
  let delQ = supabase.from("documents").delete().neq("id", "00000000-0000-0000-0000-000000000000");
  if (businessId) {
    delQ = delQ.eq("business_id", businessId);
  }
  await delQ;

  const allChunks: Array<{ content: string; metadata: Record<string, unknown> }> = [];

  for (const file of rawFiles) {
    let text = "";
    const lower = file.filename.toLowerCase();

    if (lower.endsWith(".pdf")) {
      try {
        const pdfParseModule = await import("pdf-parse");
        const pdfParseFn = (pdfParseModule as any).default ?? pdfParseModule;
        const parsed = await pdfParseFn(file.buffer) as { text: string };
        text = parsed.text;
      } catch (err) {
        log.error(`Failed to parse PDF ${file.filename}`, { error: err instanceof Error ? err.message : String(err) });
        continue;
      }
    } else {
      text = file.buffer.toString("utf-8");
    }

    const textChunks = chunkText(text, 500, 50);
    for (const chunk of textChunks) {
      allChunks.push({
        content: chunk,
        metadata: { source: file.filename, fileName: file.filename },
      });
    }
  }

  if (allChunks.length === 0) {
    return { success: false, error: "No extractable text found in uploaded files" };
  }

  const BATCH_SIZE = 100;
  let chunksSeeded = 0;

  for (let i = 0; i < allChunks.length; i += BATCH_SIZE) {
    const batch = allChunks.slice(i, i + BATCH_SIZE);
    const texts = batch.map((d) => d.content);

    const embeddingResponse = await openai.embeddings.create({
      model: "text-embedding-3-small",
      input: texts,
    });

    const rows = batch.map((doc, idx) => ({
      business_id: businessId || null,
      content: doc.content,
      metadata: doc.metadata,
      embedding: embeddingResponse.data[idx]?.embedding ?? [],
    }));

    const { error } = await supabase.from("documents").insert(rows);
    if (error) {
      log.error("DB insert error during seeding", { error: error.message });
    } else {
      chunksSeeded += batch.length;
    }
  }

  return { success: true, chunksSeeded, filesProcessed: rawFiles.length };
}
