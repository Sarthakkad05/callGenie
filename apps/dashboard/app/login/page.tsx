"use client";

import { createClient } from "../../lib/supabase/client";
import { Zap } from "lucide-react";

export default function LoginPage() {
  async function handleGoogleSignIn() {
    const supabase = createClient();
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="card max-w-md w-full space-y-8 p-8 border border-border bg-surface shadow-2xl rounded-2xl animate-fade-in">
        <div className="text-center">
          <div className="w-16 h-16 bg-primary rounded-2xl mx-auto flex items-center justify-center shadow-lg shadow-primary/20 mb-6">
            <Zap className="w-8 h-8 text-white" strokeWidth={2.5} />
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-text-primary">
            CallGenie
          </h1>
          <p className="text-text-secondary mt-3 text-sm">
            AI-powered voice agents for your business
          </p>
        </div>

        <button
          onClick={handleGoogleSignIn}
          className="btn-primary w-full justify-center h-12 text-base font-medium"
        >
          Continue with Google
        </button>

        <p className="text-xs text-center text-text-muted mt-8">
          By signing in, you agree to our Terms of Service and Privacy Policy.
        </p>
      </div>
    </div>
  );
}
