import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ChevronLeft, Save, Plus, Trash2, FileText, Printer, Edit, Briefcase,
  CheckCircle2, CreditCard, CheckSquare, Square, Calendar,
  Camera, Layers, Settings2, Sliders, UserCheck, User,
  Building2, Building, Check, Loader2, RotateCcw, WifiOff, CloudCheck, AlertCircle,
  GripVertical, Landmark, DollarSign, ChevronDown, ChevronUp, ShieldAlert, Sparkles, TrendingUp, Search, X
} from 'lucide-react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useInvoice, useSaveInvoice, type Invoice, type InvoiceItem } from '../../hooks/employee/useInvoices';
import { useAuth } from '../../contexts/AuthContext';
import { useAdminClients, useEmployeeClients } from '../../hooks/admin/useAdminClients';
import { useAdminJobs, useEmployeeJobs } from '../../hooks/shared/useJobs';
import { useAdminEmployees } from '../../hooks/admin/useAdminEmployees';
import {
  QuotationDocument,
  DEFAULT_IMPORTANT_NOTES,
  type PaymentMilestone,
} from '../../components/employee/QuotationDocument';
import { useLeads, useAdminLeads } from '../../hooks/shared/useLeads';
import { useAdminServices } from '../../hooks/admin/useAdminServices';
import { supabase } from '../../lib/supabase';
import { useReactToPrint } from 'react-to-print';
import toast from 'react-hot-toast';
import QuotationAcceptWizard from '../../components/employee/QuotationAcceptWizard';
import { AnimatePresence } from 'framer-motion';
import { GCC_CURRENCIES, getCurrencyConfig, formatCurrency, useCurrencyRates, convertToOMR } from '../../hooks/shared/useCurrencyRates';

export interface TimelineStep {
  task: string;
  days: string;
}

export const STANDARD_TIMELINE_ITEMS: TimelineStep[] = [
  { task: 'Share Transfer', days: '4-6 Working Days' },
  { task: 'CR Renewal', days: '1 Working Day' },
  { task: 'Activity License Renewal', days: '1 Working Day' },
  { task: 'KYC Verification', days: '1-2 Working Days' },
  { task: 'CR Certificate Issue', days: '1-2 Working Days' },
  { task: 'OCCI Registration', days: '1 Working Day' },
  { task: 'Tax Card Issue', days: '1-2 Working Days' },
  { task: 'Activity License Issue', days: '1 Working Day' },
  { task: 'Feasibility Study', days: '1 Working Day' },
  { task: 'Investment License', days: '3-4 Working Days' },
  { task: 'Customs Clearance', days: '3-4 Working Days' },
  { task: 'Visa Processing', days: '2-3 Working Days (Depends on Nationality)' },
  { task: 'Attestation Services', days: '2-3 Working Days' }
];

export const STANDARD_DOCUMENT_ITEMS = [
  'COLOR PASSPORT COPIES OF SHAREHOLDERS',
  'COLOR PHOTO OF THE SHARE HOLDER',
  'EMAIL ID',
  'CONTACT NUMBER',
  'DOCUMENTS PROVIDING PREVIOUS EXPERIENCE IN THE SAME LINE OF BUSINESS OR EDUCATION CERTIFICATE',
  'SUGGESTION OF 5 NAMES FOR THE NEW COMPANY (PREFERABLY ARABIC)',
  'SELFIE WITH PASSPORT',
  'PASSPORT SIZE PHOTO'
];

const DEFAULT_QUOTATION_DOCUMENTS = `SELFIE WITH PASSPORT
PASSPORT SIZE PHOTO
EMAIL ID
CONTACT NUMBER
COLOR PASSPORT COPIES OF SHAREHOLDERS
COLOR PHOTO OF THE SHARE HOLDER
DOCUMENTS PROVIDING PREVIOUS EXPERIENCE IN THE SAME LINE OF BUSINESS OR EDUCATION CERTIFICATE
SUGGESTION OF 5 NAMES FOR THE NEW COMPANY (PREFERABLY ARABIC)`;

const DEFAULT_QUOTATION_TIMELINE = `Share Transfer:4-6 Working Days
CR Renewal:1 Working Day
Activity License Renewal:1 Working Day
KYC Verification:1-2 Working Days
CR Certificate Issue:1-2 Working Days
OCCI Registration:1 Working Day
Tax Card Issue:1-2 Working Days
Activity License Issue:1 Working Day
Feasibility Study:1 Working Day
Investment License:3-4 Working Days
Customs Clearance:3-4 Working Days
Visa Processing:2-3 Working Days (Depends on Nationality)
Attestation Services:2-3 Working Days`;

export const parseTimelineHelper = (timelineVal: any): TimelineStep[] => {
  if (Array.isArray(timelineVal)) {
    return timelineVal.filter(t => t && t.task);
  }
  if (typeof timelineVal === 'string') {
    return timelineVal.split('\n').filter(Boolean).map(line => {
      const [task, ...rest] = line.split(':');
      return { task: task?.trim() || '', days: rest.join(':')?.trim() || '' };
    }).filter(t => t.task);
  }
  return STANDARD_TIMELINE_ITEMS;
};

export const parseDocumentsHelper = (docsVal: any): string[] => {
  if (Array.isArray(docsVal)) {
    return docsVal.map(d => typeof d === 'string' ? d.trim() : d?.name?.trim()).filter(Boolean);
  }
  if (typeof docsVal === 'string') {
    return docsVal.split('\n').map(s => s.trim()).filter(Boolean);
  }
  return STANDARD_DOCUMENT_ITEMS;
};

export const COMMON_ACTIVITY_SUGGESTIONS = [
  'Import and Export Offices',
  'SPORT CENTER',
  'General Trading',
  'Commercial Brokerage',
  'Management Consultancy',
  'Information Technology & Software',
  'E-Commerce & Online Portal',
  'Real Estate Brokerage',
  'Construction & Contracting',
  'Restaurants & Cafes'
];

export const parseActivitiesHelper = (activitiesVal: any): string[] => {
  if (Array.isArray(activitiesVal)) {
    return activitiesVal.map(a => typeof a === 'string' ? a.trim() : (a?.name || a?.title || '')).filter(Boolean);
  }
  if (typeof activitiesVal === 'string') {
    return activitiesVal.split('\n').map(s => s.trim().replace(/^\d+[\.\)]\s*/, '')).filter(Boolean);
  }
  return [];
};

