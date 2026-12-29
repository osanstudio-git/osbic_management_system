import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { format } from 'date-fns';

export interface Lead {
  id: string;
  lead_code?: string;
  client_id?: string;
  contact_name: string;
  contact_phone?: string;
  contact_whatsapp?: string;
  contact_email?: string;
  company_name?: string;
  nationality?: string;
  source_id?: string;
  assigned_to?: string;
  assigned_by?: string;
  status: 'new' | 'contacted' | 'interested' | 'on_progress' | 'qualified' | 'quoted' | 'negotiating' | 'converted' | 'cancelled' | 'lost' | 'on_hold';
  quality_status?: 'unreviewed' | 'quality_lead' | 'disqualified' | null;
  disqualification_reason?: string | null;
  speed_to_lead_mins?: number | null;
  lost_reason?: string;
  next_follow_up_at?: string;
  follow_up_notes?: string;
  converted_at?: string;
  converted_job_id?: string;
  notes?: string;
  interested_services?: any[] | null;
  branch_id?: string | null;
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  utm_term?: string | null;
  utm_content?: string | null;
  gclid?: string | null;
  fbclid?: string | null;
  leadgen_id?: string | null;
  landing_page_url?: string | null;
  form_id?: string | null;
  referral_name?: string | null;
  b2b_partner_id?: string | null;
  b2b_flow_type?: 'outbound_saudi_exec' | 'inbound_oman_exec' | null;
  partner_cost?: number;
  partner_notes?: string | null;
  b2b_partner?: {
    name: string;
    country: string;
  } | null;
  created_at: string;
  updated_at: string;
  lead_sources?: {
    name: string;
  } | null;
  assigned_to_profile?: {
    full_name: string;
    avatar_url?: string;
    branch_id?: string;
  } | null;
  // Living Deal Row fields
  service_required?: string | null;
  call_status?: string | null;
  first_call_notes?: string | null;
  second_followup_status?: string | null;
  note_2nd?: string | null;
  final_notes?: string | null;
  quote_date?: string | null;
  quoted_amount?: number | null;
  expected_govt_fee?: number | null;
  expected_profit?: number | null;
  expected_close_date?: string | null;
  conversion_date?: string | null;
  payment_mode?: string | null;
  total_amount?: number | null;
  govt_fee?: number | null;
  profit?: number | null;
  is_reassigned?: boolean | null;
  reassigned_from_id?: string | null;
  date_reassigned?: string | null;
  reassigned_from_profile?: {
    full_name: string;
    avatar_url?: string;
  } | null;
}

export interface LeadInteraction {
  id: string;
  lead_id: string;
  employee_id: string;
  type: 'call' | 'whatsapp' | 'email' | 'meeting' | 'note';
  direction: 'inbound' | 'outbound';
  outcome_type?: 'positive' | 'negative' | 'neutral';
  duration_mins?: number;
  outcome?: string;
  notes: string;
  next_action?: string;
  created_at: string;
}

export const useLeads = (employeeId?: string, isAll?: boolean) => {
  const useLeadsList = () => {
    return useQuery({
      queryKey: ['leads', employeeId, isAll],
      enabled: isAll || !!employeeId,
      queryFn: async (): Promise<Lead[]> => {
        let query = supabase
          .from('leads')
          .select(`
            *,
            lead_sources:source_id(name),
            assigned_to_profile:profiles!leads_assigned_to_fkey(full_name, avatar_url, branch_id),
            reassigned_from_profile:profiles!leads_reassigned_from_id_fkey(full_name, avatar_url)
          `)
          .order('created_at', { ascending: false });

        if (!isAll && employeeId && employeeId !== 'all') {
          query = query.eq('assigned_to', employeeId);
        }

        const { data, error } = await query;
        if (error) {
          // If foreign key join fails (e.g. before migration), gracefully fallback to basic select
          const fallbackQuery = supabase
            .from('leads')
            .select('*, lead_sources:source_id(name)')
            .order('created_at', { ascending: false });
          
          if (!isAll && employeeId && employeeId !== 'all') {
            fallbackQuery.eq('assigned_to', employeeId);
          }
          const { data: fbData, error: fbErr } = await fallbackQuery;
          if (fbErr) throw fbErr;
          return (fbData || []) as Lead[];
        }
        return (data || []) as Lead[];
      }
    });
  };

  const useLeadSourcesList = () => {
    return useQuery({
      queryKey: ['lead_sources'],
      queryFn: async () => {
        const { data, error } = await supabase
          .from('lead_sources')
          .select('*')
          .eq('is_active', true)
          .order('name', { ascending: true });

        if (error) throw error;

        // Deduplicate lead sources by normalized name to avoid duplicate entries in UI
        const seenNames = new Set<string>();
        const uniqueSources: typeof data = [];

        for (const item of (data || [])) {
          let cleanName = item.name.trim();
          // Normalize website variants (e.g. Website (setup.osbic.net) -> Website)
          if (cleanName.toLowerCase().startsWith('website')) {
            cleanName = 'Website';
          }

          const key = cleanName.toLowerCase();
          if (!seenNames.has(key)) {
            seenNames.add(key);
            uniqueSources.push({ ...item, name: cleanName });
          }
        }

        return uniqueSources;
      }
    });
  };

  return {
    useLeadsList,
    useLeadSourcesList,
  };
};

