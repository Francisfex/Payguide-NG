import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { computePaymentDedupHash } from "@/modules/payments/ingestion";

export const monoTransactionSyncSchema = z.object({
businessId: z.string().uuid("Valid businessId is required"),
monoAccountId: z.string().trim().min(4, "monoAccountId is required").max(120),
transactions: z
.array(
  z.object({
    id: z.string().trim().min(1).max(140),
    amountKobo: z.number().int().positive(),
    narration: z.string().trim().max(240).optional().or(z.literal("")),
    reference: z.string().trim().max(140).optional().or(z.literal("")),
    receivingAccountNumber: z
      .string()
      .trim()
      .regex(/^\d{10}$/)
      .optional()
      .or(z.literal("")),
    senderName: z.string().trim().max(140).optional().or(z.literal("")),
    senderBank: z.string().trim().max(100).optional().or(z.literal("")),
    occurredAt: z.string().datetime(),
  })
)
.min(1)
.max(100),
});

export function isMonoServerConfigured(): boolean {
return Boolean(process.env.MONO_SECRET_KEY && process.env.MONO_SECRET_KEY.trim().length > 0);
}

export async function ingestMonoBankTransactions(
adminDb: SupabaseClient,
rawInput: unknown
) {
const parsed = monoTransactionSyncSchema.safeParse(rawInput);
if (!parsed.success) {
return {
  ok: false as const,
  statusCode: 400,
  error: parsed.error.issues[0]?.message ?? "Invalid Mono transaction payload",
};
}

const { businessId, monoAccountId, transactions } = parsed.data;
const { data: business } = await adminDb
.from("businesses")
.select("id, receiving_account_number")
.eq("id", businessId)
.maybeSingle();

if (!business) {
return { ok: false as const, statusCode: 404, error: "Business not found" };
}

const defaultAccount = business.receiving_account_number
? String(business.receiving_account_number)
: undefined;

let insertedCount = 0;
let duplicateCount = 0;

for (const tx of transactions) {
const accountNum = tx.receivingAccountNumber || defaultAccount;
const refValue = tx.reference || `MONO-${tx.id}`;
const dedupHash = computePaymentDedupHash({
  businessId,
  amountKobo: tx.amountKobo,
  receivingAccountNumber: accountNum,
  externalReference: refValue,
  occurredAt: tx.occurredAt,
});

const { data: existing } = await adminDb
  .from("incoming_transactions")
  .select("id")
  .eq("business_id", businessId)
  .eq("dedup_hash", dedupHash)
  .maybeSingle();

if (existing) {
  duplicateCount += 1;
  continue;
}

const { error: insertErr } = await adminDb.from("incoming_transactions").insert({
  business_id: businessId,
  source_type: "csv_statement",
  amount_kobo: tx.amountKobo,
  currency: "NGN",
  sender_name: tx.senderName || tx.narration || null,
  sender_bank: tx.senderBank || `Mono (${monoAccountId})`,
  receiving_account_number: accountNum || null,
  external_reference: refValue,
  occurred_at: tx.occurredAt,
  dedup_hash: dedupHash,
  evidence_level: 4,
  status: "POSSIBLE_MATCH",
});

if (!insertErr) {
  insertedCount += 1;
}
}

return {
ok: true as const,
statusCode: 200,
monoAccountId,
monoSecretConfigured: isMonoServerConfigured(),
insertedCount,
duplicateCount,
};
}
