import { NextRequest, NextResponse } from "next/server";
import { createServiceSupabaseClient, createUserSupabaseClient } from "@/lib/supabase/server";
import { authorizeReadinessCheck, inspectServerReadiness } from "@/modules/security/pilotReadiness";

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

const businessId = req.nextUrl.searchParams.get("businessId");
const adminDb = createServiceSupabaseClient();
const authz = await authorizeReadinessCheck(adminDb, authData.user.id, businessId);
if (!authz.ok) {
return NextResponse.json({ error: authz.error }, { status: authz.statusCode });
}

const readiness = inspectServerReadiness();
return NextResponse.json({ readiness, role: authz.role }, { status: 200 });
}