export const useCreateLead = () => {
  const queryClient = useQueryClient();
  const { profile } = useAuth();

  return useMutation({
    mutationFn: async (leadData: {
      contact_name: string;
      contact_phone: string;
      contact_whatsapp: string;
      source_id: string;
      services: string[];
      contact_email?: string;
      company_name?: string;
      nationality?: string;
      notes?: string;
      next_follow_up_at?: string;
      referral_name?: string;
      created_at?: string;
      service_required?: string;
      interested_services?: any[];
      receiving_phone_number?: string;
      channel_platform?: string;
      utm_campaign?: string;
    }) => {
      const { services, created_at, ...leadPayload } = leadData;
      
      // 1. Strict Duplicate Phone Check before insertion
      const cleanDigits = (leadData.contact_phone || '').replace(/\D/g, '');
      if (cleanDigits.length >= 6) {
        const last8 = cleanDigits.slice(-8);
        const splitPattern = last8.length >= 8 
          ? `%${last8.slice(0, 4)}%${last8.slice(4)}%` 
          : `%${last8}%`;

        const { data: existingLeads } = await supabase
          .from('leads')
          .select(`
            id,
            contact_name,
            created_at,
            assigned_to_profile:profiles!leads_assigned_to_fkey(full_name)
          `)
          .or(`contact_phone.ilike.${splitPattern},contact_whatsapp.ilike.${splitPattern},contact_phone.ilike.%${last8}%,contact_whatsapp.ilike.%${last8}%`)
          .limit(1);

        if (existingLeads && existingLeads.length > 0) {
          const ex = existingLeads[0];
          const rep = (ex as any).assigned_to_profile?.full_name || 'another sales rep';
          const regDate = ex.created_at ? new Date(ex.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
          throw new Error(`Cannot register lead: Phone number is already registered for "${ex.contact_name}" on ${regDate} (Handled by ${rep}).`);
        }
      }

      let finalCreatedAt = new Date().toISOString();
      if (created_at) {
        const customDate = new Date(created_at);
        const now = new Date();
        customDate.setHours(now.getHours(), now.getMinutes(), now.getSeconds());
        finalCreatedAt = customDate.toISOString();
      }

      const finalPayload: any = {
        ...leadPayload,
        created_at: finalCreatedAt,
        lead_code: null, // Let database trigger generate LD-[BRANCH]-[YY]-[0000] safely
        assigned_to: profile?.id,
        assigned_by: profile?.id,
        branch_id: profile?.branch_id || null,
        status: 'new',
        updated_at: new Date().toISOString()
      };

      // 2. Insert lead
      const { data: newLead, error: leadError } = await supabase
        .from('leads')
        .insert([finalPayload])
        .select()
        .single();

      if (leadError) throw leadError;

      // 3. Insert lead services interested in
      if (services && services.length > 0) {
        const servicesPayload = services.map(serviceId => ({
          lead_id: newLead.id,
          service_id: serviceId
        }));
        const { error: servicesError } = await supabase
          .from('lead_services')
          .insert(servicesPayload);

        if (servicesError) console.warn('lead_services insert warning:', servicesError);
      }

      return newLead;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['daily_sales_sheet'] });
      queryClient.invalidateQueries({ queryKey: ['weekly_sales_sheet'] });
    }
  });
};

export interface MatchedLeadDuplicate {
  id: string;
  lead_code?: string;
  contact_name: string;
  contact_phone?: string;
  contact_whatsapp?: string;
  company_name?: string;
  status: string;
  created_at: string;
  assigned_to?: string;
  assigned_by?: string;
  assigned_to_profile?: {
    full_name: string;
    employee_code?: string;
    email?: string;
    branch_id?: string;
  } | null;
  assigned_by_profile?: {
    full_name: string;
    employee_code?: string;
    email?: string;
  } | null;
}

export interface MatchedClientDuplicate {
  id: string;
  full_name: string;
  phone?: string | null;
  company_name?: string | null;
  email?: string | null;
}

export const useCheckDuplicateLead = (phone: string, name: string) => {
  const cleanPhone = (phone || '').replace(/\D/g, '');
  const searchDigits = cleanPhone.length >= 6 ? cleanPhone.slice(-8) : '';
  const trimmedName = (name || '').trim();
  const searchName = trimmedName.length >= 3 ? trimmedName : '';

  return useQuery({
    queryKey: ['check_lead_duplicates', searchDigits, searchName],
    enabled: searchDigits.length >= 6 || searchName.length >= 3,
    staleTime: 5000,
    queryFn: async () => {
      let phoneLeads: MatchedLeadDuplicate[] = [];
      let nameLeads: MatchedLeadDuplicate[] = [];
      let registeredClients: MatchedClientDuplicate[] = [];

      // 1. Check by phone digits (most critical)
      if (searchDigits) {
        const splitPattern = searchDigits.length >= 8 
          ? `%${searchDigits.slice(0, 4)}%${searchDigits.slice(4)}%` 
          : `%${searchDigits}%`;

        const { data: pLeads } = await supabase
          .from('leads')
          .select(`
            id,
            lead_code,
            contact_name,
            contact_phone,
            contact_whatsapp,
            company_name,
            status,
            created_at,
            assigned_to,
            assigned_by,
            assigned_to_profile:profiles!leads_assigned_to_fkey(full_name, employee_code, email, branch_id),
            assigned_by_profile:profiles!leads_assigned_by_fkey(full_name, employee_code, email)
          `)
          .or(`contact_phone.ilike.${splitPattern},contact_whatsapp.ilike.${splitPattern},contact_phone.ilike.%${searchDigits}%,contact_whatsapp.ilike.%${searchDigits}%`)
          .limit(5);

        phoneLeads = (pLeads as any) || [];

        const { data: pClients } = await supabase
          .from('profiles')
          .select('id, full_name, phone, company_name, email')
          .eq('role', 'client')
          .or(`phone.ilike.${splitPattern},phone.ilike.%${searchDigits}%`)
          .limit(3);

        registeredClients = (pClients as any) || [];
      }

      // 2. Check by contact name (if at least 3 chars)
      if (searchName) {
        const { data: nLeads } = await supabase
          .from('leads')
          .select(`
            id,
            lead_code,
            contact_name,
            contact_phone,
            contact_whatsapp,
            company_name,
            status,
            created_at,
            assigned_to,
            assigned_by,
            assigned_to_profile:profiles!leads_assigned_to_fkey(full_name, employee_code, email, branch_id),
            assigned_by_profile:profiles!leads_assigned_by_fkey(full_name, employee_code, email)
          `)
          .ilike('contact_name', `%${searchName}%`)
          .limit(5);

        const existingIds = new Set(phoneLeads.map(l => l.id));
        nameLeads = ((nLeads as any) || []).filter((l: any) => !existingIds.has(l.id));

        if (registeredClients.length === 0) {
          const { data: nClients } = await supabase
            .from('profiles')
            .select('id, full_name, phone, company_name, email')
            .eq('role', 'client')
            .ilike('full_name', `%${searchName}%`)
            .limit(3);
          registeredClients = (nClients as any) || [];
        }
      }

      return {
        hasDuplicate: phoneLeads.length > 0 || nameLeads.length > 0 || registeredClients.length > 0,
        hasPhoneDuplicate: phoneLeads.length > 0,
        phoneLeads,
        nameLeads,
        registeredClients,
      };
    }
  });
};