export const getItemDndId = (item: any, fallbackIdx: number): string => {
  if (item._dndId) return item._dndId;
  if (item.id) {
    item._dndId = String(item.id);
    return item._dndId;
  }
  item._dndId = `item-${fallbackIdx}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return item._dndId;
};

interface SortableQuotationItemProps {
  id: string;
  item: any;
  index: number;
  totalItems: number;
  allServices: any[] | undefined;
  currencySymbol: string;
  currencyCfg: any;
  fmtAmt: (amt: number) => string;
  handleItemChange: (index: number, field: string, value: any) => void;
  removeItem: (index: number) => void;
}

const SortableQuotationItem: React.FC<SortableQuotationItemProps> = ({
  id,
  item,
  index,
  totalItems,
  allServices,
  currencySymbol,
  currencyCfg,
  fmtAmt,
  handleItemChange,
  removeItem,
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : undefined,
  };

  const matchedService = allServices?.find(
    s => s.name_en.toLowerCase() === item.description?.toLowerCase() ||
      s.name_ar === item.description
  );
  const dbMinFee = matchedService?.ministry_fee ?? 0;
  const curMinFee = Math.round(Number(item.ministry_fee !== undefined ? item.ministry_fee : dbMinFee) * 1000) / 1000;
  const rawSrvFee = item.service_fee !== undefined ? item.service_fee : (item.unit_price - curMinFee);
  const curSrvFee = Math.max(0, Math.round(Number(rawSrvFee || 0) * 1000) / 1000);
  const curUnitPrice = Math.round((curMinFee + curSrvFee) * 1000) / 1000;
  const curQty = Math.max(1, parseInt(String(item.quantity), 10) || 1);
  const curTotal = curQty * curUnitPrice;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`bg-muted/10 p-4 rounded-xl border transition-all ${isDragging
          ? 'border-primary shadow-2xl bg-card ring-2 ring-primary/20 opacity-80 scale-[1.01]'
          : 'border-border/40 hover:border-primary/30'
        } space-y-3 group`}
    >
      <div className="flex gap-2.5 items-end">
        {/* Drag Handle */}
        <div
          {...attributes}
          {...listeners}
          className="p-2 border border-border/40 rounded-lg text-muted-foreground/40 hover:text-primary hover:border-primary/40 hover:bg-primary/5 transition-all cursor-grab active:cursor-grabbing shrink-0 mb-0.5 touch-none select-none flex items-center justify-center"
          title="Drag to rearrange item order"
          aria-label="Drag to rearrange"
        >
          <GripVertical size={16} />
        </div>

        {/* Position badge */}
        <div className="h-9 px-2.5 bg-muted/30 border border-border/40 rounded-lg flex items-center justify-center shrink-0 mb-0.5 font-mono text-[10px] font-bold text-muted-foreground">
          #{index + 1}
        </div>

        {/* Service description */}
        <div className="flex-1 space-y-1.5 min-w-0">
          <label className="text-[9px] font-bold text-muted-foreground uppercase tracking-widest block truncate">
            Service Description
          </label>
          <input
            type="text"
            placeholder="e.g. Visa Issuance Fee"
            value={item.description || ''}
            onChange={e => handleItemChange(index, 'description', e.target.value)}
            className="w-full bg-background border border-border rounded-lg px-3 py-2 text-xs text-foreground focus:border-primary outline-none transition-all"
          />
        </div>

        {/* Quantity */}
        <div className="w-20 space-y-1.5 shrink-0">
          <label className="text-[9px] font-bold text-muted-foreground uppercase tracking-widest block text-center">
            Qty
          </label>
          <input
            type="number"
            min="1"
            value={item.quantity || 1}
            onChange={e => handleItemChange(index, 'quantity', e.target.value)}
            className="w-full bg-background border border-border rounded-lg px-2 py-2 text-xs text-foreground focus:border-primary outline-none transition-all text-center font-bold font-mono"
          />
        </div>

        {/* Remove button */}
        {totalItems > 1 && (
          <button
            type="button"
            onClick={() => removeItem(index)}
            className="p-2 border border-border rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive hover:border-destructive/20 transition-all shrink-0 mb-0.5"
            title="Remove item"
          >
            <Trash2 size={14} />
          </button>
        )}
      </div>

      <div className="grid grid-cols-3 gap-3 border-t border-border/30 pt-3">
        <div>
          <label className="text-[8px] font-bold text-muted-foreground uppercase tracking-wider block mb-1">
            Gov Fee ({currencySymbol})
          </label>
          <input
            type="number"
            min="0"
            step="0.001"
            value={curMinFee}
            onChange={e => handleItemChange(index, 'ministry_fee', e.target.value)}
            className="w-full bg-background border border-border rounded-lg px-2.5 py-1.5 text-xs text-foreground focus:border-primary outline-none transition-all font-mono"
          />
        </div>
        <div>
          <label className="text-[8px] font-bold text-muted-foreground uppercase tracking-wider block mb-1">
            Service Fee ({currencySymbol})
          </label>
          <input
            type="number"
            min="0"
            step="0.001"
            value={curSrvFee}
            onChange={e => handleItemChange(index, 'service_fee', e.target.value)}
            className="w-full bg-background border border-border rounded-lg px-2.5 py-1.5 text-xs text-foreground focus:border-primary outline-none transition-all font-mono"
          />
        </div>
        <div className="flex flex-col justify-end">
          <span className="text-[8px] font-bold text-muted-foreground uppercase tracking-wider block mb-1">
            Total ({curQty > 1 ? `${curQty}×` : ''}{currencySymbol} {curUnitPrice.toFixed(currencyCfg.decimals)})
          </span>
          <div className="h-[34px] flex items-center px-3 bg-primary/10 border border-primary/20 rounded-lg text-xs font-bold text-primary font-mono">
            {fmtAmt(curTotal)}
          </div>
        </div>
      </div>
    </div>
  );
};

const QuotationBuilder = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const viewMode = searchParams.get('view') === 'true';
  const isNew = id === 'new';
  const { profile } = useAuth();

  const { data: initialData, isLoading: isLoadingQuotation } = useInvoice(id);
  const { mutateAsync: saveQuotation, isPending: isSaving } = useSaveInvoice();

  // Load all active clients and leads so any employee can quote multi-company / existing clients
  const adminClientsQuery = useAdminClients();
  useEmployeeClients(profile?.id);
  const clients = adminClientsQuery.data;

  const adminJobsQuery = useAdminJobs();
  const employeeJobsQuery = useEmployeeJobs(profile?.id || '');
  const jobs = profile?.is_manager ? adminJobsQuery.data : employeeJobsQuery.data;

  useLeads(profile?.id);
  const { useAllLeadsList } = useAdminLeads();
  const leads = useAllLeadsList().data;

  const [recipientSearch, setRecipientSearch] = useState('');
  const [isRecipientOpen, setIsRecipientOpen] = useState(false);
  const recipientPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      if (recipientPickerRef.current && !recipientPickerRef.current.contains(e.target as Node)) {
        setIsRecipientOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, []);

  const { data: allServices } = useAdminServices();
  const { data: employees } = useAdminEmployees();

  const printRef = useRef<HTMLDivElement>(null);
  const [isAcceptWizardOpen, setIsAcceptWizardOpen] = useState(false);
  const [quotationMode, setQuotationMode] = useState<'detailed' | 'simple'>('detailed');
  const [showStaffBreakdown, setShowStaffBreakdown] = useState<boolean>(true);

  // Interactive Checklist states
  const [timelineTab, setTimelineTab] = useState<'checklist' | 'raw'>('checklist');
  const [customTaskName, setCustomTaskName] = useState('');
  const [customTaskDays, setCustomTaskDays] = useState('1-2 Working Days');

  const [documentsTab, setDocumentsTab] = useState<'checklist' | 'raw'>('checklist');
  const [customDocName, setCustomDocName] = useState('');

  const [activitiesTab, setActivitiesTab] = useState<'list' | 'raw'>('list');
  const [customActivityInput, setCustomActivityInput] = useState('');

  // Auto-Save & Draft Persistence states
  type AutoSaveStatus = 'idle' | 'unsaved' | 'saving' | 'saved' | 'offline';
  const [autoSaveStatus, setAutoSaveStatus] = useState<AutoSaveStatus>('idle');
  const [lastSavedTime, setLastSavedTime] = useState<Date | null>(null);
  const [restoredDraftInfo, setRestoredDraftInfo] = useState<{ savedAt: string } | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);

  // Concurrency Mutex & Timers
  const isSavingRef = useRef<boolean>(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasInitializedRef = useRef<boolean>(false);
  const draftStorageKey = `quotation_draft_${isNew ? 'new' : id}`;

  const [formData, setFormData] = useState<Invoice>({
    client_id: '',
    lead_id: null,
    job_id: '',
    type: 'quotation',
    status: 'draft',
    subtotal: 0,
    tax_percentage: 0,
    tax_amount: 0,
    discount_amount: 0,
    total_amount: 0,
    currency: 'OMR',
    exchange_rate_to_omr: 1,
    notes: 'BUSINESS SETUP',
    terms: 'Payment is due within 10 days.',
    items: [],
    metadata: {
      recipient_name: '',
      company_name: '',
      recipient_phone: '',
      recipient_display_mode: 'contact',
      custom_recipient: '',
      prepared_by: profile?.full_name || '',
      prepared_by_employee_id: profile?.id || '',
      documents: DEFAULT_QUOTATION_DOCUMENTS,
      timeline: DEFAULT_QUOTATION_TIMELINE,
      showQuantity: false,
      showTimeline: true,
      showDocuments: true,
      showKycProof: false,
      hideTotal: false,
      showActivities: false,
      activities: []
    }
  });

  // ── Live exchange rates ──────────────────────────────────────────────────
  const { data: ratesData } = useCurrencyRates();
  const activeCurrency = formData.currency || 'OMR';
  const currencyCfg = getCurrencyConfig(activeCurrency);
  // currencySymbol e.g. 'SAR', 'OMR'
  const currencySymbol = currencyCfg.symbol;
  // currentRate: how many units of activeCurrency per 1 OMR
  const currentRate = ratesData?.rates?.[activeCurrency] ?? formData.exchange_rate_to_omr ?? 1;
  // Helper: format a raw amount (assumed already in the selected currency) for display
  const fmtAmt = (v: number) => `${currencySymbol} ${Math.abs(v).toFixed(currencyCfg.decimals)}`;

  // ── Financial Profit & Gov Cost Calculation (Internal Staff Ledger) ───────
  const financialSummary = React.useMemo(() => {
    const items = formData.items || [];
    let totalGovFee = 0;
    let totalServiceFee = 0;
    let totalGross = 0;

    const breakdown = items.map((item: any, idx: number) => {
      const qty = Math.max(1, parseInt(String(item.quantity), 10) || 1);
      const matched = allServices?.find(
        s => s.name_en.toLowerCase() === item.description?.toLowerCase() ||
          s.name_ar === item.description
      );
      const dbMin = matched?.ministry_fee ?? 0;
      const gov = item.ministry_fee !== undefined && item.ministry_fee !== null ? (Number(item.ministry_fee) || 0) : dbMin;

      let srv = 0;
      if (item.service_fee !== undefined && item.service_fee !== null) {
        srv = Number(item.service_fee) || 0;
      } else if (item.unit_price !== undefined && item.unit_price !== null) {
        srv = Math.max(0, (Number(item.unit_price) || 0) - gov);
      }

      const unitTotal = gov + srv;
      const lineTotal = item.total !== undefined ? Number(item.total) : (unitTotal * qty);
      const lineGov = gov * qty;
      const lineSrv = srv * qty;

      totalGovFee += lineGov;
      totalServiceFee += lineSrv;
      totalGross += lineTotal;

      return {
        id: item.id || `item-${idx}`,
        description: item.description || `Item #${idx + 1}`,
        quantity: qty,
        unitGov: gov,
        totalGov: lineGov,
        unitSrv: srv,
        totalSrv: lineSrv,
        unitPrice: unitTotal,
        lineTotal: lineTotal
      };
    });

    const discount = Number(formData.discount_amount) || 0;
    const tax = Number(formData.tax_amount) || 0;
    const finalTotal = Number(formData.total_amount) || (totalGross - discount + tax);
    const netOfficeProfit = totalServiceFee - discount;
    const profitMargin = totalGross > 0 ? (totalServiceFee / totalGross) * 100 : 0;
    const isLoss = discount > totalServiceFee;

    return {
      totalGovFee,
      totalServiceFee,
      totalGross,
      discount,
      tax,
      finalTotal,
      netOfficeProfit,
      profitMargin,
      isLoss,
      breakdown
    };
  }, [formData.items, formData.discount_amount, formData.tax_amount, formData.total_amount, allServices]);

  // Track network connectivity
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (autoSaveStatus === 'offline') setAutoSaveStatus('unsaved');
    };
    const handleOffline = () => {
      setIsOnline(false);
      setAutoSaveStatus('offline');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [autoSaveStatus]);

  // Handle Initial Data Loading & Draft Recovery
  useEffect(() => {
    if (initialData && !isNew) {
      // If this quotation is a B2B Strategic Proposal, redirect to dedicated B2B builder
      if (initialData.metadata?.proposal_type === 'b2b_proposal') {
        navigate(`/employee/b2b/proposals/${id}`, { replace: true });
        return;
      }

      const initCompanyName = initialData.metadata?.company_name || initialData.client?.company_name || initialData.lead?.company_name || '';
      const initContactName = initialData.metadata?.recipient_name || initialData.client?.full_name || initialData.lead?.contact_name || '';
      const initPhone = initialData.metadata?.recipient_phone || initialData.client?.phone || initialData.lead?.contact_phone || '';
      const initDisplayMode = initialData.metadata?.recipient_display_mode || (initCompanyName ? 'both' : 'contact');

      let sortedItems = initialData.items ? [...initialData.items] : [];
      const savedOrder = initialData.metadata?.items_order;
      if (Array.isArray(savedOrder) && savedOrder.length > 0 && sortedItems.length > 0) {
        sortedItems.sort((a, b) => {
          const keyA = a.id || a.description;
          const keyB = b.id || b.description;
          const idxA = savedOrder.indexOf(keyA);
          const idxB = savedOrder.indexOf(keyB);
          if (idxA === -1 && idxB === -1) return 0;
          if (idxA === -1) return 1;
          if (idxB === -1) return -1;
          return idxA - idxB;
        });
      }

      const formattedInitial: Invoice = {
        ...initialData,
        items: sortedItems,
        metadata: {
          ...initialData.metadata,
          recipient_name: initContactName || initialData.metadata?.recipient_name || '',
          company_name: initCompanyName || initialData.metadata?.company_name || '',
          recipient_phone: initPhone || initialData.metadata?.recipient_phone || '',
          recipient_display_mode: initDisplayMode,
          prepared_by: initialData.metadata?.prepared_by || initialData.employee?.full_name || profile?.full_name || '',
          prepared_by_employee_id: initialData.metadata?.prepared_by_employee_id || initialData.employee_id || profile?.id || ''
        }
      };

      // Check for unsaved local draft that is newer than database
      const cachedDraftStr = localStorage.getItem(draftStorageKey);
      if (cachedDraftStr && !viewMode) {
        try {
          const cached = JSON.parse(cachedDraftStr);
          if (cached && cached.data) {
            setFormData(cached.data);
            setRestoredDraftInfo({ savedAt: cached.savedAt });
            setAutoSaveStatus('unsaved');
            hasInitializedRef.current = true;
            return;
          }
        } catch (e) {
          console.warn('Error reading cached draft', e);
        }
      }

      setFormData(formattedInitial);
      if (initialData.metadata?.isSimple) {
        setQuotationMode('simple');
      } else {
        setQuotationMode('detailed');
      }
      hasInitializedRef.current = true;
    } else if (isNew) {
      // Check for URL query params: if a specific lead, client, or job is requested, do not restore mismatched draft
      const params = new URLSearchParams(window.location.search);
      const urlLeadId = params.get('lead_id') || params.get('leadId');
      const urlClientId = params.get('client_id') || params.get('clientId');
      const urlJobId = params.get('job_id') || params.get('jobId');
      const urlType = params.get('type');
      const urlCurrency = params.get('currency');

      if (urlType === 'b2b_proposal') {
        navigate(`/employee/b2b/proposals/new${window.location.search}`, { replace: true });
        return;
      }

      if (urlCurrency) {
        setFormData(prev => ({
          ...prev,
          currency: urlCurrency
        }));
      }

      const cachedDraftStr = localStorage.getItem(draftStorageKey);
      if (cachedDraftStr && !viewMode && !urlLeadId && !urlClientId && !urlJobId && urlType !== 'b2b_proposal') {
        try {
          const cached = JSON.parse(cachedDraftStr);
          if (cached && cached.data && (cached.data.client_id || cached.data.lead_id || (cached.data.items && cached.data.items.length > 0))) {
            setFormData(cached.data);
            setRestoredDraftInfo({ savedAt: cached.savedAt });
            setAutoSaveStatus('unsaved');
            hasInitializedRef.current = true;
            return;
          }
        } catch (e) {
          console.warn('Error reading new cached draft', e);
        }
      }
      hasInitializedRef.current = true;
    }
  }, [initialData, isNew, profile, draftStorageKey, viewMode]);

  // Sync profile full_name if new quotation and not yet set
  useEffect(() => {
    if (isNew && profile?.full_name && !formData.metadata?.prepared_by) {
      setFormData(prev => ({
        ...prev,
        employee_id: prev.employee_id || profile.id,
        metadata: {
          ...prev.metadata,
          prepared_by: profile.full_name,
          prepared_by_employee_id: profile.id
        }
      }));
    }
  }, [isNew, profile?.full_name, profile?.id]);

  // Handle Lead ID autofill from URL params & selection
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const targetLeadId = (isNew ? (params.get('lead_id') || params.get('leadId')) : null) || formData.lead_id;

    if (targetLeadId) {
      const loadLeadAndServices = async () => {
        let leadObj = leads?.find(l => l.id === targetLeadId);
        if (!leadObj) {
          const { data } = await supabase
            .from('leads')
            .select('*')
            .eq('id', targetLeadId)
            .maybeSingle();
          leadObj = data as any;
        }

        if (!leadObj) return;

        const isSwitchingLead = formData.lead_id !== targetLeadId || formData.lead?.id !== leadObj.id;
        const hasNoRealItems = !formData.items || formData.items.length === 0 ||
          (formData.items.length === 1 && !formData.items[0].description);

        if ((hasNoRealItems || isSwitchingLead) && leadObj.interested_services && leadObj.interested_services.length > 0) {
          let finalItems: InvoiceItem[] = [];
          let activityName = leadObj.company_name || 'BUSINESS SETUP';

          for (const item of leadObj.interested_services) {
            if (item.type === 'package') {
              activityName = item.name || activityName;

              try {
                const { data: junctionRows } = await supabase
                  .from('package_services')
                  .select('display_order, services(id, name_en, name_ar)')
                  .eq('package_id', item.id) as any;

                const sorted = (junctionRows || [])
                  .sort((a: any, b: any) => a.display_order - b.display_order)
                  .map((row: any) => row.services)
                  .filter(Boolean);

                if (sorted.length > 0) {
                  const mapped = sorted.map((srv: any, idx: number) => ({
                    description: srv.name_en,
                    quantity: 1,
                    unit_price: idx === 0 ? (item.price || 0) : 0,
                    total: idx === 0 ? (item.price || 0) : 0
                  }));
                  finalItems = [...finalItems, ...mapped];
                } else {
                  finalItems.push({
                    description: item.name,
                    quantity: 1,
                    unit_price: item.price || 0,
                    total: item.price || 0
                  });
                }
              } catch (err) {
                finalItems.push({
                  description: item.name,
                  quantity: 1,
                  unit_price: item.price || 0,
                  total: item.price || 0
                });
              }
            } else {
              finalItems.push({
                description: item.name || item.name_en || 'Service',
                quantity: 1,
                unit_price: item.price || 0,
                total: item.price || 0
              });
            }
          }

          if (finalItems.length === 0) {
            finalItems = [{ description: '', quantity: 1, unit_price: 0, total: 0 }];
          }

          const calculatedTotal = finalItems.reduce((sum, item) => sum + (item.total || 0), 0);

          setFormData(prev => ({
            ...prev,
            lead_id: targetLeadId,
            lead: leadObj,
            client_id: null,
            client: null,
            items: finalItems,
            subtotal: calculatedTotal,
            total_amount: calculatedTotal,
            notes: prev.notes === 'BUSINESS SETUP' || !prev.notes || isSwitchingLead ? activityName : prev.notes,
            metadata: {
              ...prev.metadata,
              recipient_name: leadObj.contact_name || '',
              company_name: leadObj.company_name || '',
              recipient_phone: leadObj.contact_phone || '',
              recipient_display_mode: leadObj.company_name ? 'both' : 'contact',
              documents: prev.metadata?.documents || DEFAULT_QUOTATION_DOCUMENTS,
              timeline: prev.metadata?.timeline || DEFAULT_QUOTATION_TIMELINE,
              showQuantity: prev.metadata?.showQuantity ?? false,
              showTimeline: prev.metadata?.showTimeline ?? true,
              showDocuments: prev.metadata?.showDocuments ?? true,
              showKycProof: prev.metadata?.showKycProof ?? false
            }
          }));
        } else {
          setFormData(prev => {
            if (prev.lead?.id === leadObj.id && prev.lead_id === targetLeadId && prev.metadata?.recipient_name === leadObj.contact_name) return prev;
            return {
              ...prev,
              lead_id: targetLeadId,
              lead: leadObj,
              client_id: null,
              client: null,
              metadata: {
                ...prev.metadata,
                recipient_name: leadObj.contact_name || '',
                company_name: leadObj.company_name || '',
                recipient_phone: leadObj.contact_phone || '',
                recipient_display_mode: leadObj.company_name ? 'both' : 'contact',
              }
            };
          });
        }
      };

      loadLeadAndServices();
    }
  }, [isNew, formData.lead_id, leads]);

  // Sync selected client details into formData for the document preview
  useEffect(() => {
    if (formData.client_id) {
      const selectedClient = clients?.find(c => c.id === formData.client_id);
      if (selectedClient && formData.client?.id !== selectedClient.id) {
        setFormData(prev => ({
          ...prev,
          client: selectedClient,
          lead: null,
          lead_id: null,
          metadata: {
            ...prev.metadata,
            recipient_name: selectedClient.full_name || '',
            company_name: selectedClient.company_name || '',
            recipient_phone: selectedClient.phone || '',
            recipient_display_mode: selectedClient.company_name ? 'both' : 'contact'
          }
        }));
      }
    }
  }, [formData.client_id, clients]);

  // Handle URL Params and selection changes for Auto-Drafting from a Job
  useEffect(() => {
    if (isNew && jobs && jobs.length > 0) {
      const params = new URLSearchParams(window.location.search);
      const autofillJobId = params.get('job_id') || formData.job_id;
      const autofillClientId = params.get('client_id') || formData.client_id;

      const urlBaseFee = params.get('base_fee');
      const urlMinFee = params.get('min_fee');

      if (autofillJobId) {
        const jobDetail = jobs.find(j => j.id === autofillJobId);
        if (jobDetail) {
          const serviceName = jobDetail.service_name || 'Service';
          const finalWorkFee = urlBaseFee ? parseFloat(urlBaseFee) : (jobDetail.work_fee || 0);
          const finalMinistryFee = urlMinFee ? parseFloat(urlMinFee) : (jobDetail.ministry_fee || 0);
          const totalFee = finalWorkFee + finalMinistryFee;

          const autoItems: InvoiceItem[] = [];
          if (totalFee > 0) {
            autoItems.push({
              description: serviceName,
              quantity: 1,
              unit_price: totalFee,
              total: totalFee
            });
          }

          const autoNotes = `${jobDetail.job_code} - ${serviceName}`;

          setFormData(prev => {
            const hasExistingCustomItems = prev.items && prev.items.length > 0 && prev.items.some(item => item.description.trim() !== '');
            if (prev.job_id === autofillJobId && hasExistingCustomItems) {
              return prev;
            }
            const currentNotes = prev.notes || '';
            const shouldAutofillNotes = currentNotes === '' || currentNotes === 'BUSINESS SETUP' || currentNotes === autoNotes || currentNotes.startsWith('REF BY:');
            return {
              ...prev,
              client_id: autofillClientId || jobDetail.client_id,
              job_id: autofillJobId,
              notes: shouldAutofillNotes ? autoNotes : currentNotes,
              items: autoItems.length > 0 ? autoItems : [{ description: '', quantity: 1, unit_price: 0, total: 0 }]
            };
          });

        }
      } else if (formData.items?.length === 0) {
        setFormData(prev => ({ ...prev, items: [{ description: '', quantity: 1, unit_price: 0, total: 0 }] }));
      }
    }
  }, [isNew, jobs, formData.job_id]);

  // Recalculate totals whenever items, tax, or discount changes
  useEffect(() => {
    if (!formData.items || !allServices) return;

    let subtotal = 0;
    let itemsChanged = false;
    const updatedItems = formData.items.map(item => {
      const matchedService = allServices?.find(
        s => s.name_en.toLowerCase() === item.description?.toLowerCase() ||
          s.name_ar === item.description
      );
      const qty = Math.max(1, parseInt(String(item.quantity), 10) || 1);
      const dbMinFee = matchedService?.ministry_fee ?? 0;
      const curMinFee = item.ministry_fee !== undefined ? item.ministry_fee : dbMinFee;

      let rawSrvFee = 0;
      if (item.service_fee !== undefined && item.service_fee !== null) {
        rawSrvFee = Number(item.service_fee) || 0;
      } else if (item.unit_price !== undefined && item.unit_price !== null) {
        const rawUnit = Number(item.unit_price) || 0;
        const singleUnitPrice = (item.total && Math.abs(Number(item.total) - rawUnit) < 0.001 && qty > 1)
          ? rawUnit / qty
          : rawUnit;
        rawSrvFee = Math.max(0, singleUnitPrice - curMinFee);
      }
      const curSrvFee = Math.max(0, Math.round(rawSrvFee * 1000) / 1000);

      const calculatedUnitPrice = Math.round((Number(curMinFee) + curSrvFee) * 1000) / 1000;
      const calculatedTotal = Math.round((qty * calculatedUnitPrice) * 1000) / 1000;

      subtotal += calculatedTotal;

      if (
        item.ministry_fee !== curMinFee ||
        item.service_fee !== curSrvFee ||
        item.unit_price !== calculatedUnitPrice ||
        item.total !== calculatedTotal
      ) {
        itemsChanged = true;
        return {
          ...item,
          ministry_fee: curMinFee,
          service_fee: curSrvFee,
          unit_price: calculatedUnitPrice,
          total: calculatedTotal
        };
      }
      return item;
    });

    const tax_amount = (subtotal - formData.discount_amount) * (formData.tax_percentage / 100);
    const total_amount = subtotal - formData.discount_amount + tax_amount;

    const subtotalDiff = Math.abs((formData.subtotal || 0) - subtotal) > 0.0001;
    const totalDiff = Math.abs((formData.total_amount || 0) - total_amount) > 0.0001;

    if (itemsChanged || subtotalDiff || totalDiff) {
      setFormData(prev => ({
        ...prev,
        items: updatedItems,
        subtotal,
        tax_amount,
        total_amount
      }));
    }
  }, [formData.items, formData.tax_percentage, formData.discount_amount, allServices]);

  const handleItemChange = (index: number, field: string, value: any) => {
    const newItems = [...(formData.items || [])];
    const targetItem = { ...newItems[index] } as any;

    if (field === 'description') {
      targetItem.description = value;
      const matched = allServices?.find(
        s => s.name_en.toLowerCase() === value.toLowerCase() ||
          s.name_ar === value
      );
      if (matched) {
        targetItem.ministry_fee = matched.ministry_fee || 0;
      }
    } else if (field === 'service_fee') {
      targetItem.service_fee = parseFloat(value) || 0;
    } else if (field === 'ministry_fee') {
      targetItem.ministry_fee = parseFloat(value) || 0;
    } else if (field === 'quantity') {
      targetItem.quantity = Math.max(1, parseInt(value) || 1);
    } else {
      targetItem[field] = value;
    }

    const matchedService = allServices?.find(
      s => s.name_en.toLowerCase() === targetItem.description?.toLowerCase() ||
        s.name_ar === targetItem.description
    );
    const qty = Math.max(1, parseInt(String(targetItem.quantity), 10) || 1);
    const dbMinFee = matchedService?.ministry_fee ?? 0;
    const curMinFee = targetItem.ministry_fee !== undefined ? targetItem.ministry_fee : dbMinFee;

    let rawSrvFee = 0;
    if (targetItem.service_fee !== undefined && targetItem.service_fee !== null) {
      rawSrvFee = Number(targetItem.service_fee) || 0;
    } else if (targetItem.unit_price !== undefined && targetItem.unit_price !== null) {
      const rawUnit = Number(targetItem.unit_price) || 0;
      const singleUnitPrice = (targetItem.total && Math.abs(Number(targetItem.total) - rawUnit) < 0.001 && qty > 1)
        ? rawUnit / qty
        : rawUnit;
      rawSrvFee = Math.max(0, singleUnitPrice - curMinFee);
    }
    const curSrvFee = Math.max(0, Math.round(rawSrvFee * 1000) / 1000);

    targetItem.ministry_fee = Math.round(Number(curMinFee || 0) * 1000) / 1000;
    targetItem.service_fee = curSrvFee;
    targetItem.unit_price = Math.round((Number(targetItem.ministry_fee) + curSrvFee) * 1000) / 1000;
    targetItem.total = Math.round((qty * targetItem.unit_price) * 1000) / 1000;

    newItems[index] = targetItem;

    // Auto recalculate subtotal & total immediately
    const newSubtotal = newItems.reduce((acc, curr) => acc + (curr.total || 0), 0);
    const newTaxAmount = (newSubtotal - (formData.discount_amount || 0)) * ((formData.tax_percentage || 0) / 100);
    const newTotalAmount = newSubtotal - (formData.discount_amount || 0) + newTaxAmount;

    setFormData({
      ...formData,
      items: newItems,
      subtotal: newSubtotal,
      tax_amount: newTaxAmount,
      total_amount: newTotalAmount
    });
  };

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    setFormData(prev => {
      const currentItems = [...(prev.items || [])];
      const oldIndex = currentItems.findIndex((it, idx) => getItemDndId(it, idx) === active.id);
      const newIndex = currentItems.findIndex((it, idx) => getItemDndId(it, idx) === over.id);

      if (oldIndex === -1 || newIndex === -1) return prev;

      const reorderedItems = arrayMove(currentItems, oldIndex, newIndex);
      return {
        ...prev,
        items: reorderedItems,
        metadata: {
          ...prev.metadata,
          items_order: reorderedItems.map((it, idx) => it.id || it.description || getItemDndId(it, idx))
        }
      };
    });
  };

  const addItem = () => {
    const newItem: any = {
      _dndId: `item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      description: '',
      quantity: 1,
      unit_price: 0,
      total: 0
    };
    setFormData(prev => ({
      ...prev,
      items: [...(prev.items || []), newItem]
    }));
  };

  const removeItem = (index: number) => {
    const newItems = [...(formData.items || [])];
    newItems.splice(index, 1);
    setFormData(prev => ({
      ...prev,
      items: newItems,
      metadata: {
        ...prev.metadata,
        items_order: newItems.map((it, idx) => it.id || it.description || getItemDndId(it, idx))
      }
    }));
  };

  // Timeline helper handlers
  const currentTimelineList = parseTimelineHelper(formData.metadata?.timeline);

  const toggleTimelineStep = (task: string, defaultDays: string) => {
    const exists = currentTimelineList.some(t => t.task === task);
    let updated: TimelineStep[];
    if (exists) {
      updated = currentTimelineList.filter(t => t.task !== task);
    } else {
      updated = [...currentTimelineList, { task, days: defaultDays }];
    }
    setFormData(prev => ({
      ...prev,
      metadata: { ...prev.metadata, timeline: updated }
    }));
  };

  const updateTimelineStepDays = (task: string, newDays: string) => {
    const updated = currentTimelineList.map(t => t.task === task ? { ...t, days: newDays } : t);
    setFormData(prev => ({
      ...prev,
      metadata: { ...prev.metadata, timeline: updated }
    }));
  };

  const selectAllTimeline = () => {
    setFormData(prev => ({
      ...prev,
      metadata: { ...prev.metadata, timeline: STANDARD_TIMELINE_ITEMS }
    }));
  };

  const clearAllTimeline = () => {
    setFormData(prev => ({
      ...prev,
      metadata: { ...prev.metadata, timeline: [] }
    }));
  };

  const addCustomTimelineStep = () => {
    if (!customTaskName.trim()) return toast.error('Please enter step name');
    const updated = [...currentTimelineList, { task: customTaskName.trim(), days: customTaskDays.trim() || '1-2 Working Days' }];
    setFormData(prev => ({
      ...prev,
      metadata: { ...prev.metadata, timeline: updated }
    }));
    setCustomTaskName('');
    toast.success('Added timeline step');
  };

  // Documents helper handlers
  const currentDocsList = parseDocumentsHelper(formData.metadata?.documents);

  const toggleDocument = (docName: string) => {
    const exists = currentDocsList.includes(docName);
    let updated: string[];
    if (exists) {
      updated = currentDocsList.filter(d => d !== docName);
    } else {
      updated = [...currentDocsList, docName];
    }
    setFormData(prev => ({
      ...prev,
      metadata: { ...prev.metadata, documents: updated }
    }));
  };

  const selectAllDocuments = () => {
    setFormData(prev => ({
      ...prev,
      metadata: { ...prev.metadata, documents: STANDARD_DOCUMENT_ITEMS }
    }));
  };

  const clearAllDocuments = () => {
    setFormData(prev => ({
      ...prev,
      metadata: { ...prev.metadata, documents: [] }
    }));
  };

  const addCustomDocument = () => {
    if (!customDocName.trim()) return toast.error('Please enter document name');
    const updated = [...currentDocsList, customDocName.trim().toUpperCase()];
    setFormData(prev => ({
      ...prev,
      metadata: { ...prev.metadata, documents: updated }
    }));
    setCustomDocName('');
    toast.success('Added required document');
  };

  // Activities helper handlers
  const currentActivitiesList = parseActivitiesHelper(formData.metadata?.activities);

  const addCustomActivity = () => {
    if (!customActivityInput.trim()) return;
    const clean = customActivityInput.trim().replace(/^\d+[\.\)]\s*/, '');
    const updated = [...currentActivitiesList, clean];
    setFormData(prev => ({
      ...prev,
      metadata: { ...prev.metadata, activities: updated, showActivities: true }
    }));
    setCustomActivityInput('');
  };

  const removeActivity = (index: number) => {
    const updated = currentActivitiesList.filter((_, idx) => idx !== index);
    setFormData(prev => ({
      ...prev,
      metadata: { ...prev.metadata, activities: updated }
    }));
  };

  const toggleActivitySuggestion = (name: string) => {
    const exists = currentActivitiesList.includes(name);
    let updated: string[];
    if (exists) {
      updated = currentActivitiesList.filter(a => a !== name);
    } else {
      updated = [...currentActivitiesList, name];
    }
    setFormData(prev => ({
      ...prev,
      metadata: { ...prev.metadata, activities: updated, showActivities: true }
    }));
  };

  const clearAllActivities = () => {
    setFormData(prev => ({
      ...prev,
      metadata: { ...prev.metadata, activities: [] }
    }));
  };

  // Auto-Save Effect (Local Storage Cache + Debounced Cloud Sync for Existing Quotations)
  useEffect(() => {
    if (!hasInitializedRef.current || viewMode) return;

    // 1. Immediately cache to local storage (0ms latency, works offline)
    try {
      localStorage.setItem(draftStorageKey, JSON.stringify({
        data: formData,
        savedAt: new Date().toISOString()
      }));
    } catch (e) {
      console.warn('LocalStorage draft cache failed', e);
    }

    if (!isOnline) {
      setAutoSaveStatus('offline');
      return;
    }

    // 2. Debounced background save to Supabase for existing quotations
    if (!isNew && formData.id) {
      setAutoSaveStatus('unsaved');
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);

      debounceTimerRef.current = setTimeout(async () => {
        if (isSavingRef.current) return;
        if (!formData.client_id && !formData.lead_id) return;

        const isB2BProposal = formData.metadata?.proposal_type === 'b2b_proposal';
        let itemsToSave = [...(formData.items || [])];

        if (isB2BProposal) {
          if (itemsToSave.length === 0) {
            itemsToSave = [{
              id: crypto.randomUUID(),
              description: 'Strategic B2B Partnership Proposal - Oman Company Formation Services',
              unit_price: Number(formData.metadata?.pkg_existing_cr || 12250),
              quantity: 1,
              total: Number(formData.metadata?.pkg_existing_cr || 12250)
            }];
          } else {
            itemsToSave = itemsToSave.map(item => ({
              ...item,
              description: item.description?.trim() || 'Strategic B2B Partnership Proposal - Oman Company Formation Services'
            }));
          }
        } else {
          if (!itemsToSave || itemsToSave.length === 0 || itemsToSave.some(i => !i.description?.trim())) return;
        }

        isSavingRef.current = true;
        setAutoSaveStatus('saving');

        try {
          const quotationPayload: Invoice = {
            ...formData,
            items: itemsToSave,
            type: 'quotation',
            employee_id: formData.metadata?.prepared_by_employee_id || formData.employee_id || profile?.id,
            metadata: {
              ...formData.metadata,
              items_order: itemsToSave.map((it: any, idx: number) => it.id || it.description || getItemDndId(it, idx)),
              prepared_by: formData.metadata?.prepared_by || profile?.full_name || 'OSBIC TEAM',
              prepared_by_employee_id: formData.metadata?.prepared_by_employee_id || formData.employee_id || profile?.id,
              isSimple: quotationMode === 'simple'
            }
          };

          await saveQuotation(quotationPayload);
          setAutoSaveStatus('saved');
          setLastSavedTime(new Date());
        } catch (err) {
          console.warn('Background auto-save failed', err);
          setAutoSaveStatus('unsaved');
        } finally {
          isSavingRef.current = false;
        }
      }, 2500);
    } else {
      setAutoSaveStatus('unsaved');
    }

    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [formData, isNew, viewMode, isOnline, draftStorageKey, profile, quotationMode, saveQuotation]);

  const handleDiscardDraft = () => {
    localStorage.removeItem(draftStorageKey);
    setRestoredDraftInfo(null);
    if (isNew) {
      navigate('/employee/invoices?tab=quotations');
    } else if (initialData) {
      setFormData(initialData);
      setAutoSaveStatus('saved');
      toast.success('Restored last saved server version');
    }
  };

  const handleSave = async () => {
    // Prevent double clicking / concurrent duplicate insertions
    if (isSavingRef.current) return;

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    if (!formData.client_id && !formData.lead_id) {
      return toast.error('Please select a client or lead');
    }

    const isB2BProposal = formData.metadata?.proposal_type === 'b2b_proposal';
    let itemsToSave = [...(formData.items || [])];

    if (isB2BProposal) {
      if (itemsToSave.length === 0) {
        itemsToSave = [{
          id: crypto.randomUUID(),
          description: 'Strategic B2B Partnership Proposal - Oman Company Formation Services',
          unit_price: Number(formData.metadata?.pkg_existing_cr || 12250),
          quantity: 1,
          total: Number(formData.metadata?.pkg_existing_cr || 12250)
        }];
      } else {
        itemsToSave = itemsToSave.map(item => ({
          ...item,
          description: item.description?.trim() || 'Strategic B2B Partnership Proposal - Oman Company Formation Services'
        }));
      }
    } else {
      if (!itemsToSave || itemsToSave.length === 0 || itemsToSave.some(i => !i.description?.trim())) {
        return toast.error('Please complete all item descriptions');
      }
    }

    isSavingRef.current = true;
    setAutoSaveStatus('saving');

    try {
      if (formData.lead_id) {
        const leadUpdates: Record<string, any> = {
          status: 'quoted',
          second_followup_status: 'Quoted',
          quote_date: formData.issue_date || new Date().toISOString().slice(0, 10),
          quoted_amount: formData.total_amount,
        };
        if (formData.lead?.contact_name) leadUpdates.contact_name = formData.lead.contact_name;
        if (formData.lead?.contact_phone) leadUpdates.contact_phone = formData.lead.contact_phone;
        if (formData.lead?.contact_email) leadUpdates.contact_email = formData.lead.contact_email;

        const { error: leadUpdateError } = await supabase
          .from('leads')
          .update(leadUpdates)
          .eq('id', formData.lead_id);

        if (leadUpdateError) console.warn('Lead quote sync warning:', leadUpdateError);
      }

      const quotationPayload: Invoice = {
        ...formData,
        items: itemsToSave,
        type: 'quotation', // Force type to quotation
        employee_id: formData.metadata?.prepared_by_employee_id || formData.employee_id || profile?.id,
        metadata: {
          ...formData.metadata,
          items_order: itemsToSave.map((it: any, idx: number) => it.id || it.description || getItemDndId(it, idx)),
          prepared_by: formData.metadata?.prepared_by || profile?.full_name || 'OSBIC TEAM',
          prepared_by_employee_id: formData.metadata?.prepared_by_employee_id || formData.employee_id || profile?.id,
          isSimple: quotationMode === 'simple'
        }
      };

      const savedId = await saveQuotation(quotationPayload);

      // Lock new ID into local state immediately to prevent duplicate creation on next save
      setFormData(prev => ({ ...prev, id: savedId }));
      setAutoSaveStatus('saved');
      setLastSavedTime(new Date());
      setRestoredDraftInfo(null);
      localStorage.removeItem(draftStorageKey);

      toast.success('Quotation saved successfully');
      if (isNew) {
        navigate(`/employee/quotations/${savedId}`, { replace: true });
      }
    } catch (err) {
      console.error(err);
      toast.error('Failed to save quotation');
      setAutoSaveStatus('unsaved');
    } finally {
      isSavingRef.current = false;
    }
  };

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: formData.invoice_number || 'Quotation',
    pageStyle: `
      @page {
        size: A4 portrait;
        margin: 0mm !important;
      }
      @media print {
        html, body {
          margin: 0 !important;
          padding: 0 !important;
          background: white !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
      }
    `,
  });

  if (isLoadingQuotation) return <div className="p-8 text-center text-muted-foreground">Loading quotation data...</div>;

  const activeClients = clients || [];
  const clientJobs = jobs?.filter(j => j.client_id === formData.client_id) || [];

  return (
    <div className="max-w-7xl mx-auto pb-24 print:p-0 print:m-0">

      {/* HEADER (Hidden in Print) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 print:hidden">
        <div className="flex items-center gap-4">
          <button
            onClick={() => navigate('/employee/invoices?tab=quotations')}
            className="p-2.5 rounded-xl bg-card border border-border hover:bg-muted transition-colors text-muted-foreground hover:text-foreground shadow-sm"
          >
            <ChevronLeft size={18} />
          </button>
          <div>
            <div className="flex items-center gap-2 mb-0.5">
              <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                {formData.invoice_number || 'DRAFT QUOTATION'}
              </p>
              {!viewMode && (
                <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-muted/40 border border-border text-[10px] font-medium text-muted-foreground">
                  {autoSaveStatus === 'saving' && (
                    <>
                      <Loader2 size={11} className="animate-spin text-primary" />
                      <span>Saving draft...</span>
                    </>
                  )}
                  {autoSaveStatus === 'saved' && (
                    <>
                      <CheckCircle2 size={11} className="text-emerald-500" />
                      <span className="text-emerald-500 font-semibold">
                        All changes saved {lastSavedTime ? `(${lastSavedTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})` : ''}
                      </span>
                    </>
                  )}
                  {autoSaveStatus === 'unsaved' && (
                    <>
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                      <span>Draft saved locally</span>
                    </>
                  )}
                  {autoSaveStatus === 'offline' && (
                    <>
                      <WifiOff size={11} className="text-amber-500" />
                      <span className="text-amber-500 font-semibold">Offline (Saved locally)</span>
                    </>
                  )}
                  {autoSaveStatus === 'idle' && (
                    <>
                      <Check size={11} className="text-muted-foreground" />
                      <span>Ready</span>
                    </>
                  )}
                </div>
              )}
            </div>
            <h1 className="text-2xl font-syne font-bold text-foreground tracking-tight flex items-center gap-3">
              {isNew ? 'Create Quotation' : viewMode ? 'View Quotation' : 'Edit Quotation'}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handlePrint}
            className="flex items-center gap-2 px-4 py-2 bg-card border border-border rounded-xl text-xs font-bold hover:bg-muted transition-colors text-foreground"
          >
            <Printer size={16} /> Print / PDF
          </button>

          {viewMode ? (
            <div className="flex items-center gap-2">
              {formData.status !== 'accepted' && (
                <button
                  onClick={() => setIsAcceptWizardOpen(true)}
                  className="flex items-center gap-2 px-6 py-2 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl text-xs font-bold transition-colors shadow-lg shadow-emerald-500/20 active:scale-95"
                >
                  <CheckCircle2 size={16} /> Accept & Launch Job
                </button>
              )}
              <button
                onClick={() => navigate(`/employee/quotations/${id}`)}
                className="flex items-center gap-2 px-6 py-2 bg-card border border-border text-foreground hover:bg-muted rounded-xl text-xs font-bold transition-colors"
              >
                <Edit size={16} /> Edit Quotation
              </button>
            </div>
          ) : (
            <button
              onClick={handleSave}
              disabled={isSaving || isSavingRef.current}
              className="flex items-center gap-2 px-6 py-2 bg-primary text-primary-foreground rounded-xl text-xs font-bold hover:bg-primary/90 transition-colors shadow-lg shadow-primary/20 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSaving || isSavingRef.current ? (
                <>
                  <Loader2 size={16} className="animate-spin" /> Saving...
                </>
              ) : (
                <>
                  <Save size={16} /> Save Quotation
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Restored Draft Banner */}
      {!viewMode && restoredDraftInfo && (
        <div className="mb-6 p-4 rounded-2xl bg-primary/10 border border-primary/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2 duration-300">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary/20 text-primary flex items-center justify-center shrink-0">
              <RotateCcw size={18} />
            </div>
            <div>
              <p className="text-xs font-bold text-foreground">Auto-Restored Unsaved Draft</p>
              <p className="text-[11px] text-muted-foreground">
                Your previous progress has been preserved from {new Date(restoredDraftInfo.savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-auto">
            <button
              type="button"
              onClick={handleDiscardDraft}
              className="px-3 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-xs font-semibold text-muted-foreground hover:text-foreground transition-all"
            >
              Discard Draft
            </button>
            <button
              type="button"
              onClick={() => setRestoredDraftInfo(null)}
              className="px-3.5 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold transition-all shadow-sm"
            >
              Continue Working
            </button>
          </div>
        </div>
      )}

      <div className={`flex flex-col ${viewMode ? 'items-center' : 'lg:flex-row'} gap-8 print:block`}>

        {/* LEFT: FORM BUILDER (Hidden in Print and View Mode) */}
        {!viewMode && (
          <div className="w-full lg:w-[48%] space-y-6 print:hidden">

            <div className="bg-card border border-border p-6 rounded-2xl shadow-xl space-y-6">

              <div className="grid grid-cols-2 gap-4 border-b border-border pb-6">
                <div ref={recipientPickerRef} className="space-y-2 col-span-2 relative">
                  <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block">
                    Select Recipient * <span className="normal-case font-normal text-muted-foreground/80">(Search all clients & leads by name, phone, company, or code)</span>
                  </label>

                  {/* Selected Recipient Pill OR Search Input */}
                  {(formData.client_id || formData.lead_id) && !isRecipientOpen ? (
                    <div className="w-full bg-muted/30 border border-border rounded-xl px-4 py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-foreground truncate flex items-center gap-2">
                          <span>
                            {formData.client?.full_name || formData.lead?.contact_name || formData.metadata?.recipient_name || 'Selected Recipient'}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary/15 text-primary">
                            {formData.client_id ? 'Client' : (formData.lead?.lead_code || 'Lead')}
                          </span>
                        </div>
                        <div className="text-[11px] text-muted-foreground font-mono truncate">
                          {formData.client?.phone || formData.lead?.contact_phone || formData.metadata?.recipient_phone || 'No phone'}
                          {(formData.client?.company_name || formData.lead?.company_name)
                            ? ` · ${formData.client?.company_name || formData.lead?.company_name}`
                            : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setRecipientSearch('');
                            setIsRecipientOpen(true);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-card border border-border text-xs font-semibold text-foreground hover:border-primary/40 cursor-pointer"
                        >
                          Change
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFormData({
                              ...formData,
                              client_id: null,
                              lead_id: null,
                              job_id: '',
                              client: null,
                              lead: null,
                            });
                            setRecipientSearch('');
                          }}
                          className="p-1.5 rounded-lg text-muted-foreground hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                          title="Clear recipient"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="relative">
                      <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                      <input
                        type="text"
                        value={recipientSearch}
                        onFocus={() => setIsRecipientOpen(true)}
                        onChange={(e) => {
                          setRecipientSearch(e.target.value);
                          setIsRecipientOpen(true);
                        }}
                        placeholder="Search by Name, Phone (e.g. 95598055), Company, or Lead Code (LD-...)..."
                        className="w-full bg-muted/30 border border-border rounded-xl pl-10 pr-9 py-3 text-sm text-foreground focus:border-primary outline-none transition-all"
                      />
                      {recipientSearch && (
                        <button
                          type="button"
                          onClick={() => setRecipientSearch('')}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Search Results Dropdown */}
                  {isRecipientOpen && (() => {
                    const q = recipientSearch.trim().toLowerCase();
                    const qDigits = q.replace(/\D/g, '');
                    const matchClient = (c: any) => {
                      if (!q) return true;
                      const phoneDigits = String(c.phone || '').replace(/\D/g, '');
                      return (
                        (c.full_name || '').toLowerCase().includes(q) ||
                        (c.company_name || '').toLowerCase().includes(q) ||
                        (c.client_code || '').toLowerCase().includes(q) ||
                        (c.phone || '').toLowerCase().includes(q) ||
                        (qDigits.length >= 3 && phoneDigits.includes(qDigits))
                      );
                    };
                    const matchLead = (l: any) => {
                      if (!q) return true;
                      const phoneDigits = `${l.contact_phone || ''} ${l.contact_whatsapp || ''}`.replace(/\D/g, '');
                      return (
                        (l.contact_name || '').toLowerCase().includes(q) ||
                        (l.company_name || '').toLowerCase().includes(q) ||
                        (l.lead_code || '').toLowerCase().includes(q) ||
                        (l.contact_phone || '').toLowerCase().includes(q) ||
                        (l.contact_whatsapp || '').toLowerCase().includes(q) ||
                        (qDigits.length >= 3 && phoneDigits.includes(qDigits))
                      );
                    };
                    const filteredClients = activeClients.filter(matchClient).slice(0, 25);
                    const filteredLeads = (leads || []).filter(matchLead).slice(0, 35);

                    return (
                      <div className="absolute left-0 right-0 top-full mt-1.5 bg-card border border-border rounded-2xl shadow-2xl z-50 max-h-80 overflow-y-auto p-2 space-y-2">
                        {filteredClients.length === 0 && filteredLeads.length === 0 ? (
                          <div className="py-6 px-4 text-center text-xs text-muted-foreground">
                            No matching clients or leads found for "{recipientSearch}".
                          </div>
                        ) : (
                          <>
                            {filteredClients.length > 0 && (
                              <div>
                                <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                                  Active Clients ({filteredClients.length})
                                </div>
                                <div className="space-y-1">
                                  {filteredClients.map((c) => (
                                    <button
                                      key={c.id}
                                      type="button"
                                      onClick={() => {
                                        setFormData({
                                          ...formData,
                                          client_id: c.id,
                                          lead_id: null,
                                          job_id: '',
                                          client: c,
                                          lead: null,
                                          metadata: {
                                            ...formData.metadata,
                                            recipient_name: c.full_name || '',
                                            company_name: c.company_name || '',
                                            recipient_phone: c.phone || '',
                                            recipient_display_mode: c.company_name ? 'both' : 'contact',
                                          },
                                        });
                                        setIsRecipientOpen(false);
                                        setRecipientSearch('');
                                      }}
                                      className="w-full text-left px-3 py-2 rounded-xl hover:bg-muted/60 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                                    >
                                      <div className="min-w-0">
                                        <div className="text-xs font-bold text-foreground truncate">
                                          {c.full_name} {c.company_name ? `· ${c.company_name}` : ''}
                                        </div>
                                        <div className="text-[10.5px] font-mono text-muted-foreground">
                                          {c.phone || 'No phone'} {c.client_code ? `· ${c.client_code}` : ''}
                                        </div>
                                      </div>
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 shrink-0">
                                        Client
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}

                            {filteredLeads.length > 0 && (
                              <div>
                                <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                                  All Leads ({filteredLeads.length})
                                </div>
                                <div className="space-y-1">
                                  {filteredLeads.map((l: any) => {
                                    const handlerName = l.assigned_to_profile?.full_name;
                                    const isOwn = l.assigned_to === profile?.id;
                                    return (
                                      <button
                                        key={l.id}
                                        type="button"
                                        onClick={() => {
                                          setFormData({
                                            ...formData,
                                            lead_id: l.id,
                                            client_id: null,
                                            job_id: '',
                                            lead: l,
                                            client: null,
                                            metadata: {
                                              ...formData.metadata,
                                              recipient_name: l.contact_name || '',
                                              company_name: l.company_name || '',
                                              recipient_phone: l.contact_phone || '',
                                              recipient_display_mode: l.company_name ? 'both' : 'contact',
                                            },
                                          });
                                          setIsRecipientOpen(false);
                                          setRecipientSearch('');
                                        }}
                                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-muted/60 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                                      >
                                        <div className="min-w-0">
                                          <div className="text-xs font-bold text-foreground truncate">
                                            {l.contact_name} {l.company_name ? `· ${l.company_name}` : ''}
                                          </div>
                                          <div className="text-[10.5px] font-mono text-muted-foreground">
                                            {l.contact_phone || 'No phone'}
                                            {l.lead_code ? ` · ${l.lead_code}` : ''}
                                            {l.status ? ` · ${l.status.toUpperCase()}` : ''}
                                          </div>
                                        </div>
                                        <span
                                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                                            isOwn
                                              ? 'bg-primary/15 text-primary'
                                              : 'bg-blue-500/15 text-blue-300'
                                          }`}
                                        >
                                          {isOwn ? 'Your Lead' : handlerName ? `Handled by ${handlerName}` : 'Unassigned'}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })()}

                  {/* Helpful notice when quoting a lead owned by another consultant (e.g. for a 2nd company/service) */}
                  {formData.lead_id && formData.lead?.assigned_to && formData.lead.assigned_to !== profile?.id && (
                    <div className="px-3 py-2 rounded-xl bg-blue-500/10 border border-blue-500/25 text-[11px] text-blue-200">
                      This lead is handled by <strong>{formData.lead?.assigned_to_profile?.full_name || 'another consultant'}</strong>. Your quote will be saved under your name — you can customize the <strong>Company Name</strong> below for this service without changing the original lead.
                    </div>
                  )}
                </div>

                {formData.client_id && (
                  <div className="space-y-2 col-span-2">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Link to Client File / Job (Optional)</label>
                    <select
                      value={formData.job_id || ''}
                      onChange={e => setFormData({ ...formData, job_id: e.target.value })}
                      className="w-full bg-muted/30 border border-border rounded-xl px-4 py-3 text-sm text-foreground focus:border-primary outline-none transition-all"
                    >
                      <option value="">-- Select Parent File --</option>
                      {clientJobs.map(j => (
                        <option key={j.id} value={j.id}>{j.job_code} - {j.service_name}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Recipient & Company Header Settings */}
              {(formData.client || formData.lead || formData.client_id || formData.lead_id) && (
                <div className="bg-muted/15 border border-border/70 rounded-2xl p-5 space-y-4 shadow-sm">
                  <div className="flex items-center justify-between border-b border-border/40 pb-3">
                    <div className="flex items-center gap-2">
                      <Building2 size={16} className="text-primary" />
                      <h3 className="text-xs font-bold text-foreground uppercase tracking-wider">
                        Recipient & Company Header
                      </h3>
                    </div>
                    <span className="text-[10px] text-muted-foreground font-medium">
                      Controls quotation header & PDF
                    </span>
                  </div>

                  {/* Display Mode Switcher */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block">
                      Display on Quotation Header As
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <button
                        type="button"
                        onClick={() => setFormData({
                          ...formData,
                          metadata: { ...formData.metadata, recipient_display_mode: 'both' }
                        })}
                        className={`px-3 py-2 rounded-xl text-xs font-bold flex flex-col items-center justify-center text-center gap-1 transition-all border ${(formData.metadata?.recipient_display_mode || (formData.metadata?.company_name || formData.client?.company_name || formData.lead?.company_name ? 'both' : 'contact')) === 'both'
                          ? 'bg-primary text-primary-foreground border-primary shadow-md'
                          : 'bg-card border-border hover:bg-muted text-muted-foreground hover:text-foreground'
                          }`}
                      >
                        <span className="text-[11px] font-bold">🏢👤 Both</span>
                        <span className="text-[9px] opacity-80 font-normal">Company + Attn</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setFormData({
                          ...formData,
                          metadata: { ...formData.metadata, recipient_display_mode: 'company' }
                        })}
                        className={`px-3 py-2 rounded-xl text-xs font-bold flex flex-col items-center justify-center text-center gap-1 transition-all border ${formData.metadata?.recipient_display_mode === 'company'
                          ? 'bg-primary text-primary-foreground border-primary shadow-md'
                          : 'bg-card border-border hover:bg-muted text-muted-foreground hover:text-foreground'
                          }`}
                      >
                        <span className="text-[11px] font-bold">🏢 Company</span>
                        <span className="text-[9px] opacity-80 font-normal">Company Name</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setFormData({
                          ...formData,
                          metadata: { ...formData.metadata, recipient_display_mode: 'contact' }
                        })}
                        className={`px-3 py-2 rounded-xl text-xs font-bold flex flex-col items-center justify-center text-center gap-1 transition-all border ${formData.metadata?.recipient_display_mode === 'contact'
                          ? 'bg-primary text-primary-foreground border-primary shadow-md'
                          : 'bg-card border-border hover:bg-muted text-muted-foreground hover:text-foreground'
                          }`}
                      >
                        <span className="text-[11px] font-bold">👤 Client</span>
                        <span className="text-[9px] opacity-80 font-normal">Contact Person</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setFormData({
                          ...formData,
                          metadata: { ...formData.metadata, recipient_display_mode: 'custom' }
                        })}
                        className={`px-3 py-2 rounded-xl text-xs font-bold flex flex-col items-center justify-center text-center gap-1 transition-all border ${formData.metadata?.recipient_display_mode === 'custom'
                          ? 'bg-primary text-primary-foreground border-primary shadow-md'
                          : 'bg-card border-border hover:bg-muted text-muted-foreground hover:text-foreground'
                          }`}
                      >
                        <span className="text-[11px] font-bold">✍️ Custom</span>
                        <span className="text-[9px] opacity-80 font-normal">Custom Title</span>
                      </button>
                    </div>
                  </div>

                  {/* Input Fields */}
                  {formData.metadata?.recipient_display_mode === 'custom' ? (
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block">
                        Custom Recipient / Company Title *
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. AL TASAMEEM INTERNATIONAL LLC (ATTN: MR. AHMAD)"
                        value={formData.metadata?.custom_recipient || ''}
                        onChange={e => setFormData({
                          ...formData,
                          metadata: { ...formData.metadata, custom_recipient: e.target.value }
                        })}
                        className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs text-foreground focus:border-primary outline-none transition-all"
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block">
                          Client / Contact Person
                        </label>
                        <input
                          type="text"
                          placeholder="Contact Person Name"
                          value={
                            formData.metadata?.recipient_name !== undefined
                              ? formData.metadata.recipient_name
                              : (formData.client?.full_name || formData.lead?.contact_name || '')
                          }
                          onChange={e => setFormData({
                            ...formData,
                            metadata: { ...formData.metadata, recipient_name: e.target.value }
                          })}
                          className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs text-foreground focus:border-primary outline-none transition-all"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block">
                          Company Name (Optional)
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Apex Global Solutions LLC"
                          value={
                            formData.metadata?.company_name !== undefined
                              ? formData.metadata.company_name
                              : (formData.client?.company_name || formData.lead?.company_name || '')
                          }
                          onChange={e => setFormData({
                            ...formData,
                            metadata: { ...formData.metadata, company_name: e.target.value }
                          })}
                          className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs text-foreground focus:border-primary outline-none transition-all"
                        />
                      </div>
                    </div>
                  )}

                  {/* Contact Phone & Email */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border/40">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block">
                        Contact Phone
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. +968 9123 4567"
                        value={
                          formData.metadata?.recipient_phone !== undefined
                            ? formData.metadata.recipient_phone
                            : (formData.client?.phone || formData.lead?.contact_phone || '')
                        }
                        onChange={e => setFormData({
                          ...formData,
                          metadata: { ...formData.metadata, recipient_phone: e.target.value }
                        })}
                        className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs text-foreground focus:border-primary outline-none transition-all"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block">
                        Email Address
                      </label>
                      <input
                        type="email"
                        placeholder="e.g. client@example.com"
                        value={formData.client?.email || formData.lead?.contact_email || ''}
                        disabled
                        className="w-full bg-card/60 border border-border/60 rounded-xl px-3 py-2 text-xs text-muted-foreground outline-none cursor-not-allowed"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Header Details (Prepared By & Activity) */}
              <div className="bg-muted/15 border border-border/60 rounded-xl p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-2">
                    <UserCheck size={14} className="text-primary" /> Header Details (Prepared By & Activity)
                  </h3>
                  {profile?.full_name && (
                    <button
                      type="button"
                      onClick={() => {
                        setFormData(prev => ({
                          ...prev,
                          employee_id: profile.id,
                          metadata: {
                            ...prev.metadata,
                            prepared_by: profile.full_name,
                            prepared_by_employee_id: profile.id
                          }
                        }));
                        toast.success(`Prepared By set to ${profile.full_name}`);
                      }}
                      className="text-[10px] font-bold text-primary hover:underline flex items-center gap-1"
                    >
                      Set to My Name ({profile.full_name.split(' ')[0]})
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  {/* Select Employee dropdown */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block">
                      Select Staff / Employee
                    </label>
                    <select
                      value={formData.metadata?.prepared_by_employee_id || formData.employee_id || ''}
                      onChange={e => {
                        const empId = e.target.value;
                        const chosenEmp = employees?.find(emp => emp.id === empId);
                        setFormData(prev => ({
                          ...prev,
                          employee_id: empId || prev.employee_id,
                          metadata: {
                            ...prev.metadata,
                            prepared_by: chosenEmp ? chosenEmp.full_name : (empId ? prev.metadata?.prepared_by : ''),
                            prepared_by_employee_id: empId
                          }
                        }));
                      }}
                      className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs text-foreground focus:border-primary outline-none transition-all"
                    >
                      <option value="">-- Choose Employee (or type custom) --</option>
                      {employees?.map(emp => (
                        <option key={emp.id} value={emp.id}>
                          {emp.full_name} {emp.role ? `(${emp.role})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Custom / Editable Prepared By Name */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block">
                      Prepared By Name (Editable)
                    </label>
                    <input
                      type="text"
                      value={formData.metadata?.prepared_by ?? (profile?.full_name || '')}
                      onChange={e => setFormData(prev => ({
                        ...prev,
                        metadata: {
                          ...prev.metadata,
                          prepared_by: e.target.value
                        }
                      }))}
                      placeholder="e.g. NADIR NOORISHA"
                      className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs text-foreground font-semibold focus:border-primary outline-none transition-all"
                    />
                  </div>

                  {/* Activity / Subject Title */}
                  <div className="space-y-1.5 md:col-span-2">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block">
                        Activity / Quotation Title
                      </label>
                      <div className="flex gap-1.5 overflow-x-auto">
                        {['BUSINESS SETUP', 'COMPANY FORMATION', 'INVESTOR VISA', 'PRO SERVICES'].map(tag => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => setFormData(prev => ({ ...prev, notes: tag }))}
                            className={`text-[9px] px-2 py-0.5 rounded-md font-semibold transition-all border ${formData.notes?.toUpperCase() === tag
                              ? 'bg-primary/15 text-primary border-primary/30'
                              : 'bg-muted/40 text-muted-foreground border-border hover:text-foreground'
                              }`}
                          >
                            {tag}
                          </button>
                        ))}
                      </div>
                    </div>
                    <input
                      type="text"
                      value={formData.notes || ''}
                      onChange={e => setFormData(prev => ({ ...prev, notes: e.target.value }))}
                      placeholder="e.g. BUSINESS SETUP"
                      className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs text-foreground focus:border-primary outline-none transition-all"
                    />
                  </div>
                </div>
              </div>

              {/* Quotation Configuration Toggles */}
              <div className="bg-muted/15 border border-border/60 rounded-xl p-4 space-y-3">
                <h3 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-2">
                  <Sliders size={14} className="text-primary" /> Document Settings & Toggles
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  {/* Show Quantity Toggle */}
                  <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-border/60 bg-background/50 hover:bg-muted/30 cursor-pointer transition-all">
                    <input
                      type="checkbox"
                      checked={!!formData.metadata?.showQuantity}
                      onChange={e => setFormData({
                        ...formData,
                        metadata: { ...formData.metadata, showQuantity: e.target.checked }
                      })}
                      className="w-4 h-4 rounded text-primary border-border focus:ring-primary"
                    />
                    <div>
                      <span className="text-xs font-bold text-foreground block">Show Quantity</span>
                      <span className="text-[9px] text-muted-foreground block">Display Qty column</span>
                    </div>
                  </label>

                  {/* Hide Total Package Value Toggle */}
                  <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-border/60 bg-background/50 hover:bg-muted/30 cursor-pointer transition-all">
                    <input
                      type="checkbox"
                      checked={!!formData.metadata?.hideTotal}
                      onChange={e => setFormData({
                        ...formData,
                        metadata: { ...formData.metadata, hideTotal: e.target.checked }
                      })}
                      className="w-4 h-4 rounded text-primary border-border focus:ring-primary"
                    />
                    <div>
                      <span className="text-xs font-bold text-foreground block">Hide Total</span>
                      <span className="text-[9px] text-muted-foreground block">
                        {formData.metadata?.hideTotal ? 'Hidden on quote' : 'Default: Visible'}
                      </span>
                    </div>
                  </label>

                  {/* Include KYC Photo Proof Toggle */}
                  <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-border/60 bg-background/50 hover:bg-muted/30 cursor-pointer transition-all">
                    <input
                      type="checkbox"
                      checked={!!formData.metadata?.showKycProof}
                      onChange={e => {
                        const checked = e.target.checked;
                        let docs = currentDocsList;
                        if (checked) {
                          if (!docs.includes('SELFIE WITH PASSPORT')) docs.push('SELFIE WITH PASSPORT');
                          if (!docs.includes('PASSPORT SIZE PHOTO')) docs.push('PASSPORT SIZE PHOTO');
                        }
                        setFormData({
                          ...formData,
                          metadata: { ...formData.metadata, showKycProof: checked, documents: docs }
                        });
                      }}
                      className="w-4 h-4 rounded text-primary border-border focus:ring-primary"
                    />
                    <div>
                      <span className="text-xs font-bold text-foreground block">KYC Proof</span>
                      <span className="text-[9px] text-muted-foreground block">Selfie guide</span>
                    </div>
                  </label>

                  {/* Show Activities Toggle */}
                  <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-border/60 bg-background/50 hover:bg-muted/30 cursor-pointer transition-all">
                    <input
                      type="checkbox"
                      checked={!!formData.metadata?.showActivities}
                      onChange={e => setFormData({
                        ...formData,
                        metadata: { ...formData.metadata, showActivities: e.target.checked }
                      })}
                      className="w-4 h-4 rounded text-primary border-border focus:ring-primary"
                    />
                    <div>
                      <span className="text-xs font-bold text-foreground block">Activities</span>
                      <span className="text-[9px] text-muted-foreground block">
                        {formData.metadata?.showActivities ? 'Shown after timeline' : 'Hidden from quote'}
                      </span>
                    </div>
                  </label>
                </div>
              </div>

              {/* Line Items */}
              <div className="space-y-4 border-t border-border pt-6">
                <div className="flex justify-between items-center">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-xs font-bold text-foreground uppercase tracking-widest">Service Fee Items</h3>
                      <span className="text-[10px] text-primary bg-primary/10 border border-primary/20 px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                        <GripVertical size={11} /> Reorderable
                      </span>
                    </div>
                    <p className="text-[9px] text-muted-foreground mt-0.5">Drag handle to rearrange items &bull; Auto-calculated: (Gov Fee + Service Fee) × Quantity</p>
                  </div>
                  <button
                    onClick={addItem}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-primary/20 text-primary text-xs font-bold hover:bg-primary/5 transition-all"
                  >
                    <Plus size={14} /> Add Line Item
                  </button>
                </div>

                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                  <SortableContext
                    items={(formData.items || []).map((it, idx) => getItemDndId(it, idx))}
                    strategy={verticalListSortingStrategy}
                  >
                    <div className="space-y-3">
                      {(formData.items || []).map((item: any, idx) => {
                        const dndId = getItemDndId(item, idx);
                        return (
                          <SortableQuotationItem
                            key={dndId}
                            id={dndId}
                            item={item}
                            index={idx}
                            totalItems={formData.items?.length || 0}
                            allServices={allServices}
                            currencySymbol={currencySymbol}
                            currencyCfg={currencyCfg}
                            fmtAmt={fmtAmt}
                            handleItemChange={handleItemChange}
                            removeItem={removeItem}
                          />
                        );
                      })}
                    </div>
                  </SortableContext>
                </DndContext>
              </div>

              {/* ─── LIVE COST & PROFIT ESTIMATE CARD (Internal Staff) ─────── */}
              <div className="p-4 bg-muted/20 border border-primary/20 rounded-2xl space-y-3 print:hidden">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-lg bg-primary/20 text-primary flex items-center justify-center">
                      <Sparkles size={13} />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-foreground font-syne uppercase tracking-wider block leading-tight">
                        Internal Profit & Gov Cost Estimate
                      </span>
                      <span className="text-[9px] text-muted-foreground">
                        Live breakdown based on your entered fees
                      </span>
                    </div>
                  </div>
                  <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 uppercase tracking-widest">
                    Staff Only
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2.5 rounded-xl bg-card border border-border/70 shadow-sm">
                    <span className="text-[9px] font-bold text-blue-400 uppercase tracking-wider block mb-0.5 flex items-center justify-center gap-1">
                      <Landmark size={11} /> Gov Outflow
                    </span>
                    <span className="text-xs font-black font-mono text-blue-400">
                      {fmtAmt(financialSummary.totalGovFee)}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-card border border-border/70 shadow-sm">
                    <span className="text-[9px] font-bold text-emerald-400 uppercase tracking-wider block mb-0.5 flex items-center justify-center gap-1">
                      <DollarSign size={11} /> Service fee/Profit
                    </span>
                    <span className="text-xs font-black font-mono text-emerald-400">
                      {fmtAmt(financialSummary.netOfficeProfit)}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-card border border-border/70 shadow-sm">
                    <span className="text-[9px] font-bold text-primary uppercase tracking-wider block mb-0.5 flex items-center justify-center gap-1">
                      <TrendingUp size={11} /> Margin
                    </span>
                    <span className="text-xs font-black font-mono text-primary">
                      {financialSummary.profitMargin.toFixed(1)}%
                    </span>
                  </div>
                </div>

                {financialSummary.isLoss && (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-500 text-[11px] font-semibold flex items-center gap-2">
                    <AlertCircle size={14} className="shrink-0" />
                    <span>Warning: Discount ({fmtAmt(financialSummary.discount)}) exceeds company service profit ({fmtAmt(financialSummary.totalServiceFee)})!</span>
                  </div>
                )}
              </div>

              {/* Discount & Tax */}
              <div className="space-y-4 border-t border-border pt-6">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Discount ({currencySymbol})</label>
                    <input
                      type="number"
                      min="0"
                      step="0.001"
                      value={formData.discount_amount}
                      onChange={e => setFormData({ ...formData, discount_amount: parseFloat(e.target.value) || 0 })}
                      className="w-full bg-muted/30 border border-border rounded-xl px-4 py-3 text-sm text-foreground focus:border-primary outline-none transition-all font-mono"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Tax Percentage (%)</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={formData.tax_percentage}
                      onChange={e => setFormData({ ...formData, tax_percentage: parseFloat(e.target.value) || 0 })}
                      className="w-full bg-muted/30 border border-border rounded-xl px-4 py-3 text-sm text-foreground focus:border-primary outline-none transition-all font-mono"
                    />
                  </div>
                </div>

                {/* INTERACTIVE DOCUMENTS REQUIRED SECTION */}
                <div className="space-y-4 border-t border-border pt-6">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <FileText size={16} className="text-primary" />
                      <h3 className="text-sm font-bold text-foreground">Documents Required</h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDocumentsTab(documentsTab === 'checklist' ? 'raw' : 'checklist')}
                        className="text-[10px] font-bold text-primary hover:underline"
                      >
                        {documentsTab === 'checklist' ? 'Edit Raw Text' : 'Checklist View'}
                      </button>
                    </div>
                  </div>

                  {documentsTab === 'checklist' ? (
                    <div className="space-y-3 bg-muted/10 p-4 rounded-xl border border-border/40">
                      <div className="flex justify-between items-center pb-2 border-b border-border/40">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                          Selected ({currentDocsList.length} items)
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={selectAllDocuments}
                            className="text-[9px] font-bold text-muted-foreground hover:text-foreground px-2 py-1 rounded bg-background border border-border/50"
                          >
                            Select All
                          </button>
                          <button
                            type="button"
                            onClick={clearAllDocuments}
                            className="text-[9px] font-bold text-muted-foreground hover:text-foreground px-2 py-1 rounded bg-background border border-border/50"
                          >
                            Clear All
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                        {STANDARD_DOCUMENT_ITEMS.map((doc, idx) => {
                          const isChecked = currentDocsList.includes(doc);
                          return (
                            <label
                              key={idx}
                              className={`flex items-start gap-2.5 p-2 rounded-lg border text-xs cursor-pointer transition-all ${isChecked
                                ? 'bg-primary/5 border-primary/30 text-foreground font-medium'
                                : 'bg-background/40 border-border/40 text-muted-foreground hover:bg-muted/30'
                                }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleDocument(doc)}
                                className="w-3.5 h-3.5 mt-0.5 rounded text-primary border-border focus:ring-primary shrink-0"
                              />
                              <span className="leading-tight text-[11px]">{doc}</span>
                            </label>
                          );
                        })}

                        {/* Custom added documents */}
                        {currentDocsList.filter(d => !STANDARD_DOCUMENT_ITEMS.includes(d)).map((customDoc, idx) => (
                          <div key={`custom-${idx}`} className="flex items-center justify-between p-2 rounded-lg bg-primary/5 border border-primary/30 text-xs">
                            <div className="flex items-center gap-2">
                              <CheckSquare size={14} className="text-primary shrink-0" />
                              <span className="font-medium text-[11px] text-foreground">{customDoc}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => toggleDocument(customDoc)}
                              className="text-muted-foreground hover:text-destructive p-1"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        ))}
                      </div>

                      {/* Add custom document input */}
                      <div className="flex gap-2 pt-2 border-t border-border/40">
                        <input
                          type="text"
                          placeholder="Add custom required document..."
                          value={customDocName}
                          onChange={e => setCustomDocName(e.target.value)}
                          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustomDocument(); } }}
                          className="flex-1 bg-background border border-border rounded-lg px-2.5 py-1.5 text-xs text-foreground focus:border-primary outline-none"
                        />
                        <button
                          type="button"
                          onClick={addCustomDocument}
                          className="px-3 py-1.5 bg-card border border-border hover:bg-muted text-foreground text-xs font-bold rounded-lg transition-colors flex items-center gap-1"
                        >
                          <Plus size={14} /> Add
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block mb-1">Documents Required (One per line)</label>
                      <textarea
                        rows={6}
                        value={typeof formData.metadata?.documents === 'string' ? formData.metadata.documents : (formData.metadata?.documents?.join('\n') || '')}
                        onChange={e => setFormData({ ...formData, metadata: { ...formData.metadata, documents: e.target.value } })}
                        className="w-full bg-muted/30 border border-border rounded-xl px-4 py-3 text-sm text-foreground focus:border-primary outline-none transition-all font-mono"
                      />
                    </div>
                  )}
                </div>

                {/* INTERACTIVE TIMELINE SECTION */}
                <div className="space-y-4 border-t border-border pt-6">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Calendar size={16} className="text-primary" />
                      <h3 className="text-sm font-bold text-foreground">Processing Timeline</h3>
                    </div>
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer text-muted-foreground">
                        <input
                          type="checkbox"
                          checked={formData.metadata?.showTimeline !== false}
                          onChange={e => setFormData({
                            ...formData,
                            metadata: { ...formData.metadata, showTimeline: e.target.checked }
                          })}
                          className="w-3.5 h-3.5 rounded text-primary border-border focus:ring-primary"
                        />
                        <span>Include</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setTimelineTab(timelineTab === 'checklist' ? 'raw' : 'checklist')}
                        className="text-[10px] font-bold text-primary hover:underline"
                      >
                        {timelineTab === 'checklist' ? 'Edit Raw Text' : 'Checklist View'}
                      </button>
                    </div>
                  </div>

                  {formData.metadata?.showTimeline !== false && (
                    timelineTab === 'checklist' ? (
                      <div className="space-y-3 bg-muted/10 p-4 rounded-xl border border-border/40">
                        <div className="flex justify-between items-center pb-2 border-b border-border/40">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                            Selected Timeline Steps ({currentTimelineList.length})
                          </span>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={selectAllTimeline}
                              className="text-[9px] font-bold text-muted-foreground hover:text-foreground px-2 py-1 rounded bg-background border border-border/50"
                            >
                              Select All
                            </button>
                            <button
                              type="button"
                              onClick={clearAllTimeline}
                              className="text-[9px] font-bold text-muted-foreground hover:text-foreground px-2 py-1 rounded bg-background border border-border/50"
                            >
                              Clear All (Select only needed)
                            </button>
                          </div>
                        </div>

                        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                          {STANDARD_TIMELINE_ITEMS.map((item, idx) => {
                            const matched = currentTimelineList.find(t => t.task === item.task);
                            const isChecked = !!matched;
                            return (
                              <div
                                key={idx}
                                className={`flex items-center justify-between gap-2 p-2 rounded-lg border text-xs transition-all ${isChecked
                                  ? 'bg-primary/5 border-primary/30 text-foreground'
                                  : 'bg-background/40 border-border/40 text-muted-foreground'
                                  }`}
                              >
                                <label className="flex items-center gap-2 cursor-pointer flex-1">
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() => toggleTimelineStep(item.task, item.days)}
                                    className="w-3.5 h-3.5 rounded text-primary border-border focus:ring-primary"
                                  />
                                  <span className={`text-[11px] ${isChecked ? 'font-bold text-foreground' : ''}`}>{item.task}</span>
                                </label>

                                {isChecked && (
                                  <input
                                    type="text"
                                    value={matched.days}
                                    onChange={e => updateTimelineStepDays(item.task, e.target.value)}
                                    className="w-40 bg-background border border-border/60 rounded px-2 py-1 text-[11px] text-foreground font-mono"
                                    placeholder="e.g. 1-2 Working Days"
                                  />
                                )}
                              </div>
                            );
                          })}

                          {/* Custom timeline steps */}
                          {currentTimelineList.filter(t => !STANDARD_TIMELINE_ITEMS.some(s => s.task === t.task)).map((customStep, idx) => (
                            <div key={`custom-timeline-${idx}`} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-primary/5 border border-primary/30 text-xs">
                              <div className="flex items-center gap-2 flex-1">
                                <CheckSquare size={14} className="text-primary shrink-0" />
                                <span className="font-bold text-[11px] text-foreground">{customStep.task}</span>
                              </div>
                              <input
                                type="text"
                                value={customStep.days}
                                onChange={e => updateTimelineStepDays(customStep.task, e.target.value)}
                                className="w-40 bg-background border border-border/60 rounded px-2 py-1 text-[11px] text-foreground font-mono"
                              />
                              <button
                                type="button"
                                onClick={() => toggleTimelineStep(customStep.task, '')}
                                className="text-muted-foreground hover:text-destructive p-1"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          ))}
                        </div>

                        {/* Add custom timeline step */}
                        <div className="grid grid-cols-12 gap-2 pt-2 border-t border-border/40">
                          <input
                            type="text"
                            placeholder="Step Name (e.g. Special Clearance)..."
                            value={customTaskName}
                            onChange={e => setCustomTaskName(e.target.value)}
                            className="col-span-6 bg-background border border-border rounded-lg px-2.5 py-1.5 text-xs text-foreground focus:border-primary outline-none"
                          />
                          <input
                            type="text"
                            placeholder="Days (e.g. 2-3 Working Days)..."
                            value={customTaskDays}
                            onChange={e => setCustomTaskDays(e.target.value)}
                            className="col-span-4 bg-background border border-border rounded-lg px-2.5 py-1.5 text-xs text-foreground focus:border-primary outline-none font-mono"
                          />
                          <button
                            type="button"
                            onClick={addCustomTimelineStep}
                            className="col-span-2 px-2 py-1.5 bg-card border border-border hover:bg-muted text-foreground text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1"
                          >
                            <Plus size={14} /> Add
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block mb-1">Timeline (Format: Task:Days - One per line)</label>
                        <textarea
                          rows={6}
                          value={typeof formData.metadata?.timeline === 'string' ? formData.metadata.timeline : (formData.metadata?.timeline?.map((t: any) => `${t.task}:${t.days}`).join('\n') || '')}
                          onChange={e => setFormData({ ...formData, metadata: { ...formData.metadata, timeline: e.target.value } })}
                          className="w-full bg-muted/30 border border-border rounded-xl px-4 py-3 text-sm text-foreground focus:border-primary outline-none transition-all font-mono"
                        />
                      </div>
                    )
                  )}
                </div>

                {/* INTERACTIVE ACTIVITIES SECTION (PLACED DIRECTLY AFTER TIMELINE) */}
                <div className="space-y-4 border-t border-border pt-6">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Briefcase size={16} className="text-primary" />
                      <h3 className="text-sm font-bold text-foreground">Commercial Activities</h3>
                    </div>
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer text-muted-foreground">
                        <input
                          type="checkbox"
                          checked={!!formData.metadata?.showActivities}
                          onChange={e => setFormData({
                            ...formData,
                            metadata: { ...formData.metadata, showActivities: e.target.checked }
                          })}
                          className="w-3.5 h-3.5 rounded text-primary border-border focus:ring-primary"
                        />
                        <span>Include on Quotation</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setActivitiesTab(activitiesTab === 'list' ? 'raw' : 'list')}
                        className="text-[10px] font-bold text-primary hover:underline"
                      >
                        {activitiesTab === 'list' ? 'Edit Raw Text' : 'List View'}
                      </button>
                    </div>
                  </div>

                  {formData.metadata?.showActivities && (
                    activitiesTab === 'list' ? (
                      <div className="space-y-3 bg-muted/10 p-4 rounded-xl border border-border/40">
                        <div className="flex justify-between items-center pb-2 border-b border-border/40">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                            Activities List ({currentActivitiesList.length} items)
                          </span>
                          {currentActivitiesList.length > 0 && (
                            <button
                              type="button"
                              onClick={clearAllActivities}
                              className="text-[9px] font-bold text-muted-foreground hover:text-foreground px-2 py-1 rounded bg-background border border-border/50"
                            >
                              Clear All
                            </button>
                          )}
                        </div>

                        {currentActivitiesList.length > 0 ? (
                          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                            {currentActivitiesList.map((activity, idx) => (
                              <div key={idx} className="flex items-center justify-between bg-background p-2 rounded-lg border border-border text-xs">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-primary text-[11px]">{idx + 1}.</span>
                                  <span className="font-medium text-foreground">{activity}</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => removeActivity(idx)}
                                  className="text-muted-foreground hover:text-destructive p-1 rounded transition-colors"
                                  title="Remove Activity"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-muted-foreground italic py-1">
                            No activities added yet. Add an activity below or choose from quick suggestions.
                          </p>
                        )}

                        {/* Quick Suggestions */}
                        <div className="pt-2 border-t border-border/40">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1.5">
                            Quick Suggestions:
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {COMMON_ACTIVITY_SUGGESTIONS.map((sug, idx) => {
                              const isAdded = currentActivitiesList.includes(sug);
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => toggleActivitySuggestion(sug)}
                                  className={`text-[11px] px-2.5 py-1 rounded-lg border transition-all ${isAdded
                                      ? 'bg-primary/15 text-primary border-primary/30 font-bold'
                                      : 'bg-background hover:bg-muted text-muted-foreground border-border'
                                    }`}
                                >
                                  {isAdded ? '✓ ' : '+ '} {sug}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Add Custom Activity */}
                        <div className="grid grid-cols-12 gap-2 pt-2 border-t border-border/40">
                          <input
                            type="text"
                            placeholder="Enter activity (e.g. Import and Export Offices)..."
                            value={customActivityInput}
                            onChange={e => setCustomActivityInput(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                addCustomActivity();
                              }
                            }}
                            className="col-span-10 bg-background border border-border rounded-lg px-3 py-2 text-xs text-foreground focus:border-primary outline-none"
                          />
                          <button
                            type="button"
                            onClick={addCustomActivity}
                            className="col-span-2 px-3 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1 shadow-xs hover:bg-primary/90"
                          >
                            <Plus size={14} /> Add
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block mb-1">
                          Activities (One per line)
                        </label>
                        <textarea
                          rows={5}
                          value={typeof formData.metadata?.activities === 'string' ? formData.metadata.activities : (currentActivitiesList.join('\n') || '')}
                          onChange={e => {
                            const lines = e.target.value.split('\n').map(s => s.trim().replace(/^\d+[\.\)]\s*/, '')).filter(Boolean);
                            setFormData({
                              ...formData,
                              metadata: {
                                ...formData.metadata,
                                activities: lines
                              }
                            });
                          }}
                          placeholder="1. Import and Export Offices.&#10;2. SPORT CENTER"
                          className="w-full bg-muted/30 border border-border rounded-xl px-4 py-3 text-sm text-foreground focus:border-primary outline-none transition-all font-mono"
                        />
                      </div>
                    )
                  )}
                </div>

                {/* Payment Schedule Selector */}
                <div className="space-y-4 border-t border-border pt-6">
                  <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                    <CreditCard size={16} /> Payment Schedule
                  </h3>

                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Payment Schedule Mode</label>
                    <select
                      value={formData.metadata?.paymentScheduleType || '50_50'}
                      onChange={e => {
                        const val = e.target.value;
                        const existingMilestones: PaymentMilestone[] = Array.isArray(formData.metadata?.paymentMilestones)
                          ? formData.metadata.paymentMilestones
                          : [];

                        if (val === 'full_advance') {
                          setFormData({
                            ...formData,
                            metadata: {
                              ...formData.metadata,
                              paymentScheduleType: val,
                              advancePercentage: 100,
                              balancePercentage: 0,
                              advanceMilestone: formData.metadata?.advanceMilestone || 'Upon signing the quotation',
                            }
                          });
                        } else if (val === '50_50') {
                          setFormData({
                            ...formData,
                            metadata: {
                              ...formData.metadata,
                              paymentScheduleType: val,
                              advancePercentage: 50,
                              balancePercentage: 50,
                              advanceMilestone: 'Upon signing the quotation',
                              balanceMilestone: 'Upon approval of clearance',
                            }
                          });
                        } else {
                          const seeded: PaymentMilestone[] = existingMilestones.length > 0
                            ? existingMilestones
                            : [
                                {
                                  id: `ms_${Date.now()}_1`,
                                  label: '1st Payment',
                                  description: formData.metadata?.advanceMilestone || 'Upon signing the quotation',
                                  mode: 'percent',
                                  value: String(formData.metadata?.advancePercentage ?? 50),
                                },
                                {
                                  id: `ms_${Date.now()}_2`,
                                  label: '2nd Payment',
                                  description: formData.metadata?.balanceMilestone || 'Upon approval of clearance',
                                  mode: 'percent',
                                  value: String(formData.metadata?.balancePercentage ?? 50),
                                },
                              ];
                          setFormData({
                            ...formData,
                            metadata: {
                              ...formData.metadata,
                              paymentScheduleType: 'custom',
                              paymentMilestones: seeded,
                            }
                          });
                        }
                      }}
                      className="w-full bg-muted/30 border border-border rounded-xl px-4 py-3 text-sm text-foreground focus:border-primary outline-none transition-all"
                    >
                      <option value="50_50">50/50 Split (Default)</option>
                      <option value="full_advance">100% Advance Payment</option>
                      <option value="custom">Custom Split & Milestones (2, 3, 4+ Payments)</option>
                    </select>
                  </div>

                  {/* Single milestone note for 100% advance */}
                  {formData.metadata?.paymentScheduleType === 'full_advance' && (
                    <div className="space-y-2 bg-muted/10 p-4 rounded-xl border border-border/40">
                      <label className="text-[9px] font-bold text-muted-foreground uppercase tracking-widest block">Advance Milestone</label>
                      <input
                        type="text"
                        value={formData.metadata?.advanceMilestone || 'Upon signing the quotation'}
                        onChange={e => setFormData({
                          ...formData,
                          metadata: {
                            ...formData.metadata,
                            advanceMilestone: e.target.value
                          }
                        })}
                        className="w-full bg-background border border-border rounded-lg px-2.5 py-1.5 text-xs text-foreground focus:border-primary outline-none transition-all"
                      />
                    </div>
                  )}

                  {/* Dynamic Multi-Milestone Editor (2, 3, 4+ stages with %, Fixed Amount, or Custom Text) */}
                  {(formData.metadata?.paymentScheduleType === 'custom' || formData.metadata?.paymentScheduleType === 'multi') && (() => {
                    const milestones: PaymentMilestone[] = Array.isArray(formData.metadata?.paymentMilestones) && formData.metadata.paymentMilestones.length > 0
                      ? formData.metadata.paymentMilestones
                      : [
                          {
                            id: 'ms_default_1',
                            label: '1st Payment',
                            description: formData.metadata?.advanceMilestone || 'Upon signing the quotation',
                            mode: 'percent',
                            value: String(formData.metadata?.advancePercentage ?? 50),
                          },
                          {
                            id: 'ms_default_2',
                            label: '2nd Payment',
                            description: formData.metadata?.balanceMilestone || 'Upon approval of clearance',
                            mode: 'percent',
                            value: String(formData.metadata?.balancePercentage ?? 50),
                          },
                        ];

                    const updateMilestones = (next: PaymentMilestone[]) => {
                      setFormData({
                        ...formData,
                        metadata: {
                          ...formData.metadata,
                          paymentScheduleType: 'custom',
                          paymentMilestones: next,
                        }
                      });
                    };

                    const totalPct = milestones
                      .filter((m) => m.mode === 'percent')
                      .reduce((sum, m) => sum + (parseFloat(m.value || '0') || 0), 0);
                    const totalFixed = milestones
                      .filter((m) => m.mode === 'amount')
                      .reduce((sum, m) => sum + (parseFloat(m.value || '0') || 0), 0);
                    const hasPercent = milestones.some((m) => m.mode === 'percent');
                    const hasAmount = milestones.some((m) => m.mode === 'amount');
                    const hasText = milestones.some((m) => m.mode === 'text');
                    const qTotal = Number(formData.total_amount) || 0;
                    const currCode = formData.currency || 'OMR';

                    return (
                      <div className="space-y-3 bg-muted/10 p-4 rounded-xl border border-border/50">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                            Payment Stages ({milestones.length})
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateMilestones([
                                ...milestones,
                                {
                                  id: `ms_${Date.now()}_${milestones.length + 1}`,
                                  label: `Payment ${milestones.length + 1}`,
                                  description: '',
                                  mode: 'percent',
                                  value: '0',
                                },
                              ])
                            }
                            className="px-2.5 py-1 rounded-lg bg-primary/15 hover:bg-primary/25 text-primary text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus size={12} /> Add Payment Stage
                          </button>
                        </div>

                        <div className="space-y-2.5">
                          {milestones.map((ms, idx) => (
                            <div key={ms.id || idx} className="p-3 rounded-xl bg-background border border-border/80 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <input
                                  type="text"
                                  value={ms.label}
                                  placeholder={`Payment ${idx + 1} (e.g. Advance, Mid-stage, Final)`}
                                  onChange={(e) => {
                                    const next = [...milestones];
                                    next[idx] = { ...ms, label: e.target.value };
                                    updateMilestones(next);
                                  }}
                                  className="flex-1 bg-muted/20 border border-border rounded-lg px-2.5 py-1.5 text-xs font-bold text-foreground outline-none focus:border-primary"
                                />
                                {milestones.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => updateMilestones(milestones.filter((_, i) => i !== idx))}
                                    className="p-1.5 rounded-lg text-muted-foreground hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                    title="Remove payment stage"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                )}
                              </div>

                              <input
                                type="text"
                                value={ms.description}
                                placeholder="When due (e.g. Upon signing, Before visa stamping, On delivery)"
                                onChange={(e) => {
                                  const next = [...milestones];
                                  next[idx] = { ...ms, description: e.target.value };
                                  updateMilestones(next);
                                }}
                                className="w-full bg-muted/20 border border-border rounded-lg px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-primary"
                              />

                              <div className="grid grid-cols-5 gap-2">
                                <select
                                  value={ms.mode}
                                  onChange={(e) => {
                                    const next = [...milestones];
                                    next[idx] = {
                                      ...ms,
                                      mode: e.target.value as PaymentMilestone['mode'],
                                      value: e.target.value === 'text' ? 'As per actual voucher' : '',
                                    };
                                    updateMilestones(next);
                                  }}
                                  className="col-span-2 bg-muted/20 border border-border rounded-lg px-2 py-1.5 text-xs text-foreground outline-none focus:border-primary"
                                >
                                  <option value="percent">% Percentage</option>
                                  <option value="amount">Fixed Amount ({currCode})</option>
                                  <option value="text">Custom Text / As Per Actual</option>
                                </select>
                                <input
                                  type={ms.mode === 'text' ? 'text' : 'number'}
                                  step={ms.mode === 'amount' ? '0.001' : '1'}
                                  min={ms.mode === 'text' ? undefined : '0'}
                                  value={ms.value}
                                  placeholder={
                                    ms.mode === 'percent'
                                      ? 'e.g. 40'
                                      : ms.mode === 'amount'
                                      ? `e.g. 300.000`
                                      : 'e.g. As per ministry voucher'
                                  }
                                  onChange={(e) => {
                                    const next = [...milestones];
                                    next[idx] = { ...ms, value: e.target.value };
                                    updateMilestones(next);
                                  }}
                                  className="col-span-3 bg-muted/20 border border-border rounded-lg px-2.5 py-1.5 text-xs font-mono text-foreground outline-none focus:border-primary"
                                />
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Live Total Check */}
                        {!hasText && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/40 text-[11px]">
                            {hasPercent && !hasAmount && (
                              <span className={Math.abs(totalPct - 100) < 0.01 ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                                Total Percentage: {totalPct.toFixed(1).replace(/\.0$/, '')}% {Math.abs(totalPct - 100) < 0.01 ? '✓' : '(should equal 100%)'}
                              </span>
                            )}
                            {hasAmount && !hasPercent && (
                              <span className={Math.abs(totalFixed - qTotal) < 0.01 ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                                Total Fixed: {currCode} {totalFixed.toFixed(3)} / {currCode} {qTotal.toFixed(3)}
                              </span>
                            )}
                            {hasPercent && hasAmount && (
                              <span className="text-muted-foreground font-semibold">
                                Mixed: {totalPct}% + {currCode} {totalFixed.toFixed(3)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Editable Important Notes */}
                {(() => {
                  const importantNotes: string[] = Array.isArray(formData.metadata?.importantNotes)
                    ? formData.metadata.importantNotes
                    : DEFAULT_IMPORTANT_NOTES;

                  const updateNotes = (next: string[]) => {
                    setFormData({
                      ...formData,
                      metadata: {
                        ...formData.metadata,
                        importantNotes: next,
                      }
                    });
                  };

                  return (
                    <div className="space-y-3 border-t border-border pt-6">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                          <FileText size={16} /> Important Notes (Shown on PDF)
                        </h3>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => updateNotes([...DEFAULT_IMPORTANT_NOTES])}
                            className="px-2.5 py-1 rounded-lg bg-muted hover:bg-muted/80 text-muted-foreground hover:text-foreground text-[10.5px] font-bold flex items-center gap-1 cursor-pointer"
                            title="Restore default OSBIC notes"
                          >
                            <RotateCcw size={11} /> Reset Default
                          </button>
                          <button
                            type="button"
                            onClick={() => updateNotes([...importantNotes, ''])}
                            className="px-2.5 py-1 rounded-lg bg-primary/15 hover:bg-primary/25 text-primary text-[10.5px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Plus size={12} /> Add Note
                          </button>
                        </div>
                      </div>

                      <div className="space-y-2">
                        {importantNotes.map((note, idx) => (
                          <div key={idx} className="flex items-start gap-2">
                            <span className="text-muted-foreground font-bold text-xs pt-2">•</span>
                            <textarea
                              rows={2}
                              value={note}
                              placeholder="Enter important note bullet..."
                              onChange={(e) => {
                                const next = [...importantNotes];
                                next[idx] = e.target.value;
                                updateNotes(next);
                              }}
                              className="flex-1 bg-muted/30 border border-border rounded-xl px-3 py-2 text-xs text-foreground outline-none focus:border-primary resize-y"
                            />
                            <button
                              type="button"
                              onClick={() => updateNotes(importantNotes.filter((_, i) => i !== idx))}
                              className="p-2 rounded-lg text-muted-foreground hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer shrink-0"
                              title="Delete note"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        ))}
                        {importantNotes.length === 0 && (
                          <p className="text-[11px] text-muted-foreground italic">
                            No important notes will be shown on this quotation. Click <strong>Add Note</strong> or <strong>Reset Default</strong> to add notes.
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })()}

                <div className="space-y-2 border-t border-border pt-6">
                  <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Remarks / Notes</label>
                  <input
                    type="text"
                    value={formData.notes}
                    onChange={e => setFormData({ ...formData, notes: e.target.value })}
                    className="w-full bg-muted/30 border border-border rounded-xl px-4 py-3 text-sm text-foreground focus:border-primary outline-none transition-all"
                  />
                </div>
              </div>

            </div>
          </div>
        )}

        {/* RIGHT: DOCUMENT PREVIEW (Visible in Print) */}
        <div className={viewMode ? "w-full max-w-[210mm] mx-auto print:w-full print:block print:static" : "w-full lg:w-[52%] print:w-full print:block print:static"}>
          {/* Mode Selector + Currency Picker (Hidden in Print) */}
          <div className="flex flex-col gap-3 mb-6 print:hidden">
            {/* Currency Picker */}
            {!viewMode && (
              <div className="flex items-center gap-3 p-4 bg-card border border-border rounded-2xl shadow-xl">
                <div className="flex-1">
                  <span className="text-xs font-bold text-foreground">Quotation Currency</span>
                  <p className="text-[9px] text-muted-foreground mt-0.5">
                    {activeCurrency === 'OMR' ? 'Prices entered in OMR' : (
                      ratesData
                        ? `1 OMR ≈ ${currentRate.toFixed(2)} ${activeCurrency} (live rate)`
                        : 'Fetching live rate...'
                    )}
                  </p>
                </div>
                <div className="flex gap-1.5 flex-wrap justify-end">
                  {GCC_CURRENCIES.map(c => (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => {
                        const rate = ratesData?.rates?.[c.code] ?? 1;
                        setFormData(prev => ({
                          ...prev,
                          currency: c.code,
                          exchange_rate_to_omr: rate
                        }));
                      }}
                      className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[10px] font-bold border transition-all ${activeCurrency === c.code
                          ? 'bg-primary text-primary-foreground border-primary shadow-md scale-105'
                          : 'bg-background border-border text-muted-foreground hover:text-foreground hover:bg-muted'
                        }`}
                      title={c.name}
                    >
                      <span>{c.flag}</span>
                      <span>{c.code}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Quotation Mode Selector */}
            <div className="flex flex-col sm:flex-row gap-3 p-4 bg-card border border-border rounded-2xl items-center justify-between shadow-xl">
              <div>
                <span className="text-xs font-bold text-foreground">Quotation Presentation Mode</span>
                <p className="text-[9px] text-muted-foreground mt-0.5">Toggle between detailed itemized prices and flat package summary</p>
              </div>
              <div className="flex bg-muted/40 p-1 border border-border rounded-xl">
                <button
                  onClick={() => setQuotationMode('detailed')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${quotationMode === 'detailed' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                    }`}
                >
                  Detailed
                </button>
                <button
                  onClick={() => setQuotationMode('simple')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${quotationMode === 'simple' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                    }`}
                >
                  Simple Summary
                </button>
              </div>
            </div>
          </div>

          {/* ─── STAFF-ONLY INTERNAL FINANCIAL & PROFIT SUMMARY (Hidden in Print & Client PDF) ─── */}
          <div className="w-full mb-6 print:hidden">
            <div className="bg-card border-2 border-primary/25 rounded-2xl shadow-xl overflow-hidden transition-all">
              {/* Card Header */}
              <div className="px-5 py-3 bg-primary/5 border-b border-primary/10 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-primary/20 text-primary flex items-center justify-center shrink-0">
                    <ShieldAlert size={15} />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-foreground tracking-wide uppercase font-syne">
                      Staff Internal Cost & Profit Ledger
                    </h3>
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      Government pass-through outflows vs OSBIC office service profit
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowStaffBreakdown(!showStaffBreakdown)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-background border border-border text-xs font-bold text-foreground hover:bg-muted transition-colors shadow-sm"
                >
                  <span>{showStaffBreakdown ? 'Hide Service Breakdown' : 'View Service Breakdown'}</span>
                  {showStaffBreakdown ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
              </div>

              {/* KPI Summary Strip */}
              <div className="p-3 sm:p-4 grid grid-cols-2 md:grid-cols-4 gap-2.5 bg-card">
                {/* 1. Total Deal Value */}
                <div className="py-2.5 px-3.5 rounded-xl bg-muted/20 border border-border/60">
                  <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-widest block mb-0.5">
                    Client Total Quote
                  </span>
                  <p className="text-base sm:text-lg font-bold font-mono text-foreground leading-tight">
                    {fmtAmt(financialSummary.finalTotal)}
                  </p>
                </div>

                {/* 2. Total Gov Fee Outflow */}
                <div className="py-2.5 px-3.5 rounded-xl bg-blue-500/5 border border-blue-500/20">
                  <span className="text-[9px] font-bold text-blue-400 uppercase tracking-widest flex items-center gap-1 mb-0.5">
                    <Landmark size={12} />
                    Total Gov Outflow
                  </span>
                  <p className="text-base sm:text-lg font-bold font-mono text-blue-400 leading-tight">
                    {fmtAmt(financialSummary.totalGovFee)}
                  </p>
                </div>

                {/* 3. Company Service Profit */}
                <div className="py-2.5 px-3.5 rounded-xl bg-emerald-500/5 border border-emerald-500/20">
                  <span className="text-[9px] font-bold text-emerald-400 uppercase tracking-widest flex items-center gap-1 mb-0.5">
                    <Sparkles size={12} />
                    Service fee/Profit
                  </span>
                  <p className="text-base sm:text-lg font-bold font-mono text-emerald-400 leading-tight">
                    {fmtAmt(financialSummary.netOfficeProfit)}
                  </p>
                </div>

                {/* 4. Profit Margin */}
                <div className="py-2.5 px-3.5 rounded-xl bg-primary/5 border border-primary/20">
                  <span className="text-[9px] font-bold text-primary uppercase tracking-widest flex items-center gap-1 mb-0.5">
                    <TrendingUp size={12} />
                    Profit Margin
                  </span>
                  <p className="text-base sm:text-lg font-bold font-mono text-primary leading-tight">
                    {financialSummary.profitMargin.toFixed(1)}%
                  </p>
                </div>
              </div>

              {/* Loss / Low Margin Warning */}
              {financialSummary.isLoss && (
                <div className="mx-4 sm:mx-5 mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center gap-2.5 text-xs text-rose-400 font-semibold">
                  <AlertCircle size={16} className="shrink-0" />
                  <span>Warning: Discount ({fmtAmt(financialSummary.discount)}) is higher than service profit ({fmtAmt(financialSummary.totalServiceFee)})! This deal operates at a net loss.</span>
                </div>
              )}

              {/* Expandable Service-by-Service Table */}
              {showStaffBreakdown && (
                <div className="border-t border-border/60 bg-muted/10 p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">
                      Itemized Profit & Gov Fee Breakdown ({financialSummary.breakdown.length} Services)
                    </span>
                    <span className="text-[10px] text-muted-foreground font-medium">
                      Currency: <strong className="text-foreground">{activeCurrency}</strong>
                    </span>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-border/60 bg-card">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-muted/40 border-b border-border text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                          <th className="py-2.5 px-3.5">#</th>
                          <th className="py-2.5 px-3.5">Service Description</th>
                          <th className="py-2.5 px-3.5 text-center">Qty</th>
                          <th className="py-2.5 px-3.5 text-right text-blue-400">Gov Fee</th>
                          <th className="py-2.5 px-3.5 text-right text-emerald-400">Service fee/Profit</th>
                          <th className="py-2.5 px-3.5 text-right text-foreground font-black">Client Line Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/40 font-mono">
                        {financialSummary.breakdown.map((row, i) => (
                          <tr key={row.id} className="hover:bg-muted/20 transition-colors">
                            <td className="py-2.5 px-3.5 text-[11px] text-muted-foreground font-sans">{i + 1}</td>
                            <td className="py-2.5 px-3.5 text-xs text-foreground font-sans font-medium">{row.description}</td>
                            <td className="py-2.5 px-3.5 text-xs text-center text-muted-foreground font-sans">{row.quantity}</td>
                            <td className="py-2.5 px-3.5 text-xs text-right text-blue-400">
                              {fmtAmt(row.totalGov)}
                              {row.quantity > 1 && <span className="text-[9px] text-muted-foreground block font-sans">({fmtAmt(row.unitGov)}/ea)</span>}
                            </td>
                            <td className="py-2.5 px-3.5 text-xs text-right text-emerald-400 font-bold">
                              {fmtAmt(row.totalSrv)}
                              {row.quantity > 1 && <span className="text-[9px] text-muted-foreground block font-sans">({fmtAmt(row.unitSrv)}/ea)</span>}
                            </td>
                            <td className="py-2.5 px-3.5 text-xs text-right text-foreground font-bold font-sans">
                              {fmtAmt(row.lineTotal)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-muted/50 border-t border-border font-bold text-xs">
                          <td colSpan={3} className="py-3 px-3.5 text-foreground font-sans">
                            Total Package Breakdown
                          </td>
                          <td className="py-3 px-3.5 text-right text-blue-400 font-mono">
                            {fmtAmt(financialSummary.totalGovFee)}
                          </td>
                          <td className="py-3 px-3.5 text-right text-emerald-400 font-mono font-black">
                            {fmtAmt(financialSummary.totalServiceFee)}
                          </td>
                          <td className="py-3 px-3.5 text-right text-primary font-mono font-black text-sm">
                            {fmtAmt(financialSummary.totalGross)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="sticky top-8 rounded-2xl overflow-hidden border border-border shadow-2xl print:shadow-none print:border-none print:overflow-visible print:static">
            <style>{`
                @media print {
                  @page { margin: 0mm !important; size: A4 portrait; }
                  html, body {
                    width: auto;
                    height: auto;
                    margin: 0 !important;
                    padding: 0 !important;
                    background: white !important;
                  }
                  .print-section {
                    -webkit-print-color-adjust: exact !important;
                    print-color-adjust: exact !important;
                  }
                }
              `}</style>
            <div className="print-section" ref={printRef}>
              <QuotationDocument
                invoice={{
                  ...formData,
                  currency: activeCurrency,
                  exchange_rate_to_omr: currentRate,
                  client: clients?.find(c => c.id === formData.client_id),
                  lead: leads?.find(l => l.id === formData.lead_id),
                  job: jobs?.find(j => j.id === formData.job_id),
                  employee: employees?.find(e => e.id === (formData.metadata?.prepared_by_employee_id || formData.employee_id)) || (formData.employee as any) || (profile ? { full_name: formData.metadata?.prepared_by || profile.full_name } : undefined),
                  metadata: {
                    ...formData.metadata,
                    prepared_by: formData.metadata?.prepared_by,
                    isSimple: quotationMode === 'simple'
                  }
                }}
                isSimple={quotationMode === 'simple'}
              />
            </div>
          </div>
        </div>

      </div>

      <AnimatePresence>
        {isAcceptWizardOpen && (
          <QuotationAcceptWizard
            isOpen={isAcceptWizardOpen}
            onClose={() => setIsAcceptWizardOpen(false)}
            quotation={{
              ...formData,
              client: clients?.find(c => c.id === formData.client_id),
              lead: leads?.find(l => l.id === formData.lead_id)
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
};

export default QuotationBuilder;
