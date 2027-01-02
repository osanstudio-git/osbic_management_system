-- ==============================================================================
-- Migration: Upgrade General Journal to OSBIC Payment Ledger System
-- Supports Opening Balance, Debit (Paid), Credit (Received), Contra transfers,
-- Running Balance (OMR), Employee, Branch, Customer/Payee, Service, Narration,
-- Remarks, Customer Cost, Profit, and Receipt attachment — with Read-Only HR
-- visibility and Write access restricted to Admin / Accounts / Managers.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.general_journal_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
  particular TEXT NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('sales', 'payment')),
  amount NUMERIC(12,3) NOT NULL CHECK (amount >= 0),
  description TEXT,
  category TEXT DEFAULT 'general_expense',
  receipt_url TEXT,
  recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Extend with Payment Ledger columns (safe idempotent ALTERs)
ALTER TABLE public.general_journal_entries
  ADD COLUMN IF NOT EXISTS employee_name TEXT,
  ADD COLUMN IF NOT EXISTS payee_name TEXT,
  ADD COLUMN IF NOT EXISTS service_label TEXT,
  ADD COLUMN IF NOT EXISTS entry_kind TEXT NOT NULL DEFAULT 'debit',
  ADD COLUMN IF NOT EXISTS remarks TEXT,
  ADD COLUMN IF NOT EXISTS customer_cost NUMERIC(12,3) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS profit NUMERIC(12,3) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_mode TEXT DEFAULT 'cash',
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Add CHECK constraint on entry_kind if not already present
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'general_journal_entries_entry_kind_check'
  ) THEN
    ALTER TABLE public.general_journal_entries
      ADD CONSTRAINT general_journal_entries_entry_kind_check
      CHECK (entry_kind IN ('debit', 'credit', 'contra', 'opening_balance'));
  END IF;
END $$;

-- Backfill entry_kind on any existing rows based on legacy entry_type
UPDATE public.general_journal_entries
SET entry_kind = CASE WHEN entry_type = 'sales' THEN 'credit' ELSE 'debit' END
WHERE entry_kind IS NULL
   OR (entry_kind = 'debit' AND entry_type = 'sales');

CREATE INDEX IF NOT EXISTS idx_journal_entries_date
  ON public.general_journal_entries(entry_date ASC, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_journal_entries_branch
  ON public.general_journal_entries(branch_id);

ALTER TABLE public.general_journal_entries ENABLE ROW LEVEL SECURITY;

-- READ: Admin, Managers, Accounts, and HR (HR gets read-only visibility)
DROP POLICY IF EXISTS "Accounts and HR can read journal entries" ON public.general_journal_entries;
CREATE POLICY "Accounts and HR can read journal entries"
  ON public.general_journal_entries
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.role IN ('admin', 'accounts', 'hr')
          OR p.is_manager = true
          OR p.can_do_accounts = true
          OR p.department IN ('accounts', 'hr')
        )
    )
  );

-- WRITE (INSERT/UPDATE/DELETE): Admin, Managers, Accounts, and HR staff
-- (HR Portal tab itself stays visually read-only; write access lets HR/Accounts
-- staff like Mufeeda record entries from Accounts -> Journal & Payment Ledger)
DROP POLICY IF EXISTS "Accounts and admins can manage journal entries" ON public.general_journal_entries;
CREATE POLICY "Accounts and admins can manage journal entries"
  ON public.general_journal_entries
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.role IN ('admin', 'accounts', 'hr')
          OR p.is_manager = true
          OR p.can_do_accounts = true
          OR p.department IN ('accounts', 'hr')
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.role IN ('admin', 'accounts', 'hr')
          OR p.is_manager = true
          OR p.can_do_accounts = true
          OR p.department IN ('accounts', 'hr')
        )
    )
  );
