import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServiceSupabaseClient, createUserSupabaseClient } from "@/lib/supabase/server";
import { getActiveMembership, inviteStaffMember } from "@/modules/tenancy/onboarding";

const businessIdSchema = z.string().uuid("Invalid businessId format");

function extractBearerToken(req: NextRequest): string | null {
  const authHeader = req.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  return authHeader.slice("Bearer ".length).trim();
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ businessId: string }> }
) {
  const token = extractBearerToken(req);
  if (!token) {
    return NextResponse.json({ error: "Unauthorized: Bearer token required" }, { status: 401 });
  }

  const userClient = createUserSupabaseClient(token);
  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user) {
    return NextResponse.json({ error: "Unauthorized: invalid session" }, { status: 401 });
  }

  const { businessId } = await context.params;
  const parsedId = businessIdSchema.safeParse(businessId);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Invalid business ID" }, { status: 400 });
  }

  const adminDb = createServiceSupabaseClient();
  const membership = await getActiveMembership(adminDb, parsedId.data, authData.user.id);
  if (!membership) {
    return NextResponse.json({ error: "Forbidden: not an active member of this business" }, { status: 403 });
  }

  const { data: members, error: membersError } = await adminDb
    .from("business_members")
    .select("id, user_id, invited_email, role, status, created_at")
    .eq("business_id", parsedId.data)
    .order("created_at", { ascending: false });

  if (membersError) {
    return NextResponse.json({ error: membersError.message }, { status: 500 });
  }

  const { data: activityLogs } = await adminDb
    .from("staff_activity_logs")
    .select("id, actor_id, action, target_type, metadata, created_at")
    .eq("business_id", parsedId.data)
    .order("created_at", { ascending: false })
    .limit(20);

  return NextResponse.json({
    yourRole: membership.role,
    members: members ?? [],
    activityLogs: activityLogs ?? [],
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ businessId: string }> }
) {
  const token = extractBearerToken(req);
  if (!token) {
    return NextResponse.json({ error: "Unauthorized: Bearer token required" }, { status: 401 });
  }

  const userClient = createUserSupabaseClient(token);
  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user) {
    return NextResponse.json({ error: "Unauthorized: invalid session" }, { status: 401 });
  }

  const { businessId } = await context.params;
  const parsedId = businessIdSchema.safeParse(businessId);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Invalid business ID" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  const adminDb = createServiceSupabaseClient();
  const result = await inviteStaffMember(adminDb, {
    businessId: parsedId.data,
    actorId: authData.user.id,
    rawInput: body,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.statusCode });
  }

  return NextResponse.json({ member: result.member }, { status: result.statusCode });
}
