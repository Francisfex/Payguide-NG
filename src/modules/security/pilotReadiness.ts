import type { SupabaseClient } from "@supabase/supabase-js";
import { getActiveMembership } from "@/modules/tenancy/onboarding";

export interface ReadinessCheckResult {
readyForPilot: boolean;
checks: {
supabaseUrlConfigured: boolean;
supabaseAnonConfigured: boolean;
supabaseServiceRoleConfigured: boolean;
webhookSecretConfigured: boolean;
flutterwaveKeysConfigured: boolean;
};
missingKeys: string[];
}

export function inspectServerReadiness(): ReadinessCheckResult {
const supabaseUrlConfigured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim());
const supabaseAnonConfigured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim());
const supabaseServiceRoleConfigured = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
const webhookSecretConfigured = Boolean(
process.env.BANK_EMAIL_WEBHOOK_SECRET?.trim() || process.env.INGESTION_WEBHOOK_SECRET?.trim()
);
const flutterwaveKeysConfigured = Boolean(
process.env.FLUTTERWAVE_SECRET_KEY?.trim() && process.env.FLUTTERWAVE_WEBHOOK_HASH?.trim()
);

const missingKeys: string[] = [];
if (!supabaseUrlConfigured) missingKeys.push("NEXT_PUBLIC_SUPABASE_URL");
if (!supabaseAnonConfigured) missingKeys.push("NEXT_PUBLIC_SUPABASE_ANON_KEY");
if (!supabaseServiceRoleConfigured) missingKeys.push("SUPABASE_SERVICE_ROLE_KEY");
if (!webhookSecretConfigured) missingKeys.push("BANK_EMAIL_WEBHOOK_SECRET");
if (!flutterwaveKeysConfigured) {
missingKeys.push("FLUTTERWAVE_SECRET_KEY / FLUTTERWAVE_WEBHOOK_HASH");
}

return {
readyForPilot:
  supabaseUrlConfigured &&
  supabaseAnonConfigured &&
  supabaseServiceRoleConfigured &&
  webhookSecretConfigured,
checks: {
  supabaseUrlConfigured,
  supabaseAnonConfigured,
  supabaseServiceRoleConfigured,
  webhookSecretConfigured,
  flutterwaveKeysConfigured,
},
missingKeys,
};
}

export async function authorizeReadinessCheck(
adminDb: SupabaseClient,
actorId: string,
businessId?: string | null
) {
if (!businessId) {
const { data: memberships } = await adminDb
  .from("business_members")
  .select("business_id, role, status")
  .eq("user_id", actorId)
  .eq("status", "active")
  .limit(1);

if (!memberships || memberships.length === 0) {
  return {
    ok: false as const,
    statusCode: 403,
    error: "Forbidden: no active business membership found for caller",
  };
}
return { ok: true as const, role: memberships[0].role };
}

const membership = await getActiveMembership(adminDb, businessId, actorId);
if (!membership) {
return {
  ok: false as const,
  statusCode: 403,
  error: "Forbidden: caller is not an active member of this business",
};
}

return { ok: true as const, role: membership.role };
}
