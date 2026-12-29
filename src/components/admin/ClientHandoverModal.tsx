import React, { useState, useEffect } from 'react';
import { X, ArrowRightLeft, ShieldCheck, CheckCircle2, Loader2, Building2, UserCheck } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { useBranch } from '../../contexts/BranchContext';
import toast from 'react-hot-toast';

interface ClientHandoverModalProps {
  isOpen: boolean;
  onClose: () => void;
  client: {
    id: string;
    full_name: string;
    assigned_employee_id?: string | null;
    assigned_employee_name?: string | null;
    branch_id?: string | null;
  };
  onHandoverComplete?: () => void;
}

export const ClientHandoverModal: React.FC<ClientHandoverModalProps> = ({
  isOpen,
  onClose,
  client,
  onHandoverComplete,
}) => {
  const queryClient = useQueryClient();
  const { branches } = useBranch();

  const [staff, setStaff] = useState<Array<{ id: string; full_name: string; role: string; department?: string | null; branch_id?: string | null }>>([]);
  const [targetEmployeeId, setTargetEmployeeId] = useState('');
  const [targetBranchId, setTargetBranchId] = useState('');
  const [reason, setReason] = useState('');

  const [transferOpenQuotes, setTransferOpenQuotes] = useState(true);
  const [transferUnpaidInvoices, setTransferUnpaidInvoices] = useState(true);
  const [transferOpenLeads, setTransferOpenLeads] = useState(true);
  const [transferActiveJobs, setTransferActiveJobs] = useState(false);

  const [loadingStaff, setLoadingStaff] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setTargetEmployeeId('');
    setTargetBranchId(client.branch_id || '');
    setReason('');
    setTransferOpenQuotes(true);
    setTransferUnpaidInvoices(true);
    setTransferOpenLeads(true);
    setTransferActiveJobs(false);

    let active = true;
    setLoadingStaff(true);
    (supabase.from('profiles') as any)
      .select('id, full_name, role, department, branch_id')
      .in('role', ['admin', 'employee', 'marketing', 'hr', 'accounts'])
      .eq('is_active', true)
      .order('full_name', { ascending: true })
      .then(({ data }: any) => {
        if (!active) return;
        setStaff(data || []);
        setLoadingStaff(false);
      })
      .catch(() => {
        if (active) setLoadingStaff(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, client.branch_id]);

  if (!isOpen) return null;

  const selectedEmployee = staff.find((s) => s.id === targetEmployeeId);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetEmployeeId) {
      return toast.error('Please select the new employee to receive this client.');
    }

    setSubmitting(true);
    try {
      const { data, error } = await (supabase.rpc as any)('handover_client_to_employee', {
        p_client_id: client.id,
        p_to_employee_id: targetEmployeeId,
        p_to_branch_id: targetBranchId || null,
        p_reason: reason.trim() || null,
        p_transfer_open_quotes: transferOpenQuotes,
        p_transfer_unpaid_invoices: transferUnpaidInvoices,
        p_transfer_open_leads: transferOpenLeads,
        p_transfer_active_jobs: transferActiveJobs,
      });

      if (error) throw error;
      const summary = Array.isArray(data) ? data[0] : data;

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin', 'client', client.id] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'clients'] }),
        queryClient.invalidateQueries({ queryKey: ['employee', 'clients'] }),
        queryClient.invalidateQueries({ queryKey: ['client_handovers', client.id] }),
        queryClient.invalidateQueries({ queryKey: ['invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['leads'] }),
        queryClient.invalidateQueries({ queryKey: ['jobs'] }),
      ]);

      toast.success(
        `Handed over ${client.full_name} to ${selectedEmployee?.full_name || 'new employee'} (${summary?.transferred_quotes || 0} quotes, ${summary?.transferred_invoices || 0} invoices, ${summary?.transferred_leads || 0} leads)`
      );
      onHandoverComplete?.();
      onClose();
    } catch (err: any) {
      console.error('Client handover error:', err);
      toast.error(err.message || 'Failed to hand over client');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleConfirm}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-card border border-border rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-6 py-5 border-b border-border bg-muted/20 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-primary/15 text-primary flex items-center justify-center">
              <ArrowRightLeft size={20} />
            </div>
            <div>
              <h2 className="text-lg font-syne font-bold text-foreground">Handover Client</h2>
              <p className="text-xs text-muted-foreground">
                Transfer <strong>{client.full_name}</strong> without changing old completed sales credit.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 text-xs">
          {/* Current Owner Notice */}
          <div className="p-3 rounded-2xl bg-muted/30 border border-border flex items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                Current Handler
              </span>
              <span className="text-sm font-bold text-foreground">
                {client.assigned_employee_name || 'Unassigned'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-500 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-full">
              <ShieldCheck size={13} /> Old paid sales stay with old rep
            </div>
          </div>

          {/* Target Employee & Branch */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1.5 flex items-center gap-1">
                <UserCheck size={12} /> Handover To (New Employee) *
              </label>
              <select
                required
                value={targetEmployeeId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setTargetEmployeeId(nextId);
                  const found = staff.find((s) => s.id === nextId);
                  if (found?.branch_id && !targetBranchId) {
                    setTargetBranchId(found.branch_id);
                  }
                }}
                disabled={loadingStaff}
                className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-sm text-foreground outline-none focus:border-primary"
              >
                <option value="">{loadingStaff ? 'Loading staff...' : '-- Select New Employee --'}</option>
                {staff.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name} {emp.department ? `(${emp.department})` : `(${emp.role})`}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1.5 flex items-center gap-1">
                <Building2 size={12} /> Target Branch (Optional)
              </label>
              <select
                value={targetBranchId}
                onChange={(e) => setTargetBranchId(e.target.value)}
                className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-sm text-foreground outline-none focus:border-primary"
              >
                <option value="">Keep current / employee branch</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* What to Transfer */}
          <div className="space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              What Should Transfer With This Client
            </p>

            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-border/80 bg-muted/10 cursor-pointer hover:border-primary/40">
              <input
                type="checkbox"
                checked={transferOpenQuotes}
                onChange={(e) => setTransferOpenQuotes(e.target.checked)}
                className="mt-0.5 rounded border-border accent-primary"
              />
              <div>
                <div className="font-bold text-foreground">Open / Unaccepted Quotations</div>
                <div className="text-[11px] text-muted-foreground">
                  Moves draft/sent quotes to the new employee so editing or accepting them counts as the new employee's sale.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-border/80 bg-muted/10 cursor-pointer hover:border-primary/40">
              <input
                type="checkbox"
                checked={transferUnpaidInvoices}
                onChange={(e) => setTransferUnpaidInvoices(e.target.checked)}
                className="mt-0.5 rounded border-border accent-primary"
              />
              <div>
                <div className="font-bold text-foreground">Unpaid / Draft Invoices</div>
                <div className="text-[11px] text-muted-foreground">
                  Transfers follow-up on unpaid invoices. Paid historical invoices remain with the original employee.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-border/80 bg-muted/10 cursor-pointer hover:border-primary/40">
              <input
                type="checkbox"
                checked={transferOpenLeads}
                onChange={(e) => setTransferOpenLeads(e.target.checked)}
                className="mt-0.5 rounded border-border accent-primary"
              />
              <div>
                <div className="font-bold text-foreground">Open Leads & Follow-Ups</div>
                <div className="text-[11px] text-muted-foreground">
                  Reassigns any open lead records matching this client or phone number.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-border/80 bg-muted/10 cursor-pointer hover:border-amber-500/40">
              <input
                type="checkbox"
                checked={transferActiveJobs}
                onChange={(e) => setTransferActiveJobs(e.target.checked)}
                className="mt-0.5 rounded border-border accent-amber-500"
              />
              <div>
                <div className="font-bold text-foreground">Active / Ongoing Jobs (Optional)</div>
                <div className="text-[11px] text-muted-foreground">
                  Moves sales ownership on unfinished jobs only. Completed jobs are never changed.
                </div>
              </div>
            </label>
          </div>

          {/* Reason / Handover Note */}
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1.5">
              Handover Reason / Notes (Recommended)
            </label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Moving to another branch / poor follow-up — client asked for new quote on CR renewal"
              className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs text-foreground outline-none focus:border-primary resize-none"
            />
          </div>
        </div>

        <div className="px-6 py-4 border-t border-border bg-muted/10 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold text-muted-foreground hover:bg-muted cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || !targetEmployeeId}
            className="px-5 py-2.5 rounded-xl bg-primary text-[#0A0F1E] text-xs font-bold flex items-center gap-2 hover:bg-primary/90 disabled:opacity-50 cursor-pointer shadow-lg shadow-primary/20"
          >
            {submitting ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
            <span>{submitting ? 'Transferring...' : 'Confirm Client Handover'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
