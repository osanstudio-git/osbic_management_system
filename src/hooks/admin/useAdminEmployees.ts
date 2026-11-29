import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import toast from 'react-hot-toast';
import { createClient } from '@supabase/supabase-js';

// Isolate the employee registration client to avoid logging out the admin
const guestClient = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: 'sb-employee-reg'
    }
  }
);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;


// ─── Types ──────────────────────────────────────────────────────────────────
export interface Employee {
  id: string;
  full_name: string;
  employee_code: string | null;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  role: string;
  department?: 'sales' | 'operations' | 'accounts' | 'pro' | 'marketing' | 'hr' | 'migrate' | null;
  is_active: boolean;
  created_at: string;
  // Computed stats from jobs table
  total_jobs: number;
  active_jobs: number;
  completed_month: number;
  avg_completion_days: number;
  // Associated data
  jobs?: any[];
  can_do_sales?: boolean;
  can_do_ops?: boolean;
  can_do_accounts?: boolean;
  can_do_marketing?: boolean;
  is_pro?: boolean;
  is_manager?: boolean;
  is_saudi_rep?: boolean;
  branch_id?: string | null;
  company_name?: string | null;
  date_of_birth?: string | null;
  gender?: 'male' | 'female' | null;
  show_birthday_to_team?: boolean | null;
  is_sales_head?: boolean;
  can_assign_leads?: boolean;
  is_ops_head?: boolean;
  job_title?: string | null;
  date_of_joining?: string | null;
  leave_balance?: number | null;
  basic_salary?: number | null;
  visa_expiry?: string | null;
  civil_id_expiry?: string | null;
  passport_expiry?: string | null;
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
  emergency_contact_relation?: string | null;
  nationality?: string | null;
  blood_group?: string | null;
  residence_address?: string | null;
  contract_type?: 'full_time' | 'probation' | 'part_time' | 'remote' | null;
  probation_end_date?: string | null;
  notice_period_days?: number | null;
  labor_card_number?: string | null;
  labor_card_expiry?: string | null;
  housing_allowance?: number | null;
  transport_allowance?: number | null;
  other_allowance?: number | null;
  gross_salary?: number | null;
  bank_name?: string | null;
  bank_iban?: string | null;
  bank_account_number?: string | null;
}

// ─── List All Employees (with optional branch filter) ─────────────────────────
export const useAdminEmployees = (branchIdFilter?: string | null) => {
  return useQuery({
    queryKey: ['admin', 'employees', branchIdFilter],
    queryFn: async (): Promise<Employee[]> => {
      // 1. Fetch employee profiles
      let query = db
        .from('profiles')
        .select('*')
        .eq('role', 'employee')
        .order('created_at', { ascending: false });

      if (branchIdFilter) {
        query = query.eq('branch_id', branchIdFilter);
      }

      const { data: profiles, error: pError } = await query;

      if (pError) throw pError;

      // 2. Fetch jobs to compute stats dynamically
      const { data: jobs, error: jError } = await db
        .from('jobs')
        .select('id, employee_id, sales_employee_id, ops_employee_id, status, completed_at, updated_at');

      if (jError) throw jError;

      const now = new Date();
      const thisMonth = now.getMonth();
      const thisYear = now.getFullYear();

      return (profiles ?? []).map((p: any) => {
        // Match jobs where employee is executor (operations/pro), creator (sales), or ops assignee
        const empJobs = (jobs ?? []).filter((j: any) => 
          j.employee_id === p.id || j.sales_employee_id === p.id || j.ops_employee_id === p.id
        );

        // Active jobs = anything not completed and not cancelled (covers pending, awaiting_govt, on_hold)
        const activeJobs = empJobs.filter((j: any) => 
          j.status !== 'completed' && j.status !== 'cancelled'
        ).length;

        // Completed jobs for this month (fallback to updated_at if completed_at is null)
        const completedMonth = empJobs.filter((j: any) => {
          if (j.status !== 'completed') return false;
          const completedDate = j.completed_at || j.updated_at;
          if (!completedDate) return false;
          const d = new Date(completedDate);
          return d.getMonth() === thisMonth && d.getFullYear() === thisYear;
        }).length;

        return {
          ...p,
          full_name: p.full_name ?? 'Unknown',
          email: p.email ?? '',
          active_jobs: activeJobs,
          completed_month: completedMonth,
        };
      });
    },
  });
};

