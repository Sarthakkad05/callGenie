"use client";

import { Sidebar } from "./Sidebar";
import { useBusiness } from "../lib/businessContext";

export function ClientLayout({ children }: { children: React.ReactNode }) {
  const { business, isLoading, isAuthenticated } = useBusiness();

  // Hide sidebar/header when unauthenticated (login) or during onboarding
  const showNav = isAuthenticated && business?.onboarding_complete;

  return (
    <>
      {showNav && <Sidebar />}

      <div className={`${showNav ? "ml-60" : ""} min-h-screen flex flex-col`}>
        {showNav && (
          <header className="sticky top-0 z-30 h-14 bg-surface border-b border-border flex items-center justify-between px-6">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-text-primary">
                {business?.agent_name || "Aria"} Dashboard
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="badge badge-primary font-mono text-[10px]">
                gpt-4o
              </span>
              <div className="w-2 h-2 rounded-full bg-success animate-pulse" />
              <span className="text-xs text-text-muted">Live</span>
            </div>
          </header>
        )}

        <main className="flex-1 p-6 animate-fade-in">{children}</main>
      </div>
    </>
  );
}
