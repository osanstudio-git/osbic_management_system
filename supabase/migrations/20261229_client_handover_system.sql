-- ==============================================================================
-- Migration: Client Handover System & Audit Log
-- Allows Admins / Managers to cleanly hand over a client's ownership, open
-- leads, unaccepted quotes, unpaid invoices, and (optionally) active jobs to a
-- new employee or branch — while KEEPING completed/paid sales credited to the
-- original employee.
-- ==============================================================================

-- 1. Optional primary owner column on profiles for clients
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS assigned_employee_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_assigned_employee
  ON public.profiles(assigned_employee_id)
  WHERE assigned_employee_id IS NOT NULL;

-- 2. Handover audit history table
CREATE TABLE IF NOT EXISTS public.client_handovers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  from_employee_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  to_employee_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  from_branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  to_branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  reason TEXT,
  transferred_quotes INTEGER NOT NULL DEFAULT 0,
  transferred_invoices INTEGER NOT NULL DEFAULT 0,
  transferred_leads INTEGER NOT NULL DEFAULT 0,
  transferred_jobs INTEGER NOT NULL DEFAULT 0,
  handed_over_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_client_handovers_client
  ON public.client_handovers(client_id, created_at DESC);

ALTER TABLE public.client_handovers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff can view client handovers" ON public.client_handovers;
CREATE POLICY "Staff can view client handovers" ON public.client_handovers
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (p.role IN ('admin', 'employee', 'marketing', 'hr', 'accounts') OR p.is_manager = true)
    )
  );

DROP POLICY IF EXISTS "Admins and managers can insert client handovers" ON public.client_handovers;
CREATE POLICY "Admins and managers can insert client handovers" ON public.client_handovers
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (p.role = 'admin' OR p.is_manager = true)
    )
  );