export const useLeadInteractions = (leadId?: string) => {
  return useQuery({
    queryKey: ['lead_interactions', leadId],
    enabled: !!leadId,
    queryFn: async (): Promise<LeadInteraction[]> => {
      const { data, error } = await supabase
        .from('lead_interactions')
        .select('*')
        .eq('lead_id', leadId!)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return data as LeadInteraction[];
    }
  });
};

export const useUpdateLead = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: Partial<Lead> }) => {
      const { data, error } = await supabase
        .from('leads')
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;

      // Best-effort Meta Conversions API feedback when a lead converts (never blocks conversion)
      if (updates.status === 'converted' && data?.id) {
        supabase.functions
          .invoke('marketing-automations', {
            body: {
              action: 'send_capi_conversion',
              lead_id: data.id,
              value_omr: Number(updates.total_amount ?? updates.quoted_amount ?? data.total_amount ?? data.quoted_amount ?? 0),
            },
          })
          .catch(() => {});
      }

      return data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'leads'] });
      queryClient.invalidateQueries({ queryKey: ['marketing', 'leads'] });
      queryClient.invalidateQueries({ queryKey: ['marketing', 'inbound_leads'] });
      queryClient.invalidateQueries({ queryKey: ['daily_sales_sheet'] });
      queryClient.invalidateQueries({ queryKey: ['lead', data.id] });
    }
  });
};

export const useDeleteLead = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (leadId: string) => {
      // 1. Clean up associated interactions & services
      try {
        await supabase.from('lead_interactions').delete().eq('lead_id', leadId);
      } catch (e) {
        console.warn('Error deleting lead interactions:', e);
      }

      try {
        await supabase.from('lead_services').delete().eq('lead_id', leadId);
      } catch (e) {
        console.warn('Error deleting lead services:', e);
      }

      // 2. Unlink any invoices/quotations so foreign key constraints never block deletion
      try {
        await supabase.from('invoices').update({ lead_id: null }).eq('lead_id', leadId);
      } catch (e) {
        console.warn('Error unlinking invoices for lead:', e);
      }

      // 3. Delete the lead itself
      const { error } = await supabase
        .from('leads')
        .delete()
        .eq('id', leadId);

      if (error) {
        console.error('Delete lead error from Supabase:', error);
        throw error;
      }
      return leadId;
    },
    onSuccess: (deletedLeadId) => {
      // Optimistically remove from all cached lists immediately
      queryClient.setQueriesData({ queryKey: ['leads'] }, (old: any) => {
        if (!Array.isArray(old)) return old;
        return old.filter((item: any) => item.id !== deletedLeadId);
      });
      queryClient.setQueriesData({ queryKey: ['admin', 'leads'] }, (old: any) => {
        if (!Array.isArray(old)) return old;
        return old.filter((item: any) => item.id !== deletedLeadId);
      });
      queryClient.setQueriesData({ queryKey: ['marketing', 'leads'] }, (old: any) => {
        if (!Array.isArray(old)) return old;
        return old.filter((item: any) => item.id !== deletedLeadId);
      });

      // Refetch all related queries to keep server sync
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'leads'] });
      queryClient.invalidateQueries({ queryKey: ['marketing'] });
      queryClient.invalidateQueries({ queryKey: ['daily_sales_sheet'] });
    }
  });
};

export const useCreateInteraction = () => {
  const queryClient = useQueryClient();
  const { profile } = useAuth();
  return useMutation({
    mutationFn: async (payload: {
      lead_id: string;
      type: 'call' | 'whatsapp' | 'email' | 'meeting' | 'note';
      direction: 'inbound' | 'outbound';
      outcome_type?: 'positive' | 'negative' | 'neutral';
      notes: string;
      outcome?: string;
      next_action?: string;
    }) => {
      const { data, error } = await supabase
        .from('lead_interactions')
        .insert([{
          ...payload,
          employee_id: profile?.id
        }])
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['lead_interactions', data.lead_id] });
      queryClient.invalidateQueries({ queryKey: ['leads'] });
    }
  });
};

