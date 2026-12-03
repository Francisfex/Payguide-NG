import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getActiveMembership, logStaffActivity } from "@/modules/tenancy/onboarding";
import { hasPermission } from "@/modules/tenancy/permissions";
import { evaluateServerVerification, type VerificationStatus } from "@/modules/verification/engine";

export const matchOrderSchema = z.object({
businessId: z.string().uuid("Valid businessId is required"),
orderId: z.string().uuid("Valid orderId is required"),
transactionId: z.string().uuid("Valid transactionId is required"),
});

export async function matchPaymentToOrder(
adminDb: SupabaseClient,
actorId: string,
rawInput: unknown
) {
const parsed = matchOrderSchema.safeParse(rawInput);
if (!parsed.success) {
return {
  ok: false as const,
  statusCode: 400,
  error: parsed.error.issues[0]?.message ?? "Invalid order match payload",
};
}

const { businessId, orderId, transactionId } = parsed.data;
const membership = await getActiveMembership(adminDb, businessId, actorId);
if (!membership || !hasPermission(membership.role, "match_transaction")) {
return {
  ok: false as const,
  statusCode: 403,
  error: "Forbidden: insufficient permission to match payments to orders",
};
}

const [{ data: order, error: orderErr }, { data: tx, error: txErr }, { data: biz }] =
await Promise.all([
  adminDb
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .eq("business_id", businessId)
    .maybeSingle(),
  adminDb
    .from("incoming_transactions")
    .select("*")
    .eq("id", transactionId)
    .eq("business_id", businessId)
    .maybeSingle(),
  adminDb
    .from("businesses")
    .select("receiving_account_number")
    .eq("id", businessId)
    .maybeSingle(),
]);

if (orderErr || !order) {
return { ok: false as const, statusCode: 404, error: "Order not found for this business" };
}
if (txErr || !tx) {
return { ok: false as const, statusCode: 404, error: "Transaction not found for this business" };
}

let isDuplicateRef = false;
if (tx.external_reference) {
const { data: dupes } = await adminDb
  .from("incoming_transactions")
  .select("id")
  .eq("business_id", businessId)
  .eq("external_reference", tx.external_reference)
  .neq("id", tx.id)
  .limit(1);
isDuplicateRef = Boolean(dupes && dupes.length > 0);
}

const expectedAmountKobo = Number(order.amount_kobo ?? order.total_amount_kobo ?? 0);
const decision = evaluateServerVerification({
txAmountKobo: Number(tx.amount_kobo),
expectedAmountKobo,
evidenceLevel: Number(tx.evidence_level ?? 1),
sourceType: String(tx.source_type ?? "manual_claim"),
txAccountNumber: tx.receiving_account_number ? String(tx.receiving_account_number) : null,
expectedAccountNumber: biz?.receiving_account_number
  ? String(biz.receiving_account_number)
  : undefined,
txReference: tx.external_reference ? String(tx.external_reference) : null,
expectedReference: order.reference_code ? String(order.reference_code) : undefined,
isDuplicateRef,
});

const nextStatus: VerificationStatus = decision.status;

await adminDb
.from("incoming_transactions")
.update({ status: nextStatus })
.eq("id", tx.id)
.eq("business_id", businessId);

const orderStatus = decision.authoritative ? "paid" : "pending_verification";
await adminDb
.from("orders")
.update({ status: orderStatus })
.eq("id", order.id)
.eq("business_id", businessId);

await logStaffActivity(adminDb, {
businessId,
actorId,
action: "order.payment_matched",
targetType: "order",
targetId: order.id,
metadata: {
  transaction_id: tx.id,
  verification_status: nextStatus,
  order_status: orderStatus,
},
});

return {
ok: true as const,
statusCode: 200,
orderId: order.id,
transactionId: tx.id,
orderStatus,
verification: decision,
};
}
