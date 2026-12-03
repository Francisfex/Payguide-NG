import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getActiveMembership, logStaffActivity } from "@/modules/tenancy/onboarding";
import { hasPermission } from "@/modules/tenancy/permissions";

export type VerificationStatus =
  | "VERIFIED"
  | "POSSIBLE_MATCH"
  | "UNMATCHED"
  | "MISMATCH"
  | "DUPLICATE";

export const verifyPaymentSchema = z.object({
  businessId: z.string().uuid("Valid businessId is required"),
  transactionId: z.string().uuid("Valid transactionId is required"),
  expectedAmountKobo: z.number().int().positive("Expected amount must be greater than 0"),
  expectedAccountNumber: z
    .string()
    .trim()
    .regex(/^\d{10}$/, "Expected account number must be 10 digits")
    .optional()
    .or(z.literal("")),
  expectedReference: z.string().trim().max(140).optional().or(z.literal("")),
});

export function evaluateServerVerification(params: {
  txAmountKobo: number;
  expectedAmountKobo: number;
  evidenceLevel: number;
  sourceType: string;
  txAccountNumber: string | null;
  expectedAccountNumber?: string;
  txReference: string | null;
  expectedReference?: string;
  isDuplicateRef: boolean;
}): {
  status: VerificationStatus;
  reason: string;
  authoritative: boolean;
} {
  if (params.isDuplicateRef) {
    return {
      status: "DUPLICATE",
      reason: "Duplicate payment reference or transaction detected by server.",
      authoritative: false,
    };
  }

  if (params.txAmountKobo !== params.expectedAmountKobo) {
    return {
      status: "MISMATCH",
      reason: `Amount mismatch: received ${params.txAmountKobo} kobo vs expected ${params.expectedAmountKobo} kobo.`,
      authoritative: false,
    };
  }

  if (
    params.expectedAccountNumber &&
    params.txAccountNumber &&
    params.txAccountNumber !== params.expectedAccountNumber
  ) {
    return {
      status: "MISMATCH",
      reason: "Receiving account number does not match configured merchant account.",
      authoritative: false,
    };
  }

  // Receipts, OCR, and manual claims are Level 1 supporting evidence only.
  if (
    params.evidenceLevel < 4 ||
    params.sourceType === "receipt_ocr" ||
    params.sourceType === "manual_claim"
  ) {
    return {
      status: "POSSIBLE_MATCH",
      reason:
        "Amount/details align, but supporting evidence alone (receipt/OCR/email) cannot mark VERIFIED without Level 4+ server evidence.",
      authoritative: false,
    };
  }

  const refMatches =
    !params.expectedReference ||
    !params.txReference ||
    params.txReference.trim().toUpperCase() === params.expectedReference.trim().toUpperCase();

  if (!refMatches) {
    return {
      status: "POSSIBLE_MATCH",
      reason: "Amount matches Level 4+ server record, but payment reference differs; review before finalizing.",
      authoritative: false,
    };
  }

  return {
    status: "VERIFIED",
    reason: "Verified on server with Level 4+ authoritative evidence and matching amount.",
    authoritative: true,
  };
}

export async function runServerPaymentVerification(
  adminDb: SupabaseClient,
  actorId: string,
  rawInput: unknown
) {
  const parsed = verifyPaymentSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false as const,
      statusCode: 400,
      error: parsed.error.issues[0]?.message ?? "Invalid verification request",
    };
  }

  const input = parsed.data;
  const membership = await getActiveMembership(adminDb, input.businessId, actorId);
  if (!membership || !hasPermission(membership.role, "match_transaction")) {
    return {
      ok: false as const,
      statusCode: 403,
      error: "Forbidden: insufficient permission to verify payments",
    };
  }

  const { data: tx, error: txError } = await adminDb
    .from("incoming_transactions")
    .select("*")
    .eq("id", input.transactionId)
    .eq("business_id", input.businessId)
    .maybeSingle();

  if (txError || !tx) {
    return {
      ok: false as const,
      statusCode: 404,
      error: "Incoming transaction not found for this business",
    };
  }

  let isDuplicateRef = false;
  if (tx.external_reference) {
    const { data: dupes } = await adminDb
      .from("incoming_transactions")
      .select("id")
      .eq("business_id", input.businessId)
      .eq("external_reference", tx.external_reference)
      .neq("id", tx.id)
      .limit(1);

    isDuplicateRef = Boolean(dupes && dupes.length > 0);
  }

  const decision = evaluateServerVerification({
    txAmountKobo: Number(tx.amount_kobo),
    expectedAmountKobo: input.expectedAmountKobo,
    evidenceLevel: Number(tx.evidence_level ?? 1),
    sourceType: String(tx.source_type ?? "manual_claim"),
    txAccountNumber: tx.receiving_account_number ? String(tx.receiving_account_number) : null,
    expectedAccountNumber: input.expectedAccountNumber || undefined,
    txReference: tx.external_reference ? String(tx.external_reference) : null,
    expectedReference: input.expectedReference || undefined,
    isDuplicateRef,
  });

  const { data: updated, error: updateError } = await adminDb
    .from("incoming_transactions")
    .update({ status: decision.status })
    .eq("id", tx.id)
    .eq("business_id", input.businessId)
    .select("*")
    .single();

  if (updateError || !updated) {
    return {
      ok: false as const,
      statusCode: 500,
      error: updateError?.message ?? "Failed to update verification status",
    };
  }

  await logStaffActivity(adminDb, {
    businessId: input.businessId,
    actorId,
    action: "payment.verified_evaluated",
    targetType: "incoming_transaction",
    targetId: tx.id,
    metadata: {
      status: decision.status,
      authoritative: decision.authoritative,
      reason: decision.reason,
    },
  });

  return {
    ok: true as const,
    statusCode: 200,
    transaction: updated,
    verification: decision,
  };
}
