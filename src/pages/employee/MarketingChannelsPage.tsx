import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Check,
  Copy,
  DollarSign,
  ExternalLink,
  FileText,
  Globe,
  Link2,
  MessageCircle,
  MousePointerClick,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import { useBranch } from '../../contexts/BranchContext';
import { useMarketingIntegrations } from '../../hooks/employee/useMarketingIntegrations';
import MarketingChannelsPanel from '../../components/employee/MarketingChannelsPanel';

type DataTabKey = 'meta_forms' | 'ig_dms' | 'numbers' | 'google_website' | 'ad_spend' | 'activity';
type PageSection = 'connections' | DataTabKey;

const VALID_TABS: DataTabKey[] = ['meta_forms', 'ig_dms', 'numbers', 'google_website', 'ad_spend', 'activity'];

const normalizeDigits = (val?: string | null) => (val || '').replace(/\D/g, '');

function classifyLeadCapture(lead: any): { isAutoCaptured: boolean; captureLabel: string } {
  const leadgenId = String(lead.leadgen_id || '');
  const threadId = String(lead.external_thread_id || '');

  if (threadId.startsWith('ig:')) {
    return { isAutoCaptured: true, captureLabel: 'Auto · Instagram DM API' };
  }
  if (threadId.startsWith('wa:') || Boolean(lead.ctwa_clid)) {
    return { isAutoCaptured: true, captureLabel: 'Auto · WhatsApp Cloud API' };
  }
  if (leadgenId.startsWith('gads_')) {
    return { isAutoCaptured: true, captureLabel: 'Auto · Google Ads Webhook' };
  }
  if (
    Boolean(lead.integration_id) ||
    Boolean(leadgenId) ||
    Boolean(lead.form_id) ||
    Boolean(lead.ad_id) ||
    Boolean(lead.campaign_id)
  ) {
    return { isAutoCaptured: true, captureLabel: 'Auto · Meta / Ad API' };
  }
  if (
    Boolean(lead.landing_page_url) ||
    Boolean(lead.gclid) ||
    Boolean(lead.fbclid) ||
    (Boolean(lead.utm_source) && !lead.assigned_by)
  ) {
    return { isAutoCaptured: true, captureLabel: 'Auto · Website Form API' };
  }
  return { isAutoCaptured: false, captureLabel: 'Manual · Sales Entry' };
}

function describeWebhookActivity(provider: string, eventType: string, status: string, errorMessage?: string | null): string {
  if (provider === 'sla_monitor') {
    return status === 'processed'
      ? '15-Minute Uncalled Lead Alert sent to managers & sales team'
      : errorMessage || 'SLA alert check completed';
  }
  if (provider === 'meta_capi') {
    return status === 'processed'
      ? 'Won Job conversion signal sent back to Meta Ads (CAPI)'
      : errorMessage || 'Meta CAPI conversion signal failed';
  }

  const prov =
    provider === 'instagram'
      ? 'Instagram'
      : provider === 'whatsapp_business_account'
      ? 'WhatsApp'
      : provider === 'google_ads'
      ? 'Google Ads'
      : 'Facebook / Meta';

  if (status === 'failed') {
    return errorMessage || `Could not save update from ${prov} (${eventType})`;
  }
  if (status === 'processed') {
    if (eventType === 'instagram') return 'New Instagram DM or reply saved into CRM';
    if (eventType === 'whatsapp_business_account') return 'New WhatsApp customer message saved into CRM';
    return `New lead saved automatically from ${prov}`;
  }
  if (status === 'skipped') {
    return `Ping received from ${prov} — already recorded or test/non-lead event`;
  }
  return `Incoming ${eventType} notification from ${prov}`;
}

interface KpiCardItem {
  label: string;
  value: string | number;
  unit?: string;
  hint: string;
  accent?: string;
  icon: any;
}