-- 3. Atomic SECURITY DEFINER RPC for Client Handover
CREATE OR REPLACE FUNCTION public.handover_client_to_employee(
  p_client_id UUID,
  p_to_employee_id UUID,
  p_to_branch_id UUID DEFAULT NULL,
  p_reason TEXT DEFAULT NULL,
  p_transfer_open_quotes BOOLEAN DEFAULT true,
  p_transfer_unpaid_invoices BOOLEAN DEFAULT true,
  p_transfer_open_leads BOOLEAN DEFAULT true,
  p_transfer_active_jobs BOOLEAN DEFAULT false
)
RETURNS TABLE (
  handover_id UUID,
  transferred_quotes INTEGER,
  transferred_invoices INTEGER,
  transferred_leads INTEGER,
  transferred_jobs INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller RECORD;
  v_client RECORD;
  v_target RECORD;
  v_from_employee_id UUID;
  v_from_branch_id UUID;
  v_q_count INTEGER := 0;
  v_i_count INTEGER := 0;
  v_l_count INTEGER := 0;
  v_j_count INTEGER := 0;
  v_handover_id UUID;
  v_final_branch_id UUID;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT id, role, is_manager, full_name
  INTO v_caller
  FROM public.profiles
  WHERE id = v_caller_id;

  IF NOT FOUND OR NOT (v_caller.role = 'admin' OR v_caller.is_manager = true) THEN
    RAISE EXCEPTION 'Only admins or managers can hand over clients';
  END IF;

  SELECT id, full_name, phone, branch_id, created_by, assigned_employee_id
  INTO v_client
  FROM public.profiles
  WHERE id = p_client_id AND role = 'client';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Client not found';
  END IF;

  SELECT id, full_name, branch_id
  INTO v_target
  FROM public.profiles
  WHERE id = p_to_employee_id AND role IN ('admin', 'employee', 'marketing', 'hr', 'accounts');

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target employee not found';
  END IF;

  v_from_employee_id := COALESCE(v_client.assigned_employee_id, v_client.created_by);
  v_from_branch_id := v_client.branch_id;
  v_final_branch_id := COALESCE(p_to_branch_id, v_target.branch_id, v_client.branch_id);

  -- 1. Update client primary ownership (keeps full history attached to client_id)
  UPDATE public.profiles
  SET
    assigned_employee_id = p_to_employee_id,
    created_by = p_to_employee_id,
    branch_id = v_final_branch_id,
    updated_at = now()
  WHERE id = p_client_id;

  -- 2. Transfer OPEN / UNACCEPTED quotations (updates employee_id + prepared_by metadata
  --    so editing or accepting this quote credits the NEW employee, while old accepted
  --    quotes and completed sales remain with the OLD employee)
  IF p_transfer_open_quotes THEN
    UPDATE public.invoices
    SET
      employee_id = p_to_employee_id,
      metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
        'prepared_by_employee_id', p_to_employee_id,
        'prepared_by', COALESCE(v_target.full_name, 'OSBIC TEAM'),
        'handed_over_from', v_from_employee_id,
        'handed_over_at', now()
      ),
      updated_at = now()
    WHERE client_id = p_client_id
      AND type = 'quotation'
      AND status NOT IN ('accepted', 'paid', 'cancelled')
      AND job_id IS NULL;

    GET DIAGNOSTICS v_q_count = ROW_COUNT;
  END IF;

  -- 3. Transfer UNPAID / DRAFT invoices (leaves PAID historical invoices untouched)
  IF p_transfer_unpaid_invoices THEN
    UPDATE public.invoices
    SET
      employee_id = p_to_employee_id,
      metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
        'handed_over_from', v_from_employee_id,
        'handed_over_at', now()
      ),
      updated_at = now()
    WHERE client_id = p_client_id
      AND type = 'invoice'
      AND status IN ('draft', 'unpaid', 'partially_paid');

    GET DIAGNOSTICS v_i_count = ROW_COUNT;
  END IF;

  -- 4. Transfer OPEN leads matched by converted client or matching phone number
  IF p_transfer_open_leads THEN
    UPDATE public.leads
    SET
      assigned_to = p_to_employee_id,
      is_reassigned = true,
      date_reassigned = now(),
      branch_id = COALESCE(v_final_branch_id, branch_id),
      updated_at = now()
    WHERE status NOT IN ('converted', 'lost', 'archived')
      AND (
        converted_client_id = p_client_id
        OR (
          v_client.phone IS NOT NULL
          AND length(regexp_replace(v_client.phone, '\D', '', 'g')) >= 7
          AND regexp_replace(COALESCE(contact_phone, ''), '\D', '', 'g') = regexp_replace(v_client.phone, '\D', '', 'g')
        )
      );

    GET DIAGNOSTICS v_l_count = ROW_COUNT;
  END IF;

  -- 5. Optionally transfer ACTIVE / OPEN jobs ONLY (NEVER touches completed/paid jobs!)
  IF p_transfer_active_jobs THEN
    UPDATE public.jobs
    SET
      sales_employee_id = p_to_employee_id,
      assigned_by = v_caller_id,
      branch_id = COALESCE(v_final_branch_id, branch_id),
      updated_at = now()
    WHERE client_id = p_client_id
      AND status NOT IN ('completed', 'cancelled');

    GET DIAGNOSTICS v_j_count = ROW_COUNT;
  END IF;

  -- 6. Write permanent audit record
  INSERT INTO public.client_handovers (
    client_id,
    from_employee_id,
    to_employee_id,
    from_branch_id,
    to_branch_id,
    reason,
    transferred_quotes,
    transferred_invoices,
    transferred_leads,
    transferred_jobs,
    handed_over_by
  ) VALUES (
    p_client_id,
    v_from_employee_id,
    p_to_employee_id,
    v_from_branch_id,
    v_final_branch_id,
    NULLIF(btrim(COALESCE(p_reason, '')), ''),
    v_q_count,
    v_i_count,
    v_l_count,
    v_j_count,
    v_caller_id
  )
  RETURNING id INTO v_handover_id;

  -- 7. Notify the new employee
  INSERT INTO public.notifications (
    recipient_id,
    sender_id,
    type,
    title_en,
    title_ar,
    body_en,
    body_ar
  ) VALUES (
    p_to_employee_id,
    v_caller_id,
    'action_required',
    'Client Handed Over: ' || COALESCE(v_client.full_name, 'Client'),
    'تم تسليم عميل إليك: ' || COALESCE(v_client.full_name, 'عميل'),
    COALESCE(v_caller.full_name, 'Manager') || ' handed over ' || COALESCE(v_client.full_name, 'this client') ||
      ' to you (' || v_q_count || ' open quotes, ' || v_i_count || ' unpaid invoices, ' || v_l_count || ' open leads' ||
      CASE WHEN v_j_count > 0 THEN ', ' || v_j_count || ' active jobs' ELSE '' END || ').' ||
      CASE WHEN NULLIF(btrim(COALESCE(p_reason, '')), '') IS NOT NULL THEN ' Reason: ' || btrim(p_reason) ELSE '' END,
    'قام ' || COALESCE(v_caller.full_name, 'المدير') || ' بتسليم العميل ' || COALESCE(v_client.full_name, '') ||
      ' إليك مع كامل التفاصيل والسجل.'
  );

  RETURN QUERY
  SELECT v_handover_id, v_q_count, v_i_count, v_l_count, v_j_count;
END;
$$;

REVOKE ALL ON FUNCTION public.handover_client_to_employee(
  UUID, UUID, UUID, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.handover_client_to_employee(
  UUID, UUID, UUID, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN
) TO authenticated;
