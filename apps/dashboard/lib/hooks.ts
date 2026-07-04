"use client";

import { useQuery } from "@tanstack/react-query";
import {
  getCalls,
  getCall,
  getCustomers,
  getAnalyticsSummary,
  getCallsOverTime,
  getConfig,
  getHealth,
  getBusinessConfig,
} from "./api";

export function useAnalyticsSummary(refetchInterval = 30_000) {
  return useQuery({
    queryKey: ["analytics", "summary"],
    queryFn: getAnalyticsSummary,
    refetchInterval,
    staleTime: 15_000,
  });
}

export function useCallsOverTime(period: "7d" | "30d" | "90d" = "7d") {
  return useQuery({
    queryKey: ["analytics", "calls-over-time", period],
    queryFn: () => getCallsOverTime(period),
    staleTime: 60_000,
  });
}

export function useCalls(limit = 20, offset = 0) {
  return useQuery({
    queryKey: ["calls", { limit, offset }],
    queryFn: () => getCalls(limit, offset),
    staleTime: 15_000,
  });
}

export function useCall(sessionId: string) {
  return useQuery({
    queryKey: ["calls", sessionId],
    queryFn: () => getCall(sessionId),
    enabled: !!sessionId,
    staleTime: 30_000,
  });
}

export function useCustomers(search = "", limit = 20, offset = 0) {
  return useQuery({
    queryKey: ["customers", { search, limit, offset }],
    queryFn: () => getCustomers(search || undefined, limit, offset),
    staleTime: 15_000,
  });
}

export function useConfig() {
  return useQuery({
    queryKey: ["config"],
    queryFn: getConfig,
    staleTime: 30_000,
  });
}

export function useBusinessConfig(businessId?: string | null) {
  return useQuery({
    queryKey: ["businessConfig", businessId],
    queryFn: () => getBusinessConfig(businessId!),
    enabled: !!businessId,
    staleTime: 30_000,
  });
}

export function useHealth(refetchInterval = 3_000) {
  return useQuery({
    queryKey: ["health"],
    queryFn: getHealth,
    refetchInterval,
    staleTime: 2_000,
  });
}
