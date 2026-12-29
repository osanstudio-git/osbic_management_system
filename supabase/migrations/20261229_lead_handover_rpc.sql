-- ==============================================================================
-- Migration: Complete Lead Handover RPC (Lead + History + Open Quotes + Notify)
-- Used by AdminLeads (`REASSIGN`) and LeadDistributionHubModal so reassigning a
-- lead also transfers all open/unaccepted quotations (employee_id + prepared_by
-- metadata), records reassignment tracking columns, and notifies the new agent.
-- Already accepted/paid quotes remain with the original employee.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.handover_lead_to_employee(
  p_lead_id UUID,
  p_to_employee_id UUID,
  p_reason TEXT DEFAULT NULL
)
RETURNS TABLE (
  lead_id UUID,
  from_employee_id UUID,
  to_employee_id UUID,
  transferred_quotes INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller RECORD;
  v_lead RECORD;
  v_target RECORD;
  v_from_employee_id UUID;
  v_q_count INTEGER := 0;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT id, role, is_manager, full_name, can_assign_leads
  INTO v_caller
  FROM public.profiles
  WHERE id = v_caller_id;

  IF NOT FOUND OR NOT (
    v_caller.role = 'admin'
    OR v_caller.is_manager = true
    OR COALESCE(v_caller.can_assign_leads, false) = true
  ) THEN
    RAISE EXCEPTION 'Only admins, managers, or lead coordinators can reassign leads';
  END IF;

  SELECT id, lead_code, contact_name, assigned_to
  INTO v_lead
  FROM public.leads
  WHERE id = p_lead_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lead not found';
  END IF;

  SELECT id, full_name
  INTO v_target
  FROM public.profiles
  WHERE id = p_to_employee_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target employee not found';
  END IF;

  v_from_employee_id := v_lead.assigned_to;

  -- 1. Update lead ownership & reassignment tracking (keeps all history attached to lead_id)
  UPDATE public.leads
  SET
    assigned_to = p_to_employee_id,
    assigned_by = v_caller_id,
    is_reassigned = (v_from_employee_id IS NOT NULL AND v_from_employee_id <> p_to_employee_id),
    reassigned_from_id = CASE
      WHEN v_from_employee_id IS NOT NULL AND v_from_employee_id <> p_to_employee_id THEN v_from_employee_id
      ELSE reassigned_from_id
    END,
    date_reassigned = now(),
    updated_at = now()
  WHERE id = p_lead_id;

  -- 2. Transfer OPEN / UNACCEPTED quotations linked to this lead
  --    Leaves any already accepted/paid/cancelled quotes with the original employee
  UPDATE public.invoices AS inv
  SET
    employee_id = p_to_employee_id,
    metadata = COALESCE(inv.metadata, '{}'::jsonb) || jsonb_build_object(
      'prepared_by_employee_id', p_to_employee_id,
      'prepared_by', COALESCE(v_target.full_name, 'OSBIC TEAM'),
      'handed_over_from', v_from_employee_id,
      'handed_over_at', now()
    ),
    updated_at = now()
  WHERE inv.lead_id = p_lead_id
    AND inv.type = 'quotation'
    AND inv.status NOT IN ('accepted', 'paid', 'cancelled')
    AND inv.job_id IS NULL;

  GET DIAGNOSTICS v_q_count = ROW_COUNT;

  -- 3. Notify the new employee if newly assigned or reassigned (with direct link to the lead)
  IF v_from_employee_id IS DISTINCT FROM p_to_employee_id THEN
    INSERT INTO public.notifications (
      recipient_id,
      sender_id,
      type,
      title_en,
      title_ar,
      body_en,
      body_ar,
      action_url
    ) VALUES (
      p_to_employee_id,
      v_caller_id,
      'action_required',
      'Lead Handed Over: ' || COALESCE(v_lead.contact_name, v_lead.lead_code, 'Lead'),
      'تم تسليم عميل محتمل إليك: ' || COALESCE(v_lead.contact_name, v_lead.lead_code, 'عميل'),
      COALESCE(v_caller.full_name, 'Manager') || ' handed over lead ' ||
        COALESCE(v_lead.lead_code || ' — ', '') || COALESCE(v_lead.contact_name, '') ||
        ' to you' ||
        CASE WHEN v_q_count > 0 THEN ' with ' || v_q_count || ' open quotation(s).' ELSE '.' END ||
        CASE WHEN NULLIF(btrim(COALESCE(p_reason, '')), '') IS NOT NULL THEN ' Note: ' || btrim(p_reason) ELSE '' END,
      'قام ' || COALESCE(v_caller.full_name, 'المدير') || ' بتسليم العميل المحتمل ' ||
        COALESCE(v_lead.contact_name, v_lead.lead_code, '') || ' إليك مع كامل السجل' ||
        CASE WHEN v_q_count > 0 THEN ' و ' || v_q_count || ' عرض سعر مفتوح.' ELSE '.' END,
      '/employee/leads?leadId=' || p_lead_id::text
    );
  END IF;

  RETURN QUERY
  SELECT p_lead_id, v_from_employee_id, p_to_employee_id, v_q_count;
END;
$$;

REVOKE ALL ON FUNCTION public.handover_lead_to_employee(UUID, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.handover_lead_to_employee(UUID, UUID, TEXT) TO authenticated;
