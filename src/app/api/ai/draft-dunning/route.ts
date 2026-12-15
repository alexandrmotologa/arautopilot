import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { generateToneSafeDunningDraft } from "@/lib/ai/client";
import { buildDeterministicDunningDraft } from "@/lib/ai/fallback";
import { enforceAiRateLimit } from "@/lib/ai/rate-limit";
import { parseAiRequestConfig } from "@/lib/ai/request-config";
import { evaluateInvoice } from "@/lib/domain/aging";
import { evaluateAccountSafetyHold } from "@/lib/domain/safety-hold";
import {
  ArAccountSchema,
  ArInvoiceSchema,
  CollectionsPolicySchema,
} from "@/lib/storage/types";
import { extractClientIp, hashClientIp } from "@/lib/utils/security";

const DraftRequestSchema = z.object({
  asOfDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  account: ArAccountSchema,
  invoices: z.array(ArInvoiceSchema).max(200),
  policy: CollectionsPolicySchema,
});

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = DraftRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { asOfDate, account, invoices, policy } = parsed.data;
  const evaluatedInvoices = invoices.map((inv) =>
    evaluateInvoice(inv, asOfDate, policy)
  );
  const summary = evaluateAccountSafetyHold(account, evaluatedInvoices, policy);

  const aiConfig = parseAiRequestConfig(req.headers);
  const ipHash = hashClientIp(extractClientIp(req.headers));
  const rateCheck = await enforceAiRateLimit(ipHash);

  if (!rateCheck.allowed) {
    const fallbackDraft = buildDeterministicDunningDraft(summary, asOfDate);
    return NextResponse.json(
      {
        draft: fallbackDraft,
        fallbackUsed: true,
        rateLimited: true,
        retryAfterSeconds: rateCheck.retryAfterSeconds,
        fallbackReason: rateCheck.reason,
      },
      { status: 200 }
    );
  }

  const result = await generateToneSafeDunningDraft(summary, asOfDate, aiConfig);
  return NextResponse.json({
    draft: result.draft,
    fallbackUsed: result.fallbackUsed,
    rateLimited: false,
    fallbackReason: result.fallbackReason,
  });
}
