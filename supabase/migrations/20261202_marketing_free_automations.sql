-- ==============================================================================
-- Migration: Free Marketing Automations
-- 1. Meta Pixel / Dataset ID on marketing_integrations (for free Conversions API)
-- 2. sla_escalated_at & meta_capi_sent_at tracking on leads (idempotency)
-- 3. Update get_marketing_integrations() RPC to expose meta_pixel_id safely
-- ==============================================================================

ALTER TABLE public.marketing_integrations
  ADD COLUMN IF NOT EXISTS meta_pixel_id TEXT;

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS sla_escalated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS meta_capi_sent_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_leads_sla_pending
  ON public.leads(status, sla_escalated_at, created_at)
  WHERE status = 'new' AND sla_escalated_at IS NULL;

DROP FUNCTION IF EXISTS public.get_marketing_integrations();

CREATE OR REPLACE FUNCTION public.get_marketing_integrations()
RETURNS TABLE (
  id UUID,
  branch_id UUID,
  provider TEXT,
  external_account_id TEXT,
  account_name TEXT,
  instagram_account_id TEXT,
  instagram_username TEXT,
  instagram_avatar_url TEXT,
  ad_account_id TEXT,
  ad_account_name TEXT,
  currency TEXT,
  phone_number_id TEXT,
  display_phone_number TEXT,
  token_expires_at TIMESTAMPTZ,
  scopes TEXT[],
  webhook_subscribed BOOLEAN,
  capture_lead_forms BOOLEAN,
  capture_ig_messages BOOLEAN,
  capture_whatsapp BOOLEAN,
  auto_assign_strategy TEXT,
  default_assignee_id UUID,
  status TEXT,
  last_error TEXT,
  last_synced_at TIMESTAMPTZ,
  connected_by UUID,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  meta_pixel_id TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND (p.role = 'admin' OR p.is_manager = true OR p.can_do_marketing = true OR p.is_sales_head = true)
  ) THEN
    RAISE EXCEPTION 'Unauthorized: Marketing or Admin access required';
  END IF;

  RETURN QUERY
  SELECT
    mi.id, mi.branch_id, mi.provider, mi.external_account_id, mi.account_name,
    mi.instagram_account_id, mi.instagram_username, mi.instagram_avatar_url,
    mi.ad_account_id, mi.ad_account_name, mi.currency,
    mi.phone_number_id, mi.display_phone_number, mi.token_expires_at, mi.scopes,
    mi.webhook_subscribed, mi.capture_lead_forms, mi.capture_ig_messages, mi.capture_whatsapp,
    mi.auto_assign_strategy, mi.default_assignee_id, mi.status, mi.last_error,
    mi.last_synced_at, mi.connected_by, mi.created_at, mi.updated_at, mi.meta_pixel_id
  FROM public.marketing_integrations mi
  ORDER BY mi.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_marketing_integrations() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_marketing_integrations() TO authenticated;
