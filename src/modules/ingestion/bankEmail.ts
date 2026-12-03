import crypto from "crypto";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { computePaymentDedupHash } from "@/modules/payments/ingestion";

export const bankEmailWebhookSchema = z.object({
  businessId: z.string().uuid("Valid businessId is required"),
  senderEmail: z.string().trim().email("Valid senderEmail is required").max(160),
  subject: z.string().trim().max(240).optional().or(z.literal("")),
  amountKobo: z.number().int().positive("amountKobo must be greater than 0"),
  currency: z.string().trim().default("NGN"),
  senderName: z.string().trim().max(140).optional().or(z.literal("")),
  senderBank: z.string().trim().max(100).optional().or(z.literal("")),
  receivingAccountNumber: z
    .string()
    .trim()
    .regex(/^\d{10}$/, "receivingAccountNumber must be 10 digits")
    .optional()
    .or(z.literal("")),
  externalReference: z.string().trim().max(140).optional().or(z.literal("")),
  occurredAt: z.string().datetime().optional(),
  authCheckPassed: z.boolean().optional().default(true),
});

export function verifyWebhookSecret(
  providedSecret: string | null,
  expectedSecret: string | undefined
): boolean {
  if (!providedSecret || !expectedSecret || expectedSecret.trim().length === 0) {
    return false;
  }
  const a = Buffer.from(providedSecret.trim());
  const b = Buffer.from(expectedSecret.trim());
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

export async function ingestBankEmailWebhook(
  adminDb: SupabaseClient,
  rawInput: unknown
) {
  const parsed = bankEmailWebhookSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false as const,
      statusCode: 400,
      error: parsed.error.issues[0]?.message ?? "Invalid bank email webhook payload",
    };
  }

  const input = parsed.data;
  const { data: business, error: bizError } = await adminDb
    .from("businesses")
    .select("id, receiving_account_number")
    .eq("id", input.businessId)
    .maybeSingle();

  if (bizError || !business) {
    return {
      ok: false as const,
      statusCode: 404,
      error: "Business not found for webhook ingestion",
    };
  }

  const occurredAt = input.occurredAt ?? new Date().toISOString();
  const receivingAccount =
    input.receivingAccountNumber || business.receiving_account_number || undefined;

  const dedupHash = computePaymentDedupHash({
    businessId: input.businessId,
    amountKobo: input.amountKobo,
    receivingAccountNumber: receivingAccount,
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

  // Bank email alerts provide Level 3 supporting evidence at most; never auto-VERIFIED.
  const status = input.authCheckPassed ? "POSSIBLE_MATCH" : "UNMATCHED";
  const evidenceLevel = input.authCheckPassed ? 3 : 2;

  const { data: inserted, error: insertError } = await adminDb
    .from("incoming_transactions")
    .insert({
      business_id: input.businessId,
      source_type: "bank_email",
      amount_kobo: input.amountKobo,
      currency: input.currency,
      sender_name: input.senderName || null,
      sender_bank: input.senderBank || input.senderEmail,
      receiving_account_number: receivingAccount || null,
      external_reference: input.externalReference || null,
      occurred_at: occurredAt,
      dedup_hash: dedupHash,
      evidence_level: evidenceLevel,
      status,
    })
    .select("*")
    .single();

  if (insertError || !inserted) {
    return {
      ok: false as const,
      statusCode: 500,
      error: insertError?.message ?? "Failed to store bank email transaction",
    };
  }

  return {
    ok: true as const,
    statusCode: 201,
    duplicate: false,
    transaction: inserted,
    evidenceLevel,
  };
}
