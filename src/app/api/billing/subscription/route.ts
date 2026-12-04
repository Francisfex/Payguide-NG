import { NextRequest, NextResponse } from "next/server";
import { createServiceSupabaseClient, createUserSupabaseClient } from "@/lib/supabase/server";
import { getActiveMembership } from "@/modules/tenancy/onboarding";
import { getFlutterwaveCheckoutUrl } from "@/modules/billing/plans";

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

const businessId = req.nextUrl.searchParams.get("businessId")?.trim() ?? "";
if (!businessId) {
return NextResponse.json({ error: "businessId query parameter is required" }, { status: 400 });
}

const adminDb = createServiceSupabaseClient();
const membership = await getActiveMembership(adminDb, businessId, authData.user.id);
if (!membership) {
return NextResponse.json(
  { error: "Forbidden: caller is not an active member of this business" },
  { status: 403 }
);
}

const [{ data: subscription }, { data: plans }, { data: billingHistory }] = await Promise.all([
adminDb
  .from("subscriptions")
  .select("*")
  .eq("business_id", businessId)
  .maybeSingle(),
adminDb.from("subscription_plans").select("*").order("monthly_price_kobo", { ascending: true }),
adminDb
  .from("billing_transactions")
  .select("*")
  .eq("business_id", businessId)
  .order("created_at", { ascending: false })
  .limit(20),
]);

const planLinks = {
STARTER: getFlutterwaveCheckoutUrl("STARTER"),
BUSINESS: getFlutterwaveCheckoutUrl("BUSINESS"),
PROFESSIONAL: getFlutterwaveCheckoutUrl("PROFESSIONAL"),
};

return NextResponse.json(
{
  businessId,
  role: membership.role,
  subscription: subscription ?? { plan_code: "FREE", status: "active" },
  plans: plans ?? [],
  billingHistory: billingHistory ?? [],
  planLinks,
},
{ status: 200 }
);
}
