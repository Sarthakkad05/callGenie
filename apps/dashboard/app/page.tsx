"use client";

import { useEffect, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000";

interface HealthData {
  status: string;
  uptime: number;
  model: string;
  nodeEnv: string;
  activeSessions?: number;
}

export default function Home() {
  const [health, setHealth] = useState<HealthData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const check = async () => {
      try {
        const res = await fetch(`${API_URL}/health`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as HealthData;
        setHealth(data);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Connection failed");
      } finally {
        setLoading(false);
      }
    };
    void check();
  }, []);

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "2rem",
        padding: "2rem",
      }}
    >
      {/* Logo / title */}
      <div style={{ textAlign: "center" }}>
        <h1
          style={{
            fontSize: "3rem",
            fontWeight: 800,
            background: "linear-gradient(135deg, #6ee7f7 0%, #a78bfa 100%)",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            margin: 0,
          }}
        >
          Aria Dashboard
        </h1>
        <p style={{ color: "#6b7280", marginTop: "0.5rem", fontSize: "1.1rem" }}>
          AI Business Call Agent — Phase 3 coming soon
        </p>
      </div>

      {/* Phase badge */}
      <div
        style={{
          background: "rgba(99,102,241,0.15)",
          border: "1px solid rgba(99,102,241,0.4)",
          borderRadius: "2rem",
          padding: "0.4rem 1.2rem",
          color: "#a5b4fc",
          fontSize: "0.875rem",
          fontWeight: 600,
          letterSpacing: "0.05em",
          textTransform: "uppercase",
        }}
      >
        Phase 1 — Text-Only CLI Active
      </div>

      {/* Backend status card */}
      <div
        style={{
          background: "rgba(255,255,255,0.04)",
          border: "1px solid rgba(255,255,255,0.08)",
          borderRadius: "1rem",
          padding: "1.5rem 2rem",
          width: "100%",
          maxWidth: "480px",
          backdropFilter: "blur(8px)",
        }}
      >
        <h2 style={{ margin: "0 0 1rem", fontSize: "1rem", color: "#9ca3af", textTransform: "uppercase", letterSpacing: "0.08em" }}>
          Backend Status
        </h2>

        <p style={{ margin: "0 0 0.75rem", fontSize: "0.875rem", color: "#6b7280" }}>
          API:{" "}
          <a href={API_URL} target="_blank" rel="noreferrer" style={{ color: "#6ee7f7" }}>
            {API_URL}
          </a>
        </p>

        {loading && (
          <div style={{ color: "#9ca3af", fontSize: "0.9rem" }}>Checking connection…</div>
        )}

        {error && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              color: "#f87171",
              fontSize: "0.9rem",
            }}
          >
            <span style={{ fontSize: "1.2rem" }}>●</span>
            <span>Backend unreachable — {error}</span>
          </div>
        )}

        {health && (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            <Row label="Status" value={health.status.toUpperCase()} valueColor="#4ade80" dot />
            <Row label="Model" value={health.model} valueColor="#a78bfa" />
            <Row label="Environment" value={health.nodeEnv} />
            <Row label="Uptime" value={`${health.uptime}s`} />
            {health.activeSessions !== undefined && (
              <Row label="Active Sessions" value={String(health.activeSessions)} />
            )}
          </div>
        )}
      </div>

      {/* Phase roadmap */}
      <div style={{ maxWidth: "480px", width: "100%", color: "#6b7280", fontSize: "0.875rem" }}>
        <p style={{ margin: "0 0 0.5rem", color: "#9ca3af", fontWeight: 600 }}>Phase Roadmap</p>
        <ol style={{ margin: 0, paddingLeft: "1.25rem", lineHeight: "1.8" }}>
          <li><strong style={{ color: "#4ade80" }}>Phase 1 (Now)</strong> — Text-only CLI + Fastify API</li>
          <li>Phase 2 — Voice integration (WebRTC / Twilio)</li>
          <li>Phase 3 — Full dashboard UI (this page)</li>
          <li>Phase 4 — Multi-tenant SaaS + billing</li>
        </ol>
      </div>
    </main>
  );
}

function Row({
  label,
  value,
  valueColor = "#e5e7eb",
  dot = false,
}: {
  label: string;
  value: string;
  valueColor?: string;
  dot?: boolean;
}) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
      <span style={{ color: "#6b7280" }}>{label}</span>
      <span style={{ color: valueColor, fontWeight: 600, display: "flex", alignItems: "center", gap: "0.35rem" }}>
        {dot && <span style={{ fontSize: "0.75rem" }}>●</span>}
        {value}
      </span>
    </div>
  );
}