export const useAdminLeads = (branchIdFilter?: string | null) => {
  const queryClient = useQueryClient();

  const useAllLeadsList = (explicitBranchId?: string | null) => {
    const activeBranch = explicitBranchId !== undefined ? explicitBranchId : branchIdFilter;
    return useQuery({
      queryKey: ['admin', 'leads', activeBranch],
      queryFn: async (): Promise<Lead[]> => {
        let query = supabase
          .from('leads')
          .select('*, lead_sources:source_id(name), assigned_to_profile:profiles!assigned_to(full_name, avatar_url, branch_id), assigned_by_profile:profiles!assigned_by(full_name)')
          .order('created_at', { ascending: false });

        if (activeBranch) {
          query = query.eq('branch_id', activeBranch);
        }

        const { data, error } = await query;

        if (error) throw error;
        return data as any[];
      }
    });
  };

  const useReassignLead = () => {
    return useMutation({
      mutationFn: async ({ leadId, employeeId, reason }: { leadId: string; employeeId: string; reason?: string }) => {
        const { data, error } = await (supabase.rpc as any)('handover_lead_to_employee', {
          p_lead_id: leadId,
          p_to_employee_id: employeeId,
          p_reason: reason || null,
        });

        if (error) throw error;
        const row = Array.isArray(data) ? data[0] : data;
        return {
          id: leadId,
          transferred_quotes: Number(row?.transferred_quotes || 0),
          to_employee_id: employeeId,
        };
      },
      onSuccess: (data) => {
        queryClient.invalidateQueries({ queryKey: ['admin', 'leads'] });
        queryClient.invalidateQueries({ queryKey: ['leads'] });
        queryClient.invalidateQueries({ queryKey: ['lead', data.id] });
        queryClient.invalidateQueries({ queryKey: ['lead_quotations', data.id] });
        queryClient.invalidateQueries({ queryKey: ['invoices'] });
        queryClient.invalidateQueries({ queryKey: ['sales_team_reports'] });
        queryClient.invalidateQueries({ queryKey: ['admin', 'employee'] });
      }
    });
  };

  return {
    useAllLeadsList,
    useReassignLead
  };
};

export const useMarketingLeads = () => {
  return useQuery({
    queryKey: ['marketing', 'leads'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('leads')
        .select(`
          *,
          lead_sources:source_id(id, name),
          assigned_to_profile:profiles!assigned_to(id, full_name, avatar_url, branch_id),
          assigned_by_profile:profiles!assigned_by(id, full_name),
          interactions:lead_interactions(*)
        `)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return (data || []) as (Lead & {
        lead_sources?: { id: string; name: string } | null;
        interactions?: LeadInteraction[];
      })[];
    }
  });
};

export interface DailySalesSheetData {
  date: string;
  employee: {
    id: string;
    full_name: string;
    email: string;
    branch_name?: string;
  };
  metrics: {
    newLeadsCount: number;
    newClientsConnectedCount: number;
    interactionsCount: number;
    positiveCallsCount: number;
    negativeCallsCount: number;
    positiveLeadsCount: number;
    negativeLeadsCount: number;
    quotesCount: number;
    quotesTotalAmount: number;
    convertedDealsCount: number;
    convertedDealsAmount: number;
    scheduledFollowUpsCount: number;
  };
  newLeads: Lead[];
  interactions: (LeadInteraction & { lead?: Lead | null })[];
  quotations: any[];
  convertedDeals: any[];
  upcomingFollowUps: Lead[];
}

