"use client";

import { useHealth } from "../../../lib/hooks";
import { Phone, Radio } from "lucide-react";

export default function LiveCallsPage() {
  const { data: health, isLoading, error } = useHealth(3_000);

  const activeCount = health?.activeCallSessions ?? 0;

  return (
    <div className="space-y-6 animate-slide-up">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-text-primary">Live Calls</h1>
        <p className="text-sm text-text-muted mt-0.5">
          Real-time monitoring — refreshes every 3 seconds
        </p>
      </div>

      {/* Status card */}
      <div className="card flex items-center gap-4">
        <div className="relative flex h-4 w-4">
          {activeCount > 0 ? (
            <>
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-75" />
              <span className="relative inline-flex rounded-full h-4 w-4 bg-success" />
            </>
          ) : (
            <span className="relative inline-flex rounded-full h-4 w-4 bg-surface-3" />
          )}
        </div>
        <div>
          <div className="text-2xl font-bold font-mono text-text-primary">
            {isLoading ? "—" : activeCount}{" "}
            <span className="text-sm font-normal text-text-muted">
              active call{activeCount !== 1 ? "s" : ""}
            </span>
          </div>
          {health && (
            <div className="text-xs text-text-muted mt-0.5">
              Server uptime: {Math.floor(health.uptime / 60)}m · Model:{" "}
              {health.model}
            </div>
          )}
        </div>
      </div>

      {/* Error state */}
      {error && (
        <div className="card border-danger/30 bg-danger/5">
          <p className="text-sm text-danger">
            ⚠ Backend unreachable — {(error as Error).message}
          </p>
        </div>
      )}

      {/* Empty state */}
      {!isLoading && activeCount === 0 && !error && (
        <div className="flex flex-col items-center justify-center py-24 gap-4 text-text-muted">
          <div className="w-16 h-16 rounded-2xl bg-surface flex items-center justify-center border border-border">
            <Phone className="w-7 h-7 text-text-muted" />
          </div>
          <div className="text-center">
            <p className="font-medium text-text-secondary">No active calls</p>
            <p className="text-sm mt-1">
              When a call comes in, it will appear here instantly
            </p>
          </div>
        </div>
      )}

      {/* Active call cards */}
      {activeCount > 0 && (
        <div className="space-y-3">
          {Array.from({ length: activeCount }).map((_, i) => (
            <div
              key={i}
              className="card border-success/30 bg-success/5 flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-success/15 flex items-center justify-center">
                  <Radio className="w-4 h-4 text-success" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-text-primary">
                    Active Session #{i + 1}
                  </p>
                  <p className="text-xs text-text-muted font-mono">
                    Connected · Aria is listening
                  </p>
                </div>
              </div>
              <span className="badge badge-success">Live</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
