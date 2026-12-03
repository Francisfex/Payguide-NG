import crypto from "crypto";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getActiveMembership, logStaffActivity } from "@/modules/tenancy/onboarding";
import { hasPermission } from "@/modules/tenancy/permissions";
import { computePaymentDedupHash } from "@/modules/payments/ingestion";

export const submitReceiptEvidenceSchema = z.object({
businessId: z.string().uuid("Valid businessId is required"),
claimedAmountKobo: z.number().int().positive("claimedAmountKobo must be greater than 0"),
expectedAmountKobo: z.number().int().positive().optional(),
ocrText: z.string().trim().max(4000).optional().or(z.literal("")),
receiptImageHash: z
.string()
.trim()
.regex(/^[a-fA-F0-9]{16,128}$/, "Valid receiptImageHash hex string is required"),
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
});

export function evaluateReceiptFraudFlags(params: {
claimedAmountKobo: number;
expectedAmountKobo?: number;
ocrText?: string;
duplicateImageCount: number;
duplicateRefCount: number;
}): {
flags: string[];
status: "UNMATCHED" | "MISMATCH" | "DUPLICATE";
authoritative: false;
} {
const flags: string[] = [];

if (params.duplicateImageCount > 0) {
flags.push("DUPLICATE_RECEIPT_IMAGE");
}
if (params.duplicateRefCount > 0) {
flags.push("DUPLICATE_REFERENCE");
}
if (
typeof params.expectedAmountKobo === "number" &&
params.expectedAmountKobo > 0 &&
params.claimedAmountKobo !== params.expectedAmountKobo
) {
flags.push("AMOUNT_MISMATCH_VS_ORDER");
}

const normalizedOcr = (params.ocrText ?? "").toLowerCase();
if (
normalizedOcr.includes("pending") ||
normalizedOcr.includes("processing") ||
normalizedOcr.includes("failed") ||
normalizedOcr.includes("reversed")
) {
flags.push("NON_FINAL_RECEIPT_TEXT");
}

if (params.duplicateImageCount > 0 || params.duplicateRefCount > 0) {
return { flags, status: "DUPLICATE", authoritative: false };
}
if (flags.includes("AMOUNT_MISMATCH_VS_ORDER")) {
return { flags, status: "MISMATCH", authoritative: false };
}

// Supporting evidence only (Level 1): never VERIFIED from receipt/OCR alone.
return { flags, status: "UNMATCHED", authoritative: false };
}

export async function submitReceiptSupportingEvidence(
adminDb: SupabaseClient,
actorId: string,
rawInput: unknown
) {
const parsed = submitReceiptEvidenceSchema.safeParse(rawInput);
if (!parsed.success) {
return {
  ok: false as const,
  statusCode: 400,
  error: parsed.error.issues[0]?.message ?? "Invalid receipt evidence payload",
};
}

const input = parsed.data;
const membership = await getActiveMembership(adminDb, input.businessId, actorId);
if (!membership || !hasPermission(membership.role, "match_transaction")) {
return {
  ok: false as const,
  statusCode: 403,
  error: "Forbidden: insufficient permission to submit payment receipt evidence",
};
}

const normalizedImgHash = input.receiptImageHash.toLowerCase();
const evidenceFingerprint = crypto
.createHash("sha256")
.update(`${input.businessId}|${normalizedImgHash}`)
.digest("hex");

const { data: dupImages } = await adminDb
.from("incoming_transactions")
.select("id")
.eq("business_id", input.businessId)
.ilike("external_reference", `%${normalizedImgHash.slice(0, 16)}%`)
.limit(5);

let dupRefCount = 0;
if (input.externalReference) {
const { data: dupRefs } = await adminDb
  .from("incoming_transactions")
  .select("id")
  .eq("business_id", input.businessId)
  .eq("external_reference", input.externalReference)
  .limit(5);
dupRefCount = dupRefs ? dupRefs.length : 0;
}

const assessment = evaluateReceiptFraudFlags({
claimedAmountKobo: input.claimedAmountKobo,
expectedAmountKobo: input.expectedAmountKobo,
ocrText: input.ocrText,
duplicateImageCount: dupImages ? dupImages.length : 0,
duplicateRefCount: dupRefCount,
});

const occurredAt = input.occurredAt ?? new Date().toISOString();
const dedupHash = computePaymentDedupHash({
businessId: input.businessId,
amountKobo: input.claimedAmountKobo,
receivingAccountNumber: input.receivingAccountNumber || undefined,
externalReference: input.externalReference || evidenceFingerprint.slice(0, 24),
occurredAt,
});

const { data: inserted, error: insertError } = await adminDb
.from("incoming_transactions")
.insert({
  business_id: input.businessId,
  source_type: "receipt_ocr",
  amount_kobo: input.claimedAmountKobo,
  currency: "NGN",
  sender_name: input.senderName || null,
  sender_bank: input.senderBank || null,
  receiving_account_number: input.receivingAccountNumber || null,
  external_reference: input.externalReference || null,
  occurred_at: occurredAt,
  dedup_hash: dedupHash,
  evidence_level: 1,
  status: assessment.status,
})
.select("*")
.single();

if (insertError || !inserted) {
return {
  ok: false as const,
  statusCode: 500,
  error: insertError?.message ?? "Failed to store supporting receipt evidence",
};
}

await logStaffActivity(adminDb, {
businessId: input.businessId,
actorId,
action: "receipt.evidence_submitted",
targetType: "incoming_transaction",
targetId: inserted.id,
metadata: {
  evidence_level: 1,
  authoritative: false,
  status: assessment.status,
  fraud_flags: assessment.flags,
  receipt_hash_prefix: normalizedImgHash.slice(0, 12),
},
});

return {
ok: true as const,
statusCode: 201,
transaction: inserted,
assessment,
};
}