export const useDailySalesSheetData = (employeeId?: string, targetDateStr?: string) => {
  const effectiveDate = targetDateStr || new Date().toISOString().split('T')[0];

  return useQuery({
    queryKey: ['daily_sales_sheet', employeeId, effectiveDate],
    enabled: !!employeeId,
    queryFn: async (): Promise<DailySalesSheetData> => {
      // Calculate local start and end bounds of the target date
      const [year, month, day] = effectiveDate.split('-').map(Number);
      const startOfDayIso = new Date(year, month - 1, day, 0, 0, 0).toISOString();
      const endOfDayIso = new Date(year, month - 1, day, 23, 59, 59, 999).toISOString();

      // 1. Fetch employee profile & branch
      const { data: empProfile } = await supabase
        .from('profiles')
        .select('id, full_name, email, branch_id, branches:branch_id(name, code)')
        .eq('id', employeeId!)
        .single();

      const employee = {
        id: employeeId!,
        full_name: empProfile?.full_name || 'Sales Representative',
        email: empProfile?.email || '',
        branch_name: (empProfile?.branches as any)?.name || 'Head Office'
      };

      // 2. Fetch new leads assigned/created on this day
      const { data: newLeadsData } = await supabase
        .from('leads')
        .select('*, lead_sources:source_id(name)')
        .eq('assigned_to', employeeId!)
        .gte('created_at', startOfDayIso)
        .lte('created_at', endOfDayIso)
        .order('created_at', { ascending: false });

      // 3. Fetch interactions logged on this day
      const { data: interactionsData } = await supabase
        .from('lead_interactions')
        .select('*, lead:leads!lead_id(id, lead_code, contact_name, company_name, contact_phone, status)')
        .eq('employee_id', employeeId!)
        .gte('created_at', startOfDayIso)
        .lte('created_at', endOfDayIso)
        .order('created_at', { ascending: false });

      // 4. Fetch quotations issued on this day
      const { data: quotationsData } = await supabase
        .from('invoices')
        .select('*, items:invoice_items(*), client:profiles!client_id(full_name, company_name), lead:leads!lead_id(contact_name, company_name, lead_code)')
        .eq('type', 'quotation')
        .or(`employee_id.eq.${employeeId},metadata->>prepared_by_employee_id.eq.${employeeId}`)
        .gte('created_at', startOfDayIso)
        .lte('created_at', endOfDayIso)
        .order('created_at', { ascending: false });

      // 5. Fetch deals won / converted on this day
      const { data: convertedLeadsData } = await supabase
        .from('leads')
        .select('*, converted_job:jobs!converted_job_id(*)')
        .eq('assigned_to', employeeId!)
        .eq('status', 'converted')
        .gte('converted_at', startOfDayIso)
        .lte('converted_at', endOfDayIso)
        .order('converted_at', { ascending: false });

      // Also check jobs created or started on this day with sales_employee_id
      const { data: convertedJobsData } = await supabase
        .from('jobs')
        .select('*, client:profiles!client_id(full_name, company_name), service:services!service_id(name_en, name_ar)')
        .eq('sales_employee_id', employeeId!)
        .or(`and(created_at.gte.${startOfDayIso},created_at.lte.${endOfDayIso}),and(started_at.gte.${startOfDayIso},started_at.lte.${endOfDayIso})`)
        .order('created_at', { ascending: false });

      // Merge won deals without duplicates
      const convertedDeals: any[] = [];
      const seenJobIds = new Set<string>();

      (convertedLeadsData || []).forEach((l: any) => {
        if (l.converted_job?.id) seenJobIds.add(l.converted_job.id);
        convertedDeals.push({
          id: l.id,
          title: l.contact_name + (l.company_name ? ` (${l.company_name})` : ''),
          job_code: l.converted_job?.job_code || 'JOB-CONVERTED',
          amount: Number(l.converted_job?.total_fee || l.quoted_amount || 0),
          advance: Number(l.converted_job?.advance_amount || 0),
          remaining: Number(l.converted_job?.remaining_amount || 0),
          service_name: l.converted_job?.custom_name || l.converted_job?.service_name || 'Business Service',
          work_status: l.converted_job?.status || 'active',
          payment_status: l.converted_job?.remaining_paid ? 'Paid' : (l.converted_job?.advance_paid ? 'Partial' : 'Pending'),
          converted_at: l.converted_at || l.updated_at
        });
      });

      (convertedJobsData || []).forEach((j: any) => {
        if (!seenJobIds.has(j.id)) {
          seenJobIds.add(j.id);
          convertedDeals.push({
            id: j.id,
            title: j.client?.full_name + (j.client?.company_name ? ` (${j.client.company_name})` : ''),
            job_code: j.job_code || 'JOB',
            amount: Number(j.total_fee || 0),
            advance: Number(j.advance_amount || 0),
            remaining: Number(j.remaining_amount || 0),
            service_name: j.custom_name || j.service?.name_en || 'Business Service',
            work_status: j.status || 'active',
            payment_status: j.remaining_paid ? 'Paid' : (j.advance_paid ? 'Partial' : 'Pending'),
            converted_at: j.created_at || j.started_at
          });
        }
      });

      // 6. Fetch upcoming follow-ups scheduled for tomorrow / next working days
      const tomorrowStart = new Date(year, month - 1, day + 1, 0, 0, 0).toISOString();
      const nextDaysEnd = new Date(year, month - 1, day + 3, 23, 59, 59, 999).toISOString();
      const { data: upcomingFollowUpsData } = await supabase
        .from('leads')
        .select('*, lead_sources:source_id(name)')
        .eq('assigned_to', employeeId!)
        .gte('next_follow_up_at', tomorrowStart)
        .lte('next_follow_up_at', nextDaysEnd)
        .order('next_follow_up_at', { ascending: true })
        .limit(10);

      const newLeads = (newLeadsData || []) as Lead[];
      const interactions = (interactionsData || []) as (LeadInteraction & { lead?: Lead | null })[];
      const quotations = quotationsData || [];
      const quotesTotalAmount = quotations.reduce((sum: number, q: any) => sum + Number(q.total_amount || 0), 0);
      const convertedDealsAmount = convertedDeals.reduce((sum: number, d: any) => sum + Number(d.amount || 0), 0);
      const positiveCallsCount = interactions.filter(i => i.outcome_type === 'positive').length;
      const negativeCallsCount = interactions.filter(i => i.outcome_type === 'negative').length;

      // 7. Snapshot count of all leads in positive / negative stages
      const { data: allLeadsSnap } = await supabase
        .from('leads')
        .select('id, status')
        .eq('assigned_to', employeeId!);
      const positiveStatuses = ['interested', 'qualified', 'quoted', 'negotiating', 'converted'];
      const negativeStatuses = ['lost', 'cancelled'];
      const positiveLeadsCount = (allLeadsSnap || []).filter(l => positiveStatuses.includes(l.status)).length;
      const negativeLeadsCount = (allLeadsSnap || []).filter(l => negativeStatuses.includes(l.status)).length;

      return {
        date: effectiveDate,
        employee,
        metrics: {
          newLeadsCount: newLeads.length,
          newClientsConnectedCount: newLeads.length,
          interactionsCount: interactions.length,
          positiveCallsCount,
          negativeCallsCount,
          positiveLeadsCount,
          negativeLeadsCount,
          quotesCount: quotations.length,
          quotesTotalAmount,
          convertedDealsCount: convertedDeals.length,
          convertedDealsAmount,
          scheduledFollowUpsCount: (upcomingFollowUpsData || []).length
        },
        newLeads,
        interactions,
        quotations,
        convertedDeals,
        upcomingFollowUps: (upcomingFollowUpsData || []) as Lead[]
      };
    }
  });
};

// ─── Weekly Sales Sheet ───────────────────────────────────────────────────────

export interface WeeklySalesSheetDayData {
  date: string;
  dayLabel: string;
  newLeadsCount: number;
  interactionsCount: number;
  positiveCallsCount: number;
  negativeCallsCount: number;
  quotesCount: number;
  quotesTotalAmount: number;
  convertedDealsCount: number;
  convertedDealsAmount: number;
  newLeads: Lead[];
  interactions: (LeadInteraction & { lead?: Lead | null })[];
  quotations: any[];
  convertedDeals: any[];
}

export interface WeeklySalesSheetData {
  weekStart: string;
  weekEnd: string;
  employee: {
    id: string;
    full_name: string;
    email: string;
    branch_name?: string;
  };
  days: WeeklySalesSheetDayData[];
  totals: {
    newLeadsCount: number;
    interactionsCount: number;
    positiveCallsCount: number;
    negativeCallsCount: number;
    quotesCount: number;
    quotesTotalAmount: number;
    convertedDealsCount: number;
    convertedDealsAmount: number;
  };
}

