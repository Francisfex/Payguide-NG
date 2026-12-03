import { NextRequest, NextResponse } from "next/server";
import { createServiceSupabaseClient, createUserSupabaseClient } from "@/lib/supabase/server";
import { createBusinessWithOwner } from "@/modules/tenancy/onboarding";

function extractBearerToken(req: NextRequest): string | null {
  const authHeader = req.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  return authHeader.slice("Bearer ".length).trim();
}

export async function GET(req: NextRequest) {
  const token = extractBearerToken(req);
  if (!token) {
    return NextResponse.json({ error: "Unauthorized: Bearer token required" }, { status: 401 });
  }

  const userClient = createUserSupabaseClient(token);
  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user) {
    return NextResponse.json({ error: "Unauthorized: invalid session" }, { status: 401 });
  }

  const { data: memberships, error: memError } = await userClient
    .from("business_members")
    .select("business_id, role, status, businesses(id, name, category, receiving_bank_name, receiving_account_number, receiving_account_name, created_at)")
    .eq("user_id", authData.user.id)
    .eq("status", "active");

  if (memError) {
    return NextResponse.json({ error: memError.message }, { status: 500 });
  }

  return NextResponse.json({ businesses: memberships ?? [] });
}

export async function POST(req: NextRequest) {
  const token = extractBearerToken(req);
  if (!token) {
    return NextResponse.json({ error: "Unauthorized: Bearer token required" }, { status: 401 });
  }

  const userClient = createUserSupabaseClient(token);
  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user) {
    return NextResponse.json({ error: "Unauthorized: invalid session" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  const adminDb = createServiceSupabaseClient();
  const result = await createBusinessWithOwner(adminDb, authData.user.id, body);

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({ business: result.business }, { status: 201 });
}
