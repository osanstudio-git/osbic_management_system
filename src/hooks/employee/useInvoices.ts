import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';

export interface InvoiceItem {
  id?: string;
  invoice_id?: string;
  description: string;
  quantity: number;
  unit_price: number;
  total: number;
  ministry_fee?: number;
  service_fee?: number;
}

export interface Invoice {
  id?: string;
  invoice_number?: string;
  client_id?: string | null;
  lead_id?: string | null;
  job_id?: string | null;
  employee_id?: string;
  type: 'quotation' | 'invoice';
  status: 'draft' | 'unpaid' | 'paid' | 'partially_paid' | 'cancelled' | 'accepted' | 'sent' | 'viewed' | 'rejected' | 'expired';
  subtotal: number;
  tax_percentage: number;
  tax_amount: number;
  discount_amount: number;
  total_amount: number;
  issue_date?: string;
  due_date?: string;
  paid_date?: string;
  notes?: string;
  terms?: string;
  metadata?: any;
  items?: InvoiceItem[];
  client?: any;
  lead?: any;
  job?: any;
  employee?: any;
  /** ISO currency code for this quotation/invoice. Defaults to 'OMR'. */
  currency?: string;
  /** How many units of `currency` equals 1 OMR at the time this was saved (frozen snapshot). */
  exchange_rate_to_omr?: number;
  /** B2B Subcontracting/Referral Partner ID */
  b2b_partner_id?: string | null;
  /** B2B Flow direction */
  b2b_flow_type?: 'outbound_saudi_exec' | 'inbound_oman_exec' | null;
  /** Cost/Fee charged by the B2B Partner Firm */
  partner_cost?: number;
}

export const useInvoices = (clientId?: string) => {
  const { profile } = useAuth();

  return useQuery({
    queryKey: ['invoices', clientId, profile?.id, profile?.is_manager, profile?.branch_id],
    queryFn: async () => {
      const isRegularEmployee = profile && !profile.is_manager && profile.role === 'employee';

      // Step 1: For regular employees, first get the list of their client IDs
      // (clients they created or whose jobs are assigned to them)
      let employeeClientIds: string[] = [];
      if (isRegularEmployee && !clientId) {
        const { data: jobClients } = await supabase
          .from('jobs')
          .select('client_id')
          .eq('employee_id', profile.id);
        
        const { data: createdClients } = await supabase
          .from('profiles')
          .select('id')
          .eq('role', 'client')
          .eq('created_by', profile.id);

        const jobClientIds = (jobClients ?? []).map((j: any) => j.client_id).filter(Boolean);
        const createdClientIds = (createdClients ?? []).map((c: any) => c.id).filter(Boolean);
        employeeClientIds = [...new Set([...jobClientIds, ...createdClientIds])];
      }

      // Step 2: Build the invoice query
      let query = supabase
        .from('invoices')
        .select(`
          *,
          client:profiles!client_id(id, full_name, company_name, email, phone),
          lead:leads!lead_id(id, contact_name, company_name, contact_phone, lead_code),
          job:jobs!job_id(id, job_code, employee_id, assigned_by, service_id, ministry_fee, work_fee, total_fee, client_pays_ministry_fee, service:services!service_id(name_en, name_ar, ministry_fee, work_fee)),
          items:invoice_items(*)
        `)
        .order('created_at', { ascending: false });

      if (clientId) {
        // Viewing invoices for a specific client
        query = query.eq('client_id', clientId);
      } else if (isRegularEmployee) {
        if (employeeClientIds.length > 0) {
          // Filter: invoices where employee_id matches OR client_id is in employee's client list
          query = (query as any).or(`employee_id.eq.${profile.id},client_id.in.(${employeeClientIds.join(',')})`);
        } else {
          // No clients found — show only invoices explicitly created by this employee
          query = query.eq('employee_id', profile.id);
        }
      } else if (profile?.is_manager && profile?.branch_id) {
        // Branch Manager: fetch all invoices created by staff in this branch
        const { data: branchStaff } = await supabase
          .from('profiles')
          .select('id')
          .eq('branch_id', profile.branch_id);
        const branchStaffIds = (branchStaff || []).map((s: any) => s.id).filter(Boolean);

        if (branchStaffIds.length > 0) {
          query = (query as any).or(`employee_id.in.(${branchStaffIds.join(',')}),metadata->>branch_id.eq.${profile.branch_id}`);
        }
      }
      // Super Admin: no branch filter — see all invoices

      const { data, error } = await query;
      if (error) {
        console.error('Invoices fetch error:', error);
        throw error;
      }
      return (data || []) as Invoice[];
    },
    enabled: !!profile
  });
};

