-- ==============================================================================
-- Migration: Omnichannel Marketing Integrations, Ad Attribution & Tracking Numbers
-- Enables self-serve Meta/Instagram OAuth connections, encrypted token storage,
-- campaign/ad-set/ad attribution, spend & insights sync, webhook event logs,
-- and advertised phone/WhatsApp number tracking.
-- ==============================================================================

-- 1. Marketing Integrations (Connected Meta Pages, IG Accounts, Ad Accounts, WA Numbers)
CREATE TABLE IF NOT EXISTS public.marketing_integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  provider TEXT NOT NULL CHECK (provider IN ('meta', 'instagram', 'whatsapp', 'google_ads')),
  external_account_id TEXT NOT NULL, -- Facebook Page ID, WABA ID, or Google Customer ID
  account_name TEXT NOT NULL,
  instagram_account_id TEXT,
  instagram_username TEXT,
  instagram_avatar_url TEXT,
  ad_account_id TEXT,
  ad_account_name TEXT,
  currency TEXT DEFAULT 'OMR',
  phone_number_id TEXT, -- WhatsApp Cloud API phone_number_id
  display_phone_number TEXT,
  encrypted_access_token TEXT, -- AES-GCM encrypted Page/API token (never returned to browser)
  encrypted_user_token TEXT,   -- AES-GCM encrypted User token for Ads Insights API
  token_expires_at TIMESTAMPTZ,
  scopes TEXT[] DEFAULT '{}',
  webhook_subscribed BOOLEAN NOT NULL DEFAULT false,
  capture_lead_forms BOOLEAN NOT NULL DEFAULT true,
  capture_ig_messages BOOLEAN NOT NULL DEFAULT false,
  capture_whatsapp BOOLEAN NOT NULL DEFAULT true,
  auto_assign_strategy TEXT NOT NULL DEFAULT 'unassigned'
    CHECK (auto_assign_strategy IN ('unassigned', 'round_robin', 'specific_rep')),
  default_assignee_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'expired', 'error', 'disconnected')),
  last_error TEXT,
  last_synced_at TIMESTAMPTZ,
  connected_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_marketing_integration_provider_account UNIQUE (provider, external_account_id)
);

CREATE INDEX IF NOT EXISTS idx_marketing_integrations_branch ON public.marketing_integrations(branch_id);
CREATE INDEX IF NOT EXISTS idx_marketing_integrations_ig ON public.marketing_integrations(instagram_account_id) WHERE instagram_account_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_marketing_integrations_phone ON public.marketing_integrations(phone_number_id) WHERE phone_number_id IS NOT NULL;

ALTER TABLE public.marketing_integrations ENABLE ROW LEVEL SECURITY;

-- Restrict direct table access: tokens must never be readable by clients or non-marketing staff.
DROP POLICY IF EXISTS "Admins and marketing managers can update integrations" ON public.marketing_integrations;
CREATE POLICY "Admins and marketing managers can update integrations"
  ON public.marketing_integrations
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (p.role = 'admin' OR p.is_manager = true OR p.can_do_marketing = true)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (p.role = 'admin' OR p.is_manager = true OR p.can_do_marketing = true)
    )
  );

DROP POLICY IF EXISTS "Admins and marketing managers can delete integrations" ON public.marketing_integrations;
CREATE POLICY "Admins and marketing managers can delete integrations"
  ON public.marketing_integrations
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (p.role = 'admin' OR p.is_manager = true OR p.can_do_marketing = true)
    )
  );

-- Safe RPC to read connected integrations WITHOUT ever exposing encrypted tokens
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
  updated_at TIMESTAMPTZ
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
    mi.last_synced_at, mi.connected_by, mi.created_at, mi.updated_at
  FROM public.marketing_integrations mi
  ORDER BY mi.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_marketing_integrations() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_marketing_integrations() TO authenticated;


