import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Globe, Crown, Plane, DollarSign, Users, Building2, TrendingUp,
  FileText, CheckCircle2, AlertTriangle, AlertCircle,
  Calendar, Search, Filter, ArrowUpRight, Clock, MapPin,
  Download, RefreshCw, ChevronRight, Eye, MessageSquare, Phone,
  FileSpreadsheet, Receipt, ArrowRight, ShieldCheck, Wallet
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { format, startOfWeek, endOfWeek, startOfMonth, endOfMonth } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useBranch } from '../../contexts/BranchContext';
import { downloadInvoice, downloadReceipt } from '../../utils/invoiceGenerator';

export default function MigrateReportDashboard() {
  const navigate = useNavigate();
  const { branches } = useBranch();
  const isAdmin = window.location.pathname.startsWith('/admin');
  const basePath = isAdmin ? '/admin' : '/employee';

  const [activeTab, setActiveTab] = useState<'all' | 'golden' | 'global' | 'attribution'>('all');
  const [timePreset, setTimePreset] = useState<'all' | 'month' | 'week' | 'today'>('month');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'paid' | 'partial' | 'unpaid'>('all');

  const openWhatsApp = (phone?: string, name?: string, jobCode?: string, dueAmount?: number) => {
    if (!phone) {
      toast.error('No phone number available');
      return;
    }
    let cleanPhone = phone.replace(/\D/g, '');
    if (!cleanPhone) {
      toast.error('Invalid phone number');
      return;
    }
    if (cleanPhone.startsWith('00')) cleanPhone = cleanPhone.slice(2);
    if (cleanPhone.length === 8) cleanPhone = '968' + cleanPhone;
    else if (cleanPhone.length === 9 && cleanPhone.startsWith('0')) cleanPhone = '968' + cleanPhone.slice(1);

    const message = (dueAmount && dueAmount > 0)
      ? encodeURIComponent(`Dear ${name || 'Client'},\nThis is a friendly reminder from OSBIC Accounts regarding Job ${jobCode || ''}.\nOutstanding Balance: ${dueAmount.toFixed(3)} OMR.\nPlease contact us to arrange final payment.\nThank you!`)
      : encodeURIComponent(`Hello ${name || 'Sir/Madam'},\nGreeting from OSBIC Accounts regarding Job ${jobCode || ''}.\nYour file details and payment receipts are available. Please let us know if you need any assistance.\nThank you!`);

    window.open(`https://api.whatsapp.com/send?phone=${cleanPhone}&text=${message}`, '_blank', 'noopener,noreferrer');
  };

  // Fetch all Migrate division jobs
  const { data: allJobs = [], isLoading, refetch, isRefetching } = useQuery({
    queryKey: ['admin_migrate_reports'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('jobs')
        .select(`
          *,
          client:profiles!client_id(full_name, company_name, phone, whatsapp, email),
          branch:branches!branch_id(name),
          sales_rep:profiles!sales_employee_id(full_name, branch_id, branches:branch_id(name)),
          ops_rep:profiles!ops_employee_id(full_name),
          service:services!service_id(name_en, name_ar)
        `)
        .or('migrate_category.in.(golden_visa,global_visa),golden_route.not.is.null,visa_category.not.is.null')
        .order('created_at', { ascending: false });

      if (error) {
        console.warn('Fallback fetching migrate jobs:', error);
        const { data: fallbackData } = await supabase
          .from('jobs')
          .select(`
            *,
            client:profiles!client_id(full_name, company_name, phone, email),
            branch:branches!branch_id(name),
            sales_rep:profiles!sales_employee_id(full_name, branch_id, branches:branch_id(name)),
            service:services!service_id(name_en, name_ar)
          `)
          .order('created_at', { ascending: false })
          .limit(100);

        return (fallbackData || []).filter((j: any) =>
          j.migrate_category ||
          (j.service?.name_en || '').toLowerCase().includes('golden') ||
          (j.service?.name_en || '').toLowerCase().includes('tourist') ||
          (j.service?.name_en || '').toLowerCase().includes('visa')
        );
      }

      return data || [];
    }
  });

  // Filter by Timeframe, Search, and Branch
  const filteredJobs = useMemo(() => {
    return allJobs.filter((job: any) => {
      // Branch filter
      if (selectedBranchId) {
        const matchesBranch = job.branch_id === selectedBranchId || job.sales_rep?.branch_id === selectedBranchId;
        if (!matchesBranch) return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const clientName = (job.client?.full_name || '').toLowerCase();
        const clientPhone = (job.client?.phone || '').toLowerCase();
        const jobCode = (job.job_code || '').toLowerCase();
        const country = (job.destination_country || '').toLowerCase();
        const route = (job.golden_route || '').toLowerCase();
        if (!clientName.includes(query) && !clientPhone.includes(query) && !jobCode.includes(query) && !country.includes(query) && !route.includes(query)) {
          return false;
        }
      }

      // Payment filter
      if (paymentFilter !== 'all') {
        const total = Number(job.total_fee) || 0;
        const paid = Number(job.advance_amount) || 0;
        const due = Math.max(0, Number(job.remaining_amount) || (total - paid));
        if (paymentFilter === 'paid' && (due > 0 || paid === 0)) return false;
        if (paymentFilter === 'partial' && (paid === 0 || due === 0)) return false;
        if (paymentFilter === 'unpaid' && paid > 0) return false;
      }

      // Timeframe filter
      if (timePreset === 'all') return true;

      const created = new Date(job.created_at);
      const now = new Date();

      if (timePreset === 'today') {
        return created.toDateString() === now.toDateString();
      }
      if (timePreset === 'week') {
        const start = startOfWeek(now, { weekStartsOn: 1 });
        const end = endOfWeek(now, { weekStartsOn: 1 });
        return created >= start && created <= end;
      }
      if (timePreset === 'month') {
        const start = startOfMonth(now);
        const end = endOfMonth(now);
        return created >= start && created <= end;
      }

      return true;
    });
  }, [allJobs, timePreset, searchQuery, selectedBranchId, paymentFilter]);

  // Golden vs Global datasets
  const goldenJobs = useMemo(() => {
    return filteredJobs.filter((j: any) =>
      j.migrate_category === 'golden_visa' ||
      j.golden_route ||
      (j.service?.name_en || '').toLowerCase().includes('golden')
    );
  }, [filteredJobs]);

  const globalJobs = useMemo(() => {
    return filteredJobs.filter((j: any) =>
      j.migrate_category === 'global_visa' ||
      j.visa_category ||
      (!goldenJobs.includes(j) && (
        (j.service?.name_en || '').toLowerCase().includes('tourist') ||
        (j.service?.name_en || '').toLowerCase().includes('schengen')
      ))
    );
  }, [filteredJobs, goldenJobs]);

  // High-level Financial KPIs
  const totalBilled = filteredJobs.reduce((sum, j) => sum + (Number(j.total_fee) || 0), 0);
  const totalVerifiedPaid = filteredJobs.reduce((sum, j) => sum + (Number(j.advance_amount) || 0), 0);
  const totalOutstanding = filteredJobs.reduce((sum, j) => sum + Math.max(0, Number(j.remaining_amount) || 0), 0);

  const goldenBilled = goldenJobs.reduce((sum, j) => sum + (Number(j.total_fee) || 0), 0);
  const goldenPaid = goldenJobs.reduce((sum, j) => sum + (Number(j.advance_amount) || 0), 0);
  const goldenDue = goldenJobs.reduce((sum, j) => sum + Math.max(0, Number(j.remaining_amount) || 0), 0);

  const globalBilled = globalJobs.reduce((sum, j) => sum + (Number(j.total_fee) || 0), 0);
  const globalPaid = globalJobs.reduce((sum, j) => sum + (Number(j.advance_amount) || 0), 0);
  const globalDue = globalJobs.reduce((sum, j) => sum + Math.max(0, Number(j.remaining_amount) || 0), 0);

  // Status segmentation
  const paidInFullJobs = filteredJobs.filter((j: any) => {
    const total = Number(j.total_fee) || 0;
    const paid = Number(j.advance_amount) || 0;
    return total > 0 && paid >= total;
  });
  const partialJobs = filteredJobs.filter((j: any) => {
    const total = Number(j.total_fee) || 0;
    const paid = Number(j.advance_amount) || 0;
    const due = Math.max(0, Number(j.remaining_amount) || (total - paid));
    return paid > 0 && due > 0;
  });
  const unpaidJobs = filteredJobs.filter((j: any) => (Number(j.advance_amount) || 0) === 0);

  const collectionRate = totalBilled > 0 ? ((totalVerifiedPaid / totalBilled) * 100).toFixed(1) : '0';

  // Lead Attribution & Branch Referral Aggregation
  const attributionData = useMemo(() => {
    const sources: Record<string, { count: number; revenue: number; jobs: any[] }> = {
      social_ads: { count: 0, revenue: 0, jobs: [] },
      reference: { count: 0, revenue: 0, jobs: [] },
      branch_walkin: { count: 0, revenue: 0, jobs: [] },
      direct: { count: 0, revenue: 0, jobs: [] }
    };

    const branchReferrals: Record<string, { branchName: string; count: number; revenue: number; staffNames: Set<string> }> = {};

    filteredJobs.forEach((j: any) => {
      const src = j.lead_source_type || 'social_ads';
      if (!sources[src]) {
        sources[src] = { count: 0, revenue: 0, jobs: [] };
      }
      sources[src].count += 1;
      sources[src].revenue += Number(j.total_fee) || 0;
      sources[src].jobs.push(j);

      // Track Referring Branch
      const bName = j.sales_rep?.branches?.name || j.branch?.name || 'Central Migrate Office';
      if (!branchReferrals[bName]) {
        branchReferrals[bName] = { branchName: bName, count: 0, revenue: 0, staffNames: new Set() };
      }
      branchReferrals[bName].count += 1;
      branchReferrals[bName].revenue += Number(j.total_fee) || 0;
      if (j.sales_rep?.full_name) {
        branchReferrals[bName].staffNames.add(j.sales_rep.full_name);
      }
    });

    return {
      sources,
      branchReferrals: Object.values(branchReferrals)
    };
  }, [filteredJobs]);

  // Export Sales Report to CSV
  const handleExportCSV = () => {
    if (filteredJobs.length === 0) {
      toast.error('No sales records to export');
      return;
    }

    const headers = [
      'Job Code',
      'Date',
      'Client / Investor',
      'Phone',
      'Category',
      'Route / Destination',
      'Referring Branch',
      'Sales Representative',
      'Total Billed (OMR)',
      'Collected Paid (OMR)',
      'Balance Due (OMR)',
      'Payment Status'
    ];

    const rows = filteredJobs.map((j: any) => {
      const isGolden = j.migrate_category === 'golden_visa' || j.golden_route;
      const category = isGolden ? 'Golden Visa' : 'Global Tourist Visa';
      const detail = isGolden
        ? (j.golden_route ? j.golden_route.replace(/_/g, ' ') : 'Golden Investor')
        : (j.destination_country || 'Global Tourist');

      const total = Number(j.total_fee) || 0;
      const paid = Number(j.advance_amount) || 0;
      const due = Math.max(0, Number(j.remaining_amount) || (total - paid));
      let status = 'Unpaid';
      if (paid >= total && total > 0) status = 'Paid in Full';
      else if (paid > 0) status = 'Partial Deposit';

      return [
        `"${j.job_code || ''}"`,
        `"${j.created_at ? format(new Date(j.created_at), 'yyyy-MM-dd') : ''}"`,
        `"${(j.client?.full_name || 'Client').replace(/"/g, '""')}"`,
        `"${j.client?.phone || ''}"`,
        `"${category}"`,
        `"${detail.replace(/"/g, '""')}"`,
        `"${(j.sales_rep?.branches?.name || j.branch?.name || 'Central Migrate Office').replace(/"/g, '""')}"`,
        `"${(j.sales_rep?.full_name || '').replace(/"/g, '""')}"`,
        total.toFixed(3),
        paid.toFixed(3),
        due.toFixed(3),
        `"${status}"`
      ].join(',');
    });

    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `OSBIC_Migrate_Sales_Report_${format(new Date(), 'yyyyMMdd_HHmm')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Sales report exported to CSV');
  };

  const renderPaymentBadge = (total: number, paid: number, due: number) => {
    if (total > 0 && paid >= total) {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
          Paid in Full
        </span>
      );
    }
    if (paid > 0) {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/15 text-amber-400 border border-amber-500/30">
          Deposit ({paid.toFixed(3)})
        </span>
      );
    }
    return (
      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-500/15 text-rose-400 border border-rose-500/30">
        Unpaid
      </span>
    );
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-500 via-yellow-400 to-sky-400 flex items-center justify-center text-slate-950 font-black shadow-lg shadow-amber-500/10 shrink-0">
            <Globe size={26} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-400">
                FINANCIAL & SALES REPORT
              </span>
              <span className="text-xs text-muted-foreground">OSBIC Migrate Division</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-syne font-bold text-foreground mt-0.5">
              OSBIC Migrate • Sales & Revenue Reports
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={handleExportCSV}
          className="px-4 py-2.5 rounded-2xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold flex items-center gap-2 shadow-md shadow-primary/20 transition-all active:scale-95 self-start sm:self-auto"
          title="Export Filtered Sales Report to CSV"
        >
          <Download size={15} />
          <span>Export Sales CSV</span>
        </button>
      </div>

      {/* Control Bar: Timeframe, Search, and Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-card border border-border p-4 rounded-3xl shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          {/* Branch Filter */}
          <div className="flex items-center gap-1.5 bg-muted/40 border border-border px-3 py-1.5 rounded-2xl text-xs">
            <Building2 size={13} className="text-muted-foreground shrink-0" />
            <select
              value={selectedBranchId || ''}
              onChange={(e) => setSelectedBranchId(e.target.value ? e.target.value : null)}
              className="bg-transparent font-bold text-foreground focus:outline-none cursor-pointer pr-1 text-xs"
            >
              <option value="" className="bg-[#0A0F1E] text-foreground">All Branches</option>
              {branches.map(b => (
                <option key={b.id} value={b.id} className="bg-[#0A0F1E] text-foreground">
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          {/* Timeframe Presets */}
          <div className="bg-muted/40 border border-border p-1 rounded-2xl flex items-center gap-1 text-xs font-semibold">
            {(['month', 'week', 'today', 'all'] as const).map((preset) => (
              <button
                key={preset}
                onClick={() => setTimePreset(preset)}
                className={`px-3 py-1.5 rounded-xl capitalize transition-all ${
                  timePreset === preset
                    ? 'bg-primary text-primary-foreground font-black shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {preset === 'all' ? 'All Time' : preset}
              </button>
            ))}
          </div>

          {/* Payment Status Quick Filter */}
          <div className="flex items-center gap-1 bg-muted/40 border border-border p-1 rounded-2xl text-xs font-semibold">
            {[
              { id: 'all', label: 'All Payments' },
              { id: 'paid', label: 'Paid in Full' },
              { id: 'partial', label: 'Partial Deposit' },
              { id: 'unpaid', label: 'Unpaid / Due' }
            ].map((pf) => (
              <button
                key={pf.id}
                onClick={() => setPaymentFilter(pf.id as any)}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] transition-all ${
                  paymentFilter === pf.id
                    ? 'bg-card text-foreground font-bold shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {pf.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Search Box */}
          <div className="relative min-w-[220px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search investor, code, country..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-background border border-border rounded-xl pl-9 pr-3 py-1.5 text-xs text-foreground focus:border-primary outline-none"
            />
          </div>

          <button
            onClick={() => refetch()}
            className="p-2.5 rounded-xl border border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
            title="Refresh Data"
          >
            <RefreshCw size={15} className={isRefetching ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* 4 Financial Sales KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total Migrate Division Billed */}
        <div className="bg-card border border-border/70 rounded-3xl p-5 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-[10px] font-black uppercase tracking-widest text-primary">Total Migrate Billed</span>
            <DollarSign size={16} className="text-primary" />
          </div>
          <p className="text-2xl font-mono font-bold text-foreground">
            {totalBilled.toFixed(3)} <span className="text-xs font-normal opacity-50">OMR</span>
          </p>
          <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1 border-t border-border/50">
            <span className="text-emerald-400 font-semibold">Collected: {totalVerifiedPaid.toFixed(3)}</span>
            <span className="text-amber-400 font-semibold">Due: {totalOutstanding.toFixed(3)}</span>
          </div>
        </div>

        {/* Card 2: Golden Visa Sales */}
        <div className="bg-card border border-amber-500/30 rounded-3xl p-5 shadow-sm space-y-2 bg-amber-500/[0.02]">
          <div className="flex items-center justify-between text-amber-400">
            <span className="text-[10px] font-black uppercase tracking-widest">Golden Visa Sales</span>
            <Crown size={16} />
          </div>
          <p className="text-2xl font-mono font-bold text-amber-400">
            {goldenBilled.toFixed(3)} <span className="text-xs font-normal opacity-50">OMR</span>
          </p>
          <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1 border-t border-border/50">
            <span>{goldenJobs.length} Investor Files</span>
            <span className="text-amber-400 font-semibold">Due: {goldenDue.toFixed(3)}</span>
          </div>
        </div>

        {/* Card 3: Global Tourist Visa Sales */}
        <div className="bg-card border border-sky-500/30 rounded-3xl p-5 shadow-sm space-y-2 bg-sky-500/[0.02]">
          <div className="flex items-center justify-between text-sky-400">
            <span className="text-[10px] font-black uppercase tracking-widest">Global Tourist Visas</span>
            <Plane size={16} />
          </div>
          <p className="text-2xl font-mono font-bold text-sky-400">
            {globalBilled.toFixed(3)} <span className="text-xs font-normal opacity-50">OMR</span>
          </p>
          <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1 border-t border-border/50">
            <span>{globalJobs.length} Travel Files</span>
            <span className="text-sky-400 font-semibold">Due: {globalDue.toFixed(3)}</span>
          </div>
        </div>

        {/* Card 4: Collection Rate & Status */}
        <div className="bg-card border border-emerald-500/30 rounded-3xl p-5 shadow-sm space-y-2 bg-emerald-500/[0.02]">
          <div className="flex items-center justify-between text-emerald-400">
            <span className="text-[10px] font-black uppercase tracking-widest">Collection Rate</span>
            <ShieldCheck size={16} />
          </div>
          <p className="text-2xl font-mono font-bold text-emerald-400">
            {collectionRate}%
          </p>
          <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1 border-t border-border/50">
            <span>{paidInFullJobs.length} Paid Full</span>
            <span className="text-rose-400 font-semibold">{unpaidJobs.length} Unpaid</span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-border flex items-center justify-between gap-4 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1 sm:gap-4 shrink-0">
          {[
            { id: 'all', label: `All Sales & Revenue (${filteredJobs.length})`, icon: FileSpreadsheet },
            { id: 'golden', label: `Golden Visa Sales (${goldenJobs.length})`, icon: Crown },
            { id: 'global', label: `Global Visas Sales (${globalJobs.length})`, icon: Plane },
            { id: 'attribution', label: 'Lead & Branch Attribution', icon: TrendingUp }
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`pb-3 px-3 text-xs sm:text-sm font-bold uppercase tracking-wider border-b-2 flex items-center gap-2 transition-all whitespace-nowrap ${
                  isActive
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon size={15} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: ALL MIGRATE SALES DETAILS */}
      {activeTab === 'all' && (
        <div className="space-y-4">
          <div className="bg-card border border-border rounded-3xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[1000px]">
                <thead>
                  <tr className="border-b border-border bg-muted/20 text-[10px] font-black text-muted-foreground uppercase tracking-widest">
                    <th className="px-5 py-4">Job Code & Date</th>
                    <th className="px-5 py-4">Client / Investor</th>
                    <th className="px-5 py-4">Division Category</th>
                    <th className="px-5 py-4">Origin / Route</th>
                    <th className="px-5 py-4">Referring Branch</th>
                    <th className="px-5 py-4 text-right">Billed (OMR)</th>
                    <th className="px-5 py-4 text-right">Collected (OMR)</th>
                    <th className="px-5 py-4 text-right">Balance Due</th>
                    <th className="px-5 py-4 text-center">Status</th>
                    <th className="px-5 py-4 text-center">Receipt & Invoice</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-xs">
                  {filteredJobs.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-5 py-12 text-center text-muted-foreground">
                        No sales transactions recorded in this timeframe or matching criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredJobs.map((job: any) => {
                      const isGolden = job.migrate_category === 'golden_visa' || job.golden_route;
                      const total = Number(job.total_fee) || 0;
                      const paid = Number(job.advance_amount) || 0;
                      const due = Math.max(0, Number(job.remaining_amount) || (total - paid));
                      const branchName = job.sales_rep?.branches?.name || job.branch?.name || 'Central Desk';

                      return (
                        <tr key={job.id} className="hover:bg-muted/10 transition-colors group">
                          <td className="px-5 py-4">
                            <span
                              onClick={() => navigate(`${basePath}/jobs/${job.id}`)}
                              className="font-mono font-bold text-primary group-hover:underline cursor-pointer block"
                            >
                              {job.job_code}
                            </span>
                            <span className="text-[10px] text-muted-foreground font-mono">
                              {job.created_at ? format(new Date(job.created_at), 'dd MMM yyyy') : '-'}
                            </span>
                          </td>
                          <td className="px-5 py-4">
                            <div className="font-bold text-foreground">{job.client?.full_name || 'Client'}</div>
                            <div className="text-[10px] text-muted-foreground flex items-center gap-1.5 mt-0.5">
                              <span>{job.client?.phone || '-'}</span>
                              {job.client?.phone && (
                                <button
                                  type="button"
                                  onClick={() => openWhatsApp(job.client?.whatsapp || job.client?.phone, job.client?.full_name, job.job_code, due)}
                                  className="p-1 rounded bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20"
                                  title="WhatsApp Reminder / Inquiry"
                                >
                                  <MessageSquare size={11} />
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="px-5 py-4">
                            {isGolden ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-400">
                                <Crown size={12} /> Golden Visa
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-400">
                                <Plane size={12} /> Global Tourist
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-4">
                            <span className="text-foreground font-semibold capitalize">
                              {isGolden
                                ? (job.golden_route ? job.golden_route.replace(/_/g, ' ') : 'Investor Desk')
                                : (job.destination_country || 'Europe / Schengen')}
                            </span>
                          </td>
                          <td className="px-5 py-4">
                            <div className="text-foreground font-semibold">{branchName}</div>
                            <div className="text-[10px] text-muted-foreground">{job.sales_rep?.full_name || 'Direct'}</div>
                          </td>
                          <td className="px-5 py-4 text-right font-mono font-bold text-foreground">
                            {total.toFixed(3)}
                          </td>
                          <td className="px-5 py-4 text-right font-mono font-bold text-emerald-400">
                            {paid.toFixed(3)}
                          </td>
                          <td className="px-5 py-4 text-right font-mono font-bold text-amber-400">
                            {due.toFixed(3)}
                          </td>
                          <td className="px-5 py-4 text-center">
                            {renderPaymentBadge(total, paid, due)}
                          </td>
                          <td className="px-5 py-4 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => downloadInvoice(job, 'full', 'view')}
                                className="p-1.5 rounded-lg bg-card border border-border hover:bg-muted text-muted-foreground hover:text-foreground text-[10px] font-semibold flex items-center gap-1"
                                title="View Tax Invoice"
                              >
                                <FileText size={12} />
                                <span>Invoice</span>
                              </button>
                              {paid > 0 && (
                                <button
                                  type="button"
                                  onClick={() => downloadReceipt(job)}
                                  className="p-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 hover:bg-emerald-500/20 text-emerald-400 text-[10px] font-semibold flex items-center gap-1"
                                  title="Download Payment Receipt"
                                >
                                  <Receipt size={12} />
                                  <span>Receipt</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: GOLDEN VISA SALES REGISTER */}
      {activeTab === 'golden' && (
        <div className="space-y-4">
          <div className="bg-card border border-amber-500/30 rounded-3xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[950px]">
                <thead>
                  <tr className="border-b border-border bg-amber-500/[0.04] text-[10px] font-black text-muted-foreground uppercase tracking-widest">
                    <th className="px-5 py-4">Job Code & Date</th>
                    <th className="px-5 py-4">Investor Name</th>
                    <th className="px-5 py-4">Qualifying Route</th>
                    <th className="px-5 py-4">Referring Branch</th>
                    <th className="px-5 py-4 text-right">Fee (OMR)</th>
                    <th className="px-5 py-4 text-right">Deposit Paid (OMR)</th>
                    <th className="px-5 py-4 text-right">Due Balance</th>
                    <th className="px-5 py-4 text-center">Payment Status</th>
                    <th className="px-5 py-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-xs">
                  {goldenJobs.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-5 py-12 text-center text-muted-foreground">
                        No Golden Visa investor sales recorded in this timeframe.
                      </td>
                    </tr>
                  ) : (
                    goldenJobs.map((job: any) => {
                      const total = Number(job.total_fee) || 0;
                      const paid = Number(job.advance_amount) || 0;
                      const due = Math.max(0, Number(job.remaining_amount) || (total - paid));
                      const branchName = job.sales_rep?.branches?.name || job.branch?.name || 'Central Desk';

                      return (
                        <tr key={job.id} className="hover:bg-muted/10 transition-colors group">
                          <td className="px-5 py-4">
                            <span
                              onClick={() => navigate(`${basePath}/jobs/${job.id}`)}
                              className="font-mono font-bold text-amber-400 group-hover:underline cursor-pointer block"
                            >
                              {job.job_code}
                            </span>
                            <span className="text-[10px] text-muted-foreground font-mono">
                              {job.created_at ? format(new Date(job.created_at), 'dd MMM yyyy') : '-'}
                            </span>
                          </td>
                          <td className="px-5 py-4">
                            <div className="font-bold text-foreground">{job.client?.full_name || 'Investor'}</div>
                            <div className="text-[10px] text-muted-foreground flex items-center gap-1.5 mt-0.5">
                              <span>{job.client?.phone || '-'}</span>
                              {job.client?.phone && (
                                <button
                                  type="button"
                                  onClick={() => openWhatsApp(job.client?.whatsapp || job.client?.phone, job.client?.full_name, job.job_code, due)}
                                  className="p-1 rounded bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20"
                                  title="WhatsApp"
                                >
                                  <MessageSquare size={11} />
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="px-5 py-4">
                            <span className="text-foreground font-semibold capitalize">
                              {job.golden_route ? job.golden_route.replace(/_/g, ' ') : 'General Investment'}
                            </span>
                          </td>
                          <td className="px-5 py-4">
                            <div className="text-foreground font-semibold">{branchName}</div>
                            <div className="text-[10px] text-muted-foreground">{job.sales_rep?.full_name || 'Direct'}</div>
                          </td>
                          <td className="px-5 py-4 text-right font-mono font-bold text-foreground">
                            {total.toFixed(3)}
                          </td>
                          <td className="px-5 py-4 text-right font-mono font-bold text-emerald-400">
                            {paid.toFixed(3)}
                          </td>
                          <td className="px-5 py-4 text-right font-mono font-bold text-amber-400">
                            {due.toFixed(3)}
                          </td>
                          <td className="px-5 py-4 text-center">
                            {renderPaymentBadge(total, paid, due)}
                          </td>
                          <td className="px-5 py-4 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => downloadInvoice(job, 'full', 'view')}
                                className="p-1.5 rounded-lg bg-card border border-border hover:bg-muted text-muted-foreground hover:text-foreground text-[10px] font-semibold"
                                title="Invoice"
                              >
                                <FileText size={12} />
                              </button>
                              {paid > 0 && (
                                <button
                                  type="button"
                                  onClick={() => downloadReceipt(job)}
                                  className="p-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20 text-[10px] font-semibold"
                                  title="Receipt"
                                >
                                  <Receipt size={12} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: GLOBAL TOURIST VISA SALES REGISTER */}
      {activeTab === 'global' && (
        <div className="space-y-4">
          <div className="bg-card border border-sky-500/30 rounded-3xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[950px]">
                <thead>
                  <tr className="border-b border-border bg-sky-500/[0.04] text-[10px] font-black text-muted-foreground uppercase tracking-widest">
                    <th className="px-5 py-4">Job Code & Date</th>
                    <th className="px-5 py-4">Applicant</th>
                    <th className="px-5 py-4">Category & Destination</th>
                    <th className="px-5 py-4">Embassy Fee Mode</th>
                    <th className="px-5 py-4">Referring Branch</th>
                    <th className="px-5 py-4 text-right">Fee (OMR)</th>
                    <th className="px-5 py-4 text-right">Collected (OMR)</th>
                    <th className="px-5 py-4 text-right">Due Balance</th>
                    <th className="px-5 py-4 text-center">Payment Status</th>
                    <th className="px-5 py-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-xs">
                  {globalJobs.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-5 py-12 text-center text-muted-foreground">
                        No Global Tourist Visa sales recorded in this timeframe.
                      </td>
                    </tr>
                  ) : (
                    globalJobs.map((job: any) => {
                      const total = Number(job.total_fee) || 0;
                      const paid = Number(job.advance_amount) || 0;
                      const due = Math.max(0, Number(job.remaining_amount) || (total - paid));
                      const branchName = job.sales_rep?.branches?.name || job.branch?.name || 'Central Desk';

                      return (
                        <tr key={job.id} className="hover:bg-muted/10 transition-colors group">
                          <td className="px-5 py-4">
                            <span
                              onClick={() => navigate(`${basePath}/jobs/${job.id}`)}
                              className="font-mono font-bold text-sky-400 group-hover:underline cursor-pointer block"
                            >
                              {job.job_code}
                            </span>
                            <span className="text-[10px] text-muted-foreground font-mono">
                              {job.created_at ? format(new Date(job.created_at), 'dd MMM yyyy') : '-'}
                            </span>
                          </td>
                          <td className="px-5 py-4">
                            <div className="font-bold text-foreground">{job.client?.full_name || 'Applicant'}</div>
                            <div className="text-[10px] text-muted-foreground flex items-center gap-1.5 mt-0.5">
                              <span>{job.client?.phone || '-'}</span>
                              {job.client?.phone && (
                                <button
                                  type="button"
                                  onClick={() => openWhatsApp(job.client?.whatsapp || job.client?.phone, job.client?.full_name, job.job_code, due)}
                                  className="p-1 rounded bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20"
                                  title="WhatsApp"
                                >
                                  <MessageSquare size={11} />
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="px-5 py-4">
                            <div className="font-semibold text-foreground">{job.destination_country || 'Schengen / Europe'}</div>
                            <div className="text-[10px] text-muted-foreground uppercase">{job.visa_category ? job.visa_category.replace(/_/g, ' ') : 'Tourist'}</div>
                          </td>
                          <td className="px-5 py-4 capitalize text-muted-foreground">
                            {job.embassy_fee_mode ? job.embassy_fee_mode.replace(/_/g, ' ') : 'Paid to OSBIC'}
                          </td>
                          <td className="px-5 py-4">
                            <div className="text-foreground font-semibold">{branchName}</div>
                            <div className="text-[10px] text-muted-foreground">{job.sales_rep?.full_name || 'Direct'}</div>
                          </td>
                          <td className="px-5 py-4 text-right font-mono font-bold text-foreground">
                            {total.toFixed(3)}
                          </td>
                          <td className="px-5 py-4 text-right font-mono font-bold text-emerald-400">
                            {paid.toFixed(3)}
                          </td>
                          <td className="px-5 py-4 text-right font-mono font-bold text-amber-400">
                            {due.toFixed(3)}
                          </td>
                          <td className="px-5 py-4 text-center">
                            {renderPaymentBadge(total, paid, due)}
                          </td>
                          <td className="px-5 py-4 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => downloadInvoice(job, 'full', 'view')}
                                className="p-1.5 rounded-lg bg-card border border-border hover:bg-muted text-muted-foreground hover:text-foreground text-[10px] font-semibold"
                                title="Invoice"
                              >
                                <FileText size={12} />
                              </button>
                              {paid > 0 && (
                                <button
                                  type="button"
                                  onClick={() => downloadReceipt(job)}
                                  className="p-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20 text-[10px] font-semibold"
                                  title="Receipt"
                                >
                                  <Receipt size={12} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: LEAD & BRANCH ATTRIBUTION */}
      {activeTab === 'attribution' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Lead Sources Distribution */}
            <div className="bg-card border border-border rounded-3xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <TrendingUp size={20} className="text-primary" />
                <h3 className="font-syne font-bold text-foreground">Lead Source Channels</h3>
              </div>
              <p className="text-xs text-muted-foreground">
                Tracks acquisition channels where Golden Visa & Global Tourist clients originate.
              </p>

              <div className="space-y-3">
                {[
                  { key: 'social_ads', label: 'Meta & Social Media Ads', desc: 'Campaign acquisition' },
                  { key: 'reference', label: 'Direct Client References', desc: 'Word of mouth & VIP networks' },
                  { key: 'branch_walkin', label: 'Branch Walk-In Referrals', desc: 'Referred from physical branches' },
                  { key: 'direct', label: 'Direct Organic Inquiries', desc: 'Direct calls & website' }
                ].map((channel) => {
                  const data = attributionData.sources[channel.key] || { count: 0, revenue: 0 };
                  const percent = totalBilled > 0 ? ((data.revenue / totalBilled) * 100).toFixed(1) : '0';
                  return (
                    <div key={channel.key} className="p-3.5 rounded-2xl bg-background border border-border/60 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold text-foreground">{channel.label}</p>
                        <p className="text-[10px] text-muted-foreground">{channel.desc}</p>
                      </div>
                      <div className="text-right">
                        <span className="font-mono font-bold text-xs text-emerald-400 block">
                          {data.revenue.toFixed(3)} OMR
                        </span>
                        <span className="text-[10px] text-muted-foreground font-mono">
                          {data.count} files ({percent}%)
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Branch Referral Recognition Table */}
            <div className="bg-card border border-border rounded-3xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Building2 size={20} className="text-amber-400" />
                <h3 className="font-syne font-bold text-foreground">Branch Referral Revenue</h3>
              </div>
              <p className="text-xs text-muted-foreground">
                Revenue credited to branches that referred walk-in clients to the central Migrate desk.
              </p>

              <div className="space-y-3">
                {attributionData.branchReferrals.length === 0 ? (
                  <div className="p-8 text-center text-muted-foreground text-xs">
                    No branch referrals recorded yet.
                  </div>
                ) : (
                  attributionData.branchReferrals.map((br, idx) => (
                    <div key={idx} className="p-3.5 rounded-2xl bg-background border border-border/60 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold text-foreground">{br.branchName}</p>
                        <p className="text-[10px] text-muted-foreground">
                          Referring staff: {Array.from(br.staffNames).join(', ') || 'Branch Staff'}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="font-mono font-bold text-xs text-amber-400 block">
                          {br.revenue.toFixed(3)} OMR
                        </span>
                        <span className="text-[10px] text-muted-foreground font-mono">
                          {br.count} referrals credited
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
