import { z } from "zod";

export const RiskTierSchema = z.enum(["LOW", "MEDIUM", "HIGH", "STRATEGIC"]);
export type RiskTier = z.infer<typeof RiskTierSchema>;

export const AgingBucketSchema = z.enum([
  "SETTLED",
  "CURRENT",
  "D1_30",
  "D31_60",
  "D61_90",
  "D90_PLUS",
]);
export type AgingBucket = z.infer<typeof AgingBucketSchema>;

export const DunningCadenceSchema = z.enum([
  "NONE",
  "PRE_DUE_COURTESY",
  "FRIENDLY_NUDGE",
  "FIRM_REMINDER",
  "FINAL_NOTICE",
  "LEGAL_ESCALATION",
]);
export type DunningCadence = z.infer<typeof DunningCadenceSchema>;

export const SafetyHoldCodeSchema = z.enum([
  "HOLD_ACTIVE_P1_INCIDENT",
  "HOLD_BILLING_DISPUTE",
  "SOFT_AM_HANDOFF",
  "CONTROLLER_SIGNOFF_REQUIRED",
  "CLEAR_FOR_CADENCE",
]);
export type SafetyHoldCode = z.infer<typeof SafetyHoldCodeSchema>;

export const HoldOverrideSchema = z.object({
  overriddenBy: z.string().min(2).max(80),
  overriddenAt: z.string().min(10).max(40),
  reason: z.string().min(8).max(400),
  p1CountAtOverride: z.number().int().min(0),
  disputeActiveAtOverride: z.boolean(),
});
export type HoldOverride = z.infer<typeof HoldOverrideSchema>;

export const ControllerSignoffSchema = z.object({
  signedBy: z.string().min(2).max(80),
  signedAt: z.string().min(10).max(40),
  note: z.string().min(4).max(400),
});
export type ControllerSignoff = z.infer<typeof ControllerSignoffSchema>;

export const AmCoapprovalSchema = z.object({
  approvedBy: z.string().min(2).max(80),
  approvedAt: z.string().min(10).max(40),
  note: z.string().min(4).max(400),
});
export type AmCoapproval = z.infer<typeof AmCoapprovalSchema>;

export const DunningDraftSchema = z.object({
  id: z.string().min(1).max(64),
  generatedAt: z.string().min(10).max(40),
  engine: z.string().min(1).max(64),
  mode: z.enum(["ai", "deterministic"]),
  audience: z.enum(["CUSTOMER_BILLING", "ACCOUNT_MANAGER_INTERNAL", "CONTROLLER_ESCALATION"]),
  cadence: DunningCadenceSchema,
  safetyHoldAtGeneration: SafetyHoldCodeSchema,
  subject: z.string().min(5).max(200),
  body: z.string().min(20).max(6000),
  requestedAmountCents: z.number().int().min(0),
  referencedInvoices: z.array(z.string().min(1).max(48)).max(50),
  releasedAt: z.string().nullable().default(null),
  releasedBy: z.string().nullable().default(null),
});
export type DunningDraft = z.infer<typeof DunningDraftSchema>;

export const ArInvoiceSchema = z.object({
  id: z.string().min(1).max(64),
  accountId: z.string().min(1).max(64),
  invoiceNumber: z.string().min(1).max(48),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  invoiceAmountCents: z.number().int().min(0),
  verifiedPaymentsCents: z.number().int().min(0),
  creditNotesCents: z.number().int().min(0),
  disputedAmountCents: z.number().int().min(0),
  lineSummary: z.string().max(240).default(""),
});
export type ArInvoice = z.infer<typeof ArInvoiceSchema>;

export const ArAccountSchema = z.object({
  id: z.string().min(1).max(64),
  companyName: z.string().min(1).max(120),
  industry: z.string().min(1).max(80),
  billingContact: z.string().min(1).max(80),
  billingEmail: z.string().email(),
  accountManager: z.string().min(1).max(80),
  accountManagerEmail: z.string().email(),
  riskTier: RiskTierSchema,
  activeP1TicketCount: z.number().int().min(0).max(99),
  p1TicketRefs: z.array(z.string().min(1).max(48)).max(20).default([]),
  openLineItemDispute: z.boolean().default(false),
  disputeSummary: z.string().max(400).default(""),
  activeRenewalOrExpansionCents: z.number().int().min(0),
  unappliedCreditCents: z.number().int().min(0).default(0),
  holdOverride: HoldOverrideSchema.nullable().default(null),
  controllerSignoff: ControllerSignoffSchema.nullable().default(null),
  amCoapproval: AmCoapprovalSchema.nullable().default(null),
  latestDunningDraft: DunningDraftSchema.nullable().default(null),
});
export type ArAccount = z.infer<typeof ArAccountSchema>;

