"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createClient } from "../lib/supabase/client";
import { useBusiness } from "../lib/businessContext";
import {
  LayoutDashboard,
  Phone,
  History,
  Users,
  Settings,
  Zap,
  Wrench,
  LogOut,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/", icon: LayoutDashboard, label: "Dashboard" },
  { href: "/calls/live", icon: Phone, label: "Live Calls" },
  { href: "/calls", icon: History, label: "Call History" },
  { href: "/customers", icon: Users, label: "Customers" },
  { href: "/config", icon: Settings, label: "Knowledge Base" },
  { href: "/settings", icon: Wrench, label: "Settings" },
];

export function Sidebar() {
  const pathname = usePathname();
  const { business } = useBusiness();

  function isActive(href: string) {
    if (href === "/") return pathname === "/";
    return pathname.startsWith(href);
  }

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    window.location.href = "/login";
  }

  return (
    <aside className="fixed left-0 top-0 h-full w-60 bg-surface border-r border-border flex flex-col z-40">
      {/* Logo */}
      <div className="p-5 border-b border-border">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center">
            <Zap className="w-4 h-4 text-white" strokeWidth={2.5} />
          </div>
          <div>
            <div className="text-sm font-bold text-text-primary tracking-tight">
              {business?.agent_name || "Aria"}
            </div>
            <div className="text-[10px] text-text-muted font-mono">
              CallGenie v4
            </div>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
        <p className="section-title px-2 mt-2 mb-3">Navigation</p>
        {NAV_ITEMS.map(({ href, icon: Icon, label }) => {
          const active = isActive(href);
          return (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-150 group ${
                active
                  ? "bg-primary-muted text-primary border border-primary-border"
                  : "text-text-secondary hover:text-text-primary hover:bg-surface-2"
              }`}
            >
              <Icon
                className={`w-4 h-4 flex-shrink-0 transition-colors ${
                  active ? "text-primary" : "text-text-muted group-hover:text-text-secondary"
                }`}
              />
              {label}
            </Link>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="p-4 border-t border-border flex flex-col gap-3">
        {business && (
          <div className="px-1 text-sm text-text-secondary truncate">
            <div className="font-semibold text-text-primary">{business.name}</div>
            <div className="text-xs text-text-muted truncate">{business.owner_email}</div>
          </div>
        )}
        <button
          onClick={handleSignOut}
          className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-text-secondary rounded-lg hover:bg-surface-2 hover:text-danger transition-colors w-full"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </div>
    </aside>
  );
}
