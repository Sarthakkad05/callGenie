"use client";

import { useState, useRef } from "react";
import { format } from "date-fns";
import {
  Database,
  Upload,
  AlertTriangle,
  CheckCircle,
  X,
  RefreshCw,
  FileText,
} from "lucide-react";
import { useBusinessConfig } from "../../lib/hooks";
import { reseedForBusiness } from "../../lib/api";
import { useBusiness } from "../../lib/businessContext";
import { useQueryClient } from "@tanstack/react-query";

const ACCEPTED = [".md", ".txt", ".pdf"];
const MAX_FILES = 10;
const MAX_SIZE_MB = 5;

function FileChip({
  file,
  onRemove,
}: {
  file: File;
  onRemove: () => void;
}) {
  return (
    <div className="flex items-center gap-2 px-3 py-1.5 bg-surface-2 border border-border rounded-lg text-xs text-text-secondary">
      <FileText className="w-3.5 h-3.5 text-primary flex-shrink-0" />
      <span className="truncate max-w-[180px]">{file.name}</span>
      <span className="text-text-muted">
        ({(file.size / 1024).toFixed(0)} KB)
      </span>
      <button onClick={onRemove} className="text-text-muted hover:text-danger transition-colors">
        <X className="w-3 h-3" />
      </button>
    </div>
  );
}

export default function ConfigPage() {
  const qc = useQueryClient();
  const { businessId } = useBusiness();
  const { data: cfg, isLoading } = useBusinessConfig(businessId);

  // File upload state
  const [files, setFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [seedResult, setSeedResult] = useState<{
    success?: boolean;
    chunksSeeded?: number;
    filesProcessed?: number;
    error?: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function addFiles(incoming: FileList | File[]) {
    const arr = Array.from(incoming);
    const valid = arr.filter((f) => {
      const ext = "." + f.name.split(".").pop()!.toLowerCase();
      return ACCEPTED.includes(ext) && f.size <= MAX_SIZE_MB * 1024 * 1024;
    });
    setFiles((prev) => {
      const combined = [...prev, ...valid];
      return combined.slice(0, MAX_FILES);
    });
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
    addFiles(e.dataTransfer.files);
  }

  async function handleReseed() {
    if (files.length === 0 || !businessId) return;
    setSeeding(true);
    setSeedResult(null);
    try {
      const result = await reseedForBusiness(businessId, files);
      setSeedResult({ success: true, ...result });
      setFiles([]);
      await qc.invalidateQueries({ queryKey: ["businessConfig", businessId] });
    } catch (err) {
      setSeedResult({ success: false, error: (err as Error).message });
    } finally {
      setSeeding(false);
    }
  }

  return (
    <div className="space-y-6 animate-slide-up max-w-2xl">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-text-primary">Knowledge Base</h1>
        <p className="text-sm text-text-muted mt-0.5">
          Manage documents your agent learns from
        </p>
      </div>

      <section className="card space-y-5">
        <div className="flex items-center gap-2.5 border-b border-border pb-4">
          <Database className="w-4 h-4 text-primary" />
          <h2 className="text-sm font-semibold text-text-primary">Documents</h2>
        </div>

        {/* Status */}
        <div className="grid grid-cols-3 gap-3">
          {[
            {
              label: "Documents",
              value: isLoading ? "—" : String(cfg?.docsCount ?? 0),
            },
            {
              label: "Last Seeded",
              value:
                cfg?.lastSeeded
                  ? format(new Date(cfg.lastSeeded), "MMM d, HH:mm")
                  : "Never",
            },
            {
              label: "Model",
              value: cfg?.model ?? "gpt-4o",
            },
          ].map(({ label, value }) => (
            <div key={label} className="bg-surface-2 rounded-lg p-3 space-y-1">
              <p className="text-[10px] text-text-muted uppercase tracking-wide">
                {label}
              </p>
              <p className="text-sm font-semibold font-mono text-text-primary">
                {value}
              </p>
            </div>
          ))}
        </div>

        {/* Warning */}
        <div className="flex items-start gap-3 p-3 bg-warning/5 border border-warning/25 rounded-lg">
          <AlertTriangle className="w-4 h-4 text-warning flex-shrink-0 mt-0.5" />
          <p className="text-xs text-warning/90">
            Re-seeding will <strong>replace ALL existing</strong> knowledge base documents. Your agent will only know what's in the uploaded files.
          </p>
        </div>

        {/* Drag & Drop */}
        <div
          onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`relative border-2 border-dashed rounded-xl p-8 flex flex-col items-center gap-3 cursor-pointer transition-all duration-200 ${
            isDragging
              ? "border-primary bg-primary/5"
              : "border-border hover:border-primary/50 hover:bg-surface-2"
          }`}
        >
          <Upload
            className={`w-8 h-8 transition-colors ${
              isDragging ? "text-primary" : "text-text-muted"
            }`}
          />
          <div className="text-center">
            <p className="text-sm font-medium text-text-secondary">
              Drop files here or click to upload
            </p>
            <p className="text-xs text-text-muted mt-1">
              .md, .txt, .pdf · max {MAX_FILES} files · max {MAX_SIZE_MB}MB each
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            multiple
            accept={ACCEPTED.join(",")}
            onChange={(e) => e.target.files && addFiles(e.target.files)}
          />
        </div>

        {/* Selected files */}
        {files.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs text-text-muted">
              {files.length} file{files.length !== 1 ? "s" : ""} selected
            </p>
            <div className="flex flex-wrap gap-2">
              {files.map((f, i) => (
                <FileChip
                  key={i}
                  file={f}
                  onRemove={() =>
                    setFiles((prev) => prev.filter((_, j) => j !== i))
                  }
                />
              ))}
            </div>
          </div>
        )}

        {/* Result message */}
        {seedResult && (
          <div
            className={`flex items-start gap-2.5 p-3 rounded-lg text-sm ${
              seedResult.success
                ? "bg-success/5 border border-success/25 text-success"
                : "bg-danger/5 border border-danger/25 text-danger"
            }`}
          >
            {seedResult.success ? (
              <>
                <CheckCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span>
                  ✓ Seeded{" "}
                  <strong>{seedResult.chunksSeeded}</strong> chunks from{" "}
                  <strong>{seedResult.filesProcessed}</strong> file
                  {seedResult.filesProcessed !== 1 ? "s" : ""}
                </span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span>{seedResult.error}</span>
              </>
            )}
          </div>
        )}

        <button
          onClick={handleReseed}
          disabled={files.length === 0 || seeding || !businessId}
          className="btn-primary w-full justify-center disabled:opacity-40"
        >
          {seeding ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" />
              Seeding…
            </>
          ) : (
            <>
              <Upload className="w-4 h-4" />
              Re-seed Knowledge Base
            </>
          )}
        </button>
      </section>
    </div>
  );
}
