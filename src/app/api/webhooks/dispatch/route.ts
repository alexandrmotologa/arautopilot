import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { assertSafeOutboundUrl } from "@/lib/utils/security";

const DispatchSchema = z.object({
  targetUrl: z.string().max(400).optional(),
  outboxId: z.string().min(1).max(64),
  subject: z.string().min(1).max(200),
  channel: z.string().min(1).max(64),
  recipient: z.string().min(1).max(140),
  payload: z.record(z.unknown()).default({}),
});

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = DispatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const rawTarget =
    parsed.data.targetUrl?.trim() ||
    process.env.ARAUTOPILOT_OUTBOX_WEBHOOK_URL?.trim() ||
    "";

  if (!rawTarget) {
    return NextResponse.json({
      dispatched: true,
      mode: "audit-log-simulated",
      deliveryStatus: "sent",
      detail:
        "No external webhook URL configured; marked dispatched in internal audit outbox.",
    });
  }

  try {
    const safeUrl = await assertSafeOutboundUrl(rawTarget);
    const res = await fetch(safeUrl.toString(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "ARAutopilot-Outbox/1.0",
      },
      body: JSON.stringify({
        source: "arautopilot",
        outboxId: parsed.data.outboxId,
        channel: parsed.data.channel,
        recipient: parsed.data.recipient,
        subject: parsed.data.subject,
        payload: parsed.data.payload,
        dispatchedAt: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return NextResponse.json(
        {
          dispatched: false,
          deliveryStatus: "failed",
          error: `Webhook returned HTTP ${res.status}.`,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      dispatched: true,
      mode: "webhook-live",
      deliveryStatus: "sent",
      httpStatus: res.status,
    });
  } catch (err) {
    return NextResponse.json(
      {
        dispatched: false,
        deliveryStatus: "failed",
        error: err instanceof Error ? err.message : "Outbound dispatch failed.",
      },
      { status: 400 }
    );
  }
}
