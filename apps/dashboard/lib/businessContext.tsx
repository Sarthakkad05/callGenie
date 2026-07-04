"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { createClient } from "./supabase/client";
import { setBusinessId, getBusiness, Business } from "./api";
import type { User } from "@supabase/supabase-js";

interface BusinessContextType {
  businessId: string | null;
  business: Business | null;
  isLoading: boolean;
  isAuthenticated: boolean;
}

const BusinessContext = createContext<BusinessContextType>({
  businessId: null,
  business: null,
  isLoading: true,
  isAuthenticated: false,
});

export function BusinessProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
  const [businessId, setBusinessIdState] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Listen for Supabase auth state changes
  useEffect(() => {
    const supabase = createClient();

    // Get initial session
    supabase.auth.getUser().then(({ data: { user } }) => {
      setUser(user);
      if (!user) setIsLoading(false);
    });

    // Subscribe to auth changes (login/logout)
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setUser(session?.user ?? null);
        if (!session?.user) {
          setBusiness(null);
          setBusinessIdState(null);
          setBusinessId(null);
          setIsLoading(false);
        }
      }
    );

    return () => subscription.unsubscribe();
  }, []);

  // When we have a user, look up (or create) their business
  useEffect(() => {
    if (!user?.email) return;

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

    setIsLoading(true);

    // Fetch business by owner email using the service role key (server-side)
    // We call our own server API to avoid exposing service role key in browser
    fetch(`/api/business?email=${encodeURIComponent(user.email)}`)
      .then((r) => r.json())
      .then(async (data) => {
        if (data.id) {
          setBusinessIdState(data.id);
          setBusinessId(data.id);
          setBusiness(data);
        }
        setIsLoading(false);
      })
      .catch((err) => {
        console.error("Failed to load business", err);
        setIsLoading(false);
      });
  }, [user?.email]);

  return (
    <BusinessContext.Provider
      value={{
        businessId,
        business,
        isLoading,
        isAuthenticated: !!user,
      }}
    >
      {children}
    </BusinessContext.Provider>
  );
}

export function useBusiness() {
  return useContext(BusinessContext);
}