export default function MarketingChannelsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { selectedBranchId } = useBranch();
  const isAdminRoute = location.pathname.startsWith('/admin');
  const marketingHubPath = isAdminRoute ? '/admin/marketing' : '/employee/marketing';

  const {
    integrations,
    adInsights,
    trackingNumbers,
    webhookLogs,
    syncMetaNow,
    sendIgReply,
    runSlaCheck,
  } = useMarketingIntegrations(selectedBranchId);

  const [igReplyDrafts, setIgReplyDrafts] = useState<Record<string, string>>({});

  const urlTab = searchParams.get('tab') as DataTabKey | null;
  const urlView = searchParams.get('view');

  const [viewMode, setViewMode] = useState<'connections' | 'data'>(
    urlView === 'data' || (urlTab && VALID_TABS.includes(urlTab)) ? 'data' : 'connections'
  );
  const [dataTab, setDataTab] = useState<DataTabKey>(
    urlTab && VALID_TABS.includes(urlTab) ? urlTab : 'meta_forms'
  );

  // Per-page local filters
  const [selectedIntegrationId, setSelectedIntegrationId] = useState<string | null>(null);
  const [metaFormPlatformFilter, setMetaFormPlatformFilter] = useState<'all' | 'instagram' | 'facebook'>('all');
  const [igDmFilter, setIgDmFilter] = useState<'all' | 'paid' | 'organic'>('all');
  const [selectedPhoneNumber, setSelectedPhoneNumber] = useState<string | null>(null);
  const [googleWebFilter, setGoogleWebFilter] = useState<'all' | 'google' | 'website'>('all');
  const [spendPlatformFilter, setSpendPlatformFilter] = useState<'all' | 'instagram' | 'facebook'>('all');
  const [includeManualLeads, setIncludeManualLeads] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Sync URL query params <-> page state (so sidebar clicks & browser back/forward work seamlessly)
  useEffect(() => {
    const paramView = searchParams.get('view');
    const paramTab = searchParams.get('tab') as DataTabKey | null;
    if (paramView === 'data' || (paramTab && VALID_TABS.includes(paramTab))) {
      setViewMode('data');
      if (paramTab && VALID_TABS.includes(paramTab)) {
        setDataTab(paramTab);
      }
    } else if (paramView === 'connections' || (!paramView && !paramTab)) {
      setViewMode('connections');
    }
    setSearchTerm('');
  }, [searchParams]);

  const currentSection: PageSection = viewMode === 'connections' ? 'connections' : dataTab;

  const navigateSection = (section: PageSection) => {
    if (section === 'connections') {
      setViewMode('connections');
      setSearchParams({ view: 'connections' }, { replace: true });
    } else {
      setViewMode('data');
      setDataTab(section);
      setSearchParams({ view: 'data', tab: section }, { replace: true });
    }
  };

  const { data: leads = [], isLoading: isLoadingLeads, refetch: refetchLeads } = useQuery({
    queryKey: ['marketing', 'channels_leads'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('leads')
        .select('*, lead_sources:source_id(id, name)')
        .order('created_at', { ascending: false })
        .limit(500);
      if (error) {
        console.warn('Error fetching leads for channel explorer:', error.message);
        return [];
      }
      return (data || []) as any[];
    },
  });

  const { data: salesStaff = [] } = useQuery({
    queryKey: ['marketing', 'sales_staff'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, avatar_url, role, branch_id, can_do_sales, is_manager')
        .or('can_do_sales.eq.true,role.eq.admin,is_manager.eq.true');
      if (error) return [];
      return data || [];
    },
  });

  const activeIntegrations = useMemo(
    () => integrations.filter((i) => i.status !== 'disconnected'),
    [integrations]
  );

  const selectedIntegration = useMemo(
    () => activeIntegrations.find((i) => i.id === selectedIntegrationId) || null,
    [activeIntegrations, selectedIntegrationId]
  );

  const staffMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of salesStaff as any[]) {
      if (s.id) map.set(s.id, s.full_name || 'Staff');
    }
    return map;
  }, [salesStaff]);

  const trackingNumberMap = useMemo(() => {
    const map = new Map<string, { label: string; platform: string; campaign_name: string | null }>();
    for (const tn of trackingNumbers) {
      map.set(normalizeDigits(tn.phone_number), {
        label: tn.label,
        platform: tn.platform,
        campaign_name: tn.campaign_name,
      });
    }
    return map;
  }, [trackingNumbers]);

  const matchesSearch = (lead: any, q: string) => {
    if (!q) return true;
    return (
      (lead.contact_name || '').toLowerCase().includes(q) ||
      (lead.contact_phone || '').toLowerCase().includes(q) ||
      (lead.contact_email || '').toLowerCase().includes(q) ||
      (lead.utm_campaign || '').toLowerCase().includes(q) ||
      (lead.source_account || '').toLowerCase().includes(q) ||
      (lead.ad_name || '').toLowerCase().includes(q) ||
      (lead.receiving_phone_number || '').toLowerCase().includes(q) ||
      (lead.utm_term || '').toLowerCase().includes(q) ||
      (lead.notes || '').toLowerCase().includes(q) ||
      (lead.lead_code || '').toLowerCase().includes(q)
    );
  };

  // Base segmented buckets (separates Auto-Captured API leads from Manual Sales Entries)
  const channelBuckets = useMemo(() => {
    const metaFormsAll: any[] = [];
    const igDmsAll: any[] = [];
    const numberLeads: any[] = [];
    const googleWebsiteAll: any[] = [];

    for (const lead of leads) {
      const ch = String(lead.channel_platform || '').toLowerCase();
      const srcName = String(lead.lead_sources?.name || '').toLowerCase();
      const utmMed = String(lead.utm_medium || '').toLowerCase();
      const threadId = String(lead.external_thread_id || '');
      const captureInfo = classifyLeadCapture(lead);

      const isIgDm = ch === 'instagram' && (threadId.startsWith('ig:') || utmMed.includes('dm'));
      const isMetaForm =
        !isIgDm &&
        (Boolean(lead.leadgen_id) ||
          ch === 'facebook' ||
          ch === 'instagram' ||
          srcName.includes('meta') ||
          srcName.includes('facebook') ||
          srcName.includes('instagram'));

      const isNumberLead = Boolean(lead.receiving_phone_number);
      const isGoogle = ch === 'google' || Boolean(lead.gclid) || srcName.includes('google');
      const isWebsite =
        ch === 'website' || srcName.includes('website') || srcName.includes('astro') || srcName.includes('setup.osbic');

      const enriched = {
        ...lead,
        _isAutoCaptured: captureInfo.isAutoCaptured,
        _captureLabel: captureInfo.captureLabel,
      };

      if (isMetaForm) {
        const isIg = ch === 'instagram' || srcName.includes('instagram');
        metaFormsAll.push({ ...enriched, _isIg: isIg });
      }
      if (isIgDm) {
        const isPaid = Boolean(lead.ad_id) || utmMed.includes('paid');
        igDmsAll.push({ ...enriched, _isPaidDm: isPaid });
      }
      if (isNumberLead) {
        numberLeads.push(enriched);
      }
      if (isGoogle || isWebsite) {
        googleWebsiteAll.push({ ...enriched, _isGoogle: isGoogle });
      }
    }

    const filterBucket = (arr: any[]) => (includeManualLeads ? arr : arr.filter((l) => l._isAutoCaptured));

    return {
      metaForms: filterBucket(metaFormsAll),
      metaFormsManualCount: metaFormsAll.filter((l) => !l._isAutoCaptured).length,
      igDms: filterBucket(igDmsAll),
      igDmsManualCount: igDmsAll.filter((l) => !l._isAutoCaptured).length,
      numberLeads,
      googleWebsiteLeads: filterBucket(googleWebsiteAll),
      googleWebsiteManualCount: googleWebsiteAll.filter((l) => !l._isAutoCaptured).length,
    };
  }, [leads, includeManualLeads]);

  // Visible rows for the active page after sub-filters & search
  const visibleMetaForms = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return channelBuckets.metaForms.filter((lead) => {
      if (selectedIntegrationId && lead.integration_id !== selectedIntegrationId) return false;
      if (metaFormPlatformFilter === 'instagram' && !lead._isIg) return false;
      if (metaFormPlatformFilter === 'facebook' && lead._isIg) return false;
      return matchesSearch(lead, q);
    });
  }, [channelBuckets.metaForms, selectedIntegrationId, metaFormPlatformFilter, searchTerm]);

  const visibleIgDms = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return channelBuckets.igDms.filter((lead) => {
      if (selectedIntegrationId && lead.integration_id !== selectedIntegrationId) return false;
      if (igDmFilter === 'paid' && !lead._isPaidDm) return false;
      if (igDmFilter === 'organic' && lead._isPaidDm) return false;
      return matchesSearch(lead, q);
    });
  }, [channelBuckets.igDms, selectedIntegrationId, igDmFilter, searchTerm]);

  const visibleNumberLeads = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return channelBuckets.numberLeads.filter((lead) => {
      if (selectedPhoneNumber && normalizeDigits(lead.receiving_phone_number) !== normalizeDigits(selectedPhoneNumber)) {
        return false;
      }
      return matchesSearch(lead, q);
    });
  }, [channelBuckets.numberLeads, selectedPhoneNumber, searchTerm]);

  const visibleGoogleWebsite = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return channelBuckets.googleWebsiteLeads.filter((lead) => {
      if (googleWebFilter === 'google' && !lead._isGoogle) return false;
      if (googleWebFilter === 'website' && lead._isGoogle) return false;
      return matchesSearch(lead, q);
    });
  }, [channelBuckets.googleWebsiteLeads, googleWebFilter, searchTerm]);

  // Ad spend aggregation
  const filteredInsights = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return adInsights.filter((row) => {
      if (selectedIntegrationId && row.integration_id !== selectedIntegrationId) return false;
      if (spendPlatformFilter !== 'all' && row.platform.toLowerCase() !== spendPlatformFilter) return false;
      if (!q) return true;
      return (
        (row.campaign_name || '').toLowerCase().includes(q) ||
        (row.adset_name || '').toLowerCase().includes(q) ||
        (row.ad_name || '').toLowerCase().includes(q) ||
        row.platform.toLowerCase().includes(q)
      );
    });
  }, [adInsights, selectedIntegrationId, spendPlatformFilter, searchTerm]);

  const aggregatedCampaigns = useMemo(() => {
    const map = new Map<
      string,
      {
        campaign_id: string;
        campaign_name: string;
        platform: string;
        currency: string;
        spend: number;
        impressions: number;
        clicks: number;
        leads_reported: number;
        crm_leads: number;
        last_synced: string;
      }
    >();

    for (const row of filteredInsights) {
      const key = `${row.campaign_id}::${row.platform}`;
      const prev = map.get(key);
      if (!prev) {
        map.set(key, {
          campaign_id: row.campaign_id,
          campaign_name: row.campaign_name || `Campaign ${row.campaign_id}`,
          platform: row.platform,
          currency: row.currency || 'OMR',
          spend: Number(row.spend || 0),
          impressions: Number(row.impressions || 0),
          clicks: Number(row.clicks || 0),
          leads_reported: Number(row.leads_reported || 0),
          crm_leads: 0,
          last_synced: row.synced_at,
        });
      } else {
        prev.spend += Number(row.spend || 0);
        prev.impressions += Number(row.impressions || 0);
        prev.clicks += Number(row.clicks || 0);
        prev.leads_reported += Number(row.leads_reported || 0);
        if (row.synced_at > prev.last_synced) prev.last_synced = row.synced_at;
      }
    }

    for (const lead of [...channelBuckets.metaForms, ...channelBuckets.igDms]) {
      for (const camp of map.values()) {
        const sameId = lead.campaign_id && String(lead.campaign_id) === camp.campaign_id;
        const sameName =
          lead.utm_campaign &&
          camp.campaign_name &&
          String(lead.utm_campaign).toLowerCase() === camp.campaign_name.toLowerCase();
        if (sameId || sameName) {
          camp.crm_leads += 1;
          break;
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => b.spend - a.spend || b.impressions - a.impressions);
  }, [filteredInsights, channelBuckets.metaForms, channelBuckets.igDms]);

  // Page-specific Header Config & KPI Cards
  const pageConfig = useMemo((): {
    title: string;
    badge: string;
    subtitle: string;
    icon: any;
    kpis: KpiCardItem[];
  } => {
    switch (currentSection) {
      case 'connections': {
        const igCount = activeIntegrations.filter((i) => Boolean(i.instagram_username)).length;
        const adAcctCount = activeIntegrations.filter((i) => Boolean(i.ad_account_id)).length;
        return {
          title: 'Connected Channels',
          badge: 'Setup & Routing',
          subtitle: 'Connect Facebook Pages & Instagram profiles, configure auto-assignment, and manage advertised Campaign Numbers.',
          icon: Link2,
          kpis: [
            { label: 'Connected Pages', value: activeIntegrations.length, hint: 'Active Meta Page integrations', icon: Link2, accent: 'text-indigo-400' },
            { label: 'Instagram Linked', value: igCount, hint: 'Connected IG Business profiles', icon: MessageCircle, accent: 'text-pink-400' },
            { label: 'Ad Accounts Linked', value: adAcctCount, hint: 'Syncing daily ad spend', icon: DollarSign, accent: 'text-amber-400' },
            { label: 'Campaign Numbers', value: trackingNumbers.length, hint: 'Registered call / WA numbers', icon: Phone, accent: 'text-emerald-400' },
          ],
        };
      }
      case 'meta_forms': {
        const list = selectedIntegrationId
          ? channelBuckets.metaForms.filter((l) => l.integration_id === selectedIntegrationId)
          : channelBuckets.metaForms;
        const igCount = list.filter((l) => l._isIg).length;
        const fbCount = list.length - igCount;
        const newCount = list.filter((l) => l.status === 'new').length;
        return {
          title: 'Meta & IG Form Leads',
          badge: 'Instant Lead Forms',
          subtitle: 'Prospects submitted directly through Facebook & Instagram Lead Ad Forms.',
          icon: FileText,
          kpis: [
            { label: 'Total Form Leads', value: list.length, hint: selectedIntegration ? `From ${selectedIntegration.account_name}` : 'Facebook & Instagram combined', icon: Users, accent: 'text-foreground' },
            { label: 'From Instagram Ads', value: igCount, hint: 'Submitted via Instagram forms', icon: MessageCircle, accent: 'text-pink-400' },
            { label: 'From Facebook Ads', value: fbCount, hint: 'Submitted via Facebook forms', icon: FileText, accent: 'text-indigo-400' },
            { label: 'New / Uncontacted', value: newCount, hint: 'Awaiting first sales call', icon: Activity, accent: 'text-amber-400' },
          ],
        };
      }
      case 'ig_dms': {
        const list = selectedIntegrationId
          ? channelBuckets.igDms.filter((l) => l.integration_id === selectedIntegrationId)
          : channelBuckets.igDms;
        const paidCount = list.filter((l) => l._isPaidDm).length;
        const organicCount = list.length - paidCount;
        const newCount = list.filter((l) => l.status === 'new').length;
        return {
          title: 'Instagram Direct Messages',
          badge: 'IG Inbox Leads',
          subtitle: 'Customer messages received directly on your connected Instagram Business profile.',
          icon: MessageCircle,
          kpis: [
            { label: 'Total DM Leads', value: list.length, hint: 'Instagram DM conversations logged', icon: MessageCircle, accent: 'text-pink-400' },
            { label: 'From Paid IG Ads', value: paidCount, hint: 'Click-to-Instagram-DM ads', icon: DollarSign, accent: 'text-amber-400' },
            { label: 'Organic Profile DMs', value: organicCount, hint: 'Direct profile messages', icon: Users, accent: 'text-indigo-400' },
            { label: 'Awaiting Reply', value: newCount, hint: 'Status still New', icon: Activity, accent: 'text-emerald-400' },
          ],
        };
      }
      case 'numbers': {
        const list = channelBuckets.numberLeads;
        const autoWaCount = list.filter((l) => String(l.external_thread_id || '').startsWith('wa:')).length;
        const manualCount = list.length - autoWaCount;
        return {
          title: 'Campaign Number Leads',
          badge: 'Phone & WhatsApp Tracking',
          subtitle: 'Every customer inquiry received on your advertised phone and WhatsApp numbers.',
          icon: Phone,
          kpis: [
            { label: 'Active Numbers', value: trackingNumbers.length, hint: 'Phone & WhatsApp ad lines', icon: Phone, accent: 'text-emerald-400' },
            { label: 'Total Inquiries', value: list.length, hint: 'Logged across all numbers', icon: Users, accent: 'text-foreground' },
            { label: 'Auto via WhatsApp', value: autoWaCount, hint: 'Captured via WhatsApp Cloud API', icon: MessageCircle, accent: 'text-emerald-400' },
            { label: 'Tagged by Sales Reps', value: manualCount, hint: 'Selected during Add Lead', icon: FileText, accent: 'text-blue-400' },
          ],
        };
      }
      case 'google_website': {
        const list = channelBuckets.googleWebsiteLeads;
        const gCount = list.filter((l) => l._isGoogle).length;
        const wCount = list.length - gCount;
        const convertedOrQuoted = list.filter((l) => ['quoted', 'negotiating', 'converted'].includes(l.status)).length;
        return {
          title: 'Google & Website Leads',
          badge: 'Search & Landing Pages',
          subtitle: 'Leads captured from Google Ads lead forms and setup.osbic.net website inquiry forms.',
          icon: Globe,
          kpis: [
            { label: 'Total Inquiries', value: list.length, hint: 'Google Ads + Website forms', icon: Globe, accent: 'text-foreground' },
            { label: 'Google Ads Leads', value: gCount, hint: 'With GCLID / Google webhook', icon: MousePointerClick, accent: 'text-blue-400' },
            { label: 'Website Forms', value: wCount, hint: 'From setup.osbic.net', icon: FileText, accent: 'text-orange-400' },
            { label: 'Quoted / Won', value: convertedOrQuoted, hint: 'Progressed to quote or sale', icon: Check, accent: 'text-emerald-400' },
          ],
        };
      }
      case 'ad_spend': {
        const spend = filteredInsights.reduce((s, r) => s + Number(r.spend || 0), 0);
        const views = filteredInsights.reduce((s, r) => s + Number(r.impressions || 0), 0);
        const clicks = filteredInsights.reduce((s, r) => s + Number(r.clicks || 0), 0);
        const ctr = views > 0 ? ((clicks / views) * 100).toFixed(2) : '0.00';
        const currency = filteredInsights[0]?.currency || activeIntegrations[0]?.currency || 'OMR';
        const totalCrmLeads = aggregatedCampaigns.reduce((s, c) => s + c.crm_leads, 0);
        const totalReported = filteredInsights.reduce((s, r) => s + Number(r.leads_reported || 0), 0);
        const div = totalCrmLeads > 0 ? totalCrmLeads : totalReported;
        const avgCpl = spend > 0 && div > 0 ? (spend / div).toFixed(2) : '—';
        return {
          title: 'Ad Spend & Cost Per Lead',
          badge: 'Meta Ads Budget',
          subtitle: '30-day money spent, ad views, clicks, and true Cost Per Lead synced from Meta Ads Manager.',
          icon: BarChart3,
          kpis: [
            { label: 'Money Spent (30d)', value: spend.toFixed(2), unit: currency, hint: 'Across selected campaigns', icon: DollarSign, accent: 'text-amber-400' },
            { label: 'Total Ad Views', value: views.toLocaleString(), hint: 'Impressions reported by Meta', icon: Users, accent: 'text-foreground' },
            { label: 'Total Clicks', value: clicks.toLocaleString(), unit: `(${ctr}% CTR)`, hint: 'Link & ad clicks', icon: MousePointerClick, accent: 'text-indigo-400' },
            { label: 'Avg Cost Per Lead', value: avgCpl, unit: avgCpl !== '—' ? currency : undefined, hint: 'Money spent ÷ leads received', icon: BarChart3, accent: 'text-emerald-400' },
          ],
        };
      }
      case 'activity': {
        const saved = webhookLogs.filter((l) => l.status === 'processed').length;
        const skipped = webhookLogs.filter((l) => l.status === 'skipped').length;
        const failed = webhookLogs.filter((l) => l.status === 'failed').length;
        return {
          title: 'Auto-Receive Activity',
          badge: 'Webhook Delivery Receipts',
          subtitle: 'Live health receipts showing whenever Meta, Instagram, WhatsApp, or Google sends an inquiry to OSBIC.',
          icon: Activity,
          kpis: [
            { label: 'Pings Received', value: webhookLogs.length, hint: 'Last 25 webhook events', icon: Activity, accent: 'text-foreground' },
            { label: 'Saved Automatically', value: saved, hint: 'Leads or messages stored', icon: Check, accent: 'text-emerald-400' },
            { label: 'Skipped / Duplicates', value: skipped, hint: 'Already saved or test ping', icon: FileText, accent: 'text-muted-foreground' },
            { label: 'Needs Attention', value: failed, hint: 'Delivery errors to review', icon: X, accent: failed > 0 ? 'text-rose-400' : 'text-muted-foreground' },
          ],
        };
      }
    }
  }, [
    currentSection,
    activeIntegrations,
    trackingNumbers.length,
    channelBuckets,
    selectedIntegrationId,
    selectedIntegration,
    filteredInsights,
    aggregatedCampaigns,
    webhookLogs,
  ]);

  const functionsBaseUrl = `${(import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '')}/functions/v1`;
  const endpoints = [
    {
      key: 'meta-oauth',
      label: 'Meta Login Redirect URL',
      url: `${functionsBaseUrl}/meta-oauth`,
      purpose: 'Used inside Meta App → Facebook Login for Business → Valid OAuth Redirect URIs',
    },
    {
      key: 'meta-webhook',
      label: 'Meta Lead Forms, Instagram DM & WhatsApp Webhook',
      url: `${functionsBaseUrl}/meta-lead-webhook`,
      purpose: 'Receives instant Facebook/IG Lead Forms, Instagram DMs, and WhatsApp Cloud messages',
    },
    {
      key: 'google-webhook',
      label: 'Google Ads Lead Form Webhook',
      url: `${functionsBaseUrl}/google-lead-webhook`,
      purpose: 'Paste into Google Ads → Lead Form Asset → Lead delivery (with GOOGLE_ADS_WEBHOOK_KEY)',
    },
    {
      key: 'website-lead',
      label: 'Website Form Endpoint (setup.osbic.net)',
      url: `${functionsBaseUrl}/website-lead`,
      purpose: 'Used by setup.osbic.net landing page inquiry forms',
    },
    {
      key: 'cron-automations',
      label: 'Scheduled Cron URL (15-Min SLA + Auto Meta Sync)',
      url: `${functionsBaseUrl}/marketing-automations`,
      purpose: 'Optional free background cron (POST with x-cron-secret header every 15 mins)',
    },
  ];

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      toast.success('Copied to clipboard');
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      toast.error('Failed to copy');
    }
  };

  const handleSelectIntegration = (id: string | null) => {
    setSelectedIntegrationId(id);
    if (id) {
      navigateSection('meta_forms');
    }
  };

  const handleSelectPhoneNumber = (phone: string | null) => {
    setSelectedPhoneNumber(phone);
    setSelectedIntegrationId(null);
    if (phone) {
      navigateSection('numbers');
    }
  };

  const renderPipelineFilterBanner = (manualCount: number) => (
    <div
      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-xs ${
        includeManualLeads
          ? 'bg-blue-500/10 border-blue-500/25 text-foreground'
          : 'bg-emerald-500/10 border-emerald-500/25 text-foreground'
      }`}
    >
      <div className="flex items-center gap-2">
        <ShieldCheck
          size={15}
          className={includeManualLeads ? 'text-blue-400 shrink-0' : 'text-emerald-400 shrink-0'}
        />
        <span>
          {includeManualLeads ? (
            <>
              <strong>Combined View:</strong> Showing automatic integration leads together with{' '}
              <strong>{manualCount}</strong> manual sales entries.
            </>
          ) : (
            <>
              <strong>Auto-Captured Pipeline Only:</strong> Showing only real automatic leads from the integration
              {manualCount > 0 ? ` (${manualCount} manual sales entries hidden)` : ''}.
            </>
          )}
        </span>
      </div>
      {manualCount > 0 && (
        <button
          type="button"
          onClick={() => setIncludeManualLeads((prev) => !prev)}
          className={`px-3 py-1 rounded-lg font-bold text-[11px] shrink-0 cursor-pointer border transition-colors ${
            includeManualLeads
              ? 'bg-card border-border text-foreground hover:bg-muted'
              : 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/30'
          }`}
        >
          {includeManualLeads ? 'Show Auto-Captured Only' : `+ Include Manual Sales (${manualCount})`}
        </button>
      )}
    </div>
  );

  const renderStandardLeadTable = (rows: any[], mode: 'meta_forms' | 'numbers' | 'google_website') => {
    if (rows.length === 0) {
      const emptyHints: Record<typeof mode, string> = {
        meta_forms: includeManualLeads
          ? 'No Meta or Instagram Lead Form submissions match this view yet.'
          : '0 automatic leads received directly from Facebook/Instagram Lead Ads yet (manual leads added by sales reps are hidden so you can clearly verify your Meta integration).',
        numbers: selectedPhoneNumber
          ? `No inquiries logged yet for ${selectedPhoneNumber}. Select this number in "Add Lead" when a customer calls/WhatsApps it, or connect it via WhatsApp Cloud API.`
          : 'No leads tagged to a Campaign Number yet. Register your ad phone/WhatsApp numbers on Connected Channels and tag them when recording leads.',
        google_website: includeManualLeads
          ? 'No Google Ads or Website form leads found for this filter.'
          : '0 automatic leads captured directly from Google Ads Webhook or setup.osbic.net API for this filter (manual sales entries are hidden by default).',
      };
      return (
        <div className="p-8 rounded-2xl bg-muted/20 border border-dashed border-border text-center space-y-2">
          <p className="text-sm font-bold text-foreground">No Leads Found in This View</p>
          <p className="text-xs text-muted-foreground max-w-xl mx-auto">{emptyHints[mode]}</p>
        </div>
      );
    }

    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted/40 border-b border-border text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="py-2.5 px-3">Date</th>
              <th className="py-2.5 px-3">Customer & Contact</th>
              <th className="py-2.5 px-3">{mode === 'numbers' ? 'Campaign Number Used' : 'Source / Account'}</th>
              <th className="py-2.5 px-3">{mode === 'numbers' ? 'Campaign & Capture Method' : 'Campaign / Ad / Keyword'}</th>
              <th className="py-2.5 px-3">Assigned Sales Rep</th>
              <th className="py-2.5 px-3 text-center">Stage</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/40">
            {rows.slice(0, 120).map((lead) => {
              const digits = normalizeDigits(lead.receiving_phone_number);
              const numInfo = digits ? trackingNumberMap.get(digits) : undefined;
              const isAutoWhatsApp = String(lead.external_thread_id || '').startsWith('wa:');

              return (
                <tr key={lead.id} className="hover:bg-muted/20">
                  <td className="py-2.5 px-3 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                    {format(new Date(lead.created_at), 'dd MMM HH:mm')}
                  </td>

                  <td className="py-2.5 px-3">
                    <div className="font-bold text-foreground">{lead.contact_name}</div>
                    <div className="text-[10.5px] font-mono text-muted-foreground">
                      {lead.contact_phone || lead.contact_email || (lead.lead_code ? `#${lead.lead_code}` : 'No phone')}
                    </div>
                  </td>

                  <td className="py-2.5 px-3">
                    {mode === 'numbers' ? (
                      <div>
                        <div className="font-mono font-bold text-emerald-400">{lead.receiving_phone_number}</div>
                        {numInfo?.label && <div className="text-[10px] text-muted-foreground">{numInfo.label}</div>}
                      </div>
                    ) : (
                      <div>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-muted text-foreground">
                          {mode === 'google_website'
                            ? lead._isGoogle
                              ? 'Google Ads'
                              : 'Website (setup.osbic.net)'
                            : lead._isIg
                            ? 'Instagram Form'
                            : 'Facebook Form'}
                        </span>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                              lead._isAutoCaptured
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-muted text-muted-foreground'
                            }`}
                          >
                            {lead._captureLabel}
                          </span>
                          {lead.source_account && (
                            <span className="text-[10px] text-muted-foreground">{lead.source_account}</span>
                          )}
                        </div>
                      </div>
                    )}
                  </td>

                  <td className="py-2.5 px-3">
                    {mode === 'numbers' ? (
                      <div className="space-y-0.5">
                        <div className="text-foreground font-medium">
                          {lead.utm_campaign || numInfo?.campaign_name || '—'}
                        </div>
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[9.5px] font-bold ${
                            isAutoWhatsApp ? 'bg-emerald-500/15 text-emerald-400' : 'bg-blue-500/15 text-blue-400'
                          }`}
                        >
                          {isAutoWhatsApp ? 'Auto via WhatsApp Webhook' : 'Tagged by Sales Rep'}
                        </span>
                      </div>
                    ) : (
                      <div>
                        <div className="text-foreground font-medium truncate max-w-[240px]">
                          {lead.utm_campaign || '—'}
                        </div>
                        {(lead.ad_name || lead.utm_term || lead.gclid) && (
                          <div className="text-[10px] text-muted-foreground truncate max-w-[240px]">
                            {lead.ad_name
                              ? `Ad: ${lead.ad_name}`
                              : lead.utm_term
                              ? `Keyword: ${lead.utm_term}`
                              : 'Google Click ID Tracked'}
                          </div>
                        )}
                      </div>
                    )}
                  </td>

                  <td className="py-2.5 px-3 text-muted-foreground">
                    {lead.assigned_to ? staffMap.get(lead.assigned_to) || 'Assigned' : 'Unassigned'}
                  </td>

                  <td className="py-2.5 px-3 text-center">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-primary/10 text-primary">
                      {lead.status}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  const PageIcon = pageConfig.icon;
  const mobilePageOptions: { key: PageSection; label: string }[] = [
    { key: 'connections', label: 'Connected Channels (Setup)' },
    { key: 'meta_forms', label: `Meta & IG Form Leads (${channelBuckets.metaForms.length})` },
    { key: 'ig_dms', label: `Instagram DMs (${channelBuckets.igDms.length})` },
    { key: 'numbers', label: `Campaign Number Leads (${channelBuckets.numberLeads.length})` },
    { key: 'google_website', label: `Google & Website Leads (${channelBuckets.googleWebsiteLeads.length})` },
    { key: 'ad_spend', label: `Ad Spend & Cost Per Lead (${aggregatedCampaigns.length})` },
    { key: 'activity', label: `Auto-Receive Activity (${webhookLogs.length})` },
  ];

  return (
    <div className="space-y-6 pb-12 max-w-7xl mx-auto">
      {/* PAGE HEADER (TAILORED TO ACTIVE SUB-PAGE) */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-card/60 backdrop-blur-md p-6 rounded-3xl border border-border/80 shadow-sm">
        <div className="flex items-start sm:items-center gap-3.5">
          <button
            type="button"
            onClick={() => navigate(marketingHubPath)}
            className="p-2.5 rounded-2xl bg-card border border-border hover:border-primary/40 text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
            title="Back to Marketing Hub"
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold font-syne text-foreground tracking-tight flex items-center gap-2">
                <PageIcon size={20} className="text-primary" />
                {pageConfig.title}
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-primary/10 text-primary border border-primary/20">
                {pageConfig.badge}
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">{pageConfig.subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              refetchLeads();
              toast.success('Refreshed data');
            }}
            className="px-3.5 py-2 rounded-2xl bg-card border border-border hover:border-primary/40 text-xs font-bold text-foreground flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={13} className={isLoadingLeads ? 'animate-spin text-primary' : ''} />
            <span>Refresh</span>
          </button>

          {activeIntegrations.length > 0 &&
            (currentSection === 'connections' || currentSection === 'meta_forms' || currentSection === 'ad_spend') && (
              <button
                type="button"
                onClick={() => syncMetaNow.mutate(selectedIntegrationId || undefined)}
                disabled={syncMetaNow.isPending}
                className="px-4 py-2 rounded-2xl bg-primary text-primary-foreground text-xs font-bold flex items-center gap-1.5 shadow-sm hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={13} className={syncMetaNow.isPending ? 'animate-spin' : ''} />
                <span>
                  {syncMetaNow.isPending
                    ? 'Syncing...'
                    : currentSection === 'ad_spend'
                    ? 'Sync Spend Now'
                    : currentSection === 'meta_forms'
                    ? 'Sync Leads Now'
                    : 'Sync All Meta Accounts'}
                </span>
              </button>
            )}

          <button
            type="button"
            onClick={() => navigate(marketingHubPath)}
            className="px-3.5 py-2 rounded-2xl bg-muted/60 hover:bg-muted border border-border text-xs font-bold text-foreground flex items-center gap-1.5 cursor-pointer"
          >
            <span>Full ROI Hub</span>
            <ExternalLink size={12} />
          </button>
        </div>
      </div>

      {/* MOBILE-ONLY QUICK SWITCHER (Sidebar already lists all 7 pages on desktop & Admin fallback) */}
      <div className="md:hidden bg-card border border-border/80 rounded-2xl p-3">
        <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
          Switch Channel View
        </label>
        <select
          value={currentSection}
          onChange={(e) => navigateSection(e.target.value as PageSection)}
          className="w-full bg-muted/40 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none"
        >
          {mobilePageOptions.map((opt) => (
            <option key={opt.key} value={opt.key}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {/* ADMIN COMPACT BAR (AdminSidebar keeps 1 link for Connected Channels, so show quick pills on /admin/marketing/channels) */}
      {isAdminRoute && (
        <div className="hidden md:flex flex-wrap items-center gap-1.5 bg-card/70 border border-border/80 rounded-2xl p-2">
          {mobilePageOptions.map((opt) => {
            const active = currentSection === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => navigateSection(opt.key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  active
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/40'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {/* TAILORED KPI STRIP (ONLY FOR THE ACTIVE SUB-PAGE) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {pageConfig.kpis.map((kpi) => {
          const KpiIcon = kpi.icon;
          return (
            <div key={kpi.label} className="p-4 rounded-2xl bg-card border border-border/80 shadow-sm space-y-1">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-[10px] font-bold uppercase tracking-wider">{kpi.label}</span>
                <KpiIcon size={14} className={kpi.accent || 'text-primary'} />
              </div>
              <div className={`text-2xl font-bold font-syne ${kpi.accent || 'text-foreground'}`}>
                {kpi.value}
                {kpi.unit && <span className="text-xs font-normal text-muted-foreground ml-1">{kpi.unit}</span>}
              </div>
              <p className="text-[10px] text-muted-foreground truncate">{kpi.hint}</p>
            </div>
          );
        })}
      </div>

      {/* ─── PAGE 1: CONNECTED CHANNELS (SETUP & CAMPAIGN NUMBERS) ───────────── */}
      {currentSection === 'connections' && (
        <MarketingChannelsPanel
          salesStaff={salesStaff as any[]}
          leads={leads}
          selectedIntegrationId={selectedIntegrationId}
          onSelectIntegration={handleSelectIntegration}
          selectedPhoneNumber={selectedPhoneNumber}
          onSelectPhoneNumber={handleSelectPhoneNumber}
          showWebhookLog={false}
        />
      )}

      {/* ─── PAGE 2: META & IG FORM LEADS ───────────────────────────────────── */}
      {currentSection === 'meta_forms' && (
        <div className="bg-card border border-border/80 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {(
                [
                  { id: 'all', label: 'All Forms' },
                  { id: 'instagram', label: 'Instagram Forms' },
                  { id: 'facebook', label: 'Facebook Forms' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMetaFormPlatformFilter(opt.id)}
                  className={`px-3 py-1.5 rounded-xl font-bold border cursor-pointer transition-all ${
                    metaFormPlatformFilter === opt.id
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-muted/40 text-muted-foreground border-border hover:text-foreground'
                  }`}
                >
                  {opt.label}
                </button>
              ))}

              {selectedIntegration && (
                <button
                  type="button"
                  onClick={() => setSelectedIntegrationId(null)}
                  className="px-3 py-1.5 rounded-xl font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 flex items-center gap-1 cursor-pointer"
                >
                  <span>Account: {selectedIntegration.account_name}</span>
                  <X size={12} />
                </button>
              )}
            </div>

            <div className="relative">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search name, phone, campaign..."
                className="pl-8 pr-3 py-1.5 rounded-xl bg-muted/40 border border-border text-xs text-foreground outline-none focus:border-primary w-full sm:w-60"
              />
            </div>
          </div>

          {renderPipelineFilterBanner(channelBuckets.metaFormsManualCount)}

          {renderStandardLeadTable(visibleMetaForms, 'meta_forms')}
        </div>
      )}

      {/* ─── PAGE 3: INSTAGRAM DMs (CHAT-CARD INBOX UI) ──────────────────────── */}
      {currentSection === 'ig_dms' && (
        <div className="bg-card border border-border/80 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {(
                [
                  { id: 'all', label: 'All Instagram DMs' },
                  { id: 'paid', label: 'From Paid IG Ads' },
                  { id: 'organic', label: 'Organic Profile DMs' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setIgDmFilter(opt.id)}
                  className={`px-3 py-1.5 rounded-xl font-bold border cursor-pointer transition-all ${
                    igDmFilter === opt.id
                      ? 'bg-pink-600 text-white border-pink-500'
                      : 'bg-muted/40 text-muted-foreground border-border hover:text-foreground'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search @username or message..."
                className="pl-8 pr-3 py-1.5 rounded-xl bg-muted/40 border border-border text-xs text-foreground outline-none focus:border-primary w-full sm:w-60"
              />
            </div>
          </div>

          {renderPipelineFilterBanner(channelBuckets.igDmsManualCount)}

          {visibleIgDms.length === 0 ? (
            <div className="p-8 rounded-2xl bg-muted/20 border border-dashed border-border text-center space-y-2">
              <MessageCircle size={24} className="mx-auto text-pink-400 opacity-80" />
              <p className="text-sm font-bold text-foreground">No Instagram DM Conversations Yet</p>
              <p className="text-xs text-muted-foreground max-w-lg mx-auto">
                Customer Direct Messages sent to your connected Instagram Business account will appear here as conversation cards once your Meta App finishes App Review and goes Live.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {visibleIgDms.map((dm) => {
                const msgText = (dm.notes || 'Inbound Instagram Direct Message').replace(/^Inbound Instagram DM:\s*/i, '');
                return (
                  <div
                    key={dm.id}
                    className="p-4 rounded-2xl bg-muted/20 border border-border/80 hover:border-pink-500/35 transition-all space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-gradient-to-br from-pink-500/25 to-purple-500/20 border border-pink-500/30 flex items-center justify-center text-pink-400 font-bold text-xs shrink-0">
                          {(dm.contact_name || 'IG').slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-foreground truncate">{dm.contact_name}</h4>
                          <p className="text-[10.5px] font-mono text-muted-foreground">
                            {dm.source_account || 'Instagram'} · {format(new Date(dm.created_at), 'dd MMM HH:mm')}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          dm._isPaidDm
                            ? 'bg-pink-500/15 text-pink-400 border border-pink-500/25'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {dm._isPaidDm ? 'Paid Ad DM' : 'Organic DM'}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-card border border-border/60 text-xs text-foreground leading-relaxed">
                      "{msgText}"
                    </div>

                    {String(dm.external_thread_id || '').startsWith('ig:') && (
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={igReplyDrafts[dm.id] || ''}
                          onChange={(e) => setIgReplyDrafts((prev) => ({ ...prev, [dm.id]: e.target.value }))}
                          placeholder="Reply directly on Instagram..."
                          className="flex-1 bg-card border border-border rounded-xl px-3 py-1.5 text-xs text-foreground outline-none focus:border-pink-500"
                        />
                        <button
                          type="button"
                          disabled={!(igReplyDrafts[dm.id] || '').trim() || sendIgReply.isPending}
                          onClick={async () => {
                            const text = (igReplyDrafts[dm.id] || '').trim();
                            if (!text) return;
                            await sendIgReply.mutateAsync({ leadId: dm.id, message: text });
                            setIgReplyDrafts((prev) => ({ ...prev, [dm.id]: '' }));
                          }}
                          className="px-3 py-1.5 rounded-xl bg-pink-600 hover:bg-pink-500 text-white text-xs font-bold disabled:opacity-50 cursor-pointer shrink-0"
                        >
                          {sendIgReply.isPending ? 'Sending...' : 'Reply'}
                        </button>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>
                        Rep: <strong className="text-foreground">{dm.assigned_to ? staffMap.get(dm.assigned_to) || 'Assigned' : 'Unassigned'}</strong>
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-primary/10 text-primary">
                        {dm.status}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ─── PAGE 4: CAMPAIGN NUMBER LEADS ──────────────────────────────────── */}
      {currentSection === 'numbers' && (
        <div className="bg-card border border-border/80 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-border/60 pb-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setSelectedPhoneNumber(null)}
                className={`px-3 py-1.5 rounded-xl font-bold border cursor-pointer transition-all ${
                  !selectedPhoneNumber
                    ? 'bg-emerald-600 text-white border-emerald-500'
                    : 'bg-muted/40 text-muted-foreground border-border hover:text-foreground'
                }`}
              >
                All Campaign Numbers
              </button>
              {trackingNumbers.map((tn) => {
                const isSel = Boolean(
                  selectedPhoneNumber && normalizeDigits(selectedPhoneNumber) === normalizeDigits(tn.phone_number)
                );
                return (
                  <button
                    key={tn.id}
                    type="button"
                    onClick={() => setSelectedPhoneNumber(isSel ? null : tn.phone_number)}
                    className={`px-3 py-1.5 rounded-xl font-bold border cursor-pointer transition-all ${
                      isSel
                        ? 'bg-emerald-600 text-white border-emerald-500'
                        : 'bg-muted/40 text-muted-foreground border-border hover:text-foreground'
                    }`}
                  >
                    <span className="font-mono">{tn.phone_number}</span>
                    <span className="opacity-80 font-normal"> · {tn.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => navigateSection('connections')}
                className="px-3 py-1.5 rounded-xl font-bold border border-dashed border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
              >
                + Manage Numbers
              </button>
            </div>

            <div className="relative">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search customer or phone..."
                className="pl-8 pr-3 py-1.5 rounded-xl bg-muted/40 border border-border text-xs text-foreground outline-none focus:border-primary w-full sm:w-60"
              />
            </div>
          </div>

          {renderStandardLeadTable(visibleNumberLeads, 'numbers')}
        </div>
      )}

      {/* ─── PAGE 5: GOOGLE & WEBSITE LEADS ─────────────────────────────────── */}
      {currentSection === 'google_website' && (
        <div className="bg-card border border-border/80 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {(
                [
                  { id: 'all', label: 'All (Google + Website)' },
                  { id: 'google', label: 'Google Ads Only' },
                  { id: 'website', label: 'Website (setup.osbic.net) Only' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setGoogleWebFilter(opt.id)}
                  className={`px-3 py-1.5 rounded-xl font-bold border cursor-pointer transition-all ${
                    googleWebFilter === opt.id
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-muted/40 text-muted-foreground border-border hover:text-foreground'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search name, keyword, campaign..."
                className="pl-8 pr-3 py-1.5 rounded-xl bg-muted/40 border border-border text-xs text-foreground outline-none focus:border-primary w-full sm:w-60"
              />
            </div>
          </div>

          {renderPipelineFilterBanner(channelBuckets.googleWebsiteManualCount)}

          {renderStandardLeadTable(visibleGoogleWebsite, 'google_website')}
        </div>
      )}

      {/* ─── PAGE 6: AD SPEND & COST PER LEAD ───────────────────────────────── */}
      {currentSection === 'ad_spend' && (
        <div className="bg-card border border-border/80 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {(
                [
                  { id: 'all', label: 'All Platforms' },
                  { id: 'instagram', label: 'Instagram Ads' },
                  { id: 'facebook', label: 'Facebook Ads' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSpendPlatformFilter(opt.id)}
                  className={`px-3 py-1.5 rounded-xl font-bold border cursor-pointer transition-all ${
                    spendPlatformFilter === opt.id
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-muted/40 text-muted-foreground border-border hover:text-foreground'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search campaign name..."
                className="pl-8 pr-3 py-1.5 rounded-xl bg-muted/40 border border-border text-xs text-foreground outline-none focus:border-primary w-full sm:w-60"
              />
            </div>
          </div>

          {aggregatedCampaigns.length === 0 ? (
            <div className="p-8 rounded-2xl bg-muted/20 border border-dashed border-border text-center space-y-2">
              <p className="text-sm font-bold text-foreground">No Synced Ad Spend Data Yet</p>
              <p className="text-xs text-muted-foreground max-w-lg mx-auto">
                Click <strong>Sync Spend Now</strong> at the top to fetch your last 30 days of Facebook & Instagram ad spend, ad views, and clicks.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/40 border-b border-border text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="py-2.5 px-3">Campaign Name</th>
                    <th className="py-2.5 px-3">Platform</th>
                    <th className="py-2.5 px-3 text-right">Money Spent</th>
                    <th className="py-2.5 px-3 text-right">Ad Views</th>
                    <th className="py-2.5 px-3 text-right">Clicks (CTR)</th>
                    <th className="py-2.5 px-3 text-center">Meta Leads</th>
                    <th className="py-2.5 px-3 text-center">CRM Leads</th>
                    <th className="py-2.5 px-3 text-right">Cost Per Lead</th>
                    <th className="py-2.5 px-3 text-right">Last Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {aggregatedCampaigns.map((c) => {
                    const ctr = c.impressions > 0 ? ((c.clicks / c.impressions) * 100).toFixed(2) : '0.00';
                    const leadDivisor = c.crm_leads > 0 ? c.crm_leads : c.leads_reported;
                    const cpl = c.spend > 0 && leadDivisor > 0 ? (c.spend / leadDivisor).toFixed(2) : null;
                    return (
                      <tr key={`${c.campaign_id}-${c.platform}`} className="hover:bg-muted/20">
                        <td className="py-2.5 px-3 font-bold text-foreground">{c.campaign_name}</td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-muted text-muted-foreground">
                            {c.platform}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-foreground">
                          {c.spend.toFixed(2)} {c.currency}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-muted-foreground">
                          {c.impressions.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-muted-foreground">
                          {c.clicks.toLocaleString()} <span className="text-[10px]">({ctr}%)</span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono text-muted-foreground">{c.leads_reported}</td>
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-emerald-400">{c.crm_leads}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-muted-foreground">
                          {cpl ? `${cpl} ${c.currency}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-[10.5px] text-muted-foreground">
                          {format(new Date(c.last_synced), 'dd MMM HH:mm')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ─── PAGE 7: AUTO-RECEIVE ACTIVITY (WEBHOOKS & ENDPOINTS) ───────────── */}
      {currentSection === 'activity' && (
        <div className="bg-card border border-border/80 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="p-3.5 rounded-xl bg-muted/30 border border-border/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-muted-foreground leading-relaxed">
            <div>
              <strong className="text-foreground">How Auto-Receive (Webhooks) works:</strong> Think of a webhook like an automatic doorbell. Whenever someone submits a Meta/Google ad form, triggers a 15-min SLA alert, or sends an Instagram/WhatsApp message, OSBIC records a receipt below.
            </div>
            <button
              type="button"
              onClick={() => runSlaCheck.mutate()}
              disabled={runSlaCheck.isPending}
              className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 font-bold text-xs shrink-0 cursor-pointer disabled:opacity-50"
            >
              {runSlaCheck.isPending ? 'Checking...' : 'Check 15-Min Uncalled SLA Alerts'}
            </button>
          </div>

          {webhookLogs.length === 0 ? (
            <div className="p-8 rounded-2xl bg-muted/20 border border-dashed border-border text-center space-y-2">
              <p className="text-sm font-bold text-foreground">No Automatic Notifications Yet</p>
              <p className="text-xs text-muted-foreground max-w-lg mx-auto">
                Once live ad forms or test webhooks are sent from Meta or Google Ads, every delivery receipt appears here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/40 border-b border-border text-[10px] font-bold uppercase text-muted-foreground sticky top-0">
                  <tr>
                    <th className="py-2 px-3">Time</th>
                    <th className="py-2 px-3">Platform</th>
                    <th className="py-2 px-3">What Happened</th>
                    <th className="py-2 px-3 text-center">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {webhookLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-muted/20">
                      <td className="py-2.5 px-3 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                        {format(new Date(log.created_at), 'dd MMM HH:mm:ss')}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-foreground uppercase text-[11px]">
                        {log.provider}
                      </td>
                      <td className="py-2.5 px-3 text-foreground">
                        {describeWebhookActivity(log.provider, log.event_type, log.status, log.error_message)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            log.status === 'processed'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : log.status === 'failed'
                              ? 'bg-rose-500/15 text-rose-400'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {log.status === 'processed' ? 'Saved' : log.status === 'failed' ? 'Needs Attention' : 'Skipped'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <details className="rounded-2xl border border-border/70 bg-muted/15 p-4">
            <summary className="text-xs font-bold text-foreground cursor-pointer select-none">
              Developer / Admin Setup URLs (Meta Redirect, Webhooks & Website Form Endpoints)
            </summary>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
              {endpoints.map((ep) => (
                <div key={ep.key} className="p-3.5 rounded-xl bg-card border border-border/70 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-foreground">{ep.label}</h4>
                    <button
                      type="button"
                      onClick={() => handleCopy(ep.key, ep.url)}
                      className="px-2 py-0.5 rounded-lg bg-muted border border-border text-[10px] font-bold text-foreground flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === ep.key ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                      <span>{copiedKey === ep.key ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <p className="text-[11px] font-mono text-primary break-all">{ep.url}</p>
                  <p className="text-[11px] text-muted-foreground">{ep.purpose}</p>
                </div>
              ))}
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