export const useWeeklySalesSheetData = (employeeId?: string, weekStartDate?: string) => {
  return useQuery({
    queryKey: ['weekly_sales_sheet', employeeId, weekStartDate],
    enabled: !!employeeId && !!weekStartDate,
    queryFn: async (): Promise<WeeklySalesSheetData> => {
      const [yr, mo, dy] = weekStartDate!.split('-').map(Number);
      const weekStart = new Date(yr, mo - 1, dy);
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekEnd.getDate() + 6);

      const startIso = new Date(yr, mo - 1, dy, 0, 0, 0).toISOString();
      const endIso = new Date(weekEnd.getFullYear(), weekEnd.getMonth(), weekEnd.getDate(), 23, 59, 59, 999).toISOString();

      const { data: empProfile } = await supabase
        .from('profiles')
        .select('id, full_name, email, branch_id, branches:branch_id(name, code)')
        .eq('id', employeeId!)
        .single();

      const employee = {
        id: employeeId!,
        full_name: empProfile?.full_name || 'Sales Representative',
        email: empProfile?.email || '',
        branch_name: (empProfile?.branches as any)?.name || 'Head Office'
      };

      const [leadsRes, interactionsRes, quotationsRes, convertedLeadsRes, convertedJobsRes] = await Promise.all([
        supabase.from('leads').select('*, lead_sources:source_id(name)').eq('assigned_to', employeeId!).gte('created_at', startIso).lte('created_at', endIso).order('created_at', { ascending: false }),
        supabase.from('lead_interactions').select('*, lead:leads!lead_id(id, lead_code, contact_name, company_name, contact_phone, status)').eq('employee_id', employeeId!).gte('created_at', startIso).lte('created_at', endIso).order('created_at', { ascending: false }),
        supabase.from('invoices').select('*, items:invoice_items(*), client:profiles!client_id(full_name, company_name), lead:leads!lead_id(contact_name, company_name, lead_code)').eq('type', 'quotation').or(`employee_id.eq.${employeeId},metadata->>prepared_by_employee_id.eq.${employeeId}`).gte('created_at', startIso).lte('created_at', endIso).order('created_at', { ascending: false }),
        supabase.from('leads').select('*, converted_job:jobs!converted_job_id(*)').eq('assigned_to', employeeId!).eq('status', 'converted').gte('converted_at', startIso).lte('converted_at', endIso).order('converted_at', { ascending: false }),
        supabase.from('jobs').select('*, client:profiles!client_id(full_name, company_name), service:services!service_id(name_en, name_ar)').eq('sales_employee_id', employeeId!).gte('created_at', startIso).lte('created_at', endIso).order('created_at', { ascending: false }),
      ]);

      const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const days: WeeklySalesSheetDayData[] = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(weekStart);
        d.setDate(d.getDate() + i);
        const dateStr = format(d, 'yyyy-MM-dd');
        const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0).toISOString();
        const dayEnd = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).toISOString();
        const inDay = (dt: string) => dt >= dayStart && dt <= dayEnd;

        const dayLeads = ((leadsRes.data || []) as Lead[]).filter(l => inDay(l.created_at));
        const dayInteractions = ((interactionsRes.data || []) as (LeadInteraction & { lead?: Lead | null })[]).filter(item => inDay(item.created_at));
        const dayQuotations = (quotationsRes.data || []).filter((q: any) => inDay(q.created_at));
        const dayConvertedLeads = (convertedLeadsRes.data || []).filter((l: any) => l.converted_at && inDay(l.converted_at));
        const dayConvertedJobs = (convertedJobsRes.data || []).filter((j: any) => inDay(j.created_at));

        const convertedDeals = [
          ...dayConvertedLeads.map((l: any) => ({
            id: l.id,
            title: l.contact_name + (l.company_name ? ` (${l.company_name})` : ''),
            job_code: l.converted_job?.job_code || 'JOB-CONVERTED',
            amount: Number(l.converted_job?.total_fee || 0),
            service_name: l.converted_job?.service_name || 'Business Service',
          })),
          ...dayConvertedJobs
            .filter((j: any) => !dayConvertedLeads.some((l: any) => l.converted_job_id === j.id))
            .map((j: any) => ({
              id: j.id,
              title: (j.client?.full_name || '') + (j.client?.company_name ? ` (${j.client.company_name})` : ''),
              job_code: j.job_code || 'JOB',
              amount: Number(j.total_fee || 0),
              service_name: j.service?.name_en || 'Service',
            }))
        ];

        return {
          date: dateStr,
          dayLabel: dayNames[d.getDay()],
          newLeadsCount: dayLeads.length,
          interactionsCount: dayInteractions.length,
          positiveCallsCount: dayInteractions.filter(inter => inter.outcome_type === 'positive').length,
          negativeCallsCount: dayInteractions.filter(inter => inter.outcome_type === 'negative').length,
          quotesCount: dayQuotations.length,
          quotesTotalAmount: dayQuotations.reduce((s, q: any) => s + Number(q.total_amount || 0), 0),
          convertedDealsCount: convertedDeals.length,
          convertedDealsAmount: convertedDeals.reduce((s, dl: any) => s + Number(dl.amount || 0), 0),
          newLeads: dayLeads,
          interactions: dayInteractions,
          quotations: dayQuotations,
          convertedDeals,
        };
      });

      const totals = days.reduce((acc, day) => ({
        newLeadsCount: acc.newLeadsCount + day.newLeadsCount,
        interactionsCount: acc.interactionsCount + day.interactionsCount,
        positiveCallsCount: acc.positiveCallsCount + day.positiveCallsCount,
        negativeCallsCount: acc.negativeCallsCount + day.negativeCallsCount,
        quotesCount: acc.quotesCount + day.quotesCount,
        quotesTotalAmount: acc.quotesTotalAmount + day.quotesTotalAmount,
        convertedDealsCount: acc.convertedDealsCount + day.convertedDealsCount,
        convertedDealsAmount: acc.convertedDealsAmount + day.convertedDealsAmount,
      }), {
        newLeadsCount: 0, interactionsCount: 0, positiveCallsCount: 0, negativeCallsCount: 0,
        quotesCount: 0, quotesTotalAmount: 0, convertedDealsCount: 0, convertedDealsAmount: 0,
      });

      return {
        weekStart: format(weekStart, 'yyyy-MM-dd'),
        weekEnd: format(weekEnd, 'yyyy-MM-dd'),
        employee,
        days,
        totals,
      };
    }
  });
};

