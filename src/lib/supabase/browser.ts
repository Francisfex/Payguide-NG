"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let browserClient: SupabaseClient | null = null;
const TOKEN_STORAGE_KEY = "payguard_access_token";

export function getBrowserSupabaseClient(): SupabaseClient {
  if (browserClient) {
    return browserClient;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

  browserClient = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  });

  return browserClient;
}

export async function syncServerSessionCookie(accessToken: string | null): Promise<void> {
  if (typeof window === "undefined") {
    return;
  }
  try {
    if (accessToken) {
      await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessToken }),
      });
    } else {
      await fetch("/api/auth/session", { method: "DELETE" });
    }
  } catch {
    // Non-blocking fallback
  }
}

export async function getActiveAccessToken(): Promise<string | null> {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const supabase = getBrowserSupabaseClient();
    const { data } = await supabase.auth.getSession();
    const sessionToken = data.session?.access_token ?? null;
    if (sessionToken) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, sessionToken);
      return sessionToken;
    }
  } catch {
    // Fallback to stored token
  }

  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function saveAccessToken(token: string | null): void {
  if (typeof window === "undefined") {
    return;
  }
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
  void syncServerSessionCookie(token);
}

export async function signOutSession(): Promise<void> {
  if (typeof window === "undefined") {
    return;
  }
  try {
    const supabase = getBrowserSupabaseClient();
    await supabase.auth.signOut();
  } catch {
    // Continue clearing session state
  }
  window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  await syncServerSessionCookie(null);
}
