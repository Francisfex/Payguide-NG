import type { NextRequest } from "next/server";
import type { User } from "@supabase/supabase-js";
import { createServiceSupabaseClient, createUserSupabaseClient } from "@/lib/supabase/server";

export const SESSION_COOKIE_NAME = "pg_access_token";

export function extractAccessToken(req: NextRequest): string | null {
  const authHeader = req.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const bearer = authHeader.slice("Bearer ".length).trim();
    if (bearer.length > 0) {
      return bearer;
    }
  }

  const cookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value?.trim();
  return cookieToken && cookieToken.length > 0 ? cookieToken : null;
}

export async function authenticateRequest(req: NextRequest): Promise<
  | {
      ok: true;
      token: string;
      user: User;
      userClient: ReturnType<typeof createUserSupabaseClient>;
      adminDb: ReturnType<typeof createServiceSupabaseClient>;
    }
  | {
      ok: false;
      statusCode: 401;
      error: string;
    }
> {
  const token = extractAccessToken(req);
  if (!token) {
    return {
      ok: false,
      statusCode: 401,
      error: "Unauthorized: valid session or Bearer token required",
    };
  }

  const userClient = createUserSupabaseClient(token);
  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user) {
    return {
      ok: false,
      statusCode: 401,
      error: "Unauthorized: invalid or expired session",
    };
  }

  const adminDb = createServiceSupabaseClient();
  return {
    ok: true,
    token,
    user: authData.user,
    userClient,
    adminDb,
  };
}
