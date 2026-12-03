import { NextRequest, NextResponse } from "next/server";
import { createServiceSupabaseClient, createUserSupabaseClient } from "@/lib/supabase/server";
import { ingestPaymentEvent } from "@/modules/payments/ingestion";

function extractBearerToken(req: NextRequest): string | null {
  const authHeader = req.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  return authHeader.slice("Bearer ".length).trim();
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
  const result = await ingestPaymentEvent(adminDb, authData.user.id, body);

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.statusCode });
  }

  if (result.duplicate) {
    return NextResponse.json(
      {
        duplicate: true,
        transactionId: result.transactionId,
        status: result.status,
      },
      { status: result.statusCode }
    );
  }

  return NextResponse.json({ transaction: result.transaction }, { status: result.statusCode });
}