// ─── Single Employee + Performance Intelligence ─────────────────────────────
export const useAdminEmployee = (id?: string) => {
  return useQuery({
    queryKey: ['admin', 'employee', id],
    // Only enable if id is present and looks like a valid UUID
    enabled: !!id && id.length > 20, 
    queryFn: async (): Promise<Employee> => {
      // 1. Fetch Profile
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', id!)
        .single();

      if (profileError) throw profileError;

      // 2. Fetch Associated Jobs (match executor, creator, or ops associate)
      const { data: jobs, error: jobsError } = await supabase
        .from('jobs')
        .select('*, client:profiles!jobs_client_id_fkey(full_name), service:services(name_en, name_ar)')
        .or(`employee_id.eq."${id}",sales_employee_id.eq."${id}",ops_employee_id.eq."${id}"`)
        .order('created_at', { ascending: false });

      if (jobsError) throw jobsError;

      // 3. Fetch Associated Leads
      const { data: leads, error: leadsError } = await supabase
        .from('leads')
        .select('*, lead_sources:source_id(name)')
        .eq('assigned_to', id!)
        .order('created_at', { ascending: false });

      if (leadsError) throw leadsError;

      // 4. Calculate Stats
      const totalJobs = jobs?.length || 0;
      const activeJobs = jobs?.filter((j: any) => j.status !== 'completed' && j.status !== 'cancelled').length || 0;
      
      const now = new Date();
      const thisMonth = now.getMonth();
      const thisYear = now.getFullYear();
      const completedMonth = jobs?.filter((j: any) => {
        if (j.status !== 'completed') return false;
        const completedDate = j.completed_at || j.updated_at;
        if (!completedDate) return false;
        const d = new Date(completedDate);
        return d.getMonth() === thisMonth && d.getFullYear() === thisYear;
      }).length || 0;

      const completedJobs = jobs?.filter((j: any) => j.status === 'completed' && (j.completed_at || j.updated_at) && j.created_at) || [];
      const totalDays = completedJobs.reduce((acc: number, j: any) => {
        const start = new Date(j.created_at).getTime();
        const end = new Date(j.completed_at || j.updated_at).getTime();
        return acc + (end - start) / (1000 * 60 * 60 * 24);
      }, 0);
      const avgCompletionDays = completedJobs.length > 0 ? Math.round(totalDays / completedJobs.length) : 0;

      // Calculate Average Client Rating (CSAT Score)
      const ratedJobs = jobs?.filter((j: any) => j.client_rating !== null && j.client_rating !== undefined) || [];
      const avgRating = ratedJobs.length > 0 
        ? Number((ratedJobs.reduce((acc: number, j: any) => acc + Number(j.client_rating), 0) / ratedJobs.length).toFixed(1)) 
        : 0;

      return {
        ...profile,
        full_name: profile.full_name ?? 'Unknown',
        email: profile.email ?? '',
        department: profile.department ?? 'operations',
        total_jobs: totalJobs,
        active_jobs: activeJobs,
        completed_month: completedMonth,
        avg_completion_days: avgCompletionDays,
        avg_rating: avgRating,
        jobs: jobs || [],
        leads: leads || []
      };
    },
  });
};

// ─── Activity Log Hook ──────────────────────────────────────────────────────
export const useEmployeeActivity = (id?: string) => {
  return useQuery({
    queryKey: ['admin', 'employee-activity', id],
    enabled: !!id && id.length > 20,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('audit_logs')
        .select('*')
        .eq('actor_id', id!)
        .order('created_at', { ascending: false })
        .limit(20);
      
      if (error) throw error;
      return data || [];
    }
  });
};