export const useNextInvoiceNumber = () => {
  return useQuery({
    queryKey: ['next_invoice_number'],
    queryFn: async () => {
      const yearPrefix = `INV-${new Date().getFullYear()}-`;
      const { data, error } = await (supabase.from('invoices') as any)
        .select('invoice_number')
        .like('invoice_number', `${yearPrefix}%`)
        .order('invoice_number', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) {
        console.error(error);
      }

      let nextSeq = 1000; // Starting sequence
      if (data && data.invoice_number) {
        const parts = data.invoice_number.split('-');
        const lastSeq = parseInt(parts[parts.length - 1], 10);
        if (!isNaN(lastSeq)) nextSeq = lastSeq + 1;
      }

      return `${yearPrefix}${nextSeq.toString().padStart(4, '0')}`;
    }
  });
};

export const useInvoice = (id?: string) => {
  return useQuery({
    queryKey: ['invoices', id],
    enabled: !!id && id !== 'new',
    queryFn: async () => {
      const { data, error } = await supabase
        .from('invoices')
        .select(`
          *,
          client:profiles!client_id(id, full_name, company_name, email, phone),
          lead:leads!lead_id(id, contact_name, company_name, contact_phone, lead_code),
          job:jobs!job_id(id, job_code, employee_id, assigned_by, service_id, ministry_fee, work_fee, total_fee, client_pays_ministry_fee, service:services!service_id(name_en, name_ar, ministry_fee, work_fee)),
          items:invoice_items(*)
        `)
        .eq('id', id!)
        .single();
      if (error) throw error;
      return data as Invoice;
    }
  });
};

export const useSaveInvoice = () => {
  const qc = useQueryClient();
  const { profile } = useAuth();

  return useMutation({
    mutationFn: async (invoice: Invoice) => {
      const { items, client, lead, job, employee, ...invoiceData } = invoice;

      // Automatically compute and preserve total_ministry_fee and items_detail in metadata
      const computedGovFee = (items || []).reduce((sum, it) => sum + (Number(it.ministry_fee) || 0) * (Number(it.quantity) || 1), 0);
      const computedSrvFee = (items || []).reduce((sum, it) => {
        const sf = it.service_fee !== undefined && it.service_fee !== null 
          ? Number(it.service_fee) 
          : Math.max(0, (Number(it.unit_price) || 0) - (Number(it.ministry_fee) || 0));
        return sum + sf * (Number(it.quantity) || 1);
      }, 0);

      invoiceData.metadata = {
        ...(invoiceData.metadata || {}),
        total_ministry_fee: invoiceData.metadata?.total_ministry_fee ?? computedGovFee,
        total_service_fee: invoiceData.metadata?.total_service_fee ?? computedSrvFee,
        items_detail: (items || []).map(it => ({
          description: it.description,
          quantity: it.quantity,
          unit_price: it.unit_price,
          ministry_fee: it.ministry_fee,
          service_fee: it.service_fee,
          total: it.total
        }))
      };

      invoiceData.employee_id = profile?.id;

      if (!invoiceData.job_id) invoiceData.job_id = null;
      if (!invoiceData.client_id) invoiceData.client_id = null;
      if (!invoiceData.lead_id) invoiceData.lead_id = null;
      if (!invoiceData.invoice_number) delete invoiceData.invoice_number;
      if (!invoiceData.issue_date) delete invoiceData.issue_date;

      let invoiceId = invoice.id;
      if (invoiceId === 'new') invoiceId = undefined;

      if (!invoiceId) {
        // Create new: generate UUID so id is never null or undefined in the insert payload
        const generatedId = crypto.randomUUID();
        invoiceId = generatedId;
        invoiceData.id = generatedId;

        // Ensure collision-free unique invoice_number for new records
        if (!invoiceData.invoice_number) {
          const year = new Date().getFullYear();
          const isB2B = invoiceData.metadata?.proposal_type === 'b2b_proposal' || Boolean(invoiceData.b2b_partner_id);
          
          let prefix = `INV-${year}-`;
          if (isB2B) {
            prefix = `B2B-QT-${year}-`;
          } else if (invoiceData.type === 'quotation') {
            prefix = `QT-${year}-`;
          }

          // Check if client or lead has a 4-digit code (for standard quotations/invoices)
          if (!isB2B) {
            if (invoiceData.client_id) {
              const { data: cl } = await (supabase.from('profiles') as any)
                .select('client_code')
                .eq('id', invoiceData.client_id)
                .maybeSingle();
              const digits = (cl?.client_code || '').replace(/\D/g, '').slice(-4);
              if (digits && digits.length === 4) {
                prefix = invoiceData.type === 'quotation' ? `QT-${digits}-` : `INV-${digits}-`;
              }
            } else if (invoiceData.lead_id) {
              const { data: ld } = await (supabase.from('leads') as any)
                .select('lead_code')
                .eq('id', invoiceData.lead_id)
                .maybeSingle();
              const digits = (ld?.lead_code || '').replace(/\D/g, '').slice(-4);
              if (digits && digits.length === 4) {
                prefix = invoiceData.type === 'quotation' ? `QT-${digits}-` : `INV-${digits}-`;
              }
            }
          }

          // Query highest existing sequence for this prefix across ALL invoices
          const { data: latestRows } = await (supabase.from('invoices') as any)
            .select('invoice_number')
            .like('invoice_number', `${prefix}%`)
            .order('invoice_number', { ascending: false })
            .limit(5);

          let maxSeq = 0;
          if (latestRows && latestRows.length > 0) {
            latestRows.forEach((r: any) => {
              if (r.invoice_number) {
                const numPart = r.invoice_number.replace(prefix, '');
                const parsed = parseInt(numPart, 10);
                if (!isNaN(parsed) && parsed > maxSeq) {
                  maxSeq = parsed;
                }
              }
            });
          }

          const padLen = prefix.includes(String(year)) ? 4 : 2;
          let nextSeq = maxSeq > 0 ? maxSeq + 1 : (padLen === 4 ? 1001 : 1);
          let candidate = `${prefix}${nextSeq.toString().padStart(padLen, '0')}`;

          // Verify uniqueness against DB to guarantee 0 collision
          let isUnique = false;
          let attempts = 0;
          while (!isUnique && attempts < 25) {
            const { data: conflict } = await (supabase.from('invoices') as any)
              .select('id')
              .eq('invoice_number', candidate)
              .maybeSingle();

            if (!conflict) {
              isUnique = true;
            } else {
              nextSeq += 1;
              candidate = `${prefix}${nextSeq.toString().padStart(padLen, '0')}`;
              attempts += 1;
            }
          }

          invoiceData.invoice_number = candidate;
        }

        const { data, error } = await (supabase.from('invoices') as any)
          .insert([invoiceData])
          .select('id, invoice_number')
          .single();
        if (error) throw error;
        invoiceId = data?.id || generatedId;
      } else {
        // Update existing: strip id from updates to avoid modifying primary key
        delete invoiceData.id;
        const { error } = await (supabase.from('invoices') as any)
          .update(invoiceData)
          .eq('id', invoiceId);
        if (error) throw error;
      }

      // Handle items
      if (items && invoiceId) {
        // Delete old items
        await (supabase.from('invoice_items') as any).delete().eq('invoice_id', invoiceId);

        // Insert new items
        if (items.length > 0) {
          const itemsToInsert = items.map(item => ({
            invoice_id: invoiceId,
            description: item.description,
            quantity: item.quantity,
            unit_price: item.unit_price,
            total: item.total
          }));
          const { error: itemsError } = await (supabase.from('invoice_items') as any).insert(itemsToInsert);
          if (itemsError) throw itemsError;
        }
      }

      return invoiceId;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['invoices'] });
    }
  });
};

