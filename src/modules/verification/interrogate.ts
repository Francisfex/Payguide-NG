import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getActiveMembership, logStaffActivity } from "@/modules/tenancy/onboarding";
import { hasPermission } from "@/modules/tenancy/permissions";
import type { VerificationStatus } from "@/modules/verification/engine";

export const interrogatePaymentSchema = z.object({
businessId: z.string().uuid("Valid businessId is required"),
transactionId: z.string().uuid().optional(),
orderId: z.string().uuid().optional(),
claimedAmountKobo: z.number().int().positive().optional(),
claimedReference: z.string().trim().max(140).optional().or(z.literal("")),
claimedAccountNumber: z
.string()
.trim()
.regex(/^\d{10}$/, "claimedAccountNumber must be 10 digits")
.optional()
.or(z.literal("")),
});

export interface InterrogationFinding {
check: string;
passed: boolean;
detail: string;
}

export interface InterrogationVerdict {
status: VerificationStatus;
verdictLabel: string;
authoritative: boolean;
highestEvidenceLevel: number;
findings: InterrogationFinding[];
}

export async function interrogatePaymentClaim(
adminDb: SupabaseClient,
actorId: string,
rawInput: unknown
) {
const parsed = interrogatePaymentSchema.safeParse(rawInput);
if (!parsed.success) {
return {
  ok: false as const,
  statusCode: 400,
  error: parsed.error.issues[0]?.message ?? "Invalid payment interrogation input",
};
}

const input = parsed.data;
const membership = await getActiveMembership(adminDb, input.businessId, actorId);
const canInterrogate =
membership &&
(hasPermission(membership.role, "match_transaction") ||
  hasPermission(membership.role, "view_reports") ||
  hasPermission(membership.role, "reconcile_statement"));

if (!canInterrogate) {
return {
  ok: false as const,
  statusCode: 403,
  error: "Forbidden: insufficient role permission to interrogate payments",
};
}

const { data: business } = await adminDb
.from("businesses")
.select("id, receiving_account_number")
.eq("id", input.businessId)
.maybeSingle();

if (!business) {
return { ok: false as const, statusCode: 404, error: "Business not found" };
}

let orderRecord: Record<string, unknown> | null = null;
if (input.orderId) {
const { data: ord } = await adminDb
  .from("orders")
  .select("*")
  .eq("id", input.orderId)
  .eq("business_id", input.businessId)
  .maybeSingle();
orderRecord = ord as Record<string, unknown> | null;
}

let txRecord: Record<string, unknown> | null = null;
if (input.transactionId) {
const { data: tx } = await adminDb
  .from("incoming_transactions")
  .select("*")
  .eq("id", input.transactionId)
  .eq("business_id", input.businessId)
  .maybeSingle();
txRecord = tx as Record<string, unknown> | null;
} else if (input.claimedReference) {
const { data: byRef } = await adminDb
  .from("incoming_transactions")
  .select("*")
  .eq("business_id", input.businessId)
  .eq("external_reference", input.claimedReference)
  .order("created_at", { ascending: false })
  .limit(1)
  .maybeSingle();
txRecord = byRef as Record<string, unknown> | null;
}

const expectedAmountKobo =
input.claimedAmountKobo ??
Number(orderRecord?.amount_kobo ?? orderRecord?.total_amount_kobo ?? 0);

const expectedAccount =
input.claimedAccountNumber ||
(business.receiving_account_number ? String(business.receiving_account_number) : undefined);

const findings: InterrogationFinding[] = [];

if (!txRecord) {
findings.push({
  check: "server_record_presence",
  passed: false,
  detail:
    "No matching incoming transaction found in System B records yet. Treat any customer screen/alert claim as unconfirmed until bank email or statement evidence arrives.",
});

const verdict: InterrogationVerdict = {
  status: "UNMATCHED",
  verdictLabel: "NO SERVER RECORD — DO NOT RELEASE GOODS ON CLAIM ALONE",
  authoritative: false,
  highestEvidenceLevel: 0,
  findings,
};

await logStaffActivity(adminDb, {
  businessId: input.businessId,
  actorId,
  action: "payment.interrogated",
  targetType: "order",
  targetId: input.orderId ?? "unmatched-claim",
  metadata: { status: verdict.status, claimed_reference: input.claimedReference || null },
});

return { ok: true as const, statusCode: 200, verdict, transaction: null, order: orderRecord };
}

const txId = String(txRecord.id);
const txAmountKobo = Number(txRecord.amount_kobo ?? 0);
const evidenceLevel = Number(txRecord.evidence_level ?? 1);
const sourceType = String(txRecord.source_type ?? "manual_claim");
const txAccount = txRecord.receiving_account_number
? String(txRecord.receiving_account_number)
: null;
const txRef = txRecord.external_reference ? String(txRecord.external_reference) : null;

let duplicateCount = 0;
if (txRef) {
const { data: dupes } = await adminDb
  .from("incoming_transactions")
  .select("id")
  .eq("business_id", input.businessId)
  .eq("external_reference", txRef)
  .neq("id", txId)
  .limit(5);
duplicateCount = dupes ? dupes.length : 0;
}

const duplicateCheckPassed = duplicateCount === 0;
findings.push({
check: "duplicate_reference_check",
passed: duplicateCheckPassed,
detail: duplicateCheckPassed
  ? "No duplicate reference found across this business."
  : `Duplicate reference detected (${duplicateCount} other record(s) share this reference).`,
});

const amountMatches = expectedAmountKobo > 0 ? txAmountKobo === expectedAmountKobo : true;
findings.push({
check: "amount_kobo_check",
passed: amountMatches,
detail: amountMatches
  ? `Amount aligns (${txAmountKobo} kobo).`
  : `Amount mismatch: record has ${txAmountKobo} kobo vs expected ${expectedAmountKobo} kobo.`,
});

const accountMatches =
!expectedAccount || !txAccount ? true : txAccount === expectedAccount;
findings.push({
check: "receiving_account_check",
passed: accountMatches,
detail: accountMatches
  ? "Receiving account aligns with merchant configuration."
  : `Receiving account mismatch: record has ${txAccount} vs expected ${expectedAccount}.`,
});

const hasAuthoritativeEvidence =
evidenceLevel >= 4 && sourceType !== "receipt_ocr" && sourceType !== "manual_claim";
findings.push({
check: "evidence_hierarchy_check",
passed: hasAuthoritativeEvidence,
detail: hasAuthoritativeEvidence
  ? `Authoritative server evidence present (Level ${evidenceLevel}, source: ${sourceType}).`
  : `Supporting evidence only (Level ${evidenceLevel}, source: ${sourceType}). Receipts/OCR/unverified claims cannot mark VERIFIED alone.`,
});

let status: VerificationStatus;
let verdictLabel: string;

if (!duplicateCheckPassed) {
status = "DUPLICATE";
verdictLabel = "FLAGGED DUPLICATE — HOLD FOR OWNER/MANAGER REVIEW";
} else if (!amountMatches || !accountMatches) {
status = "MISMATCH";
verdictLabel = "MISMATCH DETECTED — POSSIBLE SHORT/FAKE CLAIM";
} else if (!hasAuthoritativeEvidence) {
status = evidenceLevel >= 3 ? "POSSIBLE_MATCH" : "UNMATCHED";
verdictLabel =
  evidenceLevel >= 3
    ? "POSSIBLE MATCH (LEVEL 3 EMAIL/SIGNAL) — AWAIT LEVEL 4+ CONFIRMATION"
    : "UNVERIFIED SUPPORTING EVIDENCE ONLY — NOT VERIFIED";
} else {
status = "VERIFIED";
verdictLabel = "VERIFIED ON SERVER (LEVEL 4+ AUTHORITATIVE EVIDENCE)";
}

await adminDb
.from("incoming_transactions")
.update({ status })
.eq("id", txId)
.eq("business_id", input.businessId);

if (orderRecord && status === "VERIFIED") {
await adminDb
  .from("orders")
  .update({ status: "paid" })
  .eq("id", String(orderRecord.id))
  .eq("business_id", input.businessId);
}

await logStaffActivity(adminDb, {
businessId: input.businessId,
actorId,
action: "payment.interrogated",
targetType: "incoming_transaction",
targetId: txId,
metadata: {
  status,
  authoritative: hasAuthoritativeEvidence && duplicateCheckPassed && amountMatches && accountMatches,
  highest_evidence_level: evidenceLevel,
},
});

return {
ok: true as const,
statusCode: 200,
verdict: {
  status,
  verdictLabel,
  authoritative:
    hasAuthoritativeEvidence && duplicateCheckPassed && amountMatches && accountMatches,
  highestEvidenceLevel: evidenceLevel,
  findings,
},
transaction: { ...txRecord, status },
order: orderRecord,
};
}