-- 2. Advertised Campaign Phone & WhatsApp Tracking Numbers
CREATE TABLE IF NOT EXISTS public.marketing_tracking_numbers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_number TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  channel_type TEXT NOT NULL DEFAULT 'whatsapp' CHECK (channel_type IN ('whatsapp', 'phone_call', 'both')),
  platform TEXT NOT NULL DEFAULT 'instagram' CHECK (platform IN ('instagram', 'facebook', 'google', 'website', 'whatsapp', 'offline')),
  campaign_name TEXT,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  integration_id UUID REFERENCES public.marketing_integrations(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tracking_numbers_branch ON public.marketing_tracking_numbers(branch_id);

ALTER TABLE public.marketing_tracking_numbers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff can view tracking numbers" ON public.marketing_tracking_numbers;
CREATE POLICY "Staff can view tracking numbers"
  ON public.marketing_tracking_numbers
  FOR SELECT
  TO authenticated
  USING (public.is_employee_or_admin(auth.uid()));

DROP POLICY IF EXISTS "Marketing & admins can manage tracking numbers" ON public.marketing_tracking_numbers;
CREATE POLICY "Marketing & admins can manage tracking numbers"
  ON public.marketing_tracking_numbers
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (p.role = 'admin' OR p.is_manager = true OR p.can_do_marketing = true)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (p.role = 'admin' OR p.is_manager = true OR p.can_do_marketing = true)
    )
  );


-- 3. Synced Ad Spend & Daily Campaign Insights
CREATE TABLE IF NOT EXISTS public.ad_insights_daily (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  integration_id UUID REFERENCES public.marketing_integrations(id) ON DELETE CASCADE,
  platform TEXT NOT NULL DEFAULT 'facebook'
    CHECK (platform IN ('facebook', 'instagram', 'google', 'audience_network', 'messenger')),
  campaign_id TEXT NOT NULL,
  campaign_name TEXT,
  adset_id TEXT NOT NULL DEFAULT '',
  adset_name TEXT,
  ad_id TEXT NOT NULL DEFAULT '',
  ad_name TEXT,
  date_start DATE NOT NULL,
  spend NUMERIC(12,3) NOT NULL DEFAULT 0,
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  leads_reported INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'OMR',
  synced_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_ad_insights_daily UNIQUE (integration_id, platform, campaign_id, adset_id, ad_id, date_start)
);

CREATE INDEX IF NOT EXISTS idx_ad_insights_date ON public.ad_insights_daily(date_start DESC);
CREATE INDEX IF NOT EXISTS idx_ad_insights_campaign ON public.ad_insights_daily(campaign_id);

ALTER TABLE public.ad_insights_daily ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff can read ad insights" ON public.ad_insights_daily;
CREATE POLICY "Staff can read ad insights"
  ON public.ad_insights_daily
  FOR SELECT
  TO authenticated
  USING (public.is_employee_or_admin(auth.uid()));


-- 4. Webhook Event Audit & Recovery Log
CREATE TABLE IF NOT EXISTS public.webhook_events_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL,
  event_type TEXT NOT NULL,
  external_event_id TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processed', 'skipped', 'failed')),
  error_message TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_created ON public.webhook_events_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_webhook_events_status ON public.webhook_events_log(status);

ALTER TABLE public.webhook_events_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Marketing & admins can view webhook logs" ON public.webhook_events_log;
CREATE POLICY "Marketing & admins can view webhook logs"
  ON public.webhook_events_log
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (p.role = 'admin' OR p.is_manager = true OR p.can_do_marketing = true)
    )
  );


-- 5. Extend public.leads with Full Omnichannel Attribution Columns
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS integration_id UUID REFERENCES public.marketing_integrations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS channel_platform TEXT,
  ADD COLUMN IF NOT EXISTS source_account TEXT,
  ADD COLUMN IF NOT EXISTS campaign_id TEXT,
  ADD COLUMN IF NOT EXISTS adset_id TEXT,
  ADD COLUMN IF NOT EXISTS adset_name TEXT,
  ADD COLUMN IF NOT EXISTS ad_id TEXT,
  ADD COLUMN IF NOT EXISTS ad_name TEXT,
  ADD COLUMN IF NOT EXISTS receiving_phone_number TEXT,
  ADD COLUMN IF NOT EXISTS external_thread_id TEXT,
  ADD COLUMN IF NOT EXISTS ctwa_clid TEXT;

