import { NextRequest, NextResponse } from "next/server";
import { createServiceSupabaseClient } from "@/lib/supabase/server";
import { verifyFlutterwaveWebhookSignature } from "@/modules/billing/flutterwave";

export async function POST(req: NextRequest) {
  const signature = req.headers.get("verif-hash");
  const expectedHash = process.env.FLUTTERWAVE_WEBHOOK_HASH;

  if (!verifyFlutterwaveWebhookSignature(signature, expectedHash)) {
    return NextResponse.json({ error: "Invalid Flutterwave webhook signature" }, { status: 401 });
  }

  let payload: Record<string, unknown>;
  try {
    payload = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid webhook JSON payload" }, { status: 400 });
  }

  const data = (payload.data ?? {}) as Record<string, unknown>;
  const txRef = typeof data.tx_ref === "string" ? data.tx_ref.trim() : "";
  const status = typeof data.status === "string" ? data.status.toLowerCase() : "";

  if (!txRef) {
    return NextResponse.json({ error: "Missing tx_ref in webhook payload" }, { status: 400 });
  }

  const adminDb = createServiceSupabaseClient();
  const { data: billingTx } = await adminDb
    .from("billing_transactions")
    .select("id, business_id, plan_id, status")
    .eq("tx_ref", txRef)
    .maybeSingle();

  if (!billingTx) {
    return NextResponse.json({ received: true, matched: false }, { status: 200 });
  }

  if (status === "successful") {
    await adminDb
      .from("billing_transactions")
      .update({ status: "paid", paid_at: new Date().toISOString() })
      .eq("id", billingTx.id);

    await adminDb
      .from("subscriptions")
      .upsert(
        {
          business_id: billingTx.business_id,
          plan_id: billingTx.plan_id,
          status: "active",
        },
        { onConflict: "business_id" }
      );
  }

  return NextResponse.json({ received: true, matched: true, txRef }, { status: 200 });
}