export const WireAllocationSchema = z.object({
  invoiceId: z.string().min(1).max(64),
  invoiceNumber: z.string().min(1).max(48),
  appliedCents: z.number().int().min(0),
  matchRule: z.enum(["EXACT_REFERENCE", "FIFO_DUE_DATE"]),
});
export type WireAllocation = z.infer<typeof WireAllocationSchema>;

export const BankWireSchema = z.object({
  id: z.string().min(1).max(64),
  accountId: z.string().min(1).max(64),
  wireReference: z.string().min(2).max(64),
  receivedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amountCents: z.number().int().positive(),
  targetInvoiceNumber: z.string().max(48).nullable().default(null),
  allocations: z.array(WireAllocationSchema).default([]),
  unappliedSurplusCents: z.number().int().min(0).default(0),
  note: z.string().max(240).default(""),
});
export type BankWire = z.infer<typeof BankWireSchema>;

export const InstallmentTrancheSchema = z.object({
  index: z.number().int().min(1).max(4),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amountCents: z.number().int().min(0),
  paid: z.boolean().default(false),
});
export type InstallmentTranche = z.infer<typeof InstallmentTrancheSchema>;

export const InstallmentPlanSchema = z.object({
  id: z.string().min(1).max(64),
  accountId: z.string().min(1).max(64),
  companyName: z.string().min(1).max(120),
  targetBalanceCents: z.number().int().positive(),
  downPaymentPercent: z.number().int().min(0).max(50),
  cadenceDays: z.number().int().min(7).max(45),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  tranches: z.array(InstallmentTrancheSchema).min(2).max(4),
  status: z.enum(["PROPOSED", "APPROVED", "COMPLETED"]),
  approvedBy: z.string().nullable().default(null),
  approvedAt: z.string().nullable().default(null),
  createdAt: z.string().min(10).max(40),
});
export type InstallmentPlan = z.infer<typeof InstallmentPlanSchema>;

export const CollectionsPolicySchema = z.object({
  d1MaxDays: z.number().int().min(5).max(45),
  d2MaxDays: z.number().int().min(15).max(90),
  d3MaxDays: z.number().int().min(30).max(180),
  weights: z.object({
    CURRENT: z.number().min(0.1).max(1),
    D1_30: z.number().min(0.1).max(1),
    D31_60: z.number().min(0.05).max(1),
    D61_90: z.number().min(0.05).max(1),
    D90_PLUS: z.number().min(0.01).max(1),
    DISPUTED: z.number().min(0.01).max(1),
  }),
  p1DeferralShare: z.number().min(0).max(1),
  expansionRatioMultiplier: z.number().min(1).max(10),
  blockAutoDunningOnP1: z.boolean(),
  blockAutoDunningOnDispute: z.boolean(),
  requireControllerSignoffOver90: z.boolean(),
  webhookChannelLabel: z.string().min(1).max(64),
});
export type CollectionsPolicy = z.infer<typeof CollectionsPolicySchema>;

export const AuditEventSchema = z.object({
  id: z.string().min(1).max(64),
  timestamp: z.string().min(10).max(40),
  actor: z.enum(["SYSTEM", "FINANCE_CONTROLLER", "ACCOUNT_MANAGER", "AI_DRAFTER"]),
  actorName: z.string().min(1).max(80),
  action: z.string().min(2).max(64),
  summary: z.string().min(2).max(500),
});
export type AuditEvent = z.infer<typeof AuditEventSchema>;

export const OutboxMessageSchema = z.object({
  id: z.string().min(1).max(64),
  timestamp: z.string().min(10).max(40),
  channel: z.enum(["SLACK_FINANCE", "CUSTOMER_NOTICE", "AM_HANDOFF", "WEBHOOK"]),
  recipient: z.string().min(1).max(140),
  subject: z.string().min(1).max(200),
  bodyPreview: z.string().min(1).max(1500),
  payloadJson: z.record(z.unknown()).default({}),
  deliveryStatus: z.enum(["queued", "sent", "failed"]),
  workflow: z.string().min(1).max(64),
});
export type OutboxMessage = z.infer<typeof OutboxMessageSchema>;

export const ArWorkspaceStateSchema = z.object({
  version: z.number().int().min(1),
  asOfDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  trailing90DayCreditSalesCents: z.number().int().positive(),
  accounts: z.array(ArAccountSchema),
  invoices: z.array(ArInvoiceSchema),
  wires: z.array(BankWireSchema),
  installmentPlans: z.array(InstallmentPlanSchema),
  policy: CollectionsPolicySchema,
  auditLog: z.array(AuditEventSchema),
  outbox: z.array(OutboxMessageSchema),
});
export type ArWorkspaceState = z.infer<typeof ArWorkspaceStateSchema>;
