import "dotenv/config";
import { readFileSync, readdirSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { RecursiveCharacterTextSplitter } from "langchain/text_splitter";
import { SupabaseVectorStore } from "@langchain/community/vectorstores/supabase";
import { OpenAIEmbeddings } from "@langchain/openai";
import { Document } from "@langchain/core/documents";
import { supabase } from "../db/supabase.js";
import { config } from "../config/index.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// docs/ folder is at the monorepo root (4 levels up from src/scripts)
const DOCS_DIR = join(__dirname, "../../../../docs");

async function seedDocs(): Promise<void> {
  console.log("\n📚 Checking knowledge base...");

  // Check if documents table already has rows
  const { count, error: countError } = await supabase
    .from("documents")
    .select("*", { count: "exact", head: true });

  if (countError) {
    console.error("❌ Failed to query documents table:", countError.message);
    console.error(
      "   Make sure you have run supabase/schema.sql in your Supabase project."
    );
    process.exit(1);
  }

  if (count !== null && count > 0) {
    console.log(
      `✅ Knowledge base already seeded (${count} chunks found). Skipping.\n`
    );
    return;
  }

  // Read all markdown files from docs/
  const files = readdirSync(DOCS_DIR).filter((f) => f.endsWith(".md"));
  console.log(`\n📄 Found ${files.length} document(s): ${files.join(", ")}`);

  // Splitter: 500-char chunks, 50-char overlap
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 500,
    chunkOverlap: 50,
  });

  const allDocs: Document[] = [];

  for (const file of files) {
    const filePath = join(DOCS_DIR, file);
    const content = readFileSync(filePath, "utf-8");

    const chunks = await splitter.createDocuments(
      [content],
      [{ source: file, fileName: file }]
    );

    allDocs.push(...chunks);
    console.log(`   ${file} → ${chunks.length} chunks`);
  }

  console.log(`\n⏳ Seeding ${allDocs.length} chunks from ${files.length} files...`);

  const embeddings = new OpenAIEmbeddings({
    openAIApiKey: config.OPENAI_API_KEY,
    modelName: "text-embedding-3-small",
  });

  await SupabaseVectorStore.fromDocuments(allDocs, embeddings, {
    client: supabase,
    tableName: "documents",
    queryName: "match_documents",
  });

  console.log(`✅ Successfully seeded ${allDocs.length} chunks into Supabase.\n`);
}

seedDocs().catch((err) => {
  console.error("❌ Seed failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
