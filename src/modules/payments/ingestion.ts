import crypto from "crypto";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getActiveMembership, logStaffActivity } from "@/modules/tenancy/onboarding";
import { hasPermission } from "@/modules/tenancy/permissions";

export const ingestPaymentSchema = z.object({
  businessId: z.string().uuid("Valid businessId is required"),
  sourceType: z.enum(["bank_email", "csv_statement", "manual_claim", "receipt_ocr"]),
  amountKobo: z.number().int().positive("Amount must be greater than 0"),
  currency: z.string().trim().default("NGN"),
  senderName: z.string().trim().max(140).optional().or(z.literal("")),
  senderBank: z.string().trim().max(100).optional().or(z.literal("")),
  receivingAccountNumber: z
    .string()
    .trim()
    .regex(/^\d{10}$/, "Receiving account must be 10 digits")
    .optional()
    .or(z.literal("")),
  externalReference: z.string().trim().max(140).optional().or(z.literal("")),
  occurredAt: z.string().datetime().optional(),
});

export type IngestPaymentInput = z.infer<typeof ingestPaymentSchema>;

export function computePaymentDedupHash(params: {
  businessId: string;
  amountKobo: number;
  receivingAccountNumber?: string;
  externalReference?: string;
  occurredAt: string;
}): string {
  const payload = [
    params.businessId,
    String(params.amountKobo),
    params.receivingAccountNumber ?? "",
    (params.externalReference ?? "").trim().toUpperCase(),
    params.occurredAt,
  ].join("|");

  return crypto.createHash("sha256").update(payload).digest("hex");
}

export async function ingestPaymentEvent(
  adminDb: SupabaseClient,
  actorId: string,
  rawInput: unknown
) {
  const parsed = ingestPaymentSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false as const,
      statusCode: 400,
      error: parsed.error.issues[0]?.message ?? "Invalid payment ingestion payload",
    };
  }

  const input = parsed.data;
  const membership = await getActiveMembership(adminDb, input.businessId, actorId);
  if (!membership || (!hasPermission(membership.role, "match_transaction") && !hasPermission(membership.role, "manage_sources"))) {
    return {
      ok: false as const,
      statusCode: 403,
      error: "Forbidden: insufficient permission to ingest payment events",
    };
  }

  const occurredAt = input.occurredAt ?? new Date().toISOString();
  const dedupHash = computePaymentDedupHash({
    businessId: input.businessId,
    amountKobo: input.amountKobo,
    receivingAccountNumber: input.receivingAccountNumber || undefined,
    externalReference: input.externalReference || undefined,
    occurredAt,
  });

  const { data: existing } = await adminDb
    .from("incoming_transactions")
    .select("id, status")
    .eq("business_id", input.businessId)
    .eq("dedup_hash", dedupHash)
    .maybeSingle();

  if (existing) {
    return {
      ok: true as const,
      statusCode: 200,
      duplicate: true,
      transactionId: existing.id,
      status: "DUPLICATE" as const,
    };
  }

  // Receipts, OCR, and manual claims never enter as VERIFIED; they start as UNMATCHED pending server evidence.
  const initialStatus = "UNMATCHED";
  const evidenceLevel = input.sourceType === "bank_email" ? 3 : input.sourceType === "csv_statement" ? 4 : 1;

  const { data: inserted, error } = await adminDb
    .from("incoming_transactions")
    .insert({
      business_id: input.businessId,
      source_type: input.sourceType,
      amount_kobo: input.amountKobo,
      currency: input.currency,
      sender_name: input.senderName || null,
      sender_bank: input.senderBank || null,
      receiving_account_number: input.receivingAccountNumber || null,
      external_reference: input.externalReference || null,
      occurred_at: occurredAt,
      dedup_hash: dedupHash,
      evidence_level: evidenceLevel,
      status: initialStatus,
    })
    .select("*")
    .single();

  if (error || !inserted) {
    return {
      ok: false as const,
      statusCode: 500,
      error: error?.message ?? "Failed to record incoming payment event",
    };
  }

  await logStaffActivity(adminDb, {
    businessId: input.businessId,
    actorId,
    action: "payment.ingested",
    targetType: "incoming_transaction",
    targetId: inserted.id,
    metadata: {
      source_type: input.sourceType,
      amount_kobo: input.amountKobo,
      evidence_level: evidenceLevel,
    },
  });

  return {
    ok: true as const,
    statusCode: 201,
    duplicate: false,
    transaction: inserted,
  };
}