-- Backfill channel_platform safely for historical rows
UPDATE public.leads
SET channel_platform = CASE
  WHEN gclid IS NOT NULL OR lower(COALESCE(utm_source, '')) LIKE '%google%' THEN 'google'
  WHEN lower(COALESCE(utm_source, '')) LIKE '%instagram%' OR lower(COALESCE(utm_source, '')) = 'ig' THEN 'instagram'
  WHEN fbclid IS NOT NULL OR leadgen_id IS NOT NULL OR lower(COALESCE(utm_source, '')) LIKE '%facebook%' OR lower(COALESCE(utm_source, '')) LIKE '%meta%' THEN 'facebook'
  WHEN lower(COALESCE(utm_source, '')) LIKE '%whatsapp%' THEN 'whatsapp'
  WHEN landing_page_url IS NOT NULL OR lower(COALESCE(utm_source, '')) LIKE '%setup.osbic%' OR lower(COALESCE(utm_source, '')) LIKE '%website%' THEN 'website'
  WHEN referral_name IS NOT NULL THEN 'referral'
  ELSE NULL
END
WHERE channel_platform IS NULL;

-- Idempotency & Query Performance Indexes on leads
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_leadgen_id_unique ON public.leads(leadgen_id) WHERE leadgen_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_leads_created_at_desc ON public.leads(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_leads_branch_id ON public.leads(branch_id);
CREATE INDEX IF NOT EXISTS idx_leads_channel_platform ON public.leads(channel_platform);
CREATE INDEX IF NOT EXISTS idx_leads_campaign_id ON public.leads(campaign_id);
CREATE INDEX IF NOT EXISTS idx_leads_ad_id ON public.leads(ad_id);
CREATE INDEX IF NOT EXISTS idx_leads_receiving_phone ON public.leads(receiving_phone_number);
CREATE INDEX IF NOT EXISTS idx_leads_external_thread ON public.leads(external_thread_id);


-- 6. Harden RLS on leads, lead_interactions & lead_services (Restrict away from clients)
DROP POLICY IF EXISTS "Authenticated users can read all leads" ON public.leads;
DROP POLICY IF EXISTS "Authenticated users can insert leads" ON public.leads;
DROP POLICY IF EXISTS "Authenticated users can update leads" ON public.leads;
DROP POLICY IF EXISTS "Authenticated users can delete leads" ON public.leads;

CREATE POLICY "Staff can read leads"
  ON public.leads FOR SELECT TO authenticated
  USING (public.is_employee_or_admin(auth.uid()));

CREATE POLICY "Staff can insert leads"
  ON public.leads FOR INSERT TO authenticated
  WITH CHECK (public.is_employee_or_admin(auth.uid()));

CREATE POLICY "Staff can update leads"
  ON public.leads FOR UPDATE TO authenticated
  USING (public.is_employee_or_admin(auth.uid()))
  WITH CHECK (public.is_employee_or_admin(auth.uid()));

CREATE POLICY "Admins and managers can delete leads"
  ON public.leads FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (p.role = 'admin' OR p.is_manager = true OR p.is_sales_head = true OR p.can_do_marketing = true)
    )
  );

DROP POLICY IF EXISTS "Authenticated users can manage lead_interactions" ON public.lead_interactions;
CREATE POLICY "Staff can manage lead_interactions"
  ON public.lead_interactions FOR ALL TO authenticated
  USING (public.is_employee_or_admin(auth.uid()))
  WITH CHECK (public.is_employee_or_admin(auth.uid()));

DROP POLICY IF EXISTS "Authenticated users can manage lead_services" ON public.lead_services;
CREATE POLICY "Staff can manage lead_services"
  ON public.lead_services FOR ALL TO authenticated
  USING (public.is_employee_or_admin(auth.uid()))
  WITH CHECK (public.is_employee_or_admin(auth.uid()));

-- Ensure Instagram Ad source also exists in lead_sources
INSERT INTO public.lead_sources (id, name, is_active)
VALUES ('c7777777-7777-7777-7777-777777777777', 'Instagram Ads', true)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, is_active = true;

NOTIFY pgrst, 'reload schema';
