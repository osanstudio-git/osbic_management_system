-- ==============================================================================
-- Migration: Fix jobs_payment_terms_check constraint
-- Drops old restrictive ('50_50', 'full') constraint and supports modern payment terms
-- ==============================================================================

-- 1. Drop old restrictive constraint
ALTER TABLE public.jobs DROP CONSTRAINT IF EXISTS jobs_payment_terms_check;

-- 2. Add modern check constraint allowing prepaid, post_paid, credit_30, on_completion, 50_50, full
ALTER TABLE public.jobs
  ADD CONSTRAINT jobs_payment_terms_check
  CHECK (payment_terms IN ('prepaid', 'post_paid', 'on_completion', 'credit_30', '50_50', 'full'));

-- 3. Ensure columns exist if not already created
ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS is_credit_approved BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS credit_approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS credit_approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS credit_due_date DATE,
  ADD COLUMN IF NOT EXISTS credit_notes TEXT;

-- 4. Notify PostgREST to reload schema
NOTIFY pgrst, 'reload schema';
