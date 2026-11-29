import React, { forwardRef } from 'react';
import { format } from 'date-fns';
import type { DailySalesSheetData, WeeklySalesSheetData, MonthlySalesSheetData } from '../../hooks/shared/useLeads';

interface Props {
  data: DailySalesSheetData;
}

export const DailySalesSheetDocument = forwardRef<HTMLDivElement, Props>(({ data }, ref) => {
  const themeColor = '#0088cc';
  const lightBg = '#f0f9ff';

  const formattedDate = data.date 
    ? format(new Date(data.date + 'T00:00:00'), 'EEEE, dd MMMM yyyy') 
    : format(new Date(), 'EEEE, dd MMMM yyyy');

  return (
    <div
      ref={ref}
      className="bg-white text-black p-6 sm:p-8 w-[794px] max-w-full mx-auto shadow-2xl relative overflow-hidden font-sans text-[11px] leading-relaxed print:w-[210mm] print:m-0 print:shadow-none print:p-2 print:text-black print:bg-white"
    >
      {/* ─── Header ─── */}
      <div className="flex justify-between items-start border-b-2 pb-4 mb-4" style={{ borderColor: themeColor }}>
        <div>
          <h1 className="text-3xl font-black tracking-widest uppercase" style={{ color: themeColor }}>
            OSBIC
          </h1>
          <p className="font-bold text-xs text-gray-800">OSBIC International LLC — Management System</p>
          <p className="text-[10px] text-gray-500">Oman Company Formation & Corporate Services</p>
        </div>
        <div className="text-right">
          <div className="inline-block px-3 py-1 text-white font-bold text-[11px] uppercase tracking-wider rounded" style={{ backgroundColor: themeColor }}>
            Daily Sales Report (DSR)
          </div>
          <p className="text-[10px] text-gray-600 font-semibold mt-1">Date: {formattedDate}</p>
        </div>
      </div>

      {/* ─── Executive & Branch Bar ─── */}
      <div className="grid grid-cols-3 border border-[#0088cc]/30 rounded mb-5 text-[10px]" style={{ backgroundColor: lightBg }}>
        <div className="p-2.5 border-r border-[#0088cc]/30">
          <span className="text-[9px] font-bold uppercase tracking-wider text-gray-500 block">Sales Executive</span>
          <span className="font-bold text-gray-900 text-xs uppercase">{data.employee.full_name}</span>
        </div>
        <div className="p-2.5 border-r border-[#0088cc]/30">
          <span className="text-[9px] font-bold uppercase tracking-wider text-gray-500 block">Branch Office</span>
          <span className="font-bold text-gray-900 text-xs uppercase">{data.employee.branch_name || 'Main Branch'}</span>
        </div>
        <div className="p-2.5">
          <span className="text-[9px] font-bold uppercase tracking-wider text-gray-500 block">Generated At</span>
          <span className="font-bold text-gray-900 text-xs">{format(new Date(), 'dd/MM/yyyy HH:mm')}</span>
        </div>
      </div>

      {/* ─── Daily KPI Summary Metrics (9 cols) ─── */}
      <div className="grid grid-cols-9 gap-1.5 mb-6">
        <div className="p-2 border border-blue-200 rounded text-center bg-blue-50">
          <span className="text-[7px] font-bold uppercase tracking-wider text-blue-600 block">New Clients</span>
          <span className="text-sm font-black text-blue-700">{data.metrics.newClientsConnectedCount}</span>
        </div>
        <div className="p-2 border border-gray-200 rounded text-center bg-gray-50">
          <span className="text-[7px] font-bold uppercase tracking-wider text-gray-500 block">Total Calls</span>
          <span className="text-sm font-black text-blue-600">{data.metrics.interactionsCount}</span>
        </div>
        <div className="p-2 border border-emerald-200 rounded text-center bg-emerald-50">
          <span className="text-[7px] font-bold uppercase tracking-wider text-emerald-600 block">✓ +ve Calls</span>
          <span className="text-sm font-black text-emerald-600">{data.metrics.positiveCallsCount}</span>
        </div>
        <div className="p-2 border border-red-200 rounded text-center bg-red-50">
          <span className="text-[7px] font-bold uppercase tracking-wider text-red-500 block">✗ -ve Calls</span>
          <span className="text-sm font-black text-red-500">{data.metrics.negativeCallsCount}</span>
        </div>
        <div className="p-2 border border-emerald-300 rounded text-center bg-emerald-50">
          <span className="text-[7px] font-bold uppercase tracking-wider text-emerald-700 block">Active Leads</span>
          <span className="text-sm font-black text-emerald-700">{data.metrics.positiveLeadsCount}</span>
        </div>
        <div className="p-2 border border-red-300 rounded text-center bg-red-50">
          <span className="text-[7px] font-bold uppercase tracking-wider text-red-600 block">Lost Leads</span>
          <span className="text-sm font-black text-red-600">{data.metrics.negativeLeadsCount}</span>
        </div>
        <div className="p-2 border border-amber-200 rounded text-center bg-amber-50">
          <span className="text-[7px] font-bold uppercase tracking-wider text-amber-600 block">Quoted</span>
          <span className="text-sm font-black text-amber-600">{data.metrics.quotesCount}</span>
          <span className="text-[7px] text-amber-700 block font-mono">{data.metrics.quotesTotalAmount.toFixed(3)}</span>
        </div>
        <div className="p-2 border border-gray-200 rounded text-center bg-gray-50">
          <span className="text-[7px] font-bold uppercase tracking-wider text-gray-500 block">Deals Won</span>
          <span className="text-sm font-black text-emerald-600">{data.metrics.convertedDealsCount}</span>
          <span className="text-[7px] text-gray-500 block font-mono">{data.metrics.convertedDealsAmount.toFixed(3)}</span>
        </div>
        <div className="p-2 border border-purple-200 rounded text-center bg-purple-50">
          <span className="text-[7px] font-bold uppercase tracking-wider text-purple-500 block">Next Agenda</span>
          <span className="text-sm font-black text-purple-600">{data.metrics.scheduledFollowUpsCount}</span>
        </div>
      </div>

      {/* ─── SECTION 1: New Leads & Inquiries ─── */}
      <div className="mb-5">
        <div className="py-1 px-2.5 font-bold text-white uppercase tracking-wider text-[9px] flex justify-between items-center rounded-t" style={{ backgroundColor: themeColor }}>
          <span>1. New Leads & Inquiries Handled ({data.newLeads.length})</span>
        </div>
        {data.newLeads.length > 0 ? (
          <table className="w-full border border-gray-200 border-t-0 text-[9px] text-left">
            <thead className="bg-gray-100 font-bold text-gray-700">
              <tr>
                <th className="p-1.5 border-b border-r w-8 text-center">#</th>
                <th className="p-1.5 border-b border-r">Lead Code</th>
                <th className="p-1.5 border-b border-r">Contact / Company</th>
                <th className="p-1.5 border-b border-r">Phone</th>
                <th className="p-1.5 border-b border-r">Source</th>
                <th className="p-1.5 border-b">Interested Services</th>
              </tr>
            </thead>
            <tbody>
              {data.newLeads.map((lead, idx) => (
                <tr key={lead.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="p-1.5 border-r text-center">{idx + 1}</td>
                  <td className="p-1.5 border-r font-mono font-bold text-gray-900">{lead.lead_code || 'LD-N/A'}</td>
                  <td className="p-1.5 border-r font-semibold">
                    {lead.contact_name}
                    {lead.company_name && <span className="text-gray-500 block text-[8px]">{lead.company_name}</span>}
                  </td>
                  <td className="p-1.5 border-r font-mono">{lead.contact_phone || 'N/A'}</td>
                  <td className="p-1.5 border-r">{lead.lead_sources?.name || 'Direct'}</td>
                  <td className="p-1.5">
                    {(lead.interested_services || []).map((s: any) => s.name || s.name_en || s).join(', ') || 'General Setup'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="p-2.5 border border-t-0 text-center text-gray-400 italic text-[9px]">No new inquiries received on this date.</div>
        )}
      </div>

      {/* ─── SECTION 2: Daily Interactions & Touchpoints ─── */}
      <div className="mb-5">
        <div className="py-1 px-2.5 font-bold text-white uppercase tracking-wider text-[9px] flex justify-between items-center rounded-t" style={{ backgroundColor: themeColor }}>
          <span>2. Calls & Client Interactions Completed ({data.interactions.length})</span>
        </div>
        {data.interactions.length > 0 ? (
          <table className="w-full border border-gray-200 border-t-0 text-[9px] text-left">
            <thead className="bg-gray-100 font-bold text-gray-700">
              <tr>
                <th className="p-1.5 border-b border-r w-8 text-center">#</th>
                <th className="p-1.5 border-b border-r w-14">Type</th>
                <th className="p-1.5 border-b border-r w-14 text-center">Result</th>
                <th className="p-1.5 border-b border-r">Lead / Client Name</th>
                <th className="p-1.5 border-b border-r">Notes &amp; Discussion Summary</th>
                <th className="p-1.5 border-b w-28">Outcome / Next Step</th>
              </tr>
            </thead>
            <tbody>
              {data.interactions.map((inter, idx) => (
                <tr key={inter.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="p-1.5 border-r text-center">{idx + 1}</td>
                  <td className="p-1.5 border-r uppercase font-bold text-gray-700">{inter.type}</td>
                  <td className="p-1.5 border-r text-center font-bold">
                    {inter.outcome_type === 'positive' ? (
                      <span className="text-emerald-600 text-[10px] font-bold">✓ +ve</span>
                    ) : inter.outcome_type === 'negative' ? (
                      <span className="text-red-500 text-[10px] font-bold">✗ -ve</span>
                    ) : (
                      <span className="text-gray-400 text-[10px]">— neu</span>
                    )}
                  </td>
                  <td className="p-1.5 border-r font-semibold">
                    {inter.lead?.contact_name || 'Client'}
                    {inter.lead?.company_name && <span className="text-gray-500 block text-[8px]">{inter.lead.company_name}</span>}
                  </td>
                  <td className="p-1.5 border-r text-gray-800">{inter.notes || 'Routine follow-up'}</td>
                  <td className="p-1.5 font-medium text-gray-700">{inter.outcome || inter.next_action || 'Completed'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="p-2.5 border border-t-0 text-center text-gray-400 italic text-[9px]">No direct touchpoints logged on this date.</div>
        )}
      </div>

      {/* ─── SECTION 3: Quotations Issued Today ─── */}
      <div className="mb-5">
        <div className="py-1 px-2.5 font-bold text-white uppercase tracking-wider text-[9px] flex justify-between items-center rounded-t" style={{ backgroundColor: themeColor }}>
          <span>3. Quotations Issued ({data.quotations.length})</span>
          <span>Total: OMR {data.metrics.quotesTotalAmount.toFixed(3)}</span>
        </div>
        {data.quotations.length > 0 ? (
          <table className="w-full border border-gray-200 border-t-0 text-[9px] text-left">
            <thead className="bg-gray-100 font-bold text-gray-700">
              <tr>
                <th className="p-1.5 border-b border-r w-8 text-center">#</th>
                <th className="p-1.5 border-b border-r">Quote Number</th>
                <th className="p-1.5 border-b border-r">Recipient / Company</th>
                <th className="p-1.5 border-b border-r">Scope / Activity</th>
                <th className="p-1.5 border-b text-right w-24">Total (OMR)</th>
              </tr>
            </thead>
            <tbody>
              {data.quotations.map((q, idx) => (
                <tr key={q.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="p-1.5 border-r text-center">{idx + 1}</td>
                  <td className="p-1.5 border-r font-mono font-bold text-gray-900">{q.invoice_number || 'QUOTATION'}</td>
                  <td className="p-1.5 border-r font-semibold">
                    {q.metadata?.company_name || q.client?.company_name || q.lead?.company_name || q.client?.full_name || q.lead?.contact_name || 'Client'}
                  </td>
                  <td className="p-1.5 border-r text-gray-700">{q.notes || 'Business Setup'}</td>
                  <td className="p-1.5 text-right font-mono font-bold text-gray-900">
                    OMR {Number(q.total_amount || 0).toFixed(3)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="p-2.5 border border-t-0 text-center text-gray-400 italic text-[9px]">No quotations issued on this date.</div>
        )}
      </div>

      {/* ─── SECTION 4: Deals Won & Converted (5-Pillar Verification) ─── */}
      <div className="mb-5">
        <div className="py-1 px-2.5 font-bold text-white uppercase tracking-wider text-[9px] flex justify-between items-center rounded-t" style={{ backgroundColor: '#10b981' }}>
          <span>4. Deals Won & Active Operations Files ({data.convertedDeals.length})</span>
          <span>Contract Value: OMR {data.metrics.convertedDealsAmount.toFixed(3)}</span>
        </div>
        {data.convertedDeals.length > 0 ? (
          <table className="w-full border border-gray-200 border-t-0 text-[8.5px] text-left">
            <thead className="bg-gray-100 font-bold text-gray-700">
              <tr>
                <th className="p-1 border-b border-r w-6 text-center">#</th>
                <th className="p-1 border-b border-r w-24">Job / Code</th>
                <th className="p-1 border-b border-r">Company / Client</th>
                <th className="p-1 border-b border-r">Service Details</th>
                <th className="p-1 border-b border-r text-center w-20">Ops Status</th>
                <th className="p-1 border-b border-r text-right w-16">Total (OMR)</th>
                <th className="p-1 border-b border-r text-right w-16">Collected</th>
                <th className="p-1 border-b border-r text-right w-16">Due</th>
                <th className="p-1 border-b text-center w-16">Payment</th>
              </tr>
            </thead>
            <tbody>
              {data.convertedDeals.map((deal, idx) => {
                const totalAmt = Number(deal.amount || 0);
                const advanceAmt = Number(deal.advance || 0);
                const remainingAmt = Number(deal.remaining != null ? deal.remaining : Math.max(0, totalAmt - advanceAmt));
                const opsStatus = deal.work_status || 'active';
                const payStatus = deal.payment_status || (remainingAmt <= 0 ? 'Paid' : advanceAmt > 0 ? 'Partial' : 'Pending');

                return (
                  <tr key={deal.id || idx} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="p-1 border-r text-center">{idx + 1}</td>
                    <td className="p-1 border-r font-mono font-bold text-emerald-700">{deal.job_code}</td>
                    <td className="p-1 border-r font-semibold">{deal.title}</td>
                    <td className="p-1 border-r text-gray-700">{deal.service_name}</td>
                    <td className="p-1 border-r text-center">
                      <span className={`px-1.5 py-0.5 rounded text-[7.5px] font-bold uppercase ${
                        opsStatus === 'completed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : opsStatus === 'draft'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}>
                        {opsStatus === 'completed' ? 'Completed' : opsStatus === 'draft' ? 'Draft' : 'In Progress'}
                      </span>
                    </td>
                    <td className="p-1 border-r text-right font-mono font-bold text-gray-900">
                      {totalAmt.toFixed(3)}
                    </td>
                    <td className="p-1 border-r text-right font-mono font-bold text-emerald-700">
                      {advanceAmt.toFixed(3)}
                    </td>
                    <td className="p-1 border-r text-right font-mono font-bold text-amber-700">
                      {remainingAmt.toFixed(3)}
                    </td>
                    <td className="p-1 text-center font-bold">
                      <span className={`px-1.5 py-0.5 rounded text-[7.5px] font-bold uppercase ${
                        payStatus === 'Paid'
                          ? 'bg-emerald-100 text-emerald-800'
                          : payStatus === 'Partial'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-red-100 text-red-700'
                      }`}>
                        {payStatus}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-gray-50 font-bold border-t border-gray-200">
              <tr>
                <td colSpan={5} className="p-1 text-right text-gray-600 uppercase text-[8px]">Summary Totals:</td>
                <td className="p-1 text-right font-mono font-black text-gray-900 border-r">
                  {data.convertedDeals.reduce((s: number, d: any) => s + Number(d.amount || 0), 0).toFixed(3)}
                </td>
                <td className="p-1 text-right font-mono font-black text-emerald-700 border-r">
                  {data.convertedDeals.reduce((s: number, d: any) => s + Number(d.advance || 0), 0).toFixed(3)}
                </td>
                <td className="p-1 text-right font-mono font-black text-amber-700 border-r">
                  {data.convertedDeals.reduce((s: number, d: any) => s + Number(d.remaining != null ? d.remaining : Math.max(0, Number(d.amount || 0) - Number(d.advance || 0))), 0).toFixed(3)}
                </td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        ) : (
          <div className="p-2.5 border border-t-0 text-center text-gray-400 italic text-[9px]">No deals finalized on this date.</div>
        )}
      </div>

      {/* ─── SECTION 5: Next Working Day Follow-up Commitments ─── */}
      <div className="mb-6">
        <div className="py-1 px-2.5 font-bold text-white uppercase tracking-wider text-[9px] flex justify-between items-center rounded-t" style={{ backgroundColor: '#8b5cf6' }}>
          <span>5. Next Scheduled Follow-up Commitments ({data.upcomingFollowUps.length})</span>
        </div>
        {data.upcomingFollowUps.length > 0 ? (
          <table className="w-full border border-gray-200 border-t-0 text-[9px] text-left">
            <thead className="bg-gray-100 font-bold text-gray-700">
              <tr>
                <th className="p-1.5 border-b border-r w-8 text-center">#</th>
                <th className="p-1.5 border-b border-r w-24">Scheduled Time</th>
                <th className="p-1.5 border-b border-r">Client / Company</th>
                <th className="p-1.5 border-b border-r">Phone</th>
                <th className="p-1.5 border-b">Follow-up Goal / Notes</th>
              </tr>
            </thead>
            <tbody>
              {data.upcomingFollowUps.map((lead, idx) => (
                <tr key={lead.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="p-1.5 border-r text-center">{idx + 1}</td>
                  <td className="p-1.5 border-r font-mono font-bold text-purple-700">
                    {lead.next_follow_up_at ? format(new Date(lead.next_follow_up_at), 'dd/MM HH:mm') : 'Next Day'}
                  </td>
                  <td className="p-1.5 border-r font-semibold">
                    {lead.contact_name}
                    {lead.company_name && <span className="text-gray-500 block text-[8px]">{lead.company_name}</span>}
                  </td>
                  <td className="p-1.5 border-r font-mono">{lead.contact_phone || 'N/A'}</td>
                  <td className="p-1.5 text-gray-700">{lead.follow_up_notes || 'Contract closure follow-up'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="p-2.5 border border-t-0 text-center text-gray-400 italic text-[9px]">No upcoming follow-ups scheduled yet.</div>
        )}
      </div>

      {/* ─── Sign-off Footer ─── */}
      <div className="grid grid-cols-2 gap-8 pt-3 mt-3 border-t border-gray-300 text-[10px] break-inside-avoid print:break-inside-avoid">
        <div>
          <p className="text-gray-500 font-bold uppercase text-[9px] mb-4">Sales Executive Sign-off:</p>
          <div className="border-b border-gray-400 w-48 mb-1" />
          <p className="font-bold text-gray-800">{data.employee.full_name}</p>
        </div>
        <div className="text-right">
          <p className="text-gray-500 font-bold uppercase text-[9px] mb-4">Branch Manager Review & Approval:</p>
          <div className="border-b border-gray-400 w-48 ml-auto mb-1" />
          <p className="font-bold text-gray-800">Verified & Approved</p>
        </div>
      </div>
    </div>
  );
});

DailySalesSheetDocument.displayName = 'DailySalesSheetDocument';

// ─────────────────────────────────────────────────────────────
// Weekly Sales Sheet Document
// ─────────────────────────────────────────────────────────────

interface WeeklyProps {
  data: WeeklySalesSheetData;
}

export const WeeklySalesSheetDocument = forwardRef<HTMLDivElement, WeeklyProps>(({ data }, ref) => {
  const themeColor = '#0088cc';
  const lightBg = '#f0f9ff';
  const weekStartFmt = data.weekStart ? format(new Date(data.weekStart + 'T00:00:00'), 'dd MMMM yyyy') : '';
  const weekEndFmt = data.weekEnd ? format(new Date(data.weekEnd + 'T00:00:00'), 'dd MMMM yyyy') : '';

  return (
    <div
      ref={ref}
      className="bg-white text-black p-6 sm:p-8 w-[794px] max-w-full mx-auto shadow-2xl relative overflow-hidden font-sans text-[11px] leading-relaxed print:w-[210mm] print:m-0 print:shadow-none print:p-2 print:text-black print:bg-white"
    >
      {/* Header */}
      <div className="flex justify-between items-start border-b-2 pb-4 mb-4" style={{ borderColor: themeColor }}>
        <div>
          <h1 className="text-3xl font-black tracking-widest uppercase" style={{ color: themeColor }}>OSBIC</h1>
          <p className="font-bold text-xs text-gray-800">OSBIC International LLC — Management System</p>
          <p className="text-[10px] text-gray-500">Oman Company Formation &amp; Corporate Services</p>
        </div>
        <div className="text-right">
          <div className="inline-block px-3 py-1 text-white font-bold text-[11px] uppercase tracking-wider rounded" style={{ backgroundColor: themeColor }}>
            Weekly Sales Report (WSR)
          </div>
          <p className="text-[10px] text-gray-600 font-semibold mt-1">Week: {weekStartFmt} – {weekEndFmt}</p>
        </div>
      </div>

      {/* Executive & Branch Bar */}
      <div className="grid grid-cols-3 border border-[#0088cc]/30 rounded mb-5 text-[10px]" style={{ backgroundColor: lightBg }}>
        <div className="p-2.5 border-r border-[#0088cc]/30">
          <span className="text-[9px] font-bold uppercase tracking-wider text-gray-500 block">Sales Executive</span>
          <span className="font-bold text-gray-900 text-xs uppercase">{data.employee.full_name}</span>
        </div>
        <div className="p-2.5 border-r border-[#0088cc]/30">
          <span className="text-[9px] font-bold uppercase tracking-wider text-gray-500 block">Branch Office</span>
          <span className="font-bold text-gray-900 text-xs uppercase">{data.employee.branch_name || 'Main Branch'}</span>
        </div>
        <div className="p-2.5">
          <span className="text-[9px] font-bold uppercase tracking-wider text-gray-500 block">Generated At</span>
          <span className="font-bold text-gray-900 text-xs">{format(new Date(), 'dd/MM/yyyy HH:mm')}</span>
        </div>
      </div>

      {/* Weekly KPI Totals */}
      <div className="py-1 px-2.5 font-bold text-white uppercase tracking-wider text-[9px] rounded-t" style={{ backgroundColor: themeColor }}>
        Weekly Performance Summary — All 7 Days Combined
      </div>
      <div className="grid grid-cols-8 border border-t-0 border-gray-200 mb-5">
        {[
          { label: 'New Leads',     value: data.totals.newLeadsCount,        color: 'text-gray-900',   bg: 'bg-gray-50' },
          { label: 'Total Calls',   value: data.totals.interactionsCount,    color: 'text-blue-700',   bg: 'bg-blue-50' },
          { label: '✓ Positive',    value: data.totals.positiveCallsCount,   color: 'text-emerald-700',bg: 'bg-emerald-50' },
          { label: '✗ Negative',    value: data.totals.negativeCallsCount,   color: 'text-red-600',    bg: 'bg-red-50' },
          { label: 'Quotes',        value: data.totals.quotesCount,          color: 'text-amber-700',  bg: 'bg-amber-50' },
          { label: 'Quote Value',   value: `OMR ${data.totals.quotesTotalAmount.toFixed(3)}`,   color: 'text-amber-900',  bg: 'bg-amber-50', small: true },
          { label: 'Deals Won',     value: data.totals.convertedDealsCount,  color: 'text-emerald-700',bg: 'bg-emerald-50' },
          { label: 'Deal Value',    value: `OMR ${data.totals.convertedDealsAmount.toFixed(3)}`,color: 'text-emerald-900',bg: 'bg-emerald-50', small: true },
        ].map((kpi, i) => (
          <div key={i} className={`p-2 text-center border-r border-gray-200 last:border-r-0 ${kpi.bg}`}>
            <span className="text-[7px] font-bold uppercase tracking-wider text-gray-500 block">{kpi.label}</span>
            <span className={`${(kpi as any).small ? 'text-[9px]' : 'text-sm'} font-black ${kpi.color}`}>{kpi.value}</span>
          </div>
        ))}
      </div>

      {/* Daily Breakdown Table */}
      <div className="mb-5">
        <div className="py-1 px-2.5 font-bold text-white uppercase tracking-wider text-[9px] rounded-t" style={{ backgroundColor: themeColor }}>
          Day-by-Day Breakdown
        </div>
        <table className="w-full border border-gray-200 border-t-0 text-[9px] text-left">
          <thead className="bg-gray-100 font-bold text-gray-700">
            <tr>
              <th className="p-1.5 border-b border-r">Day</th>
              <th className="p-1.5 border-b border-r w-14 text-center">Date</th>
              <th className="p-1.5 border-b border-r text-center">New Leads</th>
              <th className="p-1.5 border-b border-r text-center">Calls</th>
              <th className="p-1.5 border-b border-r text-center text-emerald-700">✓ Pos</th>
              <th className="p-1.5 border-b border-r text-center text-red-600">✗ Neg</th>
              <th className="p-1.5 border-b border-r text-center">Quotes</th>
              <th className="p-1.5 border-b border-r text-right">Quote Value</th>
              <th className="p-1.5 border-b border-r text-center">Deals</th>
              <th className="p-1.5 border-b text-right">Deal Value</th>
            </tr>
          </thead>
          <tbody>
            {data.days.map((day, idx) => (
              <tr key={day.date} className={`border-b border-gray-100 ${idx % 2 === 0 ? 'bg-white' : 'bg-gray-50'}`}>
                <td className="p-1.5 border-r font-bold text-gray-900">{day.dayLabel}</td>
                <td className="p-1.5 border-r font-mono text-gray-600 text-center">
                  {format(new Date(day.date + 'T00:00:00'), 'dd/MM')}
                </td>
                <td className="p-1.5 border-r text-center font-bold">{day.newLeadsCount || '—'}</td>
                <td className="p-1.5 border-r text-center font-bold text-blue-700">{day.interactionsCount || '—'}</td>
                <td className="p-1.5 border-r text-center font-bold text-emerald-700">{day.positiveCallsCount || '—'}</td>
                <td className="p-1.5 border-r text-center font-bold text-red-600">{day.negativeCallsCount || '—'}</td>
                <td className="p-1.5 border-r text-center font-bold text-amber-700">{day.quotesCount || '—'}</td>
                <td className="p-1.5 border-r text-right font-mono">
                  {day.quotesTotalAmount > 0 ? `OMR ${day.quotesTotalAmount.toFixed(3)}` : '—'}
                </td>
                <td className="p-1.5 border-r text-center font-bold text-emerald-700">{day.convertedDealsCount || '—'}</td>
                <td className="p-1.5 text-right font-mono font-bold text-emerald-800">
                  {day.convertedDealsAmount > 0 ? `OMR ${day.convertedDealsAmount.toFixed(3)}` : '—'}
                </td>
              </tr>
            ))}
            {/* Totals Row */}
            <tr className="bg-gray-200 font-black border-t-2 border-gray-400">
              <td className="p-1.5 border-r" colSpan={2}>WEEKLY TOTAL</td>
              <td className="p-1.5 border-r text-center">{data.totals.newLeadsCount}</td>
              <td className="p-1.5 border-r text-center text-blue-700">{data.totals.interactionsCount}</td>
              <td className="p-1.5 border-r text-center text-emerald-700">{data.totals.positiveCallsCount}</td>
              <td className="p-1.5 border-r text-center text-red-600">{data.totals.negativeCallsCount}</td>
              <td className="p-1.5 border-r text-center text-amber-700">{data.totals.quotesCount}</td>
              <td className="p-1.5 border-r text-right font-mono">OMR {data.totals.quotesTotalAmount.toFixed(3)}</td>
              <td className="p-1.5 border-r text-center text-emerald-700">{data.totals.convertedDealsCount}</td>
              <td className="p-1.5 text-right font-mono text-emerald-800">OMR {data.totals.convertedDealsAmount.toFixed(3)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Sign-off Footer */}
      <div className="grid grid-cols-2 gap-8 pt-3 mt-3 border-t border-gray-300 text-[10px] break-inside-avoid print:break-inside-avoid">
        <div>
          <p className="text-gray-500 font-bold uppercase text-[9px] mb-4">Sales Executive Sign-off:</p>
          <div className="border-b border-gray-400 w-48 mb-1" />
          <p className="font-bold text-gray-800">{data.employee.full_name}</p>
        </div>
        <div className="text-right">
          <p className="text-gray-500 font-bold uppercase text-[9px] mb-4">Sales Lead Review &amp; Approval:</p>
          <div className="border-b border-gray-400 w-48 ml-auto mb-1" />
          <p className="font-bold text-gray-800">Verified &amp; Approved</p>
        </div>
      </div>
    </div>
  );
});

WeeklySalesSheetDocument.displayName = 'WeeklySalesSheetDocument';

// ─────────────────────────────────────────────────────────────
// Monthly Sales Sheet Document
// ─────────────────────────────────────────────────────────────

interface MonthlyProps {
  data: MonthlySalesSheetData;
}

export const MonthlySalesSheetDocument = forwardRef<HTMLDivElement, MonthlyProps>(({ data }, ref) => {
  const themeColor = '#7c3aed';
  const lightBg = '#f5f3ff';

  const kpis = [
    { label: 'New Clients',     value: data.totals.newClientsConnectedCount, color: 'text-blue-700',    bg: 'bg-blue-50',    border: 'border-blue-200' },
    { label: 'Total Calls',     value: data.totals.interactionsCount,        color: 'text-indigo-700',  bg: 'bg-indigo-50',  border: 'border-indigo-200' },
    { label: 'Active Leads',    value: data.totals.positiveLeadsCount,       color: 'text-emerald-800', bg: 'bg-emerald-50', border: 'border-emerald-300' },
    { label: 'Lost Leads',      value: data.totals.negativeLeadsCount,       color: 'text-red-700',     bg: 'bg-red-50',     border: 'border-red-300' },
    { label: 'Quotes Issued',   value: data.totals.quotesCount,              color: 'text-amber-700',   bg: 'bg-amber-50',   border: 'border-amber-200' },
    { label: 'Quote Value',     value: `OMR ${data.totals.quotesTotalAmount.toFixed(3)}`, color: 'text-amber-900', bg: 'bg-amber-50', border: 'border-amber-200', small: true },
    { label: 'Deals Won',       value: data.totals.convertedDealsCount,      color: 'text-violet-700',  bg: 'bg-violet-50',  border: 'border-violet-200' },
    { label: 'Total Billed',    value: `OMR ${data.totals.convertedDealsAmount.toFixed(3)}`, color: 'text-violet-900', bg: 'bg-violet-50', border: 'border-violet-200', small: true },
    { label: 'Gov / Ministry',  value: `OMR ${(data.totals.convertedDealsGovtFee || 0).toFixed(3)}`, color: 'text-rose-700', bg: 'bg-rose-50', border: 'border-rose-200', small: true },
    { label: 'Net Profit',      value: `OMR ${(data.totals.convertedDealsProfit || 0).toFixed(3)}`, color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-300', small: true },
    { label: 'Profit Margin',   value: `${(data.totals.profitMargin || 0).toFixed(1)}%`, color: 'text-emerald-800', bg: 'bg-emerald-50', border: 'border-emerald-200', small: true },
    { label: 'Avg Deal Size',   value: `OMR ${(data.totals.avgDealSize || 0).toFixed(3)}`, color: 'text-indigo-900', bg: 'bg-indigo-50', border: 'border-indigo-200', small: true },
  ];

  return (
    <div
      ref={ref}
      className="bg-white text-black p-6 sm:p-8 w-[794px] max-w-full mx-auto shadow-2xl font-sans text-[11px] leading-relaxed print:w-[210mm] print:m-0 print:shadow-none print:p-2"
    >
      {/* Header */}
      <div className="flex justify-between items-start border-b-2 pb-2.5 mb-3" style={{ borderColor: themeColor }}>
        <div>
          <h1 className="text-3xl font-black tracking-widest uppercase" style={{ color: themeColor }}>OSBIC</h1>
          <p className="font-bold text-xs text-gray-800">OSBIC International LLC — Management System</p>
          <p className="text-[10px] text-gray-500">Oman Company Formation &amp; Corporate Services</p>
        </div>
        <div className="text-right">
          <div className="inline-block px-3 py-1 text-white font-bold text-[11px] uppercase tracking-wider rounded" style={{ backgroundColor: themeColor }}>
            Monthly Sales Report (MSR)
          </div>
          <p className="text-[10px] text-gray-600 font-semibold mt-1">{data.monthLabel}</p>
        </div>
      </div>

      {/* Info Bar */}
      <div className="grid grid-cols-3 border border-purple-200 rounded mb-3 text-[10px]" style={{ backgroundColor: lightBg }}>
        <div className="p-2 border-r border-purple-200">
          <span className="text-[9px] font-bold uppercase tracking-wider text-gray-500 block">Sales Executive</span>
          <span className="font-bold text-gray-900 text-xs uppercase">{data.employee.full_name}</span>
        </div>
        <div className="p-2 border-r border-purple-200">
          <span className="text-[9px] font-bold uppercase tracking-wider text-gray-500 block">Branch Office</span>
          <span className="font-bold text-gray-900 text-xs uppercase">{data.employee.branch_name || 'Main Branch'}</span>
        </div>
        <div className="p-2">
          <span className="text-[9px] font-bold uppercase tracking-wider text-gray-500 block">Generated At</span>
          <span className="font-bold text-gray-900 text-xs">{format(new Date(), 'dd/MM/yyyy HH:mm')}</span>
        </div>
      </div>

      {/* KPI Totals Grid (6 cols x 2 rows = 12 cards) */}
      <div className="py-1 px-2.5 font-bold text-white uppercase tracking-wider text-[8.5px] rounded-t" style={{ backgroundColor: themeColor }}>
        Monthly Performance &amp; Profit Summary — {data.monthLabel}
      </div>
      <div className="grid grid-cols-6 border border-t-0 border-gray-200 mb-3">
        {kpis.map((kpi, i) => (
          <div key={i} className={`p-1.5 text-center border-r border-gray-200 last:border-r-0 ${kpi.bg} ${i >= 6 ? 'border-t border-gray-200' : ''}`}>
            <span className="text-[7px] font-bold uppercase tracking-wider text-gray-500 block truncate">{kpi.label}</span>
            <span className={`${'small' in kpi ? 'text-[8.5px]' : 'text-xs sm:text-sm'} font-black ${kpi.color}`}>{kpi.value}</span>
          </div>
        ))}
      </div>

      {/* Weekly Breakdown Table */}
      <div className="mb-3">
        <div className="py-1 px-2.5 font-bold text-white uppercase tracking-wider text-[8.5px] rounded-t" style={{ backgroundColor: themeColor }}>
          Week-by-Week Breakdown (Billed, Gov Fees &amp; Net Profit) — {data.monthLabel}
        </div>
        <table className="w-full border border-gray-200 border-t-0 text-[8.5px] text-left">
          <thead className="bg-gray-100 font-bold text-gray-700">
            <tr>
              <th className="p-1 border-b border-r">Period</th>
              <th className="p-1 border-b border-r text-center">Dates</th>
              <th className="p-1 border-b border-r text-center">New Clients</th>
              <th className="p-1 border-b border-r text-center">Calls</th>
              <th className="p-1 border-b border-r text-center text-emerald-700">✓ Pos</th>
              <th className="p-1 border-b border-r text-center text-red-600">✗ Neg</th>
              <th className="p-1 border-b border-r text-center">Quotes</th>
              <th className="p-1 border-b border-r text-center">Deals</th>
              <th className="p-1 border-b border-r text-right text-violet-800">Total Billed</th>
              <th className="p-1 border-b border-r text-right text-rose-700">Gov Fee</th>
              <th className="p-1 border-b text-right text-emerald-800">Net Profit</th>
            </tr>
          </thead>
          <tbody>
            {data.weeks.map((week, idx) => (
              <tr key={week.weekLabel} className={`border-b border-gray-100 ${idx % 2 === 0 ? 'bg-white' : 'bg-gray-50'}`}>
                <td className="p-1 border-r font-bold text-gray-900">{week.weekLabel}</td>
                <td className="p-1 border-r font-mono text-gray-600 text-center text-[7.5px]">
                  {format(new Date(week.weekStart + 'T00:00:00'), 'dd/MM')} – {format(new Date(week.weekEnd + 'T00:00:00'), 'dd/MM')}
                </td>
                <td className="p-1 border-r text-center font-bold text-blue-700">{week.newClientsConnectedCount || '—'}</td>
                <td className="p-1 border-r text-center font-bold">{week.interactionsCount || '—'}</td>
                <td className="p-1 border-r text-center font-bold text-emerald-700">{week.positiveCallsCount || '—'}</td>
                <td className="p-1 border-r text-center font-bold text-red-600">{week.negativeCallsCount || '—'}</td>
                <td className="p-1 border-r text-center font-bold text-amber-700">{week.quotesCount || '—'}</td>
                <td className="p-1 border-r text-center font-bold text-violet-700">{week.convertedDealsCount || '—'}</td>
                <td className="p-1 border-r text-right font-mono font-bold text-violet-800">
                  {week.convertedDealsAmount > 0 ? `OMR ${week.convertedDealsAmount.toFixed(3)}` : '—'}
                </td>
                <td className="p-1 border-r text-right font-mono text-rose-700">
                  {(week.convertedDealsGovtFee || 0) > 0 ? `OMR ${week.convertedDealsGovtFee.toFixed(3)}` : '—'}
                </td>
                <td className="p-1 text-right font-mono font-bold text-emerald-800">
                  {(week.convertedDealsProfit || 0) > 0 ? `OMR ${week.convertedDealsProfit.toFixed(3)}` : '—'}
                </td>
              </tr>
            ))}
            {/* Totals Row */}
            <tr className="bg-purple-100 font-black border-t-2 border-purple-400">
              <td className="p-1 border-r" colSpan={2}>MONTHLY TOTAL</td>
              <td className="p-1 border-r text-center text-blue-700">{data.totals.newClientsConnectedCount}</td>
              <td className="p-1 border-r text-center">{data.totals.interactionsCount}</td>
              <td className="p-1 border-r text-center text-emerald-700">{data.totals.positiveCallsCount}</td>
              <td className="p-1 border-r text-center text-red-600">{data.totals.negativeCallsCount}</td>
              <td className="p-1 border-r text-center text-amber-700">{data.totals.quotesCount}</td>
              <td className="p-1 border-r text-center text-violet-700">{data.totals.convertedDealsCount}</td>
              <td className="p-1 border-r text-right font-mono text-violet-800">OMR {data.totals.convertedDealsAmount.toFixed(3)}</td>
              <td className="p-1 border-r text-right font-mono text-rose-700">OMR {(data.totals.convertedDealsGovtFee || 0).toFixed(3)}</td>
              <td className="p-1 text-right font-mono text-emerald-800">OMR {(data.totals.convertedDealsProfit || 0).toFixed(3)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Lead Pipeline Snapshot */}
      <div className="mb-3">
        <div className="py-1 px-2.5 font-bold text-white uppercase tracking-wider text-[8.5px] rounded-t" style={{ backgroundColor: themeColor }}>
          Lead Pipeline Snapshot (as of today)
        </div>
        <div className="grid grid-cols-2 border border-t-0 border-gray-200">
          <div className="p-2 border-r border-gray-200 bg-emerald-50">
            <span className="text-[8px] font-bold uppercase tracking-wider text-emerald-700 block mb-0.5">✓ Active / Positive Leads (interested → converted)</span>
            <span className="text-2xl font-black text-emerald-700">{data.totals.positiveLeadsCount}</span>
            <span className="text-[8px] text-emerald-600 block mt-0.5">Leads in interested, qualified, quoted, negotiating or converted stages</span>
          </div>
          <div className="p-2 bg-red-50">
            <span className="text-[8px] font-bold uppercase tracking-wider text-red-600 block mb-0.5">✗ Negative Leads (lost / cancelled)</span>
            <span className="text-2xl font-black text-red-600">{data.totals.negativeLeadsCount}</span>
            <span className="text-[8px] text-red-500 block mt-0.5">Leads marked as lost or cancelled</span>
          </div>
        </div>
      </div>

      {/* Sign-off */}
      <div className="grid grid-cols-2 gap-8 pt-3 mt-3 border-t border-gray-300 text-[10px] break-inside-avoid print:break-inside-avoid">
        <div>
          <p className="text-gray-500 font-bold uppercase text-[8.5px] mb-4">Sales Executive Sign-off:</p>
          <div className="border-b border-gray-400 w-48 mb-1" />
          <p className="font-bold text-gray-800">{data.employee.full_name}</p>
        </div>
        <div className="text-right">
          <p className="text-gray-500 font-bold uppercase text-[8.5px] mb-4">Sales Lead Review &amp; Approval:</p>
          <div className="border-b border-gray-400 w-48 ml-auto mb-1" />
          <p className="font-bold text-gray-800">Verified &amp; Approved</p>
        </div>
      </div>
    </div>
  );
});

MonthlySalesSheetDocument.displayName = 'MonthlySalesSheetDocument';
