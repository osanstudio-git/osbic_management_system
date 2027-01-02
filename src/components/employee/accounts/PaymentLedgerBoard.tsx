import React, { useState, useMemo } from 'react';
import {
  Plus, Search, Download, Eye, Paperclip, Trash2, Edit2, X, Loader2,
  ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Wallet, RefreshCw,
  FileSpreadsheet, CheckCircle2, Lock
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../../contexts/AuthContext';
import { useBranch } from '../../../contexts/BranchContext';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { resolveDocumentUrl } from '../../../utils/storagePreview';
import { format, startOfMonth, endOfMonth, startOfWeek, endOfWeek } from 'date-fns';
import toast from 'react-hot-toast';

export type LedgerEntryKind = 'debit' | 'credit' | 'contra' | 'opening_balance';

interface LedgerRow {
  id: string;
  rawId?: string;
  entry_date: string;
  created_at: string;
  employee_name: string;
  branch_id: string | null;
  branch_name: string;
  payee_name: string;
  service_label: string;
  narration: string;
  entry_kind: LedgerEntryKind;
  debit: number;
  credit: number;
  running_balance: number;
  customer_cost: number;
  profit: number;
  remarks: string;
  receipt_url: string | null;
  source: 'Manual' | 'Job Payment' | 'Walk-In' | 'Invoice / Branch Income' | 'Approved Expense';
  is_auto: boolean;
}

interface PaymentLedgerBoardProps {
  /** If true, hides add/delete/opening-balance controls (used in HR Portal). */
  readOnly?: boolean;
  /** Optional external branch filter; if omitted, board renders its own branch selector. */
  branchId?: string | null;
  onBranchChange?: (branchId: string | null) => void;
  title?: string;
}

const SERVICE_PRESETS = [
  'Govt Fee',
  'Internal Transfer',
  'Petty Cash Clearance',
  'Post paid plan',
  'General Sales Charge',
  'Office Expense',
  'Salary / Advance',
  'Rent & Utilities',
  'Marketing / Ads',
  'PRO Expense',
  'Refund',
];

const formatOMR = (val: number) =>
  Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export const PaymentLedgerBoard: React.FC<PaymentLedgerBoardProps> = ({
  readOnly = false,
  branchId: externalBranchId,
  onBranchChange,
  title = 'OSBIC International — Payment Ledger',
}) => {
  const { profile } = useAuth();
  const { branches } = useBranch();
  const queryClient = useQueryClient();

  const [internalBranchId, setInternalBranchId] = useState<string | null>(null);
  const selectedBranchId = externalBranchId !== undefined ? externalBranchId : internalBranchId;
  const setBranch = onBranchChange || setInternalBranchId;

  const [timePreset, setTimePreset] = useState<'today' | 'week' | 'month' | 'year' | 'all' | 'custom'>('month');
  const [selectedYear, setSelectedYear] = useState<string>(String(new Date().getFullYear()));
  const [dateFrom, setDateFrom] = useState(() => format(startOfMonth(new Date()), 'yyyy-MM-dd'));
  const [dateTo, setDateTo] = useState(() => format(endOfMonth(new Date()), 'yyyy-MM-dd'));
  const [kindFilter, setKindFilter] = useState<'all' | 'debit' | 'credit' | 'contra'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [includeAutoSync, setIncludeAutoSync] = useState(true);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isOpeningModalOpen, setIsOpeningModalOpen] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [existingReceiptUrl, setExistingReceiptUrl] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{ url: string; title: string } | null>(null);

  const [form, setForm] = useState({
    entry_kind: 'debit' as LedgerEntryKind,
    entry_date: format(new Date(), 'yyyy-MM-dd'),
    branch_id: '',
    employee_name: '',
    payee_name: '',
    service_label: 'Govt Fee',
    narration: '',
    amount: '',
    customer_cost: '',
    profit: '',
    payment_mode: 'cash',
    remarks: '',
    receiptFile: null as File | null,
  });

  // Fetch active staff for Employee Name dropdown
  const { data: staffList = [] } = useQuery({
    queryKey: ['ledger_staff_list'],
    queryFn: async () => {
      const { data } = await supabase
        .from('profiles')
        .select('id, full_name')
        .in('role', ['admin', 'employee', 'marketing', 'hr', 'accounts'] as any)
        .order('full_name', { ascending: true });
      return data || [];
    },
    staleTime: 5 * 60 * 1000,
  });

  // 1. Manual Journal / Payment Ledger Entries
  const { data: manualEntries = [], isLoading: loadingManual, refetch: refetchManual } = useQuery({
    queryKey: ['general_journal_entries', selectedBranchId || 'all'],
    queryFn: async () => {
      let q = (supabase as any).from('general_journal_entries')
        .select(`*, branch:branches!branch_id(id, name), recorder:profiles!recorded_by(full_name)`)
        .order('entry_date', { ascending: true })
        .order('created_at', { ascending: true });
      if (selectedBranchId) q = q.eq('branch_id', selectedBranchId);
      const { data, error } = await q;
      if (error) {
        console.warn('Could not fetch general_journal_entries:', error);
        return [];
      }
      return data || [];
    },
  });

  // 2. Auto-synced verified Job Payments (Credits)
  const { data: autoJobPayments = [] } = useQuery({
    queryKey: ['ledger_auto_job_payments'],
    enabled: includeAutoSync,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('job_payments')
        .select(`
          id, amount, payment_method, reference_number, notes, created_at, status,
          job:jobs!job_id(
            job_code, branch_id,
            branch:branches!branch_id(name),
            client:profiles!client_id(full_name, company_name),
            service:services!service_id(name_en)
          ),
          recorder:profiles!recorded_by(full_name)
        `)
        .eq('status', 'verified')
        .order('created_at', { ascending: true });
      if (error) return [];
      return data || [];
    },
  });

  // 3. Auto-synced Walk-in Sales (Credits)
  const { data: autoWalkinSales = [] } = useQuery({
    queryKey: ['ledger_auto_walkin_sales'],
    enabled: includeAutoSync,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('walkin_sales')
        .select(`id, sale_date, created_at, client_name, service_name, total_amount, government_fee, profit, payment_method, branch_id, branch:branches!branch_id(name), employee:profiles!employee_id(full_name)`)
        .order('sale_date', { ascending: true });
      if (error) return [];
      return data || [];
    },
  });

  // 4. Auto-synced Standalone Invoice / Branch Income Entries (Credits)
  const { data: autoBranchIncome = [] } = useQuery({
    queryKey: ['ledger_auto_branch_income'],
    enabled: includeAutoSync,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('branch_income_entries')
        .select(`id, entry_date, created_at, amount, payment_mode, client_name, service_category, work_description, ministry_fee, net_profit, receipt_number, receipt_url, notes, branch_id, branch:branches!branch_id(name), recorder:profiles!recorded_by(full_name)`)
        .order('entry_date', { ascending: true });
      if (error) return [];
      return data || [];
    },
  });

  // 5. Auto-synced Approved Job Expenses (Debits)
  const { data: autoJobExpenses = [] } = useQuery({
    queryKey: ['ledger_auto_job_expenses'],
    enabled: includeAutoSync,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('job_expenses')
        .select(`id, amount, category, description, receipt_url, created_at, status, job:jobs!job_id(job_code, branch_id, branch:branches!branch_id(name)), recorder:profiles!employee_id(full_name)`)
        .eq('status', 'approved')
        .order('created_at', { ascending: true });
      if (error) return [];
      return data || [];
    },
  });

  // Available years (current year + past 2 years + any year in data)
  const availableYears = useMemo(() => {
    const curr = new Date().getFullYear();
    const yrs = new Set<string>([String(curr), String(curr - 1), String(curr - 2)]);
    manualEntries.forEach((e: any) => {
      if (e.entry_date) yrs.add(String(e.entry_date).slice(0, 4));
    });
    autoJobPayments.forEach((p: any) => {
      if (p.created_at) yrs.add(String(p.created_at).slice(0, 4));
    });
    autoWalkinSales.forEach((w: any) => {
      const d = w.sale_date || w.created_at;
      if (d) yrs.add(String(d).slice(0, 4));
    });
    return Array.from(yrs).sort((a, b) => b.localeCompare(a));
  }, [manualEntries, autoJobPayments, autoWalkinSales]);

  // Effective date bounds from preset
  const dateRange = useMemo(() => {
    const now = new Date();
    if (timePreset === 'today') {
      const d = format(now, 'yyyy-MM-dd');
      return { from: d, to: d };
    }
    if (timePreset === 'week') {
      return {
        from: format(startOfWeek(now, { weekStartsOn: 0 }), 'yyyy-MM-dd'),
        to: format(endOfWeek(now, { weekStartsOn: 0 }), 'yyyy-MM-dd'),
      };
    }
    if (timePreset === 'month') {
      return {
        from: format(startOfMonth(now), 'yyyy-MM-dd'),
        to: format(endOfMonth(now), 'yyyy-MM-dd'),
      };
    }
    if (timePreset === 'year') {
      const yr = selectedYear || String(now.getFullYear());
      return { from: `${yr}-01-01`, to: `${yr}-12-31` };
    }
    if (timePreset === 'custom') {
      return { from: dateFrom || '1970-01-01', to: dateTo || '2999-12-31' };
    }
    return { from: '1970-01-01', to: '2999-12-31' };
  }, [timePreset, selectedYear, dateFrom, dateTo]);

  // Combine all rows chronologically & compute exact Running Balance = prev + credit - debit
  // Opening Balance entries act as date-based reset anchors (not summed blindly)
  const { openingBalance, openingBalanceEntries, visibleRows, totalDebit, totalCredit, closingBalance } = useMemo(() => {
    const combined: Omit<LedgerRow, 'running_balance'>[] = [];
    const openingAnchors: Array<{
      id: string;
      rawId: string;
      entry_date: string;
      created_at: string;
      branch_id: string | null;
      branch_name: string;
      amount: number;
      remarks: string;
      payee_name: string;
      service_label: string;
      narration: string;
    }> = [];

    // Manual entries
    manualEntries.forEach((e: any) => {
      const kind: LedgerEntryKind = e.entry_kind || (e.entry_type === 'sales' ? 'credit' : 'debit');
      const amt = Number(e.amount) || 0;
      if (kind === 'opening_balance') {
        openingAnchors.push({
          id: `op-${e.id}`,
          rawId: e.id,
          entry_date: e.entry_date || format(new Date(e.created_at), 'yyyy-MM-dd'),
          created_at: e.created_at || '',
          branch_id: e.branch_id || null,
          branch_name: e.branch?.name || 'All / Main',
          amount: amt,
          remarks: e.remarks || '',
          payee_name: e.payee_name || e.particular || 'Opening Balance',
          service_label: e.service_label || 'Opening Balance',
          narration: e.description || '',
        });
        return;
      }
      const isCredit = kind === 'credit' || kind === 'contra' || e.entry_type === 'sales';
      combined.push({
        id: `man-${e.id}`,
        rawId: e.id,
        entry_date: e.entry_date || format(new Date(e.created_at), 'yyyy-MM-dd'),
        created_at: e.created_at || '',
        employee_name: e.employee_name || (kind === 'contra' ? 'Contra' : e.recorder?.full_name || ''),
        branch_id: e.branch_id || null,
        branch_name: e.branch?.name || (kind === 'contra' ? 'Cash' : 'Main'),
        payee_name: e.payee_name || e.particular || '',
        service_label: e.service_label || (kind === 'contra' ? 'Internal Transfer' : e.category || ''),
        narration: e.description || '',
        entry_kind: kind,
        debit: isCredit ? 0 : amt,
        credit: isCredit ? amt : 0,
        customer_cost: Number(e.customer_cost) || 0,
        profit: Number(e.profit) || 0,
        remarks: e.remarks || '',
        receipt_url: e.receipt_url || null,
        source: 'Manual',
        is_auto: false,
      });
    });

    if (includeAutoSync) {
      autoJobPayments.forEach((p: any) => {
        if (selectedBranchId && p.job?.branch_id !== selectedBranchId) return;
        const amt = Number(p.amount) || 0;
        combined.push({
          id: `pay-${p.id}`,
          entry_date: p.created_at ? p.created_at.split('T')[0] : format(new Date(), 'yyyy-MM-dd'),
          created_at: p.created_at || '',
          employee_name: p.recorder?.full_name || '',
          branch_id: p.job?.branch_id || null,
          branch_name: p.job?.branch?.name || 'Main',
          payee_name: p.job?.client?.full_name || p.job?.client?.company_name || 'Client',
          service_label: p.job?.service?.name_en || 'Job Payment',
          narration: `${p.job?.job_code || ''} · ${p.reference_number || p.payment_method || 'Verified'}`.trim(),
          entry_kind: 'credit',
          debit: 0,
          credit: amt,
          customer_cost: amt,
          profit: 0,
          remarks: p.notes || '',
          receipt_url: null,
          source: 'Job Payment',
          is_auto: true,
        });
      });

      autoWalkinSales.forEach((w: any) => {
        if (selectedBranchId && w.branch_id !== selectedBranchId) return;
        const amt = Number(w.total_amount) || 0;
        if (amt <= 0) return;
        combined.push({
          id: `wk-${w.id}`,
          entry_date: w.sale_date || (w.created_at ? w.created_at.split('T')[0] : format(new Date(), 'yyyy-MM-dd')),
          created_at: w.created_at || '',
          employee_name: w.employee?.full_name || '',
          branch_id: w.branch_id || null,
          branch_name: w.branch?.name || 'Main',
          payee_name: w.client_name || 'Walk-in Client',
          service_label: w.service_name || 'Walk-in Sale',
          narration: `Walk-in (${w.payment_method || 'Cash'})`,
          entry_kind: 'credit',
          debit: 0,
          credit: amt,
          customer_cost: amt,
          profit: Number(w.profit) || 0,
          remarks: '',
          receipt_url: null,
          source: 'Walk-In',
          is_auto: true,
        });
      });

      autoBranchIncome.forEach((b: any) => {
        if (selectedBranchId && b.branch_id !== selectedBranchId) return;
        const amt = Number(b.amount) || 0;
        combined.push({
          id: `bi-${b.id}`,
          entry_date: b.entry_date || (b.created_at ? b.created_at.split('T')[0] : format(new Date(), 'yyyy-MM-dd')),
          created_at: b.created_at || '',
          employee_name: b.recorder?.full_name || '',
          branch_id: b.branch_id || null,
          branch_name: b.branch?.name || 'Main',
          payee_name: b.client_name || 'Client',
          service_label: b.service_category || 'Invoice Payment',
          narration: b.work_description || b.receipt_number || '',
          entry_kind: 'credit',
          debit: 0,
          credit: amt,
          customer_cost: amt,
          profit: Number(b.net_profit) || 0,
          remarks: b.notes || '',
          receipt_url: b.receipt_url || null,
          source: 'Invoice / Branch Income',
          is_auto: true,
        });
      });

      autoJobExpenses.forEach((ex: any) => {
        if (selectedBranchId && ex.job?.branch_id !== selectedBranchId) return;
        const amt = Number(ex.amount) || 0;
        combined.push({
          id: `exp-${ex.id}`,
          entry_date: ex.created_at ? ex.created_at.split('T')[0] : format(new Date(), 'yyyy-MM-dd'),
          created_at: ex.created_at || '',
          employee_name: ex.recorder?.full_name || '',
          branch_id: ex.job?.branch_id || null,
          branch_name: ex.job?.branch?.name || 'Main',
          payee_name: ex.description || ex.category || 'Expense',
          service_label: ex.category || 'Govt / Job Expense',
          narration: ex.job?.job_code ? `Job ${ex.job.job_code}` : '',
          entry_kind: 'debit',
          debit: amt,
          credit: 0,
          customer_cost: 0,
          profit: 0,
          remarks: '',
          receipt_url: ex.receipt_url || null,
          source: 'Approved Expense',
          is_auto: true,
        });
      });
    }

    // Sort opening anchors oldest -> newest (latest anchor on/before a date wins as the reset point)
    openingAnchors.sort((a, b) => {
      if (a.entry_date !== b.entry_date) return a.entry_date.localeCompare(b.entry_date);
      return (a.created_at || '').localeCompare(b.created_at || '');
    });

    // Latest anchor on or before the start of the active period
    let periodAnchor: (typeof openingAnchors)[number] | null = null;
    for (const anchor of openingAnchors) {
      if (anchor.entry_date <= dateRange.from) {
        periodAnchor = anchor;
      }
    }

    // Sort strictly oldest -> newest so Running Balance matches Excel (=I3+H4-G4)
    combined.sort((a, b) => {
      if (a.entry_date !== b.entry_date) return a.entry_date.localeCompare(b.entry_date);
      return (a.created_at || '').localeCompare(b.created_at || '');
    });

    // Start from the latest anchor (if any) and fold only transactions after that anchor and before dateRange.from
    let periodOpening = periodAnchor ? periodAnchor.amount : 0;
    const anchorDate = periodAnchor ? periodAnchor.entry_date : '0000-01-01';
    const inPeriod: Omit<LedgerRow, 'running_balance'>[] = [];
    for (const row of combined) {
      if (row.entry_date < dateRange.from) {
        if (row.entry_date >= anchorDate) {
          periodOpening += row.credit - row.debit;
        }
      } else if (row.entry_date <= dateRange.to) {
        inPeriod.push(row);
      }
    }

    // Include any mid-period opening balance anchors inside the period as visible reset rows
    openingAnchors.forEach((anchor) => {
      if (anchor.entry_date > dateRange.from && anchor.entry_date <= dateRange.to) {
        inPeriod.push({
          id: anchor.id,
          rawId: anchor.rawId,
          entry_date: anchor.entry_date,
          created_at: anchor.created_at,
          employee_name: '',
          branch_id: anchor.branch_id,
          branch_name: anchor.branch_name,
          payee_name: anchor.payee_name || 'Opening Balance',
          service_label: 'Opening Balance Reset',
          narration: anchor.narration || 'Resets running balance from this date',
          entry_kind: 'opening_balance',
          debit: 0,
          credit: anchor.amount,
          customer_cost: 0,
          profit: 0,
          remarks: anchor.remarks,
          receipt_url: null,
          source: 'Manual',
          is_auto: false,
        });
      }
    });

    inPeriod.sort((a, b) => {
      if (a.entry_date !== b.entry_date) return a.entry_date.localeCompare(b.entry_date);
      // Opening balance reset runs before same-day transactions
      if (a.entry_kind === 'opening_balance' && b.entry_kind !== 'opening_balance') return -1;
      if (b.entry_kind === 'opening_balance' && a.entry_kind !== 'opening_balance') return 1;
      return (a.created_at || '').localeCompare(b.created_at || '');
    });

    // Compute running balance across the active period
    let running = periodOpening;
    const withRunning: LedgerRow[] = inPeriod.map((row) => {
      if (row.entry_kind === 'opening_balance') {
        running = row.credit;
      } else {
        running = running + row.credit - row.debit;
      }
      return { ...row, running_balance: running };
    });

    // Apply visual filters (kind + search)
    const q = searchQuery.trim().toLowerCase();
    const filtered = withRunning.filter((r) => {
      if (kindFilter !== 'all' && r.entry_kind !== kindFilter) return false;
      if (!q) return true;
      return (
        r.employee_name.toLowerCase().includes(q) ||
        r.branch_name.toLowerCase().includes(q) ||
        r.payee_name.toLowerCase().includes(q) ||
        r.service_label.toLowerCase().includes(q) ||
        r.narration.toLowerCase().includes(q) ||
        r.remarks.toLowerCase().includes(q)
      );
    });

    const tDebit = filtered.reduce((s, r) => s + (r.entry_kind === 'opening_balance' ? 0 : r.debit), 0);
    const tCredit = filtered.reduce((s, r) => s + (r.entry_kind === 'opening_balance' ? 0 : r.credit), 0);

    return {
      openingBalance: periodOpening,
      openingBalanceEntries: openingAnchors,
      visibleRows: filtered,
      totalDebit: tDebit,
      totalCredit: tCredit,
      closingBalance: running,
    };
  }, [manualEntries, autoJobPayments, autoWalkinSales, autoBranchIncome, autoJobExpenses, includeAutoSync, selectedBranchId, dateRange, kindFilter, searchQuery]);

  const openModal = (defaultKind: LedgerEntryKind = 'debit') => {
    setEditingEntryId(null);
    setExistingReceiptUrl(null);
    setForm({
      entry_kind: defaultKind,
      entry_date: format(new Date(), 'yyyy-MM-dd'),
      branch_id: selectedBranchId || branches[0]?.id || '',
      employee_name: defaultKind === 'contra' ? 'Contra' : '',
      payee_name: defaultKind === 'contra' ? 'Deposit' : defaultKind === 'opening_balance' ? 'Opening Balance' : '',
      service_label: defaultKind === 'contra' ? 'Internal Transfer' : defaultKind === 'opening_balance' ? 'Opening Balance' : 'Govt Fee',
      narration: '',
      amount: '',
      customer_cost: '',
      profit: '',
      payment_mode: 'cash',
      remarks: '',
      receiptFile: null,
    });
    setIsModalOpen(true);
  };

  const openEditModal = (row: LedgerRow) => {
    if (!row.rawId || row.is_auto) return;
    setEditingEntryId(row.rawId);
    setExistingReceiptUrl(row.receipt_url);
    setForm({
      entry_kind: row.entry_kind,
      entry_date: row.entry_date,
      branch_id: row.branch_id || '',
      employee_name: row.employee_name || '',
      payee_name: row.payee_name || '',
      service_label: row.service_label || '',
      narration: row.narration || '',
      amount: String(row.credit > 0 ? row.credit : row.debit),
      customer_cost: row.customer_cost > 0 ? String(row.customer_cost) : '',
      profit: row.profit !== 0 ? String(row.profit) : '',
      payment_mode: 'cash',
      remarks: row.remarks || '',
      receiptFile: null,
    });
    setIsModalOpen(true);
  };

  const openEditOpeningBalance = (anchor: (typeof openingBalanceEntries)[number]) => {
    setIsOpeningModalOpen(false);
    setEditingEntryId(anchor.rawId);
    setExistingReceiptUrl(null);
    setForm({
      entry_kind: 'opening_balance',
      entry_date: anchor.entry_date,
      branch_id: anchor.branch_id || '',
      employee_name: '',
      payee_name: anchor.payee_name || 'Opening Balance',
      service_label: anchor.service_label || 'Opening Balance',
      narration: anchor.narration || '',
      amount: String(anchor.amount),
      customer_cost: '',
      profit: '',
      payment_mode: 'cash',
      remarks: anchor.remarks || '',
      receiptFile: null,
    });
    setIsModalOpen(true);
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmt = parseFloat(form.amount);
    if (!Number.isFinite(numericAmt) || (form.entry_kind !== 'opening_balance' && numericAmt <= 0)) {
      return toast.error('Please enter a valid amount in OMR.');
    }

    setIsSubmitting(true);
    try {
      let receiptUrl: string | null = existingReceiptUrl;
      if (form.receiptFile) {
        const ext = form.receiptFile.name.split('.').pop();
        const filePath = `journal_receipts/ledger_${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage.from('documents').upload(filePath, form.receiptFile, { upsert: true });
        if (upErr) throw upErr;
        receiptUrl = filePath;
      }

      const isCreditSide = form.entry_kind === 'credit' || form.entry_kind === 'contra' || form.entry_kind === 'opening_balance';

      const payload = {
        branch_id: form.branch_id || null,
        entry_date: form.entry_date,
        particular: form.payee_name.trim() || (form.entry_kind === 'opening_balance' ? 'Opening Balance' : form.service_label || 'Ledger Entry'),
        entry_type: isCreditSide ? 'sales' : 'payment',
        entry_kind: form.entry_kind,
        amount: numericAmt,
        employee_name: form.employee_name.trim() || (form.entry_kind === 'contra' ? 'Contra' : null),
        payee_name: form.payee_name.trim() || null,
        service_label: form.service_label.trim() || null,
        description: form.narration.trim() || null,
        remarks: form.remarks.trim() || null,
        customer_cost: parseFloat(form.customer_cost) || 0,
        profit: parseFloat(form.profit) || 0,
        payment_mode: form.payment_mode,
        category: form.service_label.trim().toLowerCase().replace(/\s+/g, '_') || 'general_expense',
        receipt_url: receiptUrl,
        updated_at: new Date().toISOString(),
      };

      if (editingEntryId) {
        const { error } = await (supabase as any).from('general_journal_entries')
          .update(payload)
          .eq('id', editingEntryId);
        if (error) throw error;
        toast.success('Ledger entry updated & running balance recalculated!');
      } else {
        const { error } = await (supabase as any).from('general_journal_entries')
          .insert({
            ...payload,
            recorded_by: profile?.id || null,
          });
        if (error) throw error;
        toast.success(
          form.entry_kind === 'opening_balance'
            ? 'Opening balance saved!'
            : 'Ledger entry added & running balance updated!'
        );
      }

      setIsModalOpen(false);
      setEditingEntryId(null);
      setExistingReceiptUrl(null);
      queryClient.invalidateQueries({ queryKey: ['general_journal_entries'] });
    } catch (err: any) {
      console.error('Save ledger entry error:', err);
      toast.error(err.message || 'Failed to save entry');
    } finally {
      setIsSubmitting(false);
    }
  };

  const deleteMutation = useMutation({
    mutationFn: async (rawId: string) => {
      const { error } = await (supabase as any).from('general_journal_entries').delete().eq('id', rawId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['general_journal_entries'] });
      toast.success('Entry deleted');
    },
    onError: (err: any) => toast.error(err.message || 'Could not delete entry'),
  });

  const handleOpenReceipt = async (filePath: string, titleLabel: string) => {
    const resolved = await resolveDocumentUrl(filePath);
    if (!resolved) {
      toast.error('Could not preview receipt.');
      return;
    }
    setPreviewDoc({ url: resolved, title: titleLabel });
  };

  const handleExportCSV = () => {
    const headers = [
      'Date', 'Employee Name', 'Branch Name', 'Customer / Payee', 'Service',
      'Narration', 'Amount Paid/Debit (OMR)', 'Amount Received/Credit (OMR)',
      'Running Balance (OMR)', 'Customer Cost (OMR)', 'Profit (OMR)', 'Remarks', 'Source'
    ];
    const rows: string[][] = [
      [
        dateRange.from, '', 'Opening Balance', '', '', '', '',
        openingBalance.toFixed(3), openingBalance.toFixed(3), '', '', '', 'Opening'
      ],
      ...visibleRows.map((r) => [
        r.entry_date,
        `"${(r.employee_name || '').replace(/"/g, '""')}"`,
        `"${(r.branch_name || '').replace(/"/g, '""')}"`,
        `"${(r.payee_name || '').replace(/"/g, '""')}"`,
        `"${(r.service_label || '').replace(/"/g, '""')}"`,
        `"${(r.narration || '').replace(/"/g, '""')}"`,
        r.debit > 0 ? r.debit.toFixed(3) : '',
        r.credit > 0 ? r.credit.toFixed(3) : '',
        r.running_balance.toFixed(3),
        r.customer_cost > 0 ? r.customer_cost.toFixed(3) : '',
        r.profit !== 0 ? r.profit.toFixed(3) : '',
        `"${(r.remarks || '').replace(/"/g, '""')}"`,
        r.source,
      ]),
    ];

    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `OSBIC_Payment_Ledger_${format(new Date(), 'yyyy-MM-dd')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Preview of new running balance inside modal
  const previewAmount = parseFloat(form.amount) || 0;
  const previewNextBalance =
    form.entry_kind === 'opening_balance'
      ? previewAmount
      : form.entry_kind === 'debit'
        ? closingBalance - previewAmount
        : closingBalance + previewAmount;

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-card border border-border rounded-2xl p-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
            <FileSpreadsheet size={20} />
          </div>
          <div>
            <h2 className="text-base font-syne font-bold text-foreground flex items-center gap-2 flex-wrap">
              {title}
              {readOnly && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/25 inline-flex items-center gap-1">
                  <Lock size={10} /> HR View (Read-Only)
                </span>
              )}
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Daily Debit, Credit, Contra Transfers &amp; live Running Balance (`Prev + Credit − Debit`) in OMR.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => refetchManual()}
            className="px-3 py-2 rounded-xl bg-muted/50 hover:bg-muted border border-border text-xs font-bold text-foreground inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={13} /> Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            className="px-3 py-2 rounded-xl bg-card hover:bg-muted border border-border text-xs font-bold text-foreground inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download size={13} /> Export Excel/CSV
          </button>
          {!readOnly && (
            <>
              <button
                type="button"
                onClick={() => openModal('opening_balance')}
                className="px-3 py-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-400 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Wallet size={13} /> Opening Balance
              </button>
              <button
                type="button"
                onClick={() => openModal('debit')}
                className="px-4 py-2 rounded-xl bg-primary text-[#0A0F1E] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-primary/90 shadow-md shadow-primary/20 cursor-pointer"
              >
                <Plus size={14} /> Add Ledger Entry
              </button>
            </>
          )}
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-card border border-border">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Opening Balance</span>
            {!readOnly && openingBalanceEntries.length > 0 && (
              <button
                type="button"
                onClick={() => setIsOpeningModalOpen(true)}
                className="text-[10px] font-bold text-indigo-400 hover:text-indigo-300 underline underline-offset-2 cursor-pointer"
              >
                Manage ({openingBalanceEntries.length})
              </button>
            )}
          </div>
          <p className="text-xl font-mono font-black text-foreground mt-1">
            {formatOMR(openingBalance)} <span className="text-xs font-semibold text-muted-foreground">OMR</span>
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-card border border-emerald-500/20">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1">
            <ArrowDownLeft size={12} /> Total Received (Credit)
          </span>
          <p className="text-xl font-mono font-black text-emerald-400 mt-1">
            +{formatOMR(totalCredit)} <span className="text-xs font-semibold opacity-70">OMR</span>
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-card border border-rose-500/20">
          <span className="text-[10px] font-bold uppercase tracking-wider text-rose-400 flex items-center gap-1">
            <ArrowUpRight size={12} /> Total Paid (Debit)
          </span>
          <p className="text-xl font-mono font-black text-rose-400 mt-1">
            −{formatOMR(totalDebit)} <span className="text-xs font-semibold opacity-70">OMR</span>
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-card border border-primary/30">
          <span className="text-[10px] font-bold uppercase tracking-wider text-primary block">Closing / Current Balance</span>
          <p className={`text-xl font-mono font-black mt-1 ${closingBalance < 0 ? 'text-rose-500' : 'text-primary'}`}>
            {formatOMR(closingBalance)} <span className="text-xs font-semibold opacity-70">OMR</span>
          </p>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center gap-2.5 bg-card border border-border rounded-2xl p-3 text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search employee, payee, category, narration, remarks..."
            className="w-full bg-background border border-border rounded-xl pl-9 pr-3 py-2 text-xs text-foreground outline-none focus:border-primary"
          />
        </div>

        <select
          value={selectedBranchId || ''}
          onChange={(e) => setBranch(e.target.value || null)}
          className="bg-background border border-border rounded-xl px-3 py-2 text-xs font-semibold text-foreground"
        >
          <option value="">All Branches</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>

        <select
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value as any)}
          className="bg-background border border-border rounded-xl px-3 py-2 text-xs font-semibold text-foreground"
        >
          <option value="all">All Types</option>
          <option value="debit">Debit (Paid)</option>
          <option value="credit">Credit (Received)</option>
          <option value="contra">Contra / Transfer</option>
        </select>

        <select
          value={timePreset}
          onChange={(e) => setTimePreset(e.target.value as any)}
          className="bg-background border border-border rounded-xl px-3 py-2 text-xs font-semibold text-foreground"
        >
          <option value="today">Today</option>
          <option value="week">This Week</option>
          <option value="month">This Month</option>
          <option value="year">Full Year</option>
          <option value="all">All Time</option>
          <option value="custom">Custom Dates</option>
        </select>

        {timePreset === 'year' && (
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="bg-background border border-border rounded-xl px-3 py-2 text-xs font-bold font-mono text-foreground"
          >
            {availableYears.map((yr) => (
              <option key={yr} value={yr}>{yr}</option>
            ))}
          </select>
        )}

        {timePreset === 'custom' && (
          <div className="flex items-center gap-1.5">
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="bg-background border border-border rounded-xl px-2.5 py-1.5 text-xs text-foreground" />
            <span className="text-muted-foreground">to</span>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="bg-background border border-border rounded-xl px-2.5 py-1.5 text-xs text-foreground" />
          </div>
        )}

        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-muted/40 border border-border cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeAutoSync}
            onChange={(e) => setIncludeAutoSync(e.target.checked)}
            className="rounded border-border accent-primary"
          />
          <span className="font-semibold text-foreground">Include Auto CRM Entries</span>
        </label>
      </div>

      {/* Exact Excel-Style Payment Ledger Table */}
      <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[1150px] text-xs">
            <thead className="bg-sky-500/15 border-b border-border text-[10px] font-bold uppercase tracking-wider text-foreground">
              <tr>
                <th className="py-3 px-3 whitespace-nowrap">Date</th>
                <th className="py-3 px-3 whitespace-nowrap">Employee</th>
                <th className="py-3 px-3 whitespace-nowrap">Branch</th>
                <th className="py-3 px-3">Customer / Payee</th>
                <th className="py-3 px-3">Category</th>
                <th className="py-3 px-3">Narration</th>
                <th className="py-3 px-3 text-right whitespace-nowrap text-rose-400">Paid / Debit</th>
                <th className="py-3 px-3 text-right whitespace-nowrap text-emerald-400">Received / Credit</th>
                <th className="py-3 px-3 text-right whitespace-nowrap text-primary">Running Bal. (OMR)</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Cust. Cost</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Profit</th>
                <th className="py-3 px-3 text-center">Slip</th>
                <th className="py-3 px-3">Remarks</th>
                {!readOnly && (
                  <th className="py-3 px-3 text-center whitespace-nowrap sticky right-0 z-10 bg-card border-l border-border/60 shadow-[-6px_0_12px_-6px_rgba(0,0,0,0.3)]">
                    Actions
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {/* Pinned Opening Balance Row */}
              <tr className="bg-indigo-500/10 font-bold">
                <td className="py-2.5 px-3 font-mono whitespace-nowrap">{dateRange.from === '1970-01-01' ? '—' : dateRange.from}</td>
                <td className="py-2.5 px-3 text-muted-foreground">—</td>
                <td className="py-2.5 px-3" colSpan={5}>Opening Balance</td>
                <td className="py-2.5 px-3 text-right font-mono text-emerald-400">{formatOMR(openingBalance)}</td>
                <td className="py-2.5 px-3 text-right font-mono text-primary">{formatOMR(openingBalance)}</td>
                <td className="py-2.5 px-3" colSpan={4}></td>
                {!readOnly && (
                  <td className="py-2.5 px-3 text-center sticky right-0 z-10 bg-card border-l border-border/60 shadow-[-6px_0_12px_-6px_rgba(0,0,0,0.3)]">
                    {openingBalanceEntries.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setIsOpeningModalOpen(true)}
                        className="p-1.5 rounded-lg text-indigo-400 hover:bg-indigo-500/15 cursor-pointer"
                        title="Manage / edit / delete opening balances"
                      >
                        <Edit2 size={13} />
                      </button>
                    )}
                  </td>
                )}
              </tr>

              {loadingManual ? (
                <tr>
                  <td colSpan={readOnly ? 13 : 14} className="py-12 text-center text-muted-foreground">
                    Loading payment ledger...
                  </td>
                </tr>
              ) : visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={readOnly ? 13 : 14} className="py-12 text-center text-muted-foreground">
                    No ledger entries found for this filter.
                  </td>
                </tr>
              ) : (
                visibleRows.map((row) => (
                  <tr
                    key={row.id}
                    className={`hover:bg-muted/20 transition-colors ${
                      row.entry_kind === 'opening_balance'
                        ? 'bg-indigo-500/10 font-semibold'
                        : row.entry_kind === 'contra'
                          ? 'bg-sky-500/[0.04]'
                          : ''
                    }`}
                  >
                    <td className="py-2.5 px-3 font-mono whitespace-nowrap text-muted-foreground">{row.entry_date}</td>
                    <td className="py-2.5 px-3 font-semibold text-foreground whitespace-nowrap">
                      {row.entry_kind === 'opening_balance' ? (
                        <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-400 text-[10px] font-bold uppercase inline-flex items-center gap-1">
                          <Wallet size={10} /> Opening
                        </span>
                      ) : row.entry_kind === 'contra' ? (
                        <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-400 text-[10px] font-bold uppercase inline-flex items-center gap-1">
                          <ArrowLeftRight size={10} /> Contra
                        </span>
                      ) : (
                        row.employee_name || '—'
                      )}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-foreground">{row.branch_name}</td>
                    <td className="py-2.5 px-3 font-medium text-foreground max-w-[200px] truncate" title={row.payee_name}>
                      {row.payee_name || '—'}
                      {row.is_auto && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-muted text-muted-foreground uppercase">
                          {row.source}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-muted-foreground whitespace-nowrap">{row.service_label || '—'}</td>
                    <td className="py-2.5 px-3 text-muted-foreground max-w-[200px] truncate" title={row.narration}>{row.narration || '—'}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-400 whitespace-nowrap">
                      {row.debit > 0 ? formatOMR(row.debit) : ''}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-400 whitespace-nowrap">
                      {row.credit > 0 ? formatOMR(row.credit) : ''}
                    </td>
                    <td className={`py-2.5 px-3 text-right font-mono font-black whitespace-nowrap ${row.running_balance < 0 ? 'text-rose-500' : 'text-foreground'}`}>
                      {formatOMR(row.running_balance)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-muted-foreground whitespace-nowrap">
                      {row.customer_cost > 0 ? formatOMR(row.customer_cost) : ''}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-emerald-500 whitespace-nowrap">
                      {row.profit !== 0 ? formatOMR(row.profit) : ''}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      {row.receipt_url ? (
                        <button
                          type="button"
                          onClick={() => handleOpenReceipt(row.receipt_url!, `Slip · ${row.payee_name || row.entry_date}`)}
                          className="p-1.5 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary inline-flex items-center gap-1 text-[10px] font-bold cursor-pointer"
                        >
                          <Eye size={12} /> View
                        </button>
                      ) : (
                        <span className="text-muted-foreground/40">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-muted-foreground max-w-[160px] truncate" title={row.remarks}>{row.remarks || '—'}</td>
                    {!readOnly && (
                      <td className="py-2.5 px-3 text-center whitespace-nowrap sticky right-0 z-10 bg-card border-l border-border/50 shadow-[-6px_0_12px_-6px_rgba(0,0,0,0.25)]">
                        {!row.is_auto && row.rawId && (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(row)}
                              className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10 cursor-pointer"
                              title="Edit entry"
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (window.confirm('Delete this ledger entry?')) {
                                  deleteMutation.mutate(row.rawId!);
                                }
                              }}
                              className="p-1.5 rounded-lg text-muted-foreground hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                              title="Delete manual entry"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Ledger Entry Modal */}
      {!readOnly && isModalOpen && (
        <div
          className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setIsModalOpen(false)}
        >
          <form
            onSubmit={handleSaveEntry}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl bg-card border border-border rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
          >
            <div className="px-6 py-4 border-b border-border bg-muted/20 flex items-center justify-between">
              <div>
                <h3 className="text-base font-syne font-bold text-foreground">
                  {editingEntryId ? 'Edit Payment Ledger Entry' : 'Add Payment Ledger Entry'}
                </h3>
                <p className="text-[11px] text-muted-foreground">Updates Debit / Credit and live Running Balance automatically.</p>
              </div>
              <button type="button" onClick={() => setIsModalOpen(false)} className="p-2 rounded-xl hover:bg-muted text-muted-foreground cursor-pointer">
                <X size={16} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              {/* Entry Kind Selector */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {([
                  { key: 'debit', label: 'Paid / Debit', cls: 'bg-rose-500/15 border-rose-500/40 text-rose-400' },
                  { key: 'credit', label: 'Received / Credit', cls: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400' },
                  { key: 'contra', label: 'Contra / Transfer', cls: 'bg-sky-500/15 border-sky-500/40 text-sky-400' },
                  { key: 'opening_balance', label: 'Opening Bal.', cls: 'bg-indigo-500/15 border-indigo-500/40 text-indigo-400' },
                ] as const).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        entry_kind: opt.key,
                        employee_name: opt.key === 'contra' ? 'Contra' : prev.employee_name === 'Contra' ? '' : prev.employee_name,
                        service_label:
                          opt.key === 'contra'
                            ? 'Internal Transfer'
                            : opt.key === 'opening_balance'
                              ? 'Opening Balance'
                              : prev.service_label,
                      }))
                    }
                    className={`py-2 px-2 rounded-xl border text-[11px] font-bold transition-all cursor-pointer ${form.entry_kind === opt.key ? opt.cls : 'bg-background border-border text-muted-foreground hover:text-foreground'
                      }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={form.entry_date}
                    onChange={(e) => setForm({ ...form, entry_date: e.target.value })}
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1">Branch *</label>
                  <select
                    value={form.branch_id}
                    onChange={(e) => setForm({ ...form, branch_id: e.target.value })}
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground"
                  >
                    <option value="">All / Cash</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              {form.entry_kind !== 'opening_balance' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1">Employee Name</label>
                    <input
                      list="ledger-staff-list"
                      value={form.employee_name}
                      onChange={(e) => setForm({ ...form, employee_name: e.target.value })}
                      placeholder="Select staff or type Contra"
                      className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground"
                    />
                    <datalist id="ledger-staff-list">
                      <option value="Contra" />
                      {staffList.map((s: any) => (
                        <option key={s.id} value={s.full_name} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1">Customer / Payee *</label>
                    <input
                      type="text"
                      required
                      value={form.payee_name}
                      onChange={(e) => setForm({ ...form, payee_name: e.target.value })}
                      placeholder="e.g. Funding of preloaded Card / Deposit"
                      className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1">
                    {form.entry_kind === 'opening_balance' ? 'Opening Balance (OMR) *' : 'Amount (OMR) *'}
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    required
                    value={form.amount}
                    onChange={(e) => {
                      const nextAmt = e.target.value;
                      const amtNum = parseFloat(nextAmt);
                      const costNum = parseFloat(form.customer_cost);
                      const nextProfit =
                        Number.isFinite(amtNum) && Number.isFinite(costNum) && costNum > 0
                          ? (amtNum - costNum).toFixed(3)
                          : form.profit;
                      setForm({ ...form, amount: nextAmt, profit: nextProfit });
                    }}
                    placeholder="0.000"
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 font-mono font-bold text-sm text-foreground"
                  />
                  {form.entry_kind === 'opening_balance' && (
                    <p className="text-[11px] text-indigo-400/90 mt-1.5 leading-relaxed">
                      Resets the running balance from this date forward (it does not add to earlier opening balances). Use the 1st of a month (e.g. 2027-01-01) for a monthly opening balance.
                    </p>
                  )}
                </div>
                {form.entry_kind !== 'opening_balance' && (
                  <div>
                    <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1">Category</label>
                    <input
                      list="ledger-service-presets"
                      value={form.service_label}
                      onChange={(e) => setForm({ ...form, service_label: e.target.value })}
                      placeholder="e.g. Govt Fee, Internal Transfer"
                      className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground"
                    />
                    <datalist id="ledger-service-presets">
                      {SERVICE_PRESETS.map((sp) => (
                        <option key={sp} value={sp} />
                      ))}
                    </datalist>
                  </div>
                )}
              </div>

              {/* Live Running Balance Preview */}
              <div className="p-3 rounded-xl bg-muted/30 border border-border flex items-center justify-between text-[11px]">
                <span className="text-muted-foreground">
                  Current Balance: <strong className="font-mono text-foreground">{formatOMR(closingBalance)} OMR</strong>
                </span>
                <span className="text-muted-foreground">
                  New Balance:{' '}
                  <strong className={`font-mono ${previewNextBalance < 0 ? 'text-rose-400' : 'text-primary'}`}>
                    {formatOMR(previewNextBalance)} OMR
                  </strong>
                </span>
              </div>

              {form.entry_kind !== 'opening_balance' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1">
                        Actual Cost / Govt Fee (Optional)
                      </label>
                      <input
                        type="number"
                        step="0.001"
                        value={form.customer_cost}
                        onChange={(e) => {
                          const nextCost = e.target.value;
                          const costNum = parseFloat(nextCost);
                          const amtNum = parseFloat(form.amount);
                          const nextProfit =
                            nextCost.trim() === '' || !Number.isFinite(costNum) || costNum <= 0
                              ? ''
                              : Number.isFinite(amtNum)
                                ? (amtNum - costNum).toFixed(3)
                                : '';
                          setForm({ ...form, customer_cost: nextCost, profit: nextProfit });
                        }}
                        placeholder="0.000"
                        className="w-full bg-background border border-border rounded-xl px-3 py-2 font-mono text-foreground"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1">
                        Profit (Auto: Amount − Cost)
                      </label>
                      <input
                        type="number"
                        step="0.001"
                        value={form.profit}
                        onChange={(e) => setForm({ ...form, profit: e.target.value })}
                        placeholder="0.000"
                        className="w-full bg-background border border-border rounded-xl px-3 py-2 font-mono font-bold text-emerald-400"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1">Narration</label>
                    <input
                      type="text"
                      value={form.narration}
                      onChange={(e) => setForm({ ...form, narration: e.target.value })}
                      placeholder="Short description / invoice / ref number"
                      className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1">Remarks</label>
                      <input
                        type="text"
                        value={form.remarks}
                        onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                        placeholder="Optional remarks"
                        className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1 flex items-center gap-1">
                        <Paperclip size={11} /> Attach Receipt / Slip
                      </label>
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        onChange={(e) => setForm({ ...form, receiptFile: e.target.files?.[0] || null })}
                        className="w-full bg-background border border-border rounded-xl px-2.5 py-1.5 text-[11px] text-foreground"
                      />
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="px-6 py-4 border-t border-border bg-muted/10 flex justify-end gap-2">
              <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 rounded-xl text-xs font-bold text-muted-foreground hover:bg-muted cursor-pointer">
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2 rounded-xl bg-primary text-[#0A0F1E] text-xs font-bold flex items-center gap-1.5 hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                <span>{isSubmitting ? 'Saving...' : editingEntryId ? 'Update Entry' : 'Save to Ledger'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Manage Opening Balances Modal */}
      {isOpeningModalOpen && (
        <div className="fixed inset-0 z-[105] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-border flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-foreground">Manage Opening Balances</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Each entry resets the balance from its date forward. Edit or delete any accidental entry.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsOpeningModalOpen(false)}
                className="p-1.5 rounded-lg text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 max-h-[60vh] overflow-y-auto space-y-2.5">
              {openingBalanceEntries.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">
                  No opening balance entries saved yet.
                </p>
              ) : (
                openingBalanceEntries.map((anchor) => (
                  <div
                    key={anchor.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-background border border-border"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-indigo-400">{anchor.entry_date}</span>
                        <span className="text-[11px] text-muted-foreground">· {anchor.branch_name}</span>
                      </div>
                      <p className="font-mono text-sm font-black text-foreground mt-0.5">
                        {formatOMR(anchor.amount)} <span className="text-xs font-semibold text-muted-foreground">OMR</span>
                      </p>
                      {anchor.remarks && (
                        <p className="text-[11px] text-muted-foreground truncate mt-0.5">{anchor.remarks}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditOpeningBalance(anchor)}
                        className="p-2 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10 cursor-pointer"
                        title="Edit opening balance"
                      >
                        <Edit2 size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Delete opening balance of ${formatOMR(anchor.amount)} OMR (${anchor.entry_date})?`)) {
                            deleteMutation.mutate(anchor.rawId);
                          }
                        }}
                        className="p-2 rounded-lg text-muted-foreground hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                        title="Delete opening balance"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-border bg-muted/10 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsOpeningModalOpen(false);
                  openModal('opening_balance');
                }}
                className="px-3.5 py-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-400 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={13} /> Add Opening Balance
              </button>
              <button
                type="button"
                onClick={() => setIsOpeningModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-muted-foreground hover:bg-muted cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <DocumentPreviewModal
        isOpen={Boolean(previewDoc)}
        url={previewDoc?.url || null}
        title={previewDoc?.title || 'Receipt Preview'}
        onClose={() => setPreviewDoc(null)}
      />
    </div>
  );
};