// ─── Create Employee ─────────────────────────────────────────────────────────
export const useCreateEmployee = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (newEmployee: {
      full_name: string;
      email: string;
      phone?: string;
      password: string;
      department?: 'sales' | 'operations' | 'accounts' | 'pro' | 'marketing' | 'hr' | 'migrate';
      avatar_file?: File | null;
      branch_id?: string | null;
      company_name?: string | null;
      is_manager?: boolean;
      can_do_sales?: boolean;
      can_do_ops?: boolean;
      can_do_accounts?: boolean;
      can_do_marketing?: boolean;
      is_pro?: boolean;
      is_saudi_rep?: boolean;
      date_of_birth?: string | null;
      gender?: 'male' | 'female' | null;
      show_birthday_to_team?: boolean;
      is_sales_head?: boolean;
      can_assign_leads?: boolean;
      is_ops_head?: boolean;
    }) => {
      let avatarUrl = null;

      // Step A: Upload avatar if provided
      if (newEmployee.avatar_file) {
        const fileExt = newEmployee.avatar_file.name.split('.').pop();
        const fileName = `emp-${Date.now()}.${fileExt}`;
        const { error: uploadError } = await supabase.storage
          .from('avatars')
          .upload(fileName, newEmployee.avatar_file);
        
        if (!uploadError) {
          const { data: { publicUrl } } = supabase.storage
            .from('avatars')
            .getPublicUrl(fileName);
          avatarUrl = publicUrl;
        }
      }

      // Step B: Try signUp via guestClient so GoTrue creates native auth.identities
      // (We ignore signUp result — the RPC below always handles confirmation & profile)
      try {
        await guestClient.auth.signUp({
          email: newEmployee.email,
          password: newEmployee.password,
          options: {
            data: {
              full_name: newEmployee.full_name,
              role: 'employee',
            }
          }
        });
      } catch (err) {
        // signUp may fail if the user already exists — the RPC handles that case
        console.warn('signUp pre-step skipped:', err);
      }

      // Step C: ALWAYS call admin_create_employee RPC.
      // This is critical — it sets email_confirmed_at = now() in auth.users and
      // ensures auth.identities has email_verified: true, which GoTrue requires
      // for /auth/v1/token (password login) to work. Without this step,
      // signUp creates the user with email_confirmed_at = NULL → 500 on login.
      let profileResult = null;
      const { data: rpcData, error: rpcError } = await supabase.rpc('admin_create_employee', {
        p_full_name: newEmployee.full_name,
        p_email: newEmployee.email,
        p_password: newEmployee.password,
        p_phone: newEmployee.phone || null,
        p_department: newEmployee.department || 'operations',
        p_branch_id: newEmployee.branch_id || null,
        p_company_name: newEmployee.company_name || null,
        p_is_manager: newEmployee.is_manager || false,
        p_can_do_sales: newEmployee.can_do_sales ?? (newEmployee.department === 'sales'),
        p_can_do_ops: newEmployee.can_do_ops ?? (newEmployee.department === 'operations'),
        p_can_do_accounts: newEmployee.can_do_accounts ?? (newEmployee.department === 'accounts'),
        p_can_do_marketing: newEmployee.can_do_marketing ?? (newEmployee.department === 'marketing'),
        p_is_pro: newEmployee.is_pro ?? (newEmployee.department === 'pro'),
        p_avatar_url: avatarUrl
      });

      if (rpcError) {
        throw new Error(rpcError.message || 'Failed to create employee account.');
      }
      profileResult = rpcData;

      if (profileResult?.id) {
        const extraProfileUpdates: Record<string, any> = {};
        if ((newEmployee as any).is_saudi_rep) extraProfileUpdates.is_saudi_rep = true;
        if (newEmployee.date_of_birth) extraProfileUpdates.date_of_birth = newEmployee.date_of_birth;
        if (newEmployee.gender) extraProfileUpdates.gender = newEmployee.gender;
        if (newEmployee.show_birthday_to_team !== undefined) extraProfileUpdates.show_birthday_to_team = newEmployee.show_birthday_to_team;
        if (newEmployee.is_sales_head !== undefined) extraProfileUpdates.is_sales_head = newEmployee.is_sales_head;
        if (newEmployee.can_assign_leads !== undefined) extraProfileUpdates.can_assign_leads = newEmployee.can_assign_leads;
        if (newEmployee.is_ops_head !== undefined) extraProfileUpdates.is_ops_head = newEmployee.is_ops_head;
        if ((newEmployee as any).job_title !== undefined) extraProfileUpdates.job_title = (newEmployee as any).job_title;
        if ((newEmployee as any).date_of_joining !== undefined) extraProfileUpdates.date_of_joining = (newEmployee as any).date_of_joining;
        if ((newEmployee as any).leave_balance !== undefined) extraProfileUpdates.leave_balance = (newEmployee as any).leave_balance;
        if ((newEmployee as any).basic_salary !== undefined) extraProfileUpdates.basic_salary = (newEmployee as any).basic_salary;
        if ((newEmployee as any).visa_expiry !== undefined) extraProfileUpdates.visa_expiry = (newEmployee as any).visa_expiry;
        if ((newEmployee as any).civil_id_expiry !== undefined) extraProfileUpdates.civil_id_expiry = (newEmployee as any).civil_id_expiry;
        if ((newEmployee as any).passport_expiry !== undefined) extraProfileUpdates.passport_expiry = (newEmployee as any).passport_expiry;
        if ((newEmployee as any).emergency_contact_name !== undefined) extraProfileUpdates.emergency_contact_name = (newEmployee as any).emergency_contact_name;
        if ((newEmployee as any).emergency_contact_phone !== undefined) extraProfileUpdates.emergency_contact_phone = (newEmployee as any).emergency_contact_phone;
        if ((newEmployee as any).emergency_contact_relation !== undefined) extraProfileUpdates.emergency_contact_relation = (newEmployee as any).emergency_contact_relation;
        if ((newEmployee as any).nationality !== undefined) extraProfileUpdates.nationality = (newEmployee as any).nationality;
        if ((newEmployee as any).blood_group !== undefined) extraProfileUpdates.blood_group = (newEmployee as any).blood_group;
        if ((newEmployee as any).residence_address !== undefined) extraProfileUpdates.residence_address = (newEmployee as any).residence_address;
        if ((newEmployee as any).contract_type !== undefined) extraProfileUpdates.contract_type = (newEmployee as any).contract_type;
        if ((newEmployee as any).probation_end_date !== undefined) extraProfileUpdates.probation_end_date = (newEmployee as any).probation_end_date;
        if ((newEmployee as any).notice_period_days !== undefined) extraProfileUpdates.notice_period_days = (newEmployee as any).notice_period_days;
        if ((newEmployee as any).labor_card_number !== undefined) extraProfileUpdates.labor_card_number = (newEmployee as any).labor_card_number;
        if ((newEmployee as any).labor_card_expiry !== undefined) extraProfileUpdates.labor_card_expiry = (newEmployee as any).labor_card_expiry;
        if ((newEmployee as any).housing_allowance !== undefined) extraProfileUpdates.housing_allowance = (newEmployee as any).housing_allowance;
        if ((newEmployee as any).transport_allowance !== undefined) extraProfileUpdates.transport_allowance = (newEmployee as any).transport_allowance;
        if ((newEmployee as any).other_allowance !== undefined) extraProfileUpdates.other_allowance = (newEmployee as any).other_allowance;
        if ((newEmployee as any).gross_salary !== undefined) extraProfileUpdates.gross_salary = (newEmployee as any).gross_salary;
        if ((newEmployee as any).bank_name !== undefined) extraProfileUpdates.bank_name = (newEmployee as any).bank_name;
        if ((newEmployee as any).bank_iban !== undefined) extraProfileUpdates.bank_iban = (newEmployee as any).bank_iban;
        if ((newEmployee as any).bank_account_number !== undefined) extraProfileUpdates.bank_account_number = (newEmployee as any).bank_account_number;
        
        if (Object.keys(extraProfileUpdates).length > 0) {
          try {
            await db.from('profiles').update(extraProfileUpdates).eq('id', profileResult.id);
          } catch (extraErr) {
            console.warn('Could not save extra profile attributes:', extraErr);
          }
        }
      }

      // Step D: Send credentials via Edge Function
      const { error: invokeError } = await supabase.functions.invoke('send-credentials', {
        body: {
          email: newEmployee.email,
          password: newEmployee.password,
          name: newEmployee.full_name,
          role: 'employee'
        }
      });
      
      if (invokeError) {
        console.error('Failed to send credentials email:', invokeError);
      }

      return profileResult;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'employees'] });
    },
  });
};

