-- ==============================================================================
-- Migration: Fix job_services UPDATE RLS for Task Reassignment & Backfill
-- 1. Allows job sales rep / creator (jobs.sales_employee_id / assigned_by) and
--    current ops/pro/delegator to reassign job_services.ops_employee_id to
--    another Operations employee (fixing silent RLS rejection on WITH CHECK).
-- 2. Backfills existing package jobs where jobs.ops_employee_id was reassigned
--    but job_services.ops_employee_id stayed stuck on the sales rep/creator.
-- ==============================================================================

DROP POLICY IF EXISTS "Employees can update their job services" ON public.job_services;
CREATE POLICY "Employees can update their job services" ON public.job_services
  FOR UPDATE
  USING (
    ops_employee_id = auth.uid()
    OR pro_id = auth.uid()
    OR delegated_by = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.jobs j
      WHERE j.id = job_services.job_id
        AND (
          j.sales_employee_id = auth.uid()
          OR j.assigned_by = auth.uid()
          OR j.ops_employee_id = auth.uid()
        )
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (p.role IN ('admin', 'manager') OR p.is_manager = true)
    )
  )
  WITH CHECK (
    ops_employee_id = auth.uid()
    OR pro_id = auth.uid()
    OR delegated_by = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.jobs j
      WHERE j.id = job_services.job_id
        AND (
          j.sales_employee_id = auth.uid()
          OR j.assigned_by = auth.uid()
          OR j.ops_employee_id = auth.uid()
        )
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (p.role IN ('admin', 'manager') OR p.is_manager = true)
    )
  );

-- Backfill existing jobs where the master job was reassigned to an Ops employee
-- while child job_services remained assigned to the sales rep / creator (or null)
UPDATE public.job_services js
SET ops_employee_id = j.ops_employee_id
FROM public.jobs j
WHERE js.job_id = j.id
  AND j.ops_employee_id IS NOT NULL
  AND (
    js.ops_employee_id IS NULL
    OR (
      js.ops_employee_id <> j.ops_employee_id
      AND (js.ops_employee_id = j.sales_employee_id OR js.ops_employee_id = j.assigned_by)
      AND j.ops_employee_id <> COALESCE(j.sales_employee_id, '00000000-0000-0000-0000-000000000000'::uuid)
    )
  );