// ─── Submit / Check Daily Report ─────────────────────────────────────────────

export const useSubmitDailyReport = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      employee_id: string;
      report_date: string;
      metrics: any;
      notes?: string;
    }) => {
      const { data, error } = await supabase
        .from('daily_reports')
        .upsert([{
          employee_id: payload.employee_id,
          report_date: payload.report_date,
          submitted_at: new Date().toISOString(),
          metrics: payload.metrics,
          notes: payload.notes || null,
        }], { onConflict: 'employee_id,report_date' })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['daily_reports'] });
    }
  });
};

export const useCheckDailyReport = (employeeId?: string, date?: string) => {
  return useQuery({
    queryKey: ['daily_reports', employeeId, date],
    enabled: !!employeeId && !!date,
    retry: false,
    queryFn: async () => {
      try {
        const { data, error } = await supabase
          .from('daily_reports')
          .select('id, submitted_at, report_date')
          .eq('employee_id', employeeId!)
          .eq('report_date', date!)
          .maybeSingle();
        if (error) return null;
        return data;
      } catch {
        return null;
      }
    }
  });
};

// ─── Monthly Sales Sheet ──────────────────────────────────────────────────────

export interface MonthlyWeekData {
  weekLabel: string;   // "Week 1", "Week 2", etc.
  weekStart: string;
  weekEnd: string;
  newLeadsCount: number;
  newClientsConnectedCount: number;
  interactionsCount: number;
  positiveCallsCount: number;
  negativeCallsCount: number;
  quotesCount: number;
  quotesTotalAmount: number;
  convertedDealsCount: number;
  convertedDealsAmount: number;   // Gross Billed (Total Fee)
  convertedDealsGovtFee: number;  // Ministry / Government Fee
  convertedDealsProfit: number;   // Net Office Profit (Work Fee)
}

export interface MonthlySalesSheetData {
  monthYear: string;     // "2026-09"
  monthLabel: string;    // "September 2026"
  employee: {
    id: string;
    full_name: string;
    email: string;
    branch_name?: string;
  };
  weeks: MonthlyWeekData[];
  totals: {
    newLeadsCount: number;
    newClientsConnectedCount: number;
    interactionsCount: number;
    positiveCallsCount: number;
    negativeCallsCount: number;
    positiveLeadsCount: number;
    negativeLeadsCount: number;
    quotesCount: number;
    quotesTotalAmount: number;
    convertedDealsCount: number;
    convertedDealsAmount: number;   // Gross Billed
    convertedDealsGovtFee: number;  // Government Fees
    convertedDealsProfit: number;   // Net Profit
    profitMargin: number;           // Margin %
    avgDealSize: number;            // Avg Deal Size (OMR)
  };
}

