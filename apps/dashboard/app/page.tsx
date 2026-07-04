"use client";

import { useState } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import { format } from "date-fns";
import {
  Phone,
  Calendar,
  MessageSquare,
  CheckCircle,
  TrendingUp,
} from "lucide-react";
import { useAnalyticsSummary, useCallsOverTime, useCalls } from "../lib/hooks";

// ── Colors for the pie chart ────────────────────────────────
const PIE_COLORS = [
  "#6366f1", "#22d3ee", "#22c55e", "#f59e0b", "#ef4444", "#a78bfa",
];

const PERIOD_LABELS = { "7d": "7 days", "30d": "30 days", "90d": "90 days" } as const;
type Period = keyof typeof PERIOD_LABELS;

// ── Stat Card ───────────────────────────────────────────────
function StatCard({
  title,
  value,
  icon: Icon,
  color = "text-primary",
  sub,
}: {
  title: string;
  value: string | number;
  icon: React.ElementType;
  color?: string;
  sub?: string;
}) {
  return (
    <div className="card flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-text-muted uppercase tracking-wide">
          {title}
        </span>
        <div className={`p-2 rounded-lg bg-surface-2 ${color}`}>
          <Icon className="w-4 h-4" />
        </div>
      </div>
      <div className="stat-number">{value}</div>
      {sub && <div className="text-xs text-text-muted">{sub}</div>}
    </div>
  );
}

// ── Custom Tooltip ──────────────────────────────────────────
function CustomTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="card !p-3 text-sm shadow-xl">
      <p className="text-text-muted mb-1">{label}</p>
      <p className="font-semibold text-primary">{payload[0]?.value} calls</p>
    </div>
  );
}

export default function AnalyticsPage() {
  const [period, setPeriod] = useState<Period>("7d");

  const summary = useAnalyticsSummary(30_000);
  const overtime = useCallsOverTime(period);
  const recentCalls = useCalls(5, 0);

  const s = summary.data;
  const chartData =
    overtime.data?.data.map((d) => ({
      date: format(new Date(d.date), "MMM d"),
      count: d.count,
    })) ?? [];

  return (
    <div className="space-y-6 animate-slide-up">
      {/* Page header */}
      <div>
        <h1 className="text-xl font-bold text-text-primary">Analytics</h1>
        <p className="text-sm text-text-muted mt-0.5">
          Real-time overview of call activity and performance
        </p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          title="Total Calls"
          value={s?.totalCalls ?? "—"}
          icon={Phone}
          color="text-primary"
          sub={`${s?.callsToday ?? 0} today`}
        />
        <StatCard
          title="Appointments Booked"
          value={s?.totalBookings ?? "—"}
          icon={Calendar}
          color="text-success"
          sub={`${s?.callsThisWeek ?? 0} calls this week`}
        />
        <StatCard
          title="Follow-ups Sent"
          value={s?.totalFollowUps ?? "—"}
          icon={MessageSquare}
          color="text-cyan"
        />
        <StatCard
          title="Resolution Rate"
          value={s ? `${s.resolvedRate}%` : "—"}
          icon={CheckCircle}
          color="text-warning"
          sub="Calls marked resolved"
        />
      </div>

      {/* Chart + Period selector */}
      <div className="card space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-primary" />
            <h2 className="text-sm font-semibold text-text-primary">
              Calls over last {PERIOD_LABELS[period]}
            </h2>
          </div>
          <div className="flex gap-1">
            {(Object.keys(PERIOD_LABELS) as Period[]).map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${
                  period === p
                    ? "bg-primary text-white"
                    : "text-text-muted hover:text-text-primary hover:bg-surface-2"
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="h-52">
          {overtime.isLoading ? (
            <div className="h-full flex items-center justify-center text-text-muted text-sm">
              Loading chart…
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                <XAxis
                  dataKey="date"
                  tick={{ fill: "#6b7280", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "#6b7280", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                />
                <Tooltip content={<CustomTooltip />} />
                <Line
                  type="monotone"
                  dataKey="count"
                  stroke="#6366f1"
                  strokeWidth={2}
                  dot={{ fill: "#6366f1", r: 3 }}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Bottom row: Pie + Recent calls */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Intent Breakdown */}
        <div className="card space-y-3">
          <h2 className="text-sm font-semibold text-text-primary">
            Intent Breakdown
          </h2>
          {s?.intentBreakdown && s.intentBreakdown.length > 0 ? (
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={s.intentBreakdown}
                    dataKey="count"
                    nameKey="intent"
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={3}
                  >
                    {s.intentBreakdown.map((_, i) => (
                      <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      background: "#1a1a1a",
                      border: "1px solid rgba(255,255,255,0.08)",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Legend
                    iconType="circle"
                    iconSize={8}
                    formatter={(v) => (
                      <span className="text-text-secondary text-xs">{v}</span>
                    )}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-52 flex items-center justify-center text-text-muted text-sm">
              No intent data yet — make a call first
            </div>
          )}
        </div>

        {/* Recent calls */}
        <div className="card space-y-3">
          <h2 className="text-sm font-semibold text-text-primary">
            Recent Calls
          </h2>
          {recentCalls.isLoading ? (
            <div className="text-text-muted text-sm">Loading…</div>
          ) : recentCalls.data?.calls.length === 0 ? (
            <div className="text-text-muted text-sm py-8 text-center">
              No calls recorded yet
            </div>
          ) : (
            <div className="space-y-2">
              {recentCalls.data?.calls.slice(0, 5).map((call) => (
                <div
                  key={call.id}
                  className="flex items-center justify-between p-3 bg-surface-2 rounded-lg"
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-mono text-text-secondary truncate max-w-[180px]">
                      {call.session_id}
                    </span>
                    <span className="text-[10px] text-text-muted">
                      {format(new Date(call.created_at), "MMM d, HH:mm")}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {call.intent_log[0] && (
                      <span className="badge badge-primary text-[10px]">
                        {call.intent_log[0]}
                      </span>
                    )}
                    <span
                      className={`badge ${call.resolved ? "badge-success" : "badge-danger"} text-[10px]`}
                    >
                      {call.resolved ? "✓" : "✗"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