// ─── Update Employee ─────────────────────────────────────────────────────────
export const useUpdateEmployee = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: Partial<Employee> }) => {
      // 1. Fetch current profile to check if email changed
      let previousEmail: string | null = null;
      let employeeName: string = updates.full_name || '';
      try {
        const { data: cur } = await supabase.from('profiles').select('email, full_name').eq('id', id).single();
        if (cur) {
          previousEmail = cur.email;
          if (!employeeName) employeeName = cur.full_name;
        }
      } catch (e) {
        // ignore
      }

      // 2. Try Atomic RPC update (syncs auth.users, auth.identities, and public.profiles)
      let updatedData = null;
      try {
        const { data: rpcData, error: rpcError } = await supabase.rpc('admin_update_employee', {
          target_user_id: id,
          p_full_name: updates.full_name ?? null,
          p_email: updates.email ?? null,
          p_phone: updates.phone ?? null,
          p_department: updates.department ?? null,
          p_branch_id: updates.branch_id ?? null,
          p_company_name: updates.company_name ?? null,
          p_is_manager: updates.is_manager ?? null,
          p_can_do_sales: updates.can_do_sales ?? null,
          p_can_do_ops: updates.can_do_ops ?? null,
          p_can_do_accounts: updates.can_do_accounts ?? null,
          p_can_do_marketing: updates.can_do_marketing ?? null,
          p_is_pro: updates.is_pro ?? null,
          p_avatar_url: updates.avatar_url ?? null,
          p_is_active: updates.is_active ?? null
        });
        const extraUpdateFields: Record<string, any> = {};
        if (updates.is_saudi_rep !== undefined) extraUpdateFields.is_saudi_rep = updates.is_saudi_rep;
        if (updates.date_of_birth !== undefined) extraUpdateFields.date_of_birth = updates.date_of_birth || null;
        if (updates.gender !== undefined) extraUpdateFields.gender = updates.gender || null;
        if (updates.show_birthday_to_team !== undefined) extraUpdateFields.show_birthday_to_team = updates.show_birthday_to_team;
        if (updates.is_sales_head !== undefined) extraUpdateFields.is_sales_head = updates.is_sales_head;
        if (updates.can_assign_leads !== undefined) extraUpdateFields.can_assign_leads = updates.can_assign_leads;
        if (updates.is_ops_head !== undefined) extraUpdateFields.is_ops_head = updates.is_ops_head;
        if (updates.job_title !== undefined) extraUpdateFields.job_title = updates.job_title;
        if (updates.date_of_joining !== undefined) extraUpdateFields.date_of_joining = updates.date_of_joining;
        if (updates.leave_balance !== undefined) extraUpdateFields.leave_balance = updates.leave_balance;
        if (updates.basic_salary !== undefined) extraUpdateFields.basic_salary = updates.basic_salary;
        if (updates.visa_expiry !== undefined) extraUpdateFields.visa_expiry = updates.visa_expiry;
        if (updates.civil_id_expiry !== undefined) extraUpdateFields.civil_id_expiry = updates.civil_id_expiry;
        if (updates.passport_expiry !== undefined) extraUpdateFields.passport_expiry = updates.passport_expiry;
        if (updates.emergency_contact_name !== undefined) extraUpdateFields.emergency_contact_name = updates.emergency_contact_name;
        if (updates.emergency_contact_phone !== undefined) extraUpdateFields.emergency_contact_phone = updates.emergency_contact_phone;
        if ((updates as any).emergency_contact_relation !== undefined) extraUpdateFields.emergency_contact_relation = (updates as any).emergency_contact_relation;
        if ((updates as any).nationality !== undefined) extraUpdateFields.nationality = (updates as any).nationality;
        if ((updates as any).blood_group !== undefined) extraUpdateFields.blood_group = (updates as any).blood_group;
        if ((updates as any).residence_address !== undefined) extraUpdateFields.residence_address = (updates as any).residence_address;
        if ((updates as any).contract_type !== undefined) extraUpdateFields.contract_type = (updates as any).contract_type;
        if ((updates as any).probation_end_date !== undefined) extraUpdateFields.probation_end_date = (updates as any).probation_end_date;
        if ((updates as any).notice_period_days !== undefined) extraUpdateFields.notice_period_days = (updates as any).notice_period_days;
        if ((updates as any).labor_card_number !== undefined) extraUpdateFields.labor_card_number = (updates as any).labor_card_number;
        if ((updates as any).labor_card_expiry !== undefined) extraUpdateFields.labor_card_expiry = (updates as any).labor_card_expiry;
        if ((updates as any).housing_allowance !== undefined) extraUpdateFields.housing_allowance = (updates as any).housing_allowance;
        if ((updates as any).transport_allowance !== undefined) extraUpdateFields.transport_allowance = (updates as any).transport_allowance;
        if ((updates as any).other_allowance !== undefined) extraUpdateFields.other_allowance = (updates as any).other_allowance;
        if ((updates as any).gross_salary !== undefined) extraUpdateFields.gross_salary = (updates as any).gross_salary;
        if ((updates as any).bank_name !== undefined) extraUpdateFields.bank_name = (updates as any).bank_name;
        if ((updates as any).bank_iban !== undefined) extraUpdateFields.bank_iban = (updates as any).bank_iban;
        if ((updates as any).bank_account_number !== undefined) extraUpdateFields.bank_account_number = (updates as any).bank_account_number;

        if (Object.keys(extraUpdateFields).length > 0) {
          try {
            const { error: extraErr } = await db.from('profiles').update(extraUpdateFields).eq('id', id);
            if (extraErr) {
              console.warn('Could not update extra profile fields (migration may be pending):', extraErr.message);
            }
          } catch (extraErr) {
            console.warn('Could not update extra profile fields:', extraErr);
          }
        }

        if (!rpcError && rpcData) {
          updatedData = rpcData;
        } else if (rpcError) {
          console.warn('admin_update_employee RPC failed, falling back to direct update:', rpcError.message);
        }
      } catch (rpcErr) {
        console.warn('RPC exception, falling back:', rpcErr);
      }

      // 3. Fallback to direct profiles update if RPC not executed
      if (!updatedData) {
        const KNOWN_EXTENDED_FIELDS = new Set([
          'bank_account_number',
          'bank_name',
          'bank_iban',
          'housing_allowance',
          'transport_allowance',
          'other_allowance',
          'gross_salary',
          'nationality',
          'blood_group',
          'residence_address',
          'contract_type',
          'probation_end_date',
          'notice_period_days',
          'labor_card_number',
          'labor_card_expiry',
          'emergency_contact_relation',
          'is_ops_head',
          'can_assign_jobs'
        ]);

        const corePayload: Record<string, any> = { updated_at: new Date().toISOString() };
        const extPayload: Record<string, any> = {};

        Object.entries(updates).forEach(([key, val]) => {
          if (KNOWN_EXTENDED_FIELDS.has(key)) {
            if (val !== undefined && val !== null && val !== '') {
              extPayload[key] = val;
            }
          } else {
            corePayload[key] = val;
          }
        });

        let { data, error } = await db
          .from('profiles')
          .update(corePayload)
          .eq('id', id)
          .select()
          .single();

        // Self-healing retry if any other column is unmigrated in schema cache
        let attempts = 0;
        while (error && attempts < 10) {
          attempts++;
          const match = error.message?.match(/Could not find the '([^']+)' column/i);
          const missingCol = match ? match[1] : (error.code === '42703' ? 'is_ops_head' : null);

          if (missingCol && corePayload[missingCol] !== undefined) {
            console.warn(`Column '${missingCol}' not found in profiles schema cache. Stripping and retrying...`);
            delete corePayload[missingCol];
            const retryRes = await db
              .from('profiles')
              .update(corePayload)
              .eq('id', id)
              .select()
              .single();
            data = retryRes.data;
            error = retryRes.error;
          } else {
            break;
          }
        }

        if (error) throw error;
        updatedData = data;

        // Try updating extended fields separately (non-blocking if columns not yet migrated)
        if (Object.keys(extPayload).length > 0) {
          try {
            const { error: extErr } = await db.from('profiles').update(extPayload).eq('id', id);
            if (extErr) {
              console.warn('Extended HR fields could not be persisted (run migration in Supabase):', extErr.message);
            }
          } catch (extErr) {
            console.warn('Extended HR fields could not be persisted:', extErr);
          }
        }
      }

      // 4. If email changed, send notification to the new email address
      const isEmailChanged = updates.email && previousEmail && updates.email.toLowerCase().trim() !== previousEmail.toLowerCase().trim();
      if (isEmailChanged) {
        try {
          await supabase.functions.invoke('send-credentials', {
            body: {
              email: updates.email,
              name: employeeName,
              role: 'employee',
              isUpdate: true
            }
          });
        } catch (mailErr) {
          console.error('Failed to send email update notification:', mailErr);
        }
      }

      return updatedData;
    },
    onSuccess: (_data, { id }) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'employees'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'employee', id] });
    },
  });
};

