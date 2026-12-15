import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSeedState } from "@/lib/data/seed";
import {
  applyWorkspaceMutation,
  WorkspaceMutation,
} from "@/lib/storage/local-store";
import {
  isSupabaseConfigured,
  loadWorkspaceFromSupabase,
  mutateWorkspaceInSupabase,
  sanitizeWorkspaceId,
} from "@/lib/storage/supabase-server";
import {
  ArAccountSchema,
  ArInvoiceSchema,
  CollectionsPolicySchema,
  DunningDraftSchema,
} from "@/lib/storage/types";

const MutationRequestSchema = z.object({
  workspaceId: z.string().max(64).optional(),
  mutation: z.discriminatedUnion("type", [
    z.object({
      type: z.literal("apply_wire"),
      accountId: z.string().min(1).max(64),
      wireReference: z.string().min(2).max(64),
      receivedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      amountCents: z.number().int().positive().max(1_000_000_000),
      targetInvoiceNumber: z.string().max(48).nullable().optional(),
      note: z.string().max(240).optional(),
      actorName: z.string().max(80).optional(),
    }),
    z.object({
      type: z.literal("override_hold"),
      accountId: z.string().min(1).max(64),
      reason: z.string().min(8).max(400),
      actorName: z.string().min(2).max(80),
    }),
    z.object({
      type: z.literal("clear_override"),
      accountId: z.string().min(1).max(64),
      actorName: z.string().min(2).max(80),
    }),
    z.object({
      type: z.literal("controller_signoff"),
      accountId: z.string().min(1).max(64),
      actorName: z.string().min(2).max(80),
      note: z.string().min(4).max(400),
    }),
    z.object({
      type: z.literal("am_coapproval"),
      accountId: z.string().min(1).max(64),
      actorName: z.string().min(2).max(80),
      note: z.string().min(4).max(400),
    }),
    z.object({
      type: z.literal("update_account_flags"),
      accountId: z.string().min(1).max(64),
      activeP1TicketCount: z.number().int().min(0).max(99),
      openLineItemDispute: z.boolean(),
      disputeSummary: z.string().max(400).optional(),
      actorName: z.string().max(80).optional(),
    }),
    z.object({
      type: z.literal("save_dunning_draft"),
      accountId: z.string().min(1).max(64),
      draft: DunningDraftSchema,
    }),
    z.object({
      type: z.literal("release_dunning_notice"),
      accountId: z.string().min(1).max(64),
      actorName: z.string().min(2).max(80),
    }),
    z.object({
      type: z.literal("create_installment_plan"),
      accountId: z.string().min(1).max(64),
      trancheCount: z.number().int().min(2).max(4),
      downPaymentPercent: z.number().int().min(0).max(50),
      cadenceDays: z.number().int().min(7).max(45),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      approveImmediately: z.boolean().optional(),
      actorName: z.string().max(80).optional(),
    }),
    z.object({
      type: z.literal("approve_installment_plan"),
      planId: z.string().min(1).max(64),
      actorName: z.string().min(2).max(80),
    }),
    z.object({
      type: z.literal("mark_tranche_paid"),
      planId: z.string().min(1).max(64),
      trancheIndex: z.number().int().min(1).max(4),
      actorName: z.string().min(2).max(80),
    }),
    z.object({
      type: z.literal("ingest_csv_batch"),
      accounts: z.array(ArAccountSchema).min(1).max(500),
      invoices: z.array(ArInvoiceSchema).min(1).max(2000),
      mode: z.enum(["replace", "append"]),
      trailing90DayCreditSalesCents: z.number().int().positive().optional(),
      actorName: z.string().max(80).optional(),
    }),
    z.object({
      type: z.literal("update_policy"),
      policy: CollectionsPolicySchema,
      trailing90DayCreditSalesCents: z.number().int().positive().optional(),
      actorName: z.string().max(80).optional(),
    }),
    z.object({
      type: z.literal("update_outbox_status"),
      outboxId: z.string().min(1).max(64),
      deliveryStatus: z.enum(["queued", "sent", "failed"]),
    }),
    z.object({
      type: z.literal("reset_workspace"),
    }),
  ]),
});

export async function GET(req: NextRequest) {
  const workspaceId = sanitizeWorkspaceId(
    req.nextUrl.searchParams.get("workspaceId")
  );

  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      workspaceId,
      persistence: "localStorage",
      state: createSeedState(),
    });
  }

  try {
    const state = await loadWorkspaceFromSupabase(workspaceId);
    return NextResponse.json({
      workspaceId,
      persistence: "supabase",
      state,
    });
  } catch (err) {
    return NextResponse.json(
      {
        workspaceId,
        persistence: "localStorage",
        warning: err instanceof Error ? err.message : "Supabase unavailable",
        state: createSeedState(),
      },
      { status: 200 }
    );
  }
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = MutationRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const workspaceId = sanitizeWorkspaceId(parsed.data.workspaceId);
  const mutation = parsed.data.mutation as WorkspaceMutation;

  if (!isSupabaseConfigured()) {
    try {
      const next = applyWorkspaceMutation(createSeedState(), mutation);
      return NextResponse.json({
        workspaceId,
        persistence: "localStorage",
        state: next,
      });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Mutation failed." },
        { status: 400 }
      );
    }
  }

  try {
    const nextState = await mutateWorkspaceInSupabase(workspaceId, mutation);
    return NextResponse.json({
      workspaceId,
      persistence: "supabase",
      state: nextState,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to persist mutation." },
      { status: 400 }
    );
  }
}