export const useMonthlySalesSheetData = (employeeId?: string, monthYear?: string) => {
  return useQuery({
    queryKey: ['monthly_sales_sheet', employeeId, monthYear],
    enabled: !!employeeId && !!monthYear,
    queryFn: async (): Promise<MonthlySalesSheetData> => {
      const [yr, mo] = monthYear!.split('-').map(Number);
      const monthStart = new Date(yr, mo - 1, 1);
      const monthEnd = new Date(yr, mo, 0, 23, 59, 59, 999); // last day of month

      const startIso = monthStart.toISOString();
      const endIso = monthEnd.toISOString();

      const monthLabel = format(monthStart, 'MMMM yyyy');

      // Fetch employee profile
      const { data: empProfile } = await supabase
        .from('profiles')
        .select('id, full_name, email, branch_id, branches:branch_id(name, code)')
        .eq('id', employeeId!)
        .single();

      const employee = {
        id: employeeId!,
        full_name: empProfile?.full_name || 'Sales Representative',
        email: empProfile?.email || '',
        branch_name: (empProfile?.branches as any)?.name || 'Head Office'
      };

      // Fetch all month data in parallel
      const [leadsRes, interactionsRes, quotationsRes, convertedLeadsRes, convertedJobsRes, allLeadsSnap] = await Promise.all([
        supabase.from('leads').select('*, lead_sources:source_id(name)').eq('assigned_to', employeeId!).gte('created_at', startIso).lte('created_at', endIso).order('created_at', { ascending: false }),
        supabase.from('lead_interactions').select('*, lead:leads!lead_id(id, contact_name, company_name)').eq('employee_id', employeeId!).gte('created_at', startIso).lte('created_at', endIso).order('created_at', { ascending: false }),
        supabase.from('invoices').select('id, total_amount, created_at').eq('type', 'quotation').or(`employee_id.eq.${employeeId},metadata->>prepared_by_employee_id.eq.${employeeId}`).gte('created_at', startIso).lte('created_at', endIso).order('created_at', { ascending: false }),
        supabase.from('leads').select('id, contact_name, company_name, converted_at, converted_job_id, converted_job:jobs!converted_job_id(id, job_code, total_fee, work_fee, ministry_fee, service_name)').eq('assigned_to', employeeId!).eq('status', 'converted').gte('converted_at', startIso).lte('converted_at', endIso),
        supabase.from('jobs').select('id, job_code, total_fee, work_fee, ministry_fee, created_at').eq('sales_employee_id', employeeId!).gte('created_at', startIso).lte('created_at', endIso),
        supabase.from('leads').select('id, status').eq('assigned_to', employeeId!),
      ]);

      // Lead stage snapshot
      const positiveStatuses = ['interested', 'qualified', 'quoted', 'negotiating', 'converted'];
      const negativeStatuses = ['lost', 'cancelled'];
      const positiveLeadsCount = (allLeadsSnap.data || []).filter(l => positiveStatuses.includes(l.status)).length;
      const negativeLeadsCount = (allLeadsSnap.data || []).filter(l => negativeStatuses.includes(l.status)).length;

      // Build week buckets (Mon-Sun within the month)
      const weeks: MonthlyWeekData[] = [];
      let cursor = new Date(monthStart);
      // Align to Monday
      const dow = cursor.getDay(); // 0=Sun
      if (dow !== 1) {
        const diff = dow === 0 ? -6 : 1 - dow;
        cursor.setDate(cursor.getDate() + diff);
      }
      let weekNum = 1;
      while (cursor <= monthEnd) {
        const ws = new Date(cursor);
        const we = new Date(cursor);
        we.setDate(we.getDate() + 6);
        const wsIso = ws.toISOString();
        const weIso = new Date(we.getFullYear(), we.getMonth(), we.getDate(), 23, 59, 59, 999).toISOString();

        const inWeek = (dt: string) => dt >= wsIso && dt <= weIso;

        const wLeads = (leadsRes.data || []).filter((l: any) => inWeek(l.created_at));
        const wInteractions = (interactionsRes.data || []).filter((i: any) => inWeek(i.created_at));
        const wQuotes = (quotationsRes.data || []).filter((q: any) => inWeek(q.created_at));
        const wConvLeads = (convertedLeadsRes.data || []).filter((l: any) => l.converted_at && inWeek(l.converted_at));
        const wConvJobs = (convertedJobsRes.data || []).filter((j: any) => inWeek(j.created_at));

        // Aggregate deals with full deduplication and gov/profit breakdown
        const seenJobIds = new Set<string>();
        const weekDeals: { id: string; totalFee: number; govtFee: number; profit: number }[] = [];

        wConvLeads.forEach((l: any) => {
          const jId = l.converted_job?.id || l.converted_job_id;
          if (jId) seenJobIds.add(jId);
          const totalFee = Number(l.converted_job?.total_fee || 0);
          const govtFee = Number(l.converted_job?.ministry_fee || 0);
          const profit = Number(l.converted_job?.work_fee ?? Math.max(0, totalFee - govtFee));
          weekDeals.push({ id: jId || l.id, totalFee, govtFee, profit });
        });

        wConvJobs.forEach((j: any) => {
          if (!seenJobIds.has(j.id)) {
            seenJobIds.add(j.id);
            const totalFee = Number(j.total_fee || 0);
            const govtFee = Number(j.ministry_fee || 0);
            const profit = Number(j.work_fee ?? Math.max(0, totalFee - govtFee));
            weekDeals.push({ id: j.id, totalFee, govtFee, profit });
          }
        });

        const dealAmount = weekDeals.reduce((s, d) => s + d.totalFee, 0);
        const dealGovtFee = weekDeals.reduce((s, d) => s + d.govtFee, 0);
        const dealProfit = weekDeals.reduce((s, d) => s + d.profit, 0);

        weeks.push({
          weekLabel: `Week ${weekNum}`,
          weekStart: format(ws, 'yyyy-MM-dd'),
          weekEnd: format(we, 'yyyy-MM-dd'),
          newLeadsCount: wLeads.length,
          newClientsConnectedCount: wLeads.length,
          interactionsCount: wInteractions.length,
          positiveCallsCount: wInteractions.filter((i: any) => i.outcome_type === 'positive').length,
          negativeCallsCount: wInteractions.filter((i: any) => i.outcome_type === 'negative').length,
          quotesCount: wQuotes.length,
          quotesTotalAmount: wQuotes.reduce((s: number, q: any) => s + Number(q.total_amount || 0), 0),
          convertedDealsCount: weekDeals.length,
          convertedDealsAmount: dealAmount,
          convertedDealsGovtFee: dealGovtFee,
          convertedDealsProfit: dealProfit,
        });

        cursor.setDate(cursor.getDate() + 7);
        weekNum++;
      }

      const totals = weeks.reduce((acc, w) => ({
        newLeadsCount: acc.newLeadsCount + w.newLeadsCount,
        newClientsConnectedCount: acc.newClientsConnectedCount + w.newClientsConnectedCount,
        interactionsCount: acc.interactionsCount + w.interactionsCount,
        positiveCallsCount: acc.positiveCallsCount + w.positiveCallsCount,
        negativeCallsCount: acc.negativeCallsCount + w.negativeCallsCount,
        positiveLeadsCount,
        negativeLeadsCount,
        quotesCount: acc.quotesCount + w.quotesCount,
        quotesTotalAmount: acc.quotesTotalAmount + w.quotesTotalAmount,
        convertedDealsCount: acc.convertedDealsCount + w.convertedDealsCount,
        convertedDealsAmount: acc.convertedDealsAmount + w.convertedDealsAmount,
        convertedDealsGovtFee: acc.convertedDealsGovtFee + w.convertedDealsGovtFee,
        convertedDealsProfit: acc.convertedDealsProfit + w.convertedDealsProfit,
        profitMargin: 0,
        avgDealSize: 0,
      }), {
        newLeadsCount: 0, newClientsConnectedCount: 0, interactionsCount: 0,
        positiveCallsCount: 0, negativeCallsCount: 0, positiveLeadsCount, negativeLeadsCount,
        quotesCount: 0, quotesTotalAmount: 0, convertedDealsCount: 0, convertedDealsAmount: 0,
        convertedDealsGovtFee: 0, convertedDealsProfit: 0, profitMargin: 0, avgDealSize: 0,
      });

      totals.profitMargin = totals.convertedDealsAmount > 0
        ? Number(((totals.convertedDealsProfit / totals.convertedDealsAmount) * 100).toFixed(1))
        : 0;
      totals.avgDealSize = totals.convertedDealsCount > 0
        ? Number((totals.convertedDealsAmount / totals.convertedDealsCount).toFixed(3))
        : 0;

      return { monthYear: monthYear!, monthLabel, employee, weeks, totals };
    }
  });
};
