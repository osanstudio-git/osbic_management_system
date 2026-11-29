import React, { useState, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, Download, Printer, Calendar, CheckCircle2, Clock,
  FileText, Receipt, Shield, ExternalLink, Filter, Layers,
  Building2, UserCheck, AlertCircle, Sparkles, ChevronDown
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useReactToPrint } from 'react-to-print';
import {
  format, parseISO, startOfWeek, endOfWeek,
  startOfMonth, endOfMonth, subMonths, isWithinInterval,
  differenceInDays, differenceInHours
} from 'date-fns';
import toast from 'react-hot-toast';

export type ReportTimeframe = 'week' | 'month' | 'last_month' | 'custom' | 'all';
export type ReportScope = 'completed' | 'all';

interface DownloadOpsReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  tasks: any[];
  employeeName?: string;
  employeeCode?: string;
  branchName?: string;
}

export const DownloadOpsReportModal: React.FC<DownloadOpsReportModalProps> = ({
  isOpen,
  onClose,
  tasks,
  employeeName = 'Operations Specialist',
  employeeCode,
  branchName,
}) => {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';

  const [timeframe, setTimeframe] = useState<ReportTimeframe>('month');
  const [scope, setScope] = useState<ReportScope>('completed');
  const [customStart, setCustomStart] = useState<string>('');
  const [customEnd, setCustomEnd] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');

  const now = new Date();

  // Printable ref
  const printRef = useRef<HTMLDivElement>(null);
  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: `OSBIC_Ops_Report_${employeeName.replace(/\s+/g, '_')}_${format(now, 'yyyyMMdd')}`,
  });

  // Calculate timeframe label
  const timeframeLabel = useMemo(() => {
    switch (timeframe) {
      case 'week':
        return isRtl ? 'هذا الأسبوع' : 'This Week';
      case 'month':
        return isRtl ? `هذا الشهر (${format(now, 'MMM yyyy')})` : `This Month (${format(now, 'MMM yyyy')})`;
      case 'last_month': {
        const prev = subMonths(now, 1);
        return isRtl ? `الشهر الماضي (${format(prev, 'MMM yyyy')})` : `Last Month (${format(prev, 'MMM yyyy')})`;
      }
      case 'custom':
        if (customStart && customEnd) {
          return `${customStart} → ${customEnd}`;
        }
        return isRtl ? 'فترة مخصصة' : 'Custom Period';
      case 'all':
      default:
        return isRtl ? 'جميع الفترات' : 'All Time';
    }
  }, [timeframe, customStart, customEnd, isRtl]);

  // Filter tasks based on settings
  const filteredTasks = useMemo(() => {
    return tasks.filter((task: any) => {
      // 1. Scope filter
      if (scope === 'completed' && task.status !== 'completed') {
        return false;
      }

      // 2. Date interval filter
      const targetDateStr = task.completed_at || task.updated_at || task.created_at;
      if (timeframe !== 'all' && targetDateStr) {
        try {
          const dt = parseISO(targetDateStr);
          if (!isNaN(dt.getTime())) {
            if (timeframe === 'week') {
              const start = startOfWeek(now, { weekStartsOn: 1 });
              const end = endOfWeek(now, { weekStartsOn: 1 });
              if (!isWithinInterval(dt, { start, end })) return false;
            } else if (timeframe === 'month') {
              const start = startOfMonth(now);
              const end = endOfMonth(now);
              if (!isWithinInterval(dt, { start, end })) return false;
            } else if (timeframe === 'last_month') {
              const prev = subMonths(now, 1);
              const start = startOfMonth(prev);
              const end = endOfMonth(prev);
              if (!isWithinInterval(dt, { start, end })) return false;
            } else if (timeframe === 'custom' && customStart && customEnd) {
              const start = new Date(customStart + 'T00:00:00');
              const end = new Date(customEnd + 'T23:59:59');
              if (dt < start || dt > end) return false;
            }
          }
        } catch {
          // keep item if date parsing fails
        }
      }

      // 3. Search query filter
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const code = (task.job?.job_code || '').toLowerCase();
        const client = (task.job?.client?.full_name || '').toLowerCase();
        const service = (task.service_name || task.service?.name_en || '').toLowerCase();
        const ref = (task.government_ref || '').toLowerCase();
        const applicant = (task.applicant_name || '').toLowerCase();
        if (!code.includes(q) && !client.includes(q) && !service.includes(q) && !ref.includes(q) && !applicant.includes(q)) {
          return false;
        }
      }

      return true;
    });
  }, [tasks, scope, timeframe, customStart, customEnd, searchTerm]);

  // Aggregate stats
  const stats = useMemo(() => {
    const totalCount = filteredTasks.length;
    const completedCount = filteredTasks.filter(t => t.status === 'completed').length;
    const totalGovFee = filteredTasks.reduce((sum, t) => sum + (Number(t.gov_fee_actual_paid) || 0), 0);
    const withGovReceipt = filteredTasks.filter(t => Boolean(t.gov_receipt_url) || (t.documents || []).some((d: any) => d.document_category === 'gov_receipt' || d.notes === 'gov_receipt')).length;

    // Turnaround time calculation for completed tasks
    let totalDays = 0;
    let completedWithDates = 0;
    filteredTasks.forEach(t => {
      if (t.status === 'completed' && t.completed_at) {
        const start = t.started_at ? parseISO(t.started_at) : (t.created_at ? parseISO(t.created_at) : null);
        const end = parseISO(t.completed_at);
        if (start && !isNaN(start.getTime()) && !isNaN(end.getTime())) {
          const days = Math.max(0, differenceInHours(end, start) / 24);
          totalDays += days;
          completedWithDates++;
        }
      }
    });

    const avgTurnaround = completedWithDates > 0 ? (totalDays / completedWithDates).toFixed(1) : '—';

    return {
      totalCount,
      completedCount,
      totalGovFee,
      withGovReceipt,
      avgTurnaround,
      completionRate: totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0,
    };
  }, [filteredTasks]);

  // Export to CSV with UTF-8 BOM for Arabic Microsoft Excel support
  const handleExportCSV = () => {
    if (!filteredTasks.length) {
      toast.error(isRtl ? 'لا توجد بيانات للتصدير في هذه الفترة' : 'No task data found for the selected timeframe');
      return;
    }

    const headers = [
      '#',
      'Job Code',
      'Client Name',
      'Client Phone',
      'Service Name',
      'Applicant / Target Person',
      'Gov Application / Ref No',
      'Start Date',
      'Completion Date',
      'Turnaround (Days)',
      'Status',
      'Gov Fee Paid (OMR)',
      'Gov Payment Mode',
      'Gov Receipt Attached',
      'Notes'
    ];

    const rows = filteredTasks.map((t, idx) => {
      const jobCode = t.job?.job_code || 'N/A';
      const clientName = t.job?.client?.full_name || 'N/A';
      const clientPhone = t.job?.client?.phone || 'N/A';
      const serviceName = t.service_name || t.service?.name_en || 'Service';
      const applicantName = t.applicant_name || '—';
      const govRef = t.government_ref || '—';
      const startDate = t.started_at ? format(parseISO(t.started_at), 'yyyy-MM-dd') : (t.created_at ? format(parseISO(t.created_at), 'yyyy-MM-dd') : '—');
      const compDate = t.completed_at ? format(parseISO(t.completed_at), 'yyyy-MM-dd') : '—';

      let turnaround = '—';
      if (t.completed_at) {
        const s = t.started_at ? parseISO(t.started_at) : (t.created_at ? parseISO(t.created_at) : null);
        const e = parseISO(t.completed_at);
        if (s && !isNaN(s.getTime()) && !isNaN(e.getTime())) {
          turnaround = (Math.max(0, differenceInHours(e, s) / 24)).toFixed(1);
        }
      }

      const status = t.status ? t.status.toUpperCase().replace('_', ' ') : 'N/A';
      const fee = t.gov_fee_actual_paid != null ? Number(t.gov_fee_actual_paid).toFixed(3) : '0.000';
      const payMode = t.gov_payment_status === 'client_paid' ? 'Client Direct Card' : 'Company Paid';
      const hasReceipt = Boolean(t.gov_receipt_url) ? 'YES' : 'NO';
      const notes = (t.notes || '').replace(/[\n\r,]/g, ' ');

      return [
        idx + 1,
        `"${jobCode}"`,
        `"${clientName.replace(/"/g, '""')}"`,
        `"${clientPhone}"`,
        `"${serviceName.replace(/"/g, '""')}"`,
        `"${applicantName.replace(/"/g, '""')}"`,
        `"${govRef}"`,
        startDate,
        compDate,
        turnaround,
        status,
        fee,
        payMode,
        hasReceipt,
        `"${notes.replace(/"/g, '""')}"`
      ];
    });

    // \uFEFF is essential for Excel to render Arabic correctly
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `OSBIC_Ops_Report_${employeeName.replace(/\s+/g, '_')}_${format(now, 'yyyyMMdd')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    toast.success(isRtl ? 'تم تصدير تقرير العمليات بنجاح (CSV)' : 'Operations report exported to CSV successfully');
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-sm" dir={isRtl ? 'rtl' : 'ltr'}>
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="w-full max-w-4xl bg-card border border-border rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-border/60 flex items-center justify-between bg-muted/20">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
              <Download size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground font-syne">
                {isRtl ? 'تصدير تقرير إنجاز العمليات' : 'Download Ops Performance Report'}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {employeeName} {employeeCode ? `(${employeeCode})` : ''} {branchName ? `· ${branchName}` : ''}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Filter Toolbar */}
        <div className="p-4 sm:p-6 space-y-4 border-b border-border/40 bg-card">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {/* Scope selector */}
            <div className="flex items-center gap-1.5 p-1 rounded-xl bg-muted/40 border border-border/60 w-fit">
              <button
                type="button"
                onClick={() => setScope('completed')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  scope === 'completed'
                    ? 'bg-emerald-500 text-white shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {isRtl ? 'المنجزة فقط (للتقييم)' : 'Completed Only (KPIs)'}
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  scope === 'all'
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {isRtl ? 'جميع المهام (نشطة ومنجزة)' : 'All Tasks'}
              </button>
            </div>

            {/* Quick Timeframe Buttons */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              {[
                { id: 'week', label: isRtl ? 'هذا الأسبوع' : 'This Week' },
                { id: 'month', label: isRtl ? 'هذا الشهر' : 'This Month' },
                { id: 'last_month', label: isRtl ? 'الشهر الماضي' : 'Last Month' },
                { id: 'custom', label: isRtl ? 'مخصص' : 'Custom' },
                { id: 'all', label: isRtl ? 'الكل' : 'All' },
              ].map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTimeframe(item.id as ReportTimeframe)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                    timeframe === item.id
                      ? 'bg-primary/15 text-primary border border-primary/30 shadow-xs'
                      : 'bg-muted/30 text-muted-foreground hover:text-foreground hover:bg-muted border border-transparent'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Custom Date Pickers */}
          {timeframe === 'custom' && (
            <div className="flex items-center gap-3 p-3 rounded-2xl bg-muted/20 border border-border/50 text-xs flex-wrap">
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground font-bold">{isRtl ? 'من:' : 'From:'}</span>
                <input
                  type="date"
                  value={customStart}
                  onChange={e => setCustomStart(e.target.value)}
                  className="bg-card border border-border rounded-xl px-3 py-1.5 text-xs text-foreground outline-none focus:border-primary font-mono cursor-pointer"
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground font-bold">{isRtl ? 'إلى:' : 'To:'}</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={e => setCustomEnd(e.target.value)}
                  className="bg-card border border-border rounded-xl px-3 py-1.5 text-xs text-foreground outline-none focus:border-primary font-mono cursor-pointer"
                />
              </div>
            </div>
          )}

          {/* Summary KPIs Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-2xl bg-muted/20 border border-border/50">
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block">
                {isRtl ? 'إجمالي الخدمات' : 'Total Services'}
              </span>
              <span className="text-xl font-bold font-mono text-foreground mt-0.5 block">
                {stats.totalCount}
              </span>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20">
              <span className="text-[10px] font-bold text-emerald-500 uppercase tracking-widest block">
                {isRtl ? 'الخدمات المكتملة' : 'Completed'}
              </span>
              <span className="text-xl font-bold font-mono text-emerald-500 mt-0.5 block">
                {stats.completedCount} <span className="text-xs font-normal">({stats.completionRate}%)</span>
              </span>
            </div>
            <div className="p-3 rounded-2xl bg-primary/10 border border-primary/20">
              <span className="text-[10px] font-bold text-primary uppercase tracking-widest block">
                {isRtl ? 'رسوم الحكومة المسددة' : 'Gov Fees Paid'}
              </span>
              <span className="text-xl font-bold font-mono text-primary mt-0.5 block">
                {stats.totalGovFee.toFixed(3)} <span className="text-xs font-normal">OMR</span>
              </span>
            </div>
            <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20">
              <span className="text-[10px] font-bold text-amber-500 uppercase tracking-widest block">
                {isRtl ? 'متوسط سرعة الإنجاز' : 'Avg Turnaround'}
              </span>
              <span className="text-xl font-bold font-mono text-amber-500 mt-0.5 block">
                {stats.avgTurnaround} <span className="text-xs font-normal">{isRtl ? 'أيام' : 'days'}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Preview Table */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar space-y-2">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-muted-foreground uppercase tracking-widest">
              {isRtl ? `معاينة المعاملات (${filteredTasks.length})` : `Tasks Preview (${filteredTasks.length})`}
            </span>
            <input
              type="text"
              placeholder={isRtl ? 'بحث في المعاملات...' : 'Search tasks...'}
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="bg-muted/30 border border-border rounded-xl px-3 py-1 text-xs text-foreground placeholder:text-muted-foreground/60 outline-none focus:border-primary w-48 font-mono"
            />
          </div>

          {filteredTasks.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground text-xs space-y-2">
              <Clock size={24} className="mx-auto opacity-40" />
              <p>{isRtl ? 'لا توجد مهام تطابق هذا التاريخ والفلتر' : 'No tasks match the selected period and filters'}</p>
            </div>
          ) : (
            <div className="border border-border/60 rounded-2xl overflow-hidden text-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-start border-collapse">
                  <thead>
                    <tr className="bg-muted/40 border-b border-border/60 text-[10px] uppercase font-bold text-muted-foreground">
                      <th className="p-2.5 text-start">#</th>
                      <th className="p-2.5 text-start">{isRtl ? 'رقم المعاملة' : 'Job Code'}</th>
                      <th className="p-2.5 text-start">{isRtl ? 'العميل' : 'Client'}</th>
                      <th className="p-2.5 text-start">{isRtl ? 'الخدمة' : 'Service'}</th>
                      <th className="p-2.5 text-start">{isRtl ? 'المرجع الحكومي' : 'Gov Ref'}</th>
                      <th className="p-2.5 text-start">{isRtl ? 'تاريخ الإنجاز' : 'Done Date'}</th>
                      <th className="p-2.5 text-start">{isRtl ? 'الرسوم الحكومية' : 'Gov Fee'}</th>
                      <th className="p-2.5 text-start">{isRtl ? 'الحالة' : 'Status'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40 font-mono text-[11px]">
                    {filteredTasks.slice(0, 50).map((t: any, idx: number) => (
                      <tr key={t.id || idx} className="hover:bg-muted/20 transition-colors">
                        <td className="p-2.5 text-muted-foreground">{idx + 1}</td>
                        <td className="p-2.5 font-bold text-primary">{t.job?.job_code || '—'}</td>
                        <td className="p-2.5 font-sans font-medium text-foreground truncate max-w-[140px]">
                          {t.job?.client?.full_name || '—'}
                        </td>
                        <td className="p-2.5 font-sans text-foreground truncate max-w-[160px]">
                          {t.service_name || t.service?.name_en || 'Service'}
                        </td>
                        <td className="p-2.5 text-muted-foreground">{t.government_ref || '—'}</td>
                        <td className="p-2.5 text-muted-foreground">
                          {t.completed_at ? format(parseISO(t.completed_at), 'yyyy-MM-dd') : '—'}
                        </td>
                        <td className="p-2.5 font-bold text-foreground">
                          {t.gov_fee_actual_paid != null ? `${Number(t.gov_fee_actual_paid).toFixed(3)} OMR` : '0.000'}
                        </td>
                        <td className="p-2.5">
                          <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                            t.status === 'completed'
                              ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                              : 'bg-primary/10 text-primary border border-primary/20'
                          }`}>
                            {t.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {filteredTasks.length > 50 && (
                <div className="p-2 text-center text-[10px] text-muted-foreground bg-muted/10 border-t border-border/40">
                  {isRtl ? `عرض أول 50 من إجمالي ${filteredTasks.length} معاملة (سيشمل التصدير الكل)` : `Showing first 50 of ${filteredTasks.length} tasks (CSV will contain all)`}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-border/60 bg-muted/20 flex flex-col sm:flex-row items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground">
            {isRtl ? 'الفترة المحددة:' : 'Period:'} <strong className="text-foreground">{timeframeLabel}</strong> · <strong className="text-foreground">{filteredTasks.length}</strong> {isRtl ? 'معاملة' : 'tasks'}
          </span>
          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={handlePrint}
              disabled={filteredTasks.length === 0}
              className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-bold transition-all disabled:opacity-40"
            >
              <Printer size={14} />
              <span>{isRtl ? 'طباعة / PDF' : 'Print / PDF'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportCSV}
              disabled={filteredTasks.length === 0}
              className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold transition-all shadow-sm disabled:opacity-40"
            >
              <Download size={14} />
              <span>{isRtl ? 'تحميل ملف Excel (CSV)' : 'Export to Excel (CSV)'}</span>
            </button>
          </div>
        </div>

        {/* ─── HIDDEN PRINTABLE CONTAINER FOR PDF GENERATION ────────────────── */}
        <div className="hidden">
          <div ref={printRef} className="p-8 text-black bg-white font-sans text-xs space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between pb-4 border-b border-gray-300">
              <div>
                <h1 className="text-xl font-bold text-gray-900">OSBIC International</h1>
                <p className="text-xs text-gray-600">Operations Specialist Performance Report</p>
                <p className="text-xs text-gray-600 mt-1">
                  <strong>Employee:</strong> {employeeName} {employeeCode ? `(${employeeCode})` : ''} · <strong>Branch:</strong> {branchName || 'Main'}
                </p>
              </div>
              <div className="text-right">
                <span className="text-xs text-gray-500">Period: {timeframeLabel}</span>
                <p className="text-xs text-gray-500 mt-1">Generated: {format(now, 'yyyy-MM-dd HH:mm')}</p>
              </div>
            </div>

            {/* KPI Summary Cards */}
            <div className="grid grid-cols-4 gap-4 p-4 bg-gray-50 rounded-xl border border-gray-200">
              <div>
                <span className="text-[10px] uppercase font-bold text-gray-500 block">Total Services</span>
                <span className="text-lg font-bold text-gray-900">{stats.totalCount}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-gray-500 block">Completed</span>
                <span className="text-lg font-bold text-gray-900">{stats.completedCount} ({stats.completionRate}%)</span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-gray-500 block">Gov Fees Paid</span>
                <span className="text-lg font-bold text-gray-900">{stats.totalGovFee.toFixed(3)} OMR</span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-gray-500 block">Avg Turnaround</span>
                <span className="text-lg font-bold text-gray-900">{stats.avgTurnaround} days</span>
              </div>
            </div>

            {/* Table */}
            <div>
              <table className="w-full text-left border-collapse border border-gray-200 text-[10px]">
                <thead>
                  <tr className="bg-gray-100 border-b border-gray-300 text-gray-700">
                    <th className="p-2 border-r border-gray-200">#</th>
                    <th className="p-2 border-r border-gray-200">Job Code</th>
                    <th className="p-2 border-r border-gray-200">Client Name</th>
                    <th className="p-2 border-r border-gray-200">Service Name</th>
                    <th className="p-2 border-r border-gray-200">Gov Ref</th>
                    <th className="p-2 border-r border-gray-200">Completed Date</th>
                    <th className="p-2 border-r border-gray-200">Gov Fee</th>
                    <th className="p-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTasks.map((t: any, i: number) => (
                    <tr key={t.id || i} className="border-b border-gray-200">
                      <td className="p-1.5 border-r border-gray-200">{i + 1}</td>
                      <td className="p-1.5 border-r border-gray-200 font-bold">{t.job?.job_code || '—'}</td>
                      <td className="p-1.5 border-r border-gray-200">{t.job?.client?.full_name || '—'}</td>
                      <td className="p-1.5 border-r border-gray-200">{t.service_name || t.service?.name_en || 'Service'}</td>
                      <td className="p-1.5 border-r border-gray-200">{t.government_ref || '—'}</td>
                      <td className="p-1.5 border-r border-gray-200">
                        {t.completed_at ? format(parseISO(t.completed_at), 'yyyy-MM-dd') : '—'}
                      </td>
                      <td className="p-1.5 border-r border-gray-200 font-bold">
                        {t.gov_fee_actual_paid != null ? `${Number(t.gov_fee_actual_paid).toFixed(3)} OMR` : '0.000'}
                      </td>
                      <td className="p-1.5 uppercase font-semibold">{t.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Footer */}
            <div className="pt-4 border-t border-gray-200 flex justify-between text-[10px] text-gray-500">
              <span>Employee Signature: _________________________</span>
              <span>Manager Approval: _________________________</span>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
