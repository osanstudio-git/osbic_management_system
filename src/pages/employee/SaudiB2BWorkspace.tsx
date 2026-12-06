import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import {
  Building2, Globe, ArrowUpRight, ArrowDownLeft, Plus, Search,
  DollarSign, FileText, ShieldCheck, Handshake, X, ExternalLink, Printer,
  Users, Copy, MessageSquare, Phone
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useB2BPartners, useCreateB2BPartner, type B2BPartner } from '../../hooks/shared/useB2BPartners';
import type { Lead } from '../../hooks/shared/useLeads';
import type { Invoice } from '../../hooks/employee/useInvoices';
import { useCurrencyRates } from '../../hooks/shared/useCurrencyRates';
import { supabase } from '../../lib/supabase';
import { B2BPartnerClientsDrawer } from '../../components/employee/B2BPartnerClientsDrawer';
import { AssignToOmanOpsModal } from '../../components/employee/AssignToOmanOpsModal';

export default function SaudiB2BWorkspace() {
  const navigate = useNavigate();
  const { data: partners = [], refetch: refetchPartners } = useB2BPartners();
  const { data: leads = [], refetch: refetchLeads } = useQuery<Lead[]>({
    queryKey: ['b2b_workspace_leads'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('leads')
        .select('*, lead_sources:source_id(name)')
        .order('created_at', { ascending: false });

      if (error) throw error;
      return (data || []) as unknown as Lead[];
    }
  });

  const { data: b2bJobs = [], refetch: refetchB2bJobs } = useQuery<any[]>({
    queryKey: ['b2b_workspace_jobs'],
    queryFn: async () => {
      const { data: jobsData, error } = await supabase
        .from('jobs')
        .select('id, job_code, custom_name, status, client_id, ops_employee_id, employee_id, b2b_flow_type, created_at')
        .order('created_at', { ascending: false })
        .limit(300);

      if (error || !jobsData) return [];

      const opsIds = Array.from(
        new Set(jobsData.map((j: any) => j.ops_employee_id).filter(Boolean))
      ) as string[];

      const opsMap = new Map<string, string>();
      if (opsIds.length > 0) {
        const { data: profs } = await supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', opsIds);
        for (const p of profs || []) {
          opsMap.set(p.id, p.full_name || 'Ops Specialist');
        }
      }

      return jobsData.map((j: any) => ({
        ...j,
        ops_assignee_name: j.ops_employee_id ? opsMap.get(j.ops_employee_id) || 'Assigned' : null,
      }));
    }
  });

  const { data: b2bProposals = [], refetch: refetchProposals } = useQuery<Invoice[]>({
    queryKey: ['b2b_strategic_proposals_list'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('invoices')
        .select(`
          *,
          client:profiles!client_id(id, full_name, company_name, email, phone),
          lead:leads!lead_id(id, contact_name, company_name, contact_phone, lead_code),
          employee:profiles!employee_id(id, full_name)
        `)
        .eq('type', 'quotation')
        .order('created_at', { ascending: false });

      if (error) throw error;
      return ((data || []) as Invoice[]).filter(inv => inv.metadata?.proposal_type === 'b2b_proposal');
    }
  });

  const { data: currencyData } = useCurrencyRates();
  const rates = currencyData?.rates || {};
  const createPartnerMutation = useCreateB2BPartner();

  // State
  const [activeTab, setActiveTab] = useState<'outbound' | 'inbound' | 'partners' | 'proposals'>('inbound');
  const [searchTerm, setSearchTerm] = useState('');
  const [showAddPartnerModal, setShowAddPartnerModal] = useState(false);
  const [selectedLeadForAssign, setSelectedLeadForAssign] = useState<Lead | null>(null);

  // New Drawer & Ops Modal states
  const [selectedPartnerForClients, setSelectedPartnerForClients] = useState<B2BPartner | null>(null);
  const [showPartnerClientsDrawer, setShowPartnerClientsDrawer] = useState(false);
  const [selectedLeadForOps, setSelectedLeadForOps] = useState<Lead | null>(null);

  const openWhatsApp = (phone?: string, name?: string) => {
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

    const message = encodeURIComponent(`Hello ${name || 'Sir/Madam'}, greeting from OSBIC Saudi & GCC Corporate Desk.`);
    window.open(`https://api.whatsapp.com/send?phone=${cleanPhone}&text=${message}`, '_blank', 'noopener,noreferrer');
  };

  const copyKsaDossier = (lead: Lead, partner?: B2BPartner) => {
    const dossier = `*OSBIC ➔ KSA GROUND EXECUTION DOSSIER*
---------------------------------------
• Client Name: ${lead.contact_name}
• Company: ${lead.company_name || 'N/A'}
• Phone: ${lead.contact_phone || 'N/A'}
• Service Requested: ${lead.service_required || 'KSA Corporate Setup / MISA'}
• Subcontract Partner: ${partner?.name || 'Unassigned'}
• Flow: Oman ➔ Saudi Outbound
• Date: ${new Date().toLocaleDateString()}
---------------------------------------
Please initiate ground procedures in KSA.`;

    navigator.clipboard.writeText(dossier);
    toast.success('KSA Execution Dossier copied to clipboard!');
  };

  // New partner form state
  const [newPartner, setNewPartner] = useState({
    name: '',
    country: 'KSA' as 'KSA' | 'OMN' | 'OTHER',
    partner_type: 'execution' as 'execution' | 'sales_referral' | 'hybrid',
    contact_person: '',
    contact_email: '',
    contact_phone: '',
    commission_rate: 0,
    notes: '',
  });

  // Partner assignment state
  const [assignState, setAssignState] = useState({
    partner_id: '',
    flow_type: 'outbound_saudi_exec' as 'outbound_saudi_exec' | 'inbound_oman_exec',
    partner_cost: 0,
    partner_notes: '',
  });

  const sarRate = rates['SAR'] || 9.75; // OMR to SAR rate approx

  // Filtered leads
  const crossBorderLeads = leads.filter(l => l.b2b_flow_type || l.b2b_partner_id || l.nationality === 'Saudi Arabia' || l.nationality === 'Saudi');

  const lowerSearch = searchTerm.toLowerCase().trim();

  const rawOutboundLeads = crossBorderLeads.filter(l => l.b2b_flow_type === 'outbound_saudi_exec' || (!l.b2b_flow_type && l.nationality !== 'Saudi Arabia'));
  const rawInboundLeads = crossBorderLeads.filter(l => l.b2b_flow_type === 'inbound_oman_exec' || (!l.b2b_flow_type && (l.nationality === 'Saudi Arabia' || l.nationality === 'Saudi')));

  const outboundLeads = rawOutboundLeads.filter(l => 
    !lowerSearch || 
    l.contact_name?.toLowerCase().includes(lowerSearch) || 
    l.company_name?.toLowerCase().includes(lowerSearch)
  );

  const inboundLeads = rawInboundLeads.filter(l => 
    !lowerSearch || 
    l.contact_name?.toLowerCase().includes(lowerSearch) || 
    l.company_name?.toLowerCase().includes(lowerSearch)
  );

  const filteredPartners = partners.filter(p =>
    !lowerSearch ||
    p.name.toLowerCase().includes(lowerSearch) ||
    p.contact_person?.toLowerCase().includes(lowerSearch)
  );

  const filteredProposals = b2bProposals.filter(p => {
    if (!lowerSearch) return true;
    const recipient = p.metadata?.b2b_submitted_to || p.client?.company_name || p.lead?.company_name || p.client?.full_name || p.lead?.contact_name || '';
    const title = p.metadata?.b2b_proposal_title || '';
    return recipient.toLowerCase().includes(lowerSearch) || title.toLowerCase().includes(lowerSearch);
  });

  // Metrics
  const outboundCount = rawOutboundLeads.length;
  const inboundCount = rawInboundLeads.length;

  const totalPartnerCosts = crossBorderLeads.reduce((acc, lead) => acc + (Number(lead.partner_cost) || 0), 0);

  const handleCreatePartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPartner.name.trim()) return;

    try {
      await createPartnerMutation.mutateAsync({
        ...newPartner,
        status: 'active',
      });
      setShowAddPartnerModal(false);
      setNewPartner({
        name: '',
        country: 'KSA',
        partner_type: 'execution',
        contact_person: '',
        contact_email: '',
        contact_phone: '',
        commission_rate: 0,
        notes: '',
      });
    } catch (err) {
      console.error('Failed to create partner:', err);
    }
  };

  const handleSaveLeadAssignment = async () => {
    if (!selectedLeadForAssign) return;

    try {
      const { error } = await supabase
        .from('leads')
        .update({
          b2b_partner_id: assignState.partner_id || null,
          b2b_flow_type: assignState.flow_type,
          partner_cost: assignState.partner_cost,
          partner_notes: assignState.partner_notes,
        } as any)
        .eq('id', selectedLeadForAssign.id);

      if (error) throw error;
      setSelectedLeadForAssign(null);
      refetchLeads();
    } catch (err) {
      console.error('Failed to update lead B2B assignment:', err);
    }
  };

  const openAssignModal = (lead: Lead) => {
    setSelectedLeadForAssign(lead);
    setAssignState({
      partner_id: lead.b2b_partner_id || '',
      flow_type: lead.b2b_flow_type || (lead.nationality === 'Saudi Arabia' ? 'inbound_oman_exec' : 'outbound_saudi_exec'),
      partner_cost: lead.partner_cost || 0,
      partner_notes: lead.partner_notes || '',
    });
  };

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto space-y-6 text-slate-900 dark:text-white">
      {/* Header Banner - Rich Saudi B2B Green Accent Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 text-white p-6 md:p-8 shadow-2xl border border-emerald-700/30">
        <div className="absolute top-0 right-0 -mt-10 -mr-10 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
        
        <div className="relative z-10 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs uppercase tracking-wider mb-2">
              <Globe className="w-4 h-4" /> Saudi Arabia & GCC B2B Operations
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-white flex items-center gap-3">
              Cross-Border B2B Hub
              <span className="bg-emerald-500/20 text-emerald-300 text-xs px-3 py-1 rounded-full border border-emerald-500/30 font-bold">
                Live SAR API Sync
              </span>
            </h1>
            <p className="text-slate-300 text-sm mt-1 max-w-2xl">
              Manage Saudi B2B partners, subcontracted ground operations in KSA, and inbound Saudi business setups in Oman.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => navigate('/employee/b2b/proposals/new')}
              className="px-4 py-2.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl shadow-lg hover:shadow-cyan-500/25 transition flex items-center gap-2 text-xs"
            >
              <FileText className="w-4 h-4" /> Create B2B Partnership Proposal
            </button>
            <button
              onClick={() => setShowAddPartnerModal(true)}
              className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white font-medium rounded-xl border border-white/20 transition flex items-center gap-2 text-xs"
            >
              <Handshake className="w-4 h-4 text-emerald-400" /> Add B2B Partner
            </button>
          </div>
        </div>

        {/* Metrics Row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6 pt-6 border-t border-emerald-800/40">
          <div className="bg-white/10 backdrop-blur-sm p-4 rounded-2xl border border-white/15">
            <div className="text-slate-300 text-xs font-semibold flex items-center gap-1.5 uppercase tracking-wider">
              <Building2 className="w-3.5 h-3.5 text-emerald-400" /> Active B2B Partners
            </div>
            <div className="text-2xl font-bold text-white mt-1">{partners.length} Firms</div>
            <div className="text-[11px] text-emerald-300 font-medium mt-0.5">Saudi & Oman Partners</div>
          </div>

          <div 
            onClick={() => setActiveTab('proposals')}
            className="bg-white/10 backdrop-blur-sm p-4 rounded-2xl border border-white/15 cursor-pointer hover:bg-white/15 transition"
          >
            <div className="text-slate-300 text-xs font-semibold flex items-center gap-1.5 uppercase tracking-wider">
              <FileText className="w-3.5 h-3.5 text-cyan-400" /> Strategic Proposals
            </div>
            <div className="text-2xl font-bold text-white mt-1">{b2bProposals.length}</div>
            <div className="text-[11px] text-cyan-300 font-medium mt-0.5">Click to view proposals</div>
          </div>

          <div className="bg-white/10 backdrop-blur-sm p-4 rounded-2xl border border-white/15">
            <div className="text-slate-300 text-xs font-semibold flex items-center gap-1.5 uppercase tracking-wider">
              <ArrowUpRight className="w-3.5 h-3.5 text-blue-400" /> Outbound KSA Deals
            </div>
            <div className="text-2xl font-bold text-white mt-1">{outboundCount}</div>
            <div className="text-[11px] text-blue-300 font-medium mt-0.5">Oman Client → KSA Exec</div>
          </div>

          <div className="bg-white/10 backdrop-blur-sm p-4 rounded-2xl border border-white/15">
            <div className="text-slate-300 text-xs font-semibold flex items-center gap-1.5 uppercase tracking-wider">
              <DollarSign className="w-3.5 h-3.5 text-emerald-400" /> Est. Partner Costs
            </div>
            <div className="text-2xl font-bold text-emerald-300 mt-1">
              {(totalPartnerCosts * sarRate).toLocaleString(undefined, { maximumFractionDigits: 0 })} SAR
            </div>
            <div className="text-[11px] text-slate-300 font-medium mt-0.5">Subcontractor payouts</div>
          </div>
        </div>
      </div>

      {/* Tabs Header - Dual Light/Dark Mode Supported */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-border pb-3">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setActiveTab('outbound')}
            className={`px-4 py-2.5 text-xs font-bold rounded-xl transition flex items-center gap-2 ${
              activeTab === 'outbound'
                ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                : 'bg-card text-muted-foreground border border-border hover:bg-muted hover:text-foreground'
            }`}
          >
            <ArrowUpRight className="w-4 h-4" /> 
            Flow 1: Oman → KSA Subcontracting
            <span className="ml-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 font-mono font-bold">
              {outboundCount}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('inbound')}
            className={`px-4 py-2.5 text-xs font-bold rounded-xl transition flex items-center gap-2 ${
              activeTab === 'inbound'
                ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                : 'bg-card text-muted-foreground border border-border hover:bg-muted hover:text-foreground'
            }`}
          >
            <ArrowDownLeft className="w-4 h-4" /> 
            Flow 2: KSA → Oman Referrals
            <span className="ml-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 font-mono font-bold">
              {inboundCount}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('partners')}
            className={`px-4 py-2.5 text-xs font-bold rounded-xl transition flex items-center gap-2 ${
              activeTab === 'partners'
                ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                : 'bg-card text-muted-foreground border border-border hover:bg-muted hover:text-foreground'
            }`}
          >
            <Building2 className="w-4 h-4" /> 
            B2B Partner Firms
            <span className="ml-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 font-mono font-bold">
              {partners.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('proposals')}
            className={`px-4 py-2.5 text-xs font-bold rounded-xl transition flex items-center gap-2 ${
              activeTab === 'proposals'
                ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                : 'bg-card text-muted-foreground border border-border hover:bg-muted hover:text-foreground'
            }`}
          >
            <FileText className="w-4 h-4" /> 
            Strategic Proposals
            <span className="ml-1 text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-600 dark:text-cyan-300 font-mono font-bold">
              {b2bProposals.length}
            </span>
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 absolute left-3 top-3 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search leads or partners..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-border bg-card text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
          />
        </div>
      </div>

      {/* TAB CONTENT 1 & 2: LEADS (OUTBOUND / INBOUND) */}
      {(activeTab === 'outbound' || activeTab === 'inbound') && (
        <div className="space-y-4">
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-700 dark:text-amber-300 leading-relaxed">
              <strong>{activeTab === 'outbound' ? 'Flow 1 (Outbound Saudi Execution):' : 'Flow 2 (Inbound Oman Execution):'}</strong>{' '}
              {activeTab === 'outbound'
                ? 'Oman clients wanting Saudi company registration or government services. OSBIC Oman handles billing and assigns execution to verified Saudi B2B subcontractor partner firms.'
                : 'Saudi clients / partners wanting Oman company setup & PRO services. Originated by Saudi Sales/Partner, executed in Oman by OSBIC Oman fulfillment team.'}
            </div>
          </div>

          <div className="bg-card rounded-2xl border border-border overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead className="bg-muted/70 text-xs uppercase text-muted-foreground font-semibold border-b border-border">
                  <tr>
                    <th className="px-6 py-4">Client / Lead</th>
                    <th className="px-6 py-4">Flow Type</th>
                    <th className="px-6 py-4">Assigned B2B Partner</th>
                    <th className="px-6 py-4">Status</th>
                    <th className="px-6 py-4">Partner Cost</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(activeTab === 'outbound' ? outboundLeads : inboundLeads).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-12 text-center text-muted-foreground">
                        No cross-border leads found for this flow. Click <strong>"Assign B2B Partner"</strong> on any lead to populate this dashboard.
                      </td>
                    </tr>
                  ) : (
                    (activeTab === 'outbound' ? outboundLeads : inboundLeads).map((lead) => {
                      const partner = partners.find(p => p.id === lead.b2b_partner_id);
                      const matchedJob =
                        (lead.converted_job_id ? b2bJobs.find((j) => j.id === lead.converted_job_id) : undefined) ||
                        (lead.client_id
                          ? b2bJobs.find((j) => j.client_id === lead.client_id && j.b2b_flow_type === 'inbound_oman_exec') ||
                            b2bJobs.find((j) => j.client_id === lead.client_id)
                          : undefined);

                      const jobStatusColor =
                        matchedJob?.status === 'completed'
                          ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                          : matchedJob?.status === 'cancelled' || matchedJob?.status === 'on_hold'
                          ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                          : 'bg-blue-500/15 text-blue-400 border-blue-500/30';

                      return (
                        <tr key={lead.id} className="hover:bg-muted/50 transition-colors">
                          <td className="px-6 py-4">
                            <div className="font-bold text-foreground text-sm">{lead.contact_name}</div>
                            {lead.company_name && (
                              <div className="text-xs text-muted-foreground">{lead.company_name}</div>
                            )}
                            <div className="text-[11px] text-emerald-500 font-semibold mt-0.5">
                              {lead.nationality || 'GCC Client'}
                            </div>
                          </td>

                          <td className="px-6 py-4">
                            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                              lead.b2b_flow_type === 'outbound_saudi_exec'
                                ? 'bg-blue-500/10 text-blue-500 border-blue-500/30'
                                : 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30'
                            }`}>
                              {lead.b2b_flow_type === 'outbound_saudi_exec' ? (
                                <><ArrowUpRight className="w-3 h-3" /> Oman → Saudi Exec</>
                              ) : (
                                <><ArrowDownLeft className="w-3 h-3" /> Saudi → Oman Exec</>
                              )}
                            </span>
                          </td>

                          <td className="px-6 py-4">
                            {partner ? (
                              <div className="flex items-center gap-2">
                                <Building2 className="w-4 h-4 text-emerald-500" />
                                <div>
                                  <div className="font-bold text-foreground text-xs">{partner.name}</div>
                                  <div className="text-[10px] text-muted-foreground">{partner.country} ({partner.partner_type})</div>
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-amber-500 font-semibold italic">
                                Unassigned Partner
                              </span>
                            )}
                          </td>

                          <td className="px-6 py-4">
                            <div className="space-y-1.5">
                              <span className="capitalize px-2.5 py-1 bg-muted text-foreground rounded-md text-xs font-semibold inline-block">
                                {lead.status}
                              </span>
                              {matchedJob && (
                                <div className="space-y-1 pt-0.5">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${jobStatusColor}`}>
                                      {matchedJob.job_code || 'JOB'} · {String(matchedJob.status || 'active').replace(/_/g, ' ')}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1">
                                    <Users size={11} className="shrink-0" />
                                    <span>Assigned to: {matchedJob.ops_assignee_name || 'Oman Ops'}</span>
                                  </div>
                                </div>
                              )}
                            </div>
                          </td>

                          <td className="px-6 py-4 font-semibold text-foreground text-xs font-mono">
                            {lead.partner_cost ? `${lead.partner_cost} OMR` : '0 OMR'}
                          </td>

                          <td className="px-6 py-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              {/* Flow 2 Inbound: Assign to Oman Ops */}
                              {activeTab === 'inbound' && (
                                <button
                                  onClick={() => setSelectedLeadForOps(lead)}
                                  className={`px-3 py-1.5 text-xs rounded-xl font-bold transition-all shadow-sm flex items-center gap-1.5 active:scale-95 ${
                                    matchedJob
                                      ? 'bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 border border-emerald-500/30'
                                      : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                                  }`}
                                  title="Assign to Oman Ops with OMR Gov Fee calculation"
                                >
                                  <ArrowDownLeft size={13} />
                                  <span>{matchedJob ? 'Reassign / Add Job' : 'Assign Oman Ops'}</span>
                                </button>
                              )}

                              {/* Flow 1 Outbound: Copy KSA Ground Partner Dossier */}
                              {activeTab === 'outbound' && (
                                <button
                                  onClick={() => copyKsaDossier(lead, partner)}
                                  className="px-3 py-1.5 bg-sky-500/15 text-sky-400 hover:bg-sky-500/25 border border-sky-500/30 text-xs rounded-xl font-bold transition-all flex items-center gap-1.5"
                                  title="Copy client dossier to WhatsApp/Email Saudi Ground Partner"
                                >
                                  <Copy size={13} />
                                  <span>Copy Dossier</span>
                                </button>
                              )}

                              {/* WhatsApp Contact */}
                              {lead.contact_phone && (
                                <button
                                  onClick={() => openWhatsApp(lead.contact_whatsapp || lead.contact_phone, lead.contact_name)}
                                  className="p-1.5 rounded-xl bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/20"
                                  title="Chat on WhatsApp"
                                >
                                  <MessageSquare size={13} />
                                </button>
                              )}

                              <button
                                onClick={() => openAssignModal(lead)}
                                className="px-3 py-1.5 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/25 text-xs rounded-xl font-bold transition-all border border-emerald-500/30"
                              >
                                {partner ? 'Manage B2B' : 'Assign Partner'}
                              </button>
                              <button
                                onClick={() => navigate(`/employee/b2b/proposals/new?lead_id=${lead.id}`)}
                                className="px-3 py-1.5 bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 hover:bg-cyan-500/25 text-xs rounded-xl font-bold transition-all border border-cyan-500/30"
                                title="Create B2B Proposal"
                              >
                                B2B Proposal
                              </button>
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

      {/* TAB CONTENT 3: PARTNER DIRECTORY */}
      {activeTab === 'partners' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {filteredPartners.map((partner) => {
            const assignedCount = crossBorderLeads.filter(l => l.b2b_partner_id === partner.id).length;

            return (
              <div key={partner.id} className="bg-card border border-border rounded-2xl p-5 shadow-sm hover:border-emerald-500/50 transition flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 flex items-center justify-center font-bold text-base border border-emerald-500/30">
                        {partner.name.substring(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <h3 className="font-bold text-foreground text-base">{partner.name}</h3>
                        <span className="text-xs text-muted-foreground">
                          {partner.country === 'KSA' ? '🇸🇦 Saudi Arabia Firm' : '🇴🇲 Oman Firm'}
                        </span>
                      </div>
                    </div>
                    <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                      partner.status === 'active' ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30' : 'bg-muted text-muted-foreground border border-border'
                    }`}>
                      {partner.status}
                    </span>
                  </div>

                  <div className="mt-4 pt-4 border-t border-border space-y-2 text-xs">
                    <div className="flex justify-between text-muted-foreground">
                      <span>Contact Person:</span>
                      <span className="font-medium text-foreground">{partner.contact_person || 'N/A'}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Email / Phone:</span>
                      <span className="font-medium text-foreground">{partner.contact_email || partner.contact_phone || 'N/A'}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Partner Role:</span>
                      <span className="capitalize font-medium text-emerald-500">{partner.partner_type}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Assigned Deals:</span>
                      <span className="font-bold text-foreground">{assignedCount} Leads/Jobs</span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-border space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPartnerForClients(partner);
                      setShowPartnerClientsDrawer(true);
                    }}
                    className="w-full py-2 px-3 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-300 font-bold text-xs rounded-xl border border-emerald-500/30 transition flex items-center justify-center gap-1.5 shadow-sm active:scale-95"
                  >
                    <Users size={14} />
                    <span>View Clients & Pipeline ({assignedCount})</span>
                  </button>

                  <div className="flex gap-2">
                    <button
                      onClick={() => navigate(`/employee/b2b/proposals/new?partner_id=${partner.id}`)}
                      className="flex-1 py-1.5 px-3 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 font-bold text-xs rounded-xl border border-cyan-500/20 transition flex items-center justify-center gap-1.5"
                    >
                      <FileText className="w-3.5 h-3.5" /> Proposal
                    </button>
                    {partner.contact_phone && (
                      <button
                        onClick={() => openWhatsApp(partner.contact_phone, partner.contact_person || partner.name)}
                        className="p-1.5 rounded-xl bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/20"
                        title="Chat on WhatsApp"
                      >
                        <MessageSquare size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB CONTENT 4: STRATEGIC PROPOSALS */}
      {activeTab === 'proposals' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-card border border-border p-4 rounded-2xl">
            <div>
              <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
                <FileText className="w-4 h-4 text-cyan-500" />
                Strategic B2B Partnership Proposals
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                All 2-page partnership proposals generated for Saudi and GCC corporate partners in SAR.
              </p>
            </div>
            <button
              onClick={() => navigate('/employee/b2b/proposals/new')}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-md transition flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> New Proposal
            </button>
          </div>

          <div className="bg-card rounded-2xl border border-border overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead className="bg-muted/70 text-xs uppercase text-muted-foreground font-semibold border-b border-border">
                  <tr>
                    <th className="px-6 py-4">Submitted To (Partner / Client)</th>
                    <th className="px-6 py-4">Proposal Scope</th>
                    <th className="px-6 py-4">Package Value (SAR)</th>
                    <th className="px-6 py-4">Prepared By</th>
                    <th className="px-6 py-4">Created Date</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredProposals.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-12 text-center text-muted-foreground">
                        <FileText className="w-8 h-8 text-muted-foreground mx-auto mb-2 opacity-50" />
                        No B2B proposals found. Click <strong>"New Proposal"</strong> or generate one from any B2B partner.
                      </td>
                    </tr>
                  ) : (
                    filteredProposals.map((proposal) => {
                      const recipientName = proposal.metadata?.b2b_submitted_to || proposal.client?.company_name || proposal.lead?.company_name || proposal.client?.full_name || proposal.lead?.contact_name || 'N/A';
                      const phone = proposal.metadata?.b2b_submitted_phone || proposal.client?.phone || proposal.lead?.contact_phone || '';
                      const title = proposal.metadata?.b2b_proposal_title || 'Oman Company Formation Services';
                      const preparedBy = proposal.metadata?.b2b_prepared_by || (proposal as any).employee?.full_name || 'OSBIC TEAM';
                      const createdDate = (proposal as any).created_at ? new Date((proposal as any).created_at).toLocaleDateString() : 'Recent';
                      const amount = proposal.total_amount || proposal.metadata?.pkg_existing_cr || 12250;

                      return (
                        <tr key={proposal.id} className="hover:bg-muted/50 transition-colors">
                          <td className="px-6 py-4">
                            <div className="font-bold text-foreground text-sm uppercase">{recipientName}</div>
                            {phone && (
                              <div className="text-xs text-muted-foreground font-mono mt-0.5">{phone}</div>
                            )}
                          </td>

                          <td className="px-6 py-4">
                            <div className="font-semibold text-foreground text-xs">{title}</div>
                            <span className="inline-block mt-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/30">
                              2-Page Partnership Model
                            </span>
                          </td>

                          <td className="px-6 py-4 font-bold text-emerald-600 dark:text-emerald-400 text-sm font-mono">
                            {Number(amount).toLocaleString()} {proposal.currency || 'SAR'}
                          </td>

                          <td className="px-6 py-4 text-xs font-medium text-foreground">
                            {preparedBy}
                          </td>

                          <td className="px-6 py-4 text-xs text-muted-foreground">
                            {createdDate}
                          </td>

                          <td className="px-6 py-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                onClick={() => navigate(`/employee/b2b/proposals/${proposal.id}`)}
                                className="px-3 py-1.5 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/25 text-xs rounded-xl font-bold transition-all border border-emerald-500/30"
                              >
                                View / Edit
                              </button>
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

      {/* MODAL 1: ADD B2B PARTNER */}
      {showAddPartnerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="bg-card rounded-2xl max-w-md w-full p-6 border border-border shadow-2xl space-y-4 text-foreground">
            <div className="flex justify-between items-center border-b border-border pb-3">
              <h3 className="font-bold text-lg text-foreground flex items-center gap-2">
                <Handshake className="w-5 h-5 text-emerald-500" /> Add B2B Partner Firm
              </h3>
              <button onClick={() => setShowAddPartnerModal(false)} className="text-muted-foreground hover:text-foreground">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreatePartner} className="space-y-3 text-sm">
              <div>
                <label className="block font-medium text-foreground mb-1">Company / Partner Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Al-Riyadh Corporate Services LLC"
                  value={newPartner.name}
                  onChange={(e) => setNewPartner({ ...newPartner, name: e.target.value })}
                  className="w-full px-3 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-foreground mb-1">Country</label>
                  <select
                    value={newPartner.country}
                    onChange={(e) => setNewPartner({ ...newPartner, country: e.target.value as any })}
                    className="w-full px-3 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="KSA">🇸🇦 Saudi Arabia (KSA)</option>
                    <option value="OMN">🇴🇲 Oman (OMN)</option>
                    <option value="OTHER">GCC / Other</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-foreground mb-1">Partner Role</label>
                  <select
                    value={newPartner.partner_type}
                    onChange={(e) => setNewPartner({ ...newPartner, partner_type: e.target.value as any })}
                    className="w-full px-3 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="execution">Subcontractor / Execution</option>
                    <option value="sales_referral">Lead Referral / Agent</option>
                    <option value="hybrid">Hybrid Partner</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-foreground mb-1">Contact Person</label>
                  <input
                    type="text"
                    placeholder="Manager Name"
                    value={newPartner.contact_person}
                    onChange={(e) => setNewPartner({ ...newPartner, contact_person: e.target.value })}
                    className="w-full px-3 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block font-medium text-foreground mb-1">Contact Phone</label>
                  <input
                    type="text"
                    placeholder="+966 5..."
                    value={newPartner.contact_phone}
                    onChange={(e) => setNewPartner({ ...newPartner, contact_phone: e.target.value })}
                    className="w-full px-3 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <button type="button" onClick={() => setShowAddPartnerModal(false)} className="px-4 py-2 border border-border rounded-lg text-foreground hover:bg-muted">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-emerald-600 text-white rounded-lg font-semibold hover:bg-emerald-500 transition-colors">Save B2B Partner</button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* MODAL 2: ASSIGN PARTNER TO LEAD */}
      {selectedLeadForAssign && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="bg-card rounded-2xl max-w-lg w-full p-6 border border-border shadow-2xl space-y-4 text-foreground">
            <div className="flex justify-between items-center border-b border-border pb-3">
              <div>
                <h3 className="font-bold text-lg text-foreground">B2B Cross-Border Setup</h3>
                <p className="text-xs text-muted-foreground">Lead: {selectedLeadForAssign.contact_name}</p>
              </div>
              <button onClick={() => setSelectedLeadForAssign(null)} className="text-muted-foreground hover:text-foreground">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div>
                <label className="block font-medium text-foreground mb-1">Operation Flow Type</label>
                <select
                  value={assignState.flow_type}
                  onChange={(e) => setAssignState({ ...assignState, flow_type: e.target.value as any })}
                  className="w-full px-3 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="outbound_saudi_exec">Flow 1: Outbound (Oman Client → Saudi Execution)</option>
                  <option value="inbound_oman_exec">Flow 2: Inbound (Saudi Client → Oman Execution)</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-foreground mb-1">Assigned B2B Subcontractor / Partner</label>
                <select
                  value={assignState.partner_id}
                  onChange={(e) => setAssignState({ ...assignState, partner_id: e.target.value })}
                  className="w-full px-3 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="">-- Select B2B Partner Firm --</option>
                  {partners.map(p => (
                    <option key={p.id} value={p.id}>{p.name} ({p.country})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-foreground mb-1">Partner Cost / Fee (OMR)</label>
                <input
                  type="number"
                  placeholder="Wholesale fee billed by partner..."
                  value={assignState.partner_cost}
                  onChange={(e) => setAssignState({ ...assignState, partner_cost: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block font-medium text-foreground mb-1">Execution Notes</label>
                <textarea
                  rows={3}
                  placeholder="Special instructions or partner scope..."
                  value={assignState.partner_notes}
                  onChange={(e) => setAssignState({ ...assignState, partner_notes: e.target.value })}
                  className="w-full px-3 py-2 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <button onClick={() => setSelectedLeadForAssign(null)} className="px-4 py-2 border border-border rounded-lg text-foreground hover:bg-muted">Cancel</button>
                <button onClick={handleSaveLeadAssignment} className="px-4 py-2 bg-emerald-600 text-white rounded-lg font-semibold hover:bg-emerald-500 transition-colors">Update Lead Assignment</button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
      {/* Drawer: B2B Partner Client Roster & Pipeline */}
      <B2BPartnerClientsDrawer
        isOpen={showPartnerClientsDrawer}
        onClose={() => {
          setShowPartnerClientsDrawer(false);
          setSelectedPartnerForClients(null);
        }}
        partner={selectedPartnerForClients}
        leads={leads}
        onRefresh={() => {
          refetchLeads();
          refetchPartners();
        }}
      />

      {/* Modal: Assign Saudi Inbound Work to Oman Ops Team */}
      <AssignToOmanOpsModal
        isOpen={!!selectedLeadForOps}
        onClose={() => setSelectedLeadForOps(null)}
        lead={selectedLeadForOps}
        onSuccess={() => {
          refetchLeads();
          refetchB2bJobs();
        }}
        defaultSarRate={sarRate}
      />
    </div>
  );
}
