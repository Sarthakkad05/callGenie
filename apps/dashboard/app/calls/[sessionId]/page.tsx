"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { format } from "date-fns";
import { ArrowLeft, Clock, CheckCircle, XCircle, Bot, User } from "lucide-react";
import { useCall } from "../../../lib/hooks";
import type { TranscriptTurn } from "../../../lib/api";

function formatDuration(secs: number | null) {
  if (!secs) return "—";
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}m ${s}s`;
}

function TurnBubble({ turn }: { turn: TranscriptTurn }) {
  if (turn.role === "tool") {
    return (
      <div className="w-full border border-cyan/30 bg-cyan/5 rounded-lg px-4 py-3">
        <div className="flex items-center gap-2 mb-1">
          <span className="text-[10px] font-mono font-semibold text-cyan uppercase tracking-wide">
            Tool: {turn.toolName ?? "unknown"}
          </span>
        </div>
        <pre className="text-xs text-text-secondary font-mono whitespace-pre-wrap break-all">
          {turn.content}
        </pre>
      </div>
    );
  }

  if (turn.role === "user") {
    return (
      <div className="flex items-start gap-2.5 max-w-[75%] mr-auto">
        <div className="w-7 h-7 rounded-full bg-surface-3 flex items-center justify-center flex-shrink-0 mt-0.5">
          <User className="w-3.5 h-3.5 text-text-muted" />
        </div>
        <div className="space-y-1">
          <div className="bg-surface-2 text-text-primary px-4 py-2.5 rounded-2xl rounded-tl-sm text-sm">
            {turn.content}
          </div>
          <div className="text-[10px] text-text-muted pl-1">
            {format(new Date(turn.timestamp), "HH:mm:ss")}
            {turn.intent && (
              <span className="ml-2 badge badge-primary text-[9px]">{turn.intent}</span>
            )}
          </div>
        </div>
      </div>
    );
  }

  // assistant
  return (
    <div className="flex items-start gap-2.5 max-w-[75%] ml-auto flex-row-reverse">
      <div className="w-7 h-7 rounded-full bg-primary flex items-center justify-center flex-shrink-0 mt-0.5">
        <Bot className="w-3.5 h-3.5 text-white" />
      </div>
      <div className="space-y-1">
        <div className="bg-primary text-white px-4 py-2.5 rounded-2xl rounded-tr-sm text-sm">
          {turn.content}
        </div>
        <div className="text-[10px] text-text-muted pr-1 text-right">
          {format(new Date(turn.timestamp), "HH:mm:ss")}
        </div>
      </div>
    </div>
  );
}

export default function TranscriptPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const { data, isLoading, error } = useCall(sessionId);

  const transcript = data?.transcript;

  // Check if an appointment was booked in this call
  const bookingTurn = transcript?.turns.find((t) => {
    try {
      const obj = JSON.parse(t.content);
      return typeof obj?.confirmationNumber === "string";
    } catch {
      return false;
    }
  });

  let booking: { confirmationNumber: string; service?: string; date?: string; time?: string } | null = null;
  if (bookingTurn) {
    try {
      booking = JSON.parse(bookingTurn.content);
    } catch {
      booking = null;
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-32 text-text-muted">
        Loading transcript…
      </div>
    );
  }

  if (error || !transcript) {
    return (
      <div className="space-y-4">
        <Link href="/calls" className="btn-ghost text-sm">
          <ArrowLeft className="w-4 h-4" /> Back to calls
        </Link>
        <div className="card border-danger/30">
          <p className="text-danger text-sm">Transcript not found or failed to load.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-slide-up max-w-3xl">
      {/* Back */}
      <Link href="/calls" className="btn-ghost text-sm inline-flex">
        <ArrowLeft className="w-4 h-4" /> Back to calls
      </Link>

      {/* Header */}
      <div className="card space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[10px] text-text-muted uppercase tracking-wide font-mono mb-1">
              Session ID
            </p>
            <p className="text-sm font-mono text-text-primary break-all">
              {transcript.session_id}
            </p>
          </div>
          {transcript.resolved ? (
            <span className="badge badge-success flex-shrink-0">
              <CheckCircle className="w-3 h-3" /> Resolved
            </span>
          ) : (
            <span className="badge badge-danger flex-shrink-0">
              <XCircle className="w-3 h-3" /> Unresolved
            </span>
          )}
        </div>

        <div className="flex items-center gap-6 text-xs text-text-muted">
          <span>{format(new Date(transcript.created_at), "MMM d, yyyy · HH:mm")}</span>
          <span className="flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            {formatDuration(transcript.duration_seconds)}
          </span>
          <span>{transcript.turns.length} turns</span>
        </div>

        {/* Intent timeline */}
        {transcript.intent_log.length > 0 && (
          <div className="pt-2 border-t border-border">
            <p className="text-[10px] text-text-muted uppercase tracking-wide mb-2">
              Intent timeline
            </p>
            <div className="flex flex-wrap gap-2">
              {transcript.intent_log.map((intent, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  {i > 0 && (
                    <div className="w-4 h-px bg-border" />
                  )}
                  <span className="badge badge-primary text-[10px]">{intent}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Appointment card */}
      {booking && (
        <div className="card border-success/40 bg-success/5 space-y-1">
          <p className="text-xs font-semibold text-success">✓ Appointment Booked</p>
          <p className="text-sm text-text-primary font-mono font-bold">
            {booking.confirmationNumber}
          </p>
          {booking.service && (
            <p className="text-xs text-text-secondary">
              {booking.service} · {booking.date} at {booking.time}
            </p>
          )}
        </div>
      )}

      {/* Transcript */}
      <div className="card !p-5 space-y-4">
        <h2 className="section-title">Transcript</h2>
        {transcript.turns.length === 0 ? (
          <p className="text-text-muted text-sm">No turns recorded</p>
        ) : (
          <div className="space-y-3">
            {transcript.turns.map((turn, i) => (
              <TurnBubble key={i} turn={turn} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
