-- Isolated schema and tables for ARAutopilot on shared or dedicated Supabase Postgres.
-- Run once via Supabase SQL Editor or migration, then configure environment variables:
--   SUPABASE_URL, SUPABASE_API_KEY, ARAUTOPILOT_SERVER_DB_SECRET

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE SCHEMA IF NOT EXISTS arautopilot_internal;
REVOKE ALL ON SCHEMA arautopilot_internal FROM PUBLIC;
GRANT USAGE ON SCHEMA arautopilot_internal TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS arautopilot_internal.app_config (
  key text PRIMARY KEY,
  secret_hash text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE arautopilot_internal.app_config FROM PUBLIC, anon, authenticated;
ALTER TABLE arautopilot_internal.app_config ENABLE ROW LEVEL SECURITY;

-- Populate server secret hash (lowercase hex SHA-256 of ARAUTOPILOT_SERVER_DB_SECRET):
-- INSERT INTO arautopilot_internal.app_config (key, secret_hash)
-- VALUES ('server_secret', '<SHA256_OF_ARAUTOPILOT_SERVER_DB_SECRET>')
-- ON CONFLICT (key) DO UPDATE SET secret_hash = EXCLUDED.secret_hash, updated_at = now();

CREATE OR REPLACE FUNCTION arautopilot_internal.verify_server_secret()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  provided text;
  expected_hash text;
BEGIN
  provided := coalesce(current_setting('request.headers', true)::jsonb ->> 'x-arautopilot-server-secret', '');
  IF provided = '' THEN
    RETURN false;
  END IF;
  SELECT secret_hash INTO expected_hash
  FROM arautopilot_internal.app_config
  WHERE key = 'server_secret'
  LIMIT 1;
  IF expected_hash IS NULL THEN
    RETURN false;
  END IF;
  RETURN encode(extensions.digest(convert_to(provided, 'UTF8'), 'sha256'), 'hex') = expected_hash;
END;
$$;

REVOKE ALL ON FUNCTION arautopilot_internal.verify_server_secret() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION arautopilot_internal.verify_server_secret() TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.arautopilot_workspaces (
  id text PRIMARY KEY,
  version int NOT NULL DEFAULT 1,
  as_of_date text NOT NULL,
  trailing_90d_credit_sales_cents bigint NOT NULL,
  policy jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.arautopilot_accounts (
  workspace_id text NOT NULL REFERENCES public.arautopilot_workspaces(id) ON DELETE CASCADE,
  id text NOT NULL,
  company_name text NOT NULL,
  industry text NOT NULL,
  billing_contact text NOT NULL,
  billing_email text NOT NULL,
  account_manager text NOT NULL,
  account_manager_email text NOT NULL,
  risk_tier text NOT NULL,
  active_p1_ticket_count int NOT NULL DEFAULT 0,
  p1_ticket_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  open_line_item_dispute boolean NOT NULL DEFAULT false,
  dispute_summary text NOT NULL DEFAULT '',
  active_renewal_or_expansion_cents bigint NOT NULL DEFAULT 0,
  unapplied_credit_cents bigint NOT NULL DEFAULT 0,
  hold_override jsonb,
  controller_signoff jsonb,
  am_coapproval jsonb,
  latest_dunning_draft jsonb,
  sort_order int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.arautopilot_invoices (
  workspace_id text NOT NULL REFERENCES public.arautopilot_workspaces(id) ON DELETE CASCADE,
  id text NOT NULL,
  account_id text NOT NULL,
  invoice_number text NOT NULL,
  issue_date text NOT NULL,
  due_date text NOT NULL,
  invoice_amount_cents bigint NOT NULL,
  verified_payments_cents bigint NOT NULL DEFAULT 0,
  credit_notes_cents bigint NOT NULL DEFAULT 0,
  disputed_amount_cents bigint NOT NULL DEFAULT 0,
  line_summary text NOT NULL DEFAULT '',
  sort_order int NOT NULL DEFAULT 0,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.arautopilot_wires (
  workspace_id text NOT NULL REFERENCES public.arautopilot_workspaces(id) ON DELETE CASCADE,
  id text NOT NULL,
  account_id text NOT NULL,
  wire_reference text NOT NULL,
  received_date text NOT NULL,
  amount_cents bigint NOT NULL,
  target_invoice_number text,
  allocations jsonb NOT NULL DEFAULT '[]'::jsonb,
  unapplied_surplus_cents bigint NOT NULL DEFAULT 0,
  note text NOT NULL DEFAULT '',
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.arautopilot_installments (
  workspace_id text NOT NULL REFERENCES public.arautopilot_workspaces(id) ON DELETE CASCADE,
  id text NOT NULL,
  account_id text NOT NULL,
  company_name text NOT NULL,
  target_balance_cents bigint NOT NULL,
  down_payment_percent int NOT NULL DEFAULT 0,
  cadence_days int NOT NULL DEFAULT 15,
  start_date text NOT NULL,
  tranches jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL,
  approved_by text,
  approved_at text,
  created_at text NOT NULL,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.arautopilot_audit_log (
  workspace_id text NOT NULL REFERENCES public.arautopilot_workspaces(id) ON DELETE CASCADE,
  id text NOT NULL,
  timestamp text NOT NULL,
  actor text NOT NULL,
  actor_name text NOT NULL,
  action text NOT NULL,
  summary text NOT NULL,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.arautopilot_outbox (
  workspace_id text NOT NULL REFERENCES public.arautopilot_workspaces(id) ON DELETE CASCADE,
  id text NOT NULL,
  timestamp text NOT NULL,
  channel text NOT NULL,
  recipient text NOT NULL,
  subject text NOT NULL,
  body_preview text NOT NULL,
  payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  delivery_status text NOT NULL,
  workflow text NOT NULL,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.arautopilot_rate_limits (
  bucket_key text PRIMARY KEY,
  hits int NOT NULL DEFAULT 0,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.arautopilot_workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arautopilot_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arautopilot_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arautopilot_wires ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arautopilot_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arautopilot_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arautopilot_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arautopilot_rate_limits ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.arautopilot_workspaces TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.arautopilot_accounts TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.arautopilot_invoices TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.arautopilot_wires TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.arautopilot_installments TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.arautopilot_audit_log TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.arautopilot_outbox TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.arautopilot_rate_limits TO anon, authenticated, service_role;

CREATE POLICY arautopilot_workspaces_server_only ON public.arautopilot_workspaces
  FOR ALL TO anon, authenticated
  USING (arautopilot_internal.verify_server_secret())
  WITH CHECK (arautopilot_internal.verify_server_secret());

CREATE POLICY arautopilot_accounts_server_only ON public.arautopilot_accounts
  FOR ALL TO anon, authenticated
  USING (arautopilot_internal.verify_server_secret())
  WITH CHECK (arautopilot_internal.verify_server_secret());

CREATE POLICY arautopilot_invoices_server_only ON public.arautopilot_invoices
  FOR ALL TO anon, authenticated
  USING (arautopilot_internal.verify_server_secret())
  WITH CHECK (arautopilot_internal.verify_server_secret());

CREATE POLICY arautopilot_wires_server_only ON public.arautopilot_wires
  FOR ALL TO anon, authenticated
  USING (arautopilot_internal.verify_server_secret())
  WITH CHECK (arautopilot_internal.verify_server_secret());

CREATE POLICY arautopilot_installments_server_only ON public.arautopilot_installments
  FOR ALL TO anon, authenticated
  USING (arautopilot_internal.verify_server_secret())
  WITH CHECK (arautopilot_internal.verify_server_secret());

CREATE POLICY arautopilot_audit_server_only ON public.arautopilot_audit_log
  FOR ALL TO anon, authenticated
  USING (arautopilot_internal.verify_server_secret())
  WITH CHECK (arautopilot_internal.verify_server_secret());

CREATE POLICY arautopilot_outbox_server_only ON public.arautopilot_outbox
  FOR ALL TO anon, authenticated
  USING (arautopilot_internal.verify_server_secret())
  WITH CHECK (arautopilot_internal.verify_server_secret());

CREATE POLICY arautopilot_rate_limits_server_only ON public.arautopilot_rate_limits
  FOR ALL TO anon, authenticated
  USING (arautopilot_internal.verify_server_secret())
  WITH CHECK (arautopilot_internal.verify_server_secret());