export const useUpdateInvoiceStatus = () => {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, status, terms }: { id: string; status: string; terms?: string }) => {
      const updateData: any = { status };
      if (status === 'paid') {
        updateData.paid_date = new Date().toISOString();
        if (terms) {
          updateData.terms = terms;
        }
      } else if (status === 'unpaid') {
        updateData.paid_date = null;
        updateData.terms = 'Payment is due within 10 days.';
      }

      const { error } = await (supabase.from('invoices') as any)
        .update(updateData)
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['invoices'] });
    }
  });
};

export const useRecordInvoicePayment = () => {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (payload: {
      invoiceId: string;
      amount: number;
      paymentDate: string;
      paymentMode: string;
      paymentType: 'full' | 'partial';
      referenceNumber?: string;
      notes?: string;
    }) => {
      const { data, error } = await (supabase.rpc as any)('record_invoice_payment_to_accounts', {
        p_invoice_id: payload.invoiceId,
        p_amount: payload.amount,
        p_payment_date: payload.paymentDate,
        p_payment_mode: payload.paymentMode,
        p_payment_type: payload.paymentType,
        p_reference_number: payload.referenceNumber || null,
        p_notes: payload.notes || null,
      });
      if (error) throw error;
      return Array.isArray(data) ? data[0] : data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['invoice'] });
      qc.invalidateQueries({ queryKey: ['branch_income_entries'] });
      qc.invalidateQueries({ queryKey: ['accounts_overview'] });
      qc.invalidateQueries({ queryKey: ['pending_payments'] });
      qc.invalidateQueries({ queryKey: ['history_payments'] });
    }
  });
};

export const useDeleteInvoice = () => {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase.from('invoices') as any)
        .delete()
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['invoices'] });
    }
  });
};
