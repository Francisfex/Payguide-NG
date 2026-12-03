import crypto from "crypto";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getActiveMembership, logStaffActivity } from "@/modules/tenancy/onboarding";
import { hasPermission } from "@/modules/tenancy/permissions";

export const PLAN_CODES = ["FREE", "STARTER", "BUSINESS", "PROFESSIONAL", "ENTERPRISE"] as const;
export type PlanCode = (typeof PLAN_CODES)[number];

export const checkoutPlanSchema = z.object({
  businessId: z.string().uuid("Valid businessId is required"),
  planCode: z.enum(PLAN_CODES),
  billingCycle: z.enum(["monthly", "annual"]).default("monthly"),
});

export function verifyFlutterwaveWebhookSignature(
  signatureHeader: string | null,
  webhookHash: string | undefined
): boolean {
  if (!signatureHeader || !webhookHash || webhookHash.trim().length === 0) {
    return false;
  }
  const a = Buffer.from(signatureHeader.trim());
  const b = Buffer.from(webhookHash.trim());
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

export async function createSubscriptionCheckout(
  adminDb: SupabaseClient,
  actorId: string,
  rawInput: unknown
) {
  const parsed = checkoutPlanSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false as const,
      statusCode: 400,
      error: parsed.error.issues[0]?.message ?? "Invalid subscription request",
    };
  }

  const { businessId, planCode, billingCycle } = parsed.data;
  const membership = await getActiveMembership(adminDb, businessId, actorId);
  if (!membership || !hasPermission(membership.role, "manage_billing")) {
    return {
      ok: false as const,
      statusCode: 403,
      error: "Forbidden: only authorized billing staff can change subscription plans",
    };
  }

  const { data: plan, error: planError } = await adminDb
    .from("subscription_plans")
    .select("id, code, name, monthly_price_kobo, annual_price_kobo")
    .eq("code", planCode)
    .maybeSingle();

  if (planError || !plan) {
    return {
      ok: false as const,
      statusCode: 404,
      error: `Subscription plan '${planCode}' not found`,
    };
  }

  const txRef = `PG-SUB-${businessId.slice(0, 8)}-${Date.now()}`;

  if (planCode === "FREE") {
    const { data: sub, error: subError } = await adminDb
      .from("subscriptions")
      .upsert(
        {
          business_id: businessId,
          plan_id: plan.id,
          status: "active",
          billing_cycle: billingCycle,
        },
        { onConflict: "business_id" }
      )
      .select("*")
      .single();

    if (subError || !sub) {
      return { ok: false as const, statusCode: 500, error: subError?.message ?? "Failed to update FREE plan" };
    }

    await logStaffActivity(adminDb, {
      businessId,
      actorId,
      action: "subscription.updated",
      targetType: "subscription",
      targetId: sub.id,
      metadata: { plan_code: planCode, billing_cycle: billingCycle },
    });

    return {
      ok: true as const,
      statusCode: 200,
      mode: "immediate_free",
      txRef,
      subscription: sub,
    };
  }

  const amountKobo =
    billingCycle === "annual"
      ? Number(plan.annual_price_kobo ?? plan.monthly_price_kobo ?? 0)
      : Number(plan.monthly_price_kobo ?? 0);

  const { error: billingInsertError } = await adminDb.from("billing_transactions").insert({
    business_id: businessId,
    plan_id: plan.id,
    tx_ref: txRef,
    provider: "flutterwave",
    amount_kobo: amountKobo,
    currency: "NGN",
    status: "pending",
  });

  if (billingInsertError) {
    return {
      ok: false as const,
      statusCode: 500,
      error: billingInsertError.message,
    };
  }

  await logStaffActivity(adminDb, {
    businessId,
    actorId,
    action: "subscription.checkout_initialized",
    targetType: "billing_transaction",
    targetId: txRef,
    metadata: { plan_code: planCode, billing_cycle: billingCycle, amount_kobo: amountKobo },
  });

  return {
    ok: true as const,
    statusCode: 201,
    mode: "flutterwave_pending_verification",
    txRef,
    planCode,
    billingCycle,
    amountKobo,
    currency: "NGN",
  };
}
