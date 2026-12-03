import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getActiveMembership, logStaffActivity } from "@/modules/tenancy/onboarding";
import { hasPermission } from "@/modules/tenancy/permissions";
import { computePaymentDedupHash } from "@/modules/payments/ingestion";
import { evaluateServerVerification, type VerificationStatus } from "@/modules/verification/engine";

export const csvRowSchema = z.object({
amountKobo: z.number().int().positive("Row amountKobo must be greater than 0"),
currency: z.string().trim().default("NGN"),
senderName: z.string().trim().max(140).optional().or(z.literal("")),
senderBank: z.string().trim().max(100).optional().or(z.literal("")),
receivingAccountNumber: z
.string()
.trim()
.regex(/^\d{10}$/, "Row receivingAccountNumber must be 10 digits")
.optional()
.or(z.literal("")),
externalReference: z.string().trim().max(140).optional().or(z.literal("")),
occurredAt: z.string().datetime(),
expectedAmountKobo: z.number().int().positive().optional(),
});

export const reconcileCsvSchema = z.object({
businessId: z.string().uuid("Valid businessId is required"),
statementLabel: z.string().trim().max(120).optional().or(z.literal("")),
rows: z.array(csvRowSchema).min(1, "At least one CSV row is required").max(250, "Max 250 rows per batch"),
});

export interface ReconciledRowResult {
index: number;
externalReference: string | null;
amountKobo: number;
status: VerificationStatus;
reason: string;
transactionId: string;
}

export async function reconcileStatementCsvRows(
adminDb: SupabaseClient,
actorId: string,
rawInput: unknown
) {
const parsed = reconcileCsvSchema.safeParse(rawInput);
if (!parsed.success) {
return {
  ok: false as const,
  statusCode: 400,
  error: parsed.error.issues[0]?.message ?? "Invalid CSV reconciliation payload",
};
}

const { businessId, statementLabel, rows } = parsed.data;
const membership = await getActiveMembership(adminDb, businessId, actorId);
const canReconcile =
membership &&
(hasPermission(membership.role, "reconcile_statement") ||
  hasPermission(membership.role, "match_transaction") ||
  hasPermission(membership.role, "view_reports"));

if (!canReconcile) {
return {
  ok: false as const,
  statusCode: 403,
  error: "Forbidden: insufficient permission to reconcile bank statement CSVs",
};
}

const { data: business } = await adminDb
.from("businesses")
.select("receiving_account_number")
.eq("id", businessId)
.maybeSingle();

const defaultAccount = business?.receiving_account_number
? String(business.receiving_account_number)
: undefined;

const results: ReconciledRowResult[] = [];
const seenRefsInBatch = new Set<string>();

for (let i = 0; i < rows.length; i += 1) {
const row = rows[i];
const receivingAccount = row.receivingAccountNumber || defaultAccount;
const dedupHash = computePaymentDedupHash({
  businessId,
  amountKobo: row.amountKobo,
  receivingAccountNumber: receivingAccount,
  externalReference: row.externalReference || undefined,
  occurredAt: row.occurredAt,
});

const refKey = row.externalReference ? row.externalReference.trim().toUpperCase() : "";
let isDuplicateRef = refKey.length > 0 && seenRefsInBatch.has(refKey);
if (refKey.length > 0) {
  seenRefsInBatch.add(refKey);
}

if (!isDuplicateRef && row.externalReference) {
  const { data: existingRef } = await adminDb
    .from("incoming_transactions")
    .select("id")
    .eq("business_id", businessId)
    .eq("external_reference", row.externalReference)
    .limit(1);
  if (existingRef && existingRef.length > 0) {
    isDuplicateRef = true;
  }
}

const expectedAmount = row.expectedAmountKobo ?? row.amountKobo;
const decision = evaluateServerVerification({
  txAmountKobo: row.amountKobo,
  expectedAmountKobo: expectedAmount,
  evidenceLevel: 4,
  sourceType: "csv_statement",
  txAccountNumber: receivingAccount ?? null,
  expectedAccountNumber: defaultAccount,
  txReference: row.externalReference || null,
  expectedReference: row.externalReference || undefined,
  isDuplicateRef,
});

const { data: existingDedup } = await adminDb
  .from("incoming_transactions")
  .select("id")
  .eq("business_id", businessId)
  .eq("dedup_hash", dedupHash)
  .maybeSingle();

let txId = existingDedup?.id ?? "";
const finalStatus: VerificationStatus = existingDedup ? "DUPLICATE" : decision.status;

if (existingDedup) {
  await adminDb
    .from("incoming_transactions")
    .update({ status: "DUPLICATE", evidence_level: 4 })
    .eq("id", existingDedup.id)
    .eq("business_id", businessId);
} else {
  const { data: inserted } = await adminDb
    .from("incoming_transactions")
    .insert({
      business_id: businessId,
      source_type: "csv_statement",
      amount_kobo: row.amountKobo,
      currency: row.currency,
      sender_name: row.senderName || null,
      sender_bank: row.senderBank || null,
      receiving_account_number: receivingAccount || null,
      external_reference: row.externalReference || null,
      occurred_at: row.occurredAt,
      dedup_hash: dedupHash,
      evidence_level: 4,
      status: finalStatus,
    })
    .select("id")
    .single();

  txId = inserted?.id ?? "";
}

results.push({
  index: i,
  externalReference: row.externalReference || null,
  amountKobo: row.amountKobo,
  status: finalStatus,
  reason: existingDedup
    ? "Duplicate statement row detected by server dedup_hash."
    : decision.reason,
  transactionId: txId,
});
}

const summary = {
totalRows: results.length,
verifiedCount: results.filter((r) => r.status === "VERIFIED").length,
possibleMatchCount: results.filter((r) => r.status === "POSSIBLE_MATCH").length,
unmatchedCount: results.filter((r) => r.status === "UNMATCHED").length,
mismatchCount: results.filter((r) => r.status === "MISMATCH").length,
duplicateCount: results.filter((r) => r.status === "DUPLICATE").length,
verifiedAmountKobo: results
  .filter((r) => r.status === "VERIFIED")
  .reduce((acc, r) => acc + r.amountKobo, 0),
};

await logStaffActivity(adminDb, {
businessId,
actorId,
action: "reconciliation.csv_processed",
targetType: "statement_batch",
targetId: statementLabel || `csv-${Date.now()}`,
metadata: {
  statement_label: statementLabel || null,
  summary,
},
});

return {
ok: true as const,
statusCode: 200,
statementLabel: statementLabel || "Statement CSV",
summary,
results,
};
}