// ─── Toggle Employee Active Status ───────────────────────────────────────────
export const useToggleEmployeeStatus = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      const { error } = await db
        .from('profiles')
        .update({ is_active, updated_at: new Date().toISOString() })
        .eq('id', id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'employees'] });
    },
  });
};
// ─── Reset Employee Password ───────────────────────────────────────────────
export const useResetEmployeePassword = () => {
  return useMutation({
    mutationFn: async (email: string) => {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });

      if (error) throw error;
    },
    onSuccess: () => {
      toast.success('Password reset email sent successfully!');
    },
    onError: (error: any) => {
      toast.error(error.message || 'Failed to send reset email');
    }
  });
};
// ─── Delete Employee ────────────────────────────────────────────────────────
export const useDeleteEmployee = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      // Call the Master Purge RPC to remove from both Profiles and Auth.users
      const { error } = await supabase.rpc('delete_user_identity', { target_user_id: id });

      if (error) {
        console.error('Purge error:', error);
        let userMessage = error.message;
        if (error.message?.includes('violates foreign key constraint') || error.message?.includes('jobs_employee_id_fkey')) {
          userMessage = 'This employee has historical job records and cannot be permanently deleted. Please deactivate their account instead.';
        }
        throw new Error(userMessage || 'Operation failed. Check permissions.');
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'employees'] });
      toast.success('Employee successfully removed from the system');
    },
    onError: (error: any) => {
      toast.error(error.message || 'Failed to remove employee');
    }
  });
};
