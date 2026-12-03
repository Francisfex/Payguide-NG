import { NextRequest, NextResponse } from "next/server";
import { createServiceSupabaseClient } from "@/lib/supabase/server";
import { ingestBankEmailWebhook, verifyWebhookSecret } from "@/modules/ingestion/bankEmail";

export async function POST(req: NextRequest) {
  const providedSecret = req.headers.get("x-payguard-webhook-secret");
  const expectedSecret =
    process.env.BANK_EMAIL_WEBHOOK_SECRET || process.env.INGESTION_WEBHOOK_SECRET;

  if (!verifyWebhookSecret(providedSecret, expectedSecret)) {
    return NextResponse.json(
      { error: "Unauthorized: invalid or missing webhook secret" },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON webhook payload" }, { status: 400 });
  }

  const adminDb = createServiceSupabaseClient();
  const result = await ingestBankEmailWebhook(adminDb, body);

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.statusCode });
  }

  if (result.duplicate) {
    return NextResponse.json(
      {
        duplicate: true,
        transactionId: result.transactionId,
        status: result.status,
      },
      { status: result.statusCode }
    );
  }

  return NextResponse.json(
    {
      transaction: result.transaction,
      evidenceLevel: result.evidenceLevel,
    },
    { status: result.statusCode }
  );
}
