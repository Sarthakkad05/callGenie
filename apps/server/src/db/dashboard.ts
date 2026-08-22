import { supabase } from "./supabase.js";

// ============================================================
// Dashboard Analytics DAOs
// ============================================================

export async function getAnalyticsSummary(businessId: string | undefined) {
  const now = new Date();
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - 7);

  const buildQuery = (table: string, filterByDate?: { col: string; val: string }, filterByEvent?: string) => {
    let q = supabase.from(table).select("*", { count: "exact", head: true });
    if (businessId) q = q.eq("business_id", businessId);
    if (filterByDate) q = q.gte(filterByDate.col, filterByDate.val);
    if (filterByEvent) q = q.eq("event_type", filterByEvent);
    return q;
  };

  const [
    { count: totalCalls },
    { count: callsToday },
    { count: callsThisWeek },
    { count: totalBookings },
    { count: totalFollowUps },
    { count: resolvedCalls },
  ] = await Promise.all([
    buildQuery("call_transcripts"),
    buildQuery("call_transcripts", { col: "created_at", val: todayStart.toISOString() }),
    buildQuery("call_transcripts", { col: "created_at", val: weekStart.toISOString() }),
    buildQuery("analytics_events", undefined, "appointment_booked"),
    buildQuery("analytics_events", undefined, "followup_sent"),
    (() => {
      let q = supabase.from("call_transcripts").select("*", { count: "exact", head: true }).eq("resolved", true);
      if (businessId) q = q.eq("business_id", businessId);
      return q;
    })(),
  ]);

  let intentQ = supabase.from("analytics_events").select("intent").not("intent", "is", null);
  if (businessId) intentQ = intentQ.eq("business_id", businessId);
  const { data: intentData } = await intentQ;

  const intentCounts: Record<string, number> = {};
  for (const row of intentData ?? []) {
    if (row.intent) {
      intentCounts[row.intent] = (intentCounts[row.intent] ?? 0) + 1;
    }
  }
  const intentBreakdown = Object.entries(intentCounts).map(([intent, count]) => ({
    intent,
    count,
  }));

  const tc = totalCalls ?? 0;
  const resolvedRate = tc > 0 ? Math.round(((resolvedCalls ?? 0) / tc) * 100) : 0;

  return {
    totalCalls: tc,
    totalBookings: totalBookings ?? 0,
    totalFollowUps: totalFollowUps ?? 0,
    resolvedRate,
    intentBreakdown,
    callsToday: callsToday ?? 0,
    callsThisWeek: callsThisWeek ?? 0,
  };
}

export async function getCallsOverTime(businessId: string | undefined, days: number) {
  const since = new Date();
  since.setDate(since.getDate() - days);

  let q = supabase
    .from("call_transcripts")
    .select("created_at")
    .gte("created_at", since.toISOString())
    .order("created_at", { ascending: true });
  
  if (businessId) q = q.eq("business_id", businessId);

  const { data } = await q;

  const buckets: Record<string, number> = {};
  for (let i = days; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    buckets[d.toISOString().slice(0, 10)] = 0;
  }

  for (const row of data ?? []) {
    const day = (row.created_at as string).slice(0, 10);
    if (day in buckets) buckets[day]!++;
  }

  return {
    data: Object.entries(buckets).map(([date, count]) => ({ date, count })),
  };
}

export async function getConfigStats(businessId: string | undefined) {
  let q1 = supabase.from("documents").select("*", { count: "exact", head: true });
  if (businessId) q1 = q1.eq("business_id", businessId);
  const { count } = await q1;

  let q2 = supabase
    .from("documents")
    .select("created_at")
    .order("created_at", { ascending: false })
    .limit(1);
  if (businessId) q2 = q2.eq("business_id", businessId);
  const { data: lastDoc } = await q2.maybeSingle();

  return {
    docsCount: count ?? 0,
    lastSeeded: lastDoc?.created_at ?? null,
  };
}
