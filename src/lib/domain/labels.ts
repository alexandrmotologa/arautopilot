import {
  AgingBucket,
  DunningCadence,
  RiskTier,
  SafetyHoldCode,
} from "../storage/types";

export const AGING_BUCKET_LABEL: Record<AgingBucket, string> = {
  SETTLED: "Settled",
  CURRENT: "Current",
  D1_30: "1-30 DPD",
  D31_60: "31-60 DPD",
  D61_90: "61-90 DPD",
  D90_PLUS: "90+ DPD",
};

export const DUNNING_CADENCE_LABEL: Record<DunningCadence, string> = {
  NONE: "No Action Needed",
  PRE_DUE_COURTESY: "Pre-Due Courtesy",
  FRIENDLY_NUDGE: "Friendly Nudge",
  FIRM_REMINDER: "Firm Reminder",
  FINAL_NOTICE: "Final Notice",
  LEGAL_ESCALATION: "Legal Escalation",
};

export const SAFETY_HOLD_LABEL: Record<SafetyHoldCode, string> = {
  HOLD_ACTIVE_P1_INCIDENT: "P1 Incident Hold",
  HOLD_BILLING_DISPUTE: "Billing Dispute Hold",
  SOFT_AM_HANDOFF: "AM Expansion Sync",
  CONTROLLER_SIGNOFF_REQUIRED: "Controller Sign-Off",
  CLEAR_FOR_CADENCE: "Clear for Release",
};

export const RISK_TIER_LABEL: Record<RiskTier, string> = {
  LOW: "Low Risk",
  MEDIUM: "Standard",
  HIGH: "Elevated Risk",
  STRATEGIC: "Strategic Enterprise",
};
