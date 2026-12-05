"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  getBrowserSupabaseClient,
  saveAccessToken,
  signOutSession,
} from "@/lib/supabase/browser";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    setErrorMsg(null);

    try {
      const supabase = getBrowserSupabaseClient();
      const cleanEmail = email.trim();

      if (mode === "forgot") {
        const redirectTo =
          typeof window !== "undefined"
            ? `${window.location.origin}/auth/reset-password`
            : undefined;
        const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo,
        });
        if (error) {
          setErrorMsg(error.message);
        } else {
          setMessage(
            "Password recovery instructions sent if that email exists. Check your inbox."
          );
        }
        setLoading(false);
        return;
      }

      if (mode === "signin") {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });

        if (error || !data.session?.access_token) {
          setErrorMsg(error?.message ?? "Sign-in failed. Check your email and password.");
          setLoading(false);
          return;
        }

        saveAccessToken(data.session.access_token);
        const nextPath =
          typeof window !== "undefined"
            ? new URLSearchParams(window.location.search).get("next") || "/onboarding"
            : "/onboarding";
        setMessage("Signed in successfully. Redirecting...");
        router.push(nextPath.startsWith("/") ? nextPath : "/onboarding");
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
        });

        if (error) {
          setErrorMsg(error.message);
          setLoading(false);
          return;
        }

        if (data.session?.access_token) {
          saveAccessToken(data.session.access_token);
          setMessage("Account created and signed in. Redirecting to onboarding...");
          router.push("/onboarding");
        } else {
          setMessage(
            "Account created. Check your email to confirm your address, then sign in."
          );
        }
      }
    } catch {
      setErrorMsg("Unable to reach authentication service.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSignOut() {
    setLoading(true);
    setErrorMsg(null);
    await signOutSession();
    setMessage("Signed out cleanly.");
    setLoading(false);
  }

  return (
    <main className="min-h-screen bg-[#060b14] text-slate-100 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0d1524] p-6 space-y-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
            PAYGUARD NG • Staff & Merchant Auth
          </p>
          <h1 className="mt-1 text-2xl font-bold text-white">
            {mode === "signin"
              ? "Sign In to Workspace"
              : mode === "signup"
                ? "Create Merchant Account"
                : "Recover Password"}
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Authenticated sessions power business setup, payment monitoring, and subscription billing.
          </p>
        </div>

        <div className="grid grid-cols-3 rounded-xl border border-slate-800 bg-[#060b14] p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode("signin");
              setErrorMsg(null);
              setMessage(null);
            }}
            className={`rounded-lg py-2 transition ${
              mode === "signin"
                ? "bg-emerald-500 text-slate-950"
                : "text-slate-300 hover:text-white"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("signup");
              setErrorMsg(null);
              setMessage(null);
            }}
            className={`rounded-lg py-2 transition ${
              mode === "signup"
                ? "bg-emerald-500 text-slate-950"
                : "text-slate-300 hover:text-white"
            }`}
          >
            Sign Up
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("forgot");
              setErrorMsg(null);
              setMessage(null);
            }}
            className={`rounded-lg py-2 transition ${
              mode === "forgot"
                ? "bg-emerald-500 text-slate-950"
                : "text-slate-300 hover:text-white"
            }`}
          >
            Forgot
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-sm">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Work Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@business.ng"
              className="w-full rounded-xl border border-slate-700 bg-[#060b14] px-3.5 py-2.5 text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          {mode !== "forgot" && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-700 bg-[#060b14] px-3.5 py-2.5 text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition"
          >
            {loading
              ? "Please wait..."
              : mode === "signin"
                ? "Sign In"
                : mode === "signup"
                  ? "Create Account"
                  : "Send Recovery Link"}
          </button>
        </form>

        {errorMsg && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        {message && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-3 text-xs text-emerald-200">
            {message}
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs text-slate-400">
          <button
            type="button"
            onClick={handleSignOut}
            disabled={loading}
            className="hover:text-white"
          >
            Sign Out
          </button>
          <Link href="/onboarding" className="text-emerald-400 hover:underline">
            Go to Onboarding
          </Link>
        </div>
      </div>
    </main>
  );
}
