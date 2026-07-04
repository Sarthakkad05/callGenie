"use client";

import { useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { Search, Eye, ChevronLeft, ChevronRight } from "lucide-react";
import { useCalls } from "../../lib/hooks";

const PAGE_SIZE = 20;

function formatDuration(secs: number | null) {
  if (!secs) return "—";
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function CallHistoryPage() {
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");

  const offset = page * PAGE_SIZE;
  const { data, isLoading } = useCalls(PAGE_SIZE, offset);

  const calls = data?.calls ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.ceil(total / PAGE_SIZE);

  const filtered = search.trim()
    ? calls.filter((c) =>
        c.session_id.toLowerCase().includes(search.toLowerCase())
      )
    : calls;

  return (
    <div className="space-y-5 animate-slide-up">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-text-primary">Call History</h1>
          <p className="text-sm text-text-muted mt-0.5">
            {total} total calls recorded
          </p>
        </div>
      </div>

      {/* Search */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
        <input
          className="input pl-9"
          placeholder="Filter by session ID…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* Table */}
      <div className="card !p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border">
              {[
                "Session ID",
                "Date / Time",
                "Duration",
                "Intents",
                "Turns",
                "Resolved",
                "Actions",
              ].map((h) => (
                <th
                  key={h}
                  className="px-4 py-3 text-left text-[11px] font-semibold text-text-muted uppercase tracking-wide"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isLoading ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-text-muted">
                  Loading…
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-text-muted">
                  No calls found
                </td>
              </tr>
            ) : (
              filtered.map((call) => (
                <tr
                  key={call.id}
                  className="hover:bg-surface-2 transition-colors"
                >
                  <td className="px-4 py-3 font-mono text-xs text-text-secondary truncate max-w-[180px]">
                    {call.session_id.slice(0, 20)}…
                  </td>
                  <td className="px-4 py-3 text-xs text-text-secondary whitespace-nowrap">
                    {format(new Date(call.created_at), "MMM d, yyyy HH:mm")}
                  </td>
                  <td className="px-4 py-3 text-xs font-mono text-text-secondary">
                    {formatDuration(call.duration_seconds)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1 max-w-[160px]">
                      {call.intent_log.slice(0, 2).map((intent) => (
                        <span key={intent} className="badge badge-primary text-[10px]">
                          {intent}
                        </span>
                      ))}
                      {call.intent_log.length > 2 && (
                        <span className="badge badge-primary text-[10px]">
                          +{call.intent_log.length - 2}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-text-secondary">
                    {call.turns.length}
                  </td>
                  <td className="px-4 py-3">
                    {call.resolved ? (
                      <span className="badge badge-success">✓ Yes</span>
                    ) : (
                      <span className="badge badge-danger">✗ No</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/calls/${call.session_id}`}
                      className="btn-ghost !px-2 !py-1 text-xs"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      View
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <span className="text-xs text-text-muted">
            {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total} calls
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0}
              className="btn-secondary !px-2 !py-1 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={page >= totalPages - 1}
              className="btn-secondary !px-2 !py-1 disabled:opacity-40"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
