-- ==============================================================================
-- Migration: Fix Marketing Integration Settings Update RPC
-- Because `marketing_integrations` intentionally has no direct SELECT policy
-- (to protect encrypted_access_token / encrypted_user_token from client reads),
-- direct `.update().eq('id', ...)` calls from authenticated clients match 0 rows
-- under PostgreSQL RLS. This SECURITY DEFINER RPC safely updates only the
-- non-secret routing & capture flags after verifying the caller's role.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.update_marketing_integration_settings(
  p_id UUID,
  p_branch_id UUID DEFAULT NULL,
  p_has_branch_id BOOLEAN DEFAULT false,
  p_capture_lead_forms BOOLEAN DEFAULT NULL,
  p_capture_ig_messages BOOLEAN DEFAULT NULL,
  p_capture_whatsapp BOOLEAN DEFAULT NULL,
  p_auto_assign_strategy TEXT DEFAULT NULL,
  p_default_assignee_id UUID DEFAULT NULL,
  p_has_default_assignee_id BOOLEAN DEFAULT false,
  p_meta_pixel_id TEXT DEFAULT NULL,
  p_has_meta_pixel_id BOOLEAN DEFAULT false
)
RETURNS TABLE (
  id UUID,
  branch_id UUID,
  capture_lead_forms BOOLEAN,
  capture_ig_messages BOOLEAN,
  capture_whatsapp BOOLEAN,
  auto_assign_strategy TEXT,
  default_assignee_id UUID,
  meta_pixel_id TEXT,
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
      AND (
        p.role = 'admin'
        OR p.role = 'marketing'
        OR p.is_manager = true
        OR p.can_do_marketing = true
      )
  ) THEN
    RAISE EXCEPTION 'Only admins, managers, or marketing staff can update channel settings';
  END IF;

  IF p_auto_assign_strategy IS NOT NULL
     AND p_auto_assign_strategy NOT IN ('unassigned', 'round_robin', 'specific_rep') THEN
    RAISE EXCEPTION 'Invalid auto_assign_strategy value: %', p_auto_assign_strategy;
  END IF;

  RETURN QUERY
  UPDATE public.marketing_integrations mi
  SET
    branch_id = CASE WHEN p_has_branch_id THEN p_branch_id ELSE mi.branch_id END,
    capture_lead_forms = COALESCE(p_capture_lead_forms, mi.capture_lead_forms),
    capture_ig_messages = COALESCE(p_capture_ig_messages, mi.capture_ig_messages),
    capture_whatsapp = COALESCE(p_capture_whatsapp, mi.capture_whatsapp),
    auto_assign_strategy = COALESCE(p_auto_assign_strategy, mi.auto_assign_strategy),
    default_assignee_id = CASE WHEN p_has_default_assignee_id THEN p_default_assignee_id ELSE mi.default_assignee_id END,
    meta_pixel_id = CASE WHEN p_has_meta_pixel_id THEN p_meta_pixel_id ELSE mi.meta_pixel_id END,
    updated_at = now()
  WHERE mi.id = p_id
  RETURNING
    mi.id,
    mi.branch_id,
    mi.capture_lead_forms,
    mi.capture_ig_messages,
    mi.capture_whatsapp,
    mi.auto_assign_strategy,
    mi.default_assignee_id,
    mi.meta_pixel_id,
    mi.updated_at;
END;
$$;

REVOKE ALL ON FUNCTION public.update_marketing_integration_settings(
  UUID, UUID, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, TEXT, UUID, BOOLEAN, TEXT, BOOLEAN
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.update_marketing_integration_settings(
  UUID, UUID, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, TEXT, UUID, BOOLEAN, TEXT, BOOLEAN
) TO authenticated;
