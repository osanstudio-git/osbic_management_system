-- ==============================================================================
-- Migration: Record Invoice Payment (Full / Partial) & Sync Directly to Accounts
-- Allows authorized staff to mark standalone or job-linked invoices as Paid /
-- Partially Paid with payment date, amount, payment mode, and notes, and
-- automatically logs the collection into Accounts (`job_payments` or
-- `branch_income_entries`).
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.record_invoice_payment_to_accounts(
  p_invoice_id UUID,
  p_amount NUMERIC,
  p_payment_date DATE,
  p_payment_mode TEXT,
  p_payment_type TEXT DEFAULT 'full',
  p_reference_number TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS TABLE (
  invoice_id UUID,
  new_status TEXT,
  total_paid NUMERIC,
  remaining_balance NUMERIC,
  accounts_target TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_profile RECORD;
  v_inv RECORD;
  v_db_client_name TEXT := NULL;
  v_db_client_phone TEXT := NULL;
  v_prev_paid NUMERIC := 0;
  v_new_paid NUMERIC := 0;
  v_total NUMERIC := 0;
  v_remaining NUMERIC := 0;
  v_next_status TEXT := 'unpaid';
  v_branch_id UUID;
  v_mapped_branch_mode TEXT := 'bank_transfer';
  v_mapped_job_mode TEXT := 'bank_transfer';
  v_client_name TEXT;
  v_client_phone TEXT;
  v_payment_entry JSONB;
  v_history JSONB;
  v_is_accounts BOOLEAN := false;
  v_accounts_target TEXT := 'none';
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT id, role, is_manager, can_do_accounts, department, branch_id, full_name
  INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id;

  IF NOT FOUND OR v_profile.role NOT IN ('admin', 'employee', 'marketing', 'hr', 'accounts') THEN
    RAISE EXCEPTION 'Only staff members can record invoice payments';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero';
  END IF;

  v_is_accounts := (
    v_profile.role = 'admin'
    OR v_profile.is_manager = true
    OR v_profile.can_do_accounts = true
    OR v_profile.department = 'accounts'
  );

  SELECT * INTO v_inv
  FROM public.invoices
  WHERE id = p_invoice_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found';
  END IF;

  v_total := COALESCE(v_inv.total_amount, 0);
  v_prev_paid := COALESCE(NULLIF(v_inv.metadata->>'paid_amount', '')::NUMERIC, 0);
  IF v_inv.status = 'paid' AND v_prev_paid <= 0 THEN
    v_prev_paid := v_total;
  END IF;

  v_new_paid := LEAST(v_total, v_prev_paid + p_amount);
  IF p_payment_type = 'full' AND v_new_paid < v_total AND p_amount >= (v_total - v_prev_paid - 0.001) THEN
    v_new_paid := v_total;
  END IF;

  v_remaining := GREATEST(0, v_total - v_new_paid);
  v_next_status := CASE WHEN v_remaining <= 0.001 THEN 'paid' ELSE 'partially_paid' END;

  -- Resolve client display details
  IF v_inv.client_id IS NOT NULL THEN
    SELECT full_name, phone INTO v_db_client_name, v_db_client_phone
    FROM public.profiles
    WHERE id = v_inv.client_id;
  END IF;
  v_client_name := COALESCE(
    NULLIF(v_inv.metadata->>'custom_client_name', ''),
    v_db_client_name,
    'Invoice Client'
  );
  v_client_phone := COALESCE(
    NULLIF(v_inv.metadata->>'custom_client_phone', ''),
    v_db_client_phone
  );

  -- Append payment history entry into invoice metadata
  v_payment_entry := jsonb_build_object(
    'amount', p_amount,
    'payment_date', to_char(p_payment_date, 'YYYY-MM-DD'),
    'payment_mode', p_payment_mode,
    'payment_type', CASE WHEN v_next_status = 'paid' AND v_prev_paid = 0 THEN 'full' ELSE p_payment_type END,
    'reference_number', NULLIF(btrim(COALESCE(p_reference_number, '')), ''),
    'notes', NULLIF(btrim(COALESCE(p_notes, '')), ''),
    'recorded_by', v_user_id,
    'recorded_by_name', COALESCE(v_profile.full_name, 'Staff'),
    'recorded_at', now()
  );

  v_history := COALESCE(v_inv.metadata->'payment_history', '[]'::jsonb) || jsonb_build_array(v_payment_entry);

  UPDATE public.invoices
  SET
    status = v_next_status,
    paid_date = CASE WHEN v_next_status = 'paid' THEN COALESCE(p_payment_date::timestamptz, now()) ELSE v_inv.paid_date END,
    terms = p_payment_mode,
    metadata = COALESCE(v_inv.metadata, '{}'::jsonb) || jsonb_build_object(
      'paid_amount', v_new_paid,
      'last_payment_date', to_char(p_payment_date, 'YYYY-MM-DD'),
      'last_payment_mode', p_payment_mode,
      'payment_history', v_history
    ),
    updated_at = now()
  WHERE id = p_invoice_id;

  -- Normalize payment mode for Accounts tables
  IF lower(p_payment_mode) LIKE '%cash%' THEN
    v_mapped_branch_mode := 'cash';
    v_mapped_job_mode := 'cash';
  ELSIF lower(p_payment_mode) LIKE '%card%' OR lower(p_payment_mode) LIKE '%pos%' THEN
    v_mapped_branch_mode := 'card';
    v_mapped_job_mode := 'card';
  ELSE
    v_mapped_branch_mode := 'bank_transfer';
    v_mapped_job_mode := 'bank_transfer';
  END IF;

  -- Sync to Accounts: job_payments if linked to a Job, otherwise branch_income_entries
  IF v_inv.job_id IS NOT NULL THEN
    INSERT INTO public.job_payments (
      job_id,
      amount,
      payment_method,
      reference_number,
      notes,
      status,
      recorded_by,
      verified_by,
      verified_at
    ) VALUES (
      v_inv.job_id,
      p_amount,
      v_mapped_job_mode,
      COALESCE(NULLIF(btrim(COALESCE(p_reference_number, '')), ''), v_inv.invoice_number),
      CONCAT(
        '[PAYMENT_DATE:', to_char(p_payment_date, 'YYYY-MM-DD'), '] ',
        'Invoice ', COALESCE(v_inv.invoice_number, ''), ' (', upper(p_payment_type), ' · ', p_payment_mode, ')',
        CASE WHEN NULLIF(btrim(COALESCE(p_notes, '')), '') IS NOT NULL THEN ' — ' || btrim(p_notes) ELSE '' END
      ),
      CASE WHEN v_is_accounts THEN 'verified' ELSE 'pending' END,
      v_user_id,
      CASE WHEN v_is_accounts THEN v_user_id ELSE NULL END,
      CASE WHEN v_is_accounts THEN now() ELSE NULL END
    );
    v_accounts_target := 'job_payments';
  ELSE
    v_branch_id := v_profile.branch_id;
    IF v_branch_id IS NULL THEN
      SELECT id INTO v_branch_id FROM public.branches ORDER BY created_at ASC LIMIT 1;
    END IF;

    IF v_branch_id IS NOT NULL THEN
      INSERT INTO public.branch_income_entries (
        branch_id,
        entry_date,
        entry_mode,
        amount,
        payment_mode,
        client_name,
        client_phone,
        service_category,
        work_description,
        ministry_fee,
        net_profit,
        receipt_number,
        deals_count,
        notes,
        recorded_by,
        status
      ) VALUES (
        v_branch_id,
        p_payment_date,
        'single',
        p_amount,
        v_mapped_branch_mode,
        v_client_name,
        v_client_phone,
        'invoice_payment',
        CONCAT('Invoice ', COALESCE(v_inv.invoice_number, 'Manual'), ' (', CASE WHEN v_next_status = 'paid' THEN 'Full' ELSE 'Partial' END, ')'),
        0,
        p_amount,
        v_inv.invoice_number,
        1,
        CONCAT(
          'Mode: ', p_payment_mode,
          CASE WHEN NULLIF(btrim(COALESCE(p_reference_number, '')), '') IS NOT NULL THEN ' | Ref: ' || btrim(p_reference_number) ELSE '' END,
          CASE WHEN NULLIF(btrim(COALESCE(p_notes, '')), '') IS NOT NULL THEN ' | ' || btrim(p_notes) ELSE '' END
        ),
        v_user_id,
        CASE WHEN v_is_accounts THEN 'verified' ELSE 'pending_audit' END
      );
      v_accounts_target := 'branch_income_entries';
    END IF;
  END IF;

  RETURN QUERY
  SELECT p_invoice_id, v_next_status, v_new_paid, v_remaining, v_accounts_target;
END;
$$;

REVOKE ALL ON FUNCTION public.record_invoice_payment_to_accounts(
  UUID, NUMERIC, DATE, TEXT, TEXT, TEXT, TEXT
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.record_invoice_payment_to_accounts(
  UUID, NUMERIC, DATE, TEXT, TEXT, TEXT, TEXT
) TO authenticated;
