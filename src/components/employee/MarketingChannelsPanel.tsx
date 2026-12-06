import { useState } from 'react';
import {
  MessageCircle,
  RefreshCw,
  AlertTriangle,
  Link2,
  Plus,
  Trash2,
  Activity,
  Unlink,
} from 'lucide-react';

const InstagramIcon = ({ size = 16, className = '' }: { size?: number; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
  </svg>
);

const FacebookIcon = ({ size = 16, className = '' }: { size?: number; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
  </svg>
);
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import {
  useMarketingIntegrations,
  type MarketingIntegration,
} from '../../hooks/employee/useMarketingIntegrations';
import { useBranch } from '../../contexts/BranchContext';

interface MarketingChannelsPanelProps {
  salesStaff: Array<{ id: string; full_name: string | null }>;
  leads: any[];
  selectedIntegrationId?: string | null;
  onSelectIntegration?: (id: string | null) => void;
  selectedPhoneNumber?: string | null;
  onSelectPhoneNumber?: (phone: string | null) => void;
  showWebhookLog?: boolean;
}

const normalizeDigits = (val?: string | null) => (val || '').replace(/\D/g, '');

const IntegrationAvatar = ({
  url,
  name,
  hasInstagram,
}: {
  url?: string | null;
  name: string;
  hasInstagram: boolean;
}) => {
  const [imgError, setImgError] = useState(false);

  if (url && !imgError) {
    return (
      <img
        src={url}
        alt={name}
        onError={() => setImgError(true)}
        className="w-12 h-12 rounded-2xl object-cover border border-border/80 bg-muted shrink-0"
      />
    );
  }

  const initials = (name || 'OS')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500/20 via-purple-500/15 to-pink-500/20 border border-indigo-500/30 flex flex-col items-center justify-center text-foreground shrink-0 relative">
      <span className="text-xs font-extrabold tracking-tight">{initials || 'OS'}</span>
      <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-card border border-border flex items-center justify-center text-pink-400">
        {hasInstagram ? <InstagramIcon size={11} /> : <FacebookIcon size={11} />}
      </span>
    </div>
  );
};

export default function MarketingChannelsPanel({
  salesStaff,
  leads,
  selectedIntegrationId,
  onSelectIntegration,
  selectedPhoneNumber,
  onSelectPhoneNumber,
  showWebhookLog = true,
}: MarketingChannelsPanelProps) {
  const { branches, selectedBranchId } = useBranch();
  const {
    integrations,
    isLoadingIntegrations,
    trackingNumbers,
    webhookLogs,
    startMetaOAuth,
    updateIntegration,
    resubscribeWebhook,
    disconnectIntegration,
    syncMetaNow,
    addTrackingNumber,
    deleteTrackingNumber,
  } = useMarketingIntegrations(selectedBranchId);

  const [isConnectingMeta, setIsConnectingMeta] = useState(false);
  const [oauthSetupHint, setOauthSetupHint] = useState<string | null>(null);
  const [showAddNumber, setShowAddNumber] = useState(false);
  const [numForm, setNumForm] = useState({
    phone_number: '',
    label: '',
    channel_type: 'whatsapp' as 'whatsapp' | 'phone_call' | 'both',
    platform: 'instagram' as 'instagram' | 'facebook' | 'google' | 'website' | 'whatsapp' | 'offline',
    campaign_name: '',
    branch_id: selectedBranchId || '',
  });

  const activeIntegrations = integrations.filter((i) => i.status !== 'disconnected');

  const handleConnectMeta = async () => {
    setIsConnectingMeta(true);
    setOauthSetupHint(null);
    try {
      const count = await startMetaOAuth(selectedBranchId);
      if (count > 0) {
        toast.success(`Connected ${count} Meta / Instagram account(s)!`);
      }
    } catch (err: any) {
      const msg = err?.message || 'Failed to launch Meta connection';
      setOauthSetupHint(msg);
      toast.error(msg);
    } finally {
      setIsConnectingMeta(false);
    }
  };

  const handleCreateNumber = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!numForm.phone_number.trim() || !numForm.label.trim()) {
      toast.error('Please enter phone number and label');
      return;
    }
    await addTrackingNumber.mutateAsync({
      phone_number: numForm.phone_number,
      label: numForm.label,
      channel_type: numForm.channel_type,
      platform: numForm.platform,
      campaign_name: numForm.campaign_name || undefined,
      branch_id: numForm.branch_id || null,
    });
    setNumForm({
      phone_number: '',
      label: '',
      channel_type: 'whatsapp',
      platform: 'instagram',
      campaign_name: '',
      branch_id: selectedBranchId || '',
    });
    setShowAddNumber(false);
  };

  const countLeadsForIntegration = (integ: MarketingIntegration) =>
    leads.filter((l) => l.integration_id === integ.id).length;

  const countLeadsForNumber = (phone: string) => {
    const targetDigits = normalizeDigits(phone);
    if (!targetDigits) return 0;
    return leads.filter((l) => normalizeDigits(l.receiving_phone_number) === targetDigits).length;
  };

  return (
    <div className="space-y-6">
      {/* ─── 1. Connected Meta / Instagram Accounts Card ───────────────────── */}
      <div className="bg-card border border-border/80 rounded-2xl p-6 shadow-sm space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-border/60 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-pink-500/20 via-purple-500/15 to-indigo-500/20 border border-pink-500/25 flex items-center justify-center text-pink-400 shrink-0">
              <InstagramIcon size={22} />
            </div>
            <div>
              <h3 className="text-base font-bold font-syne text-foreground flex items-center gap-2 flex-wrap">
                Connected Facebook & Instagram
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  Auto-Sync Active
                </span>
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Connect your Facebook Page & Instagram once. New ad leads, Instagram DMs, and daily ad spend appear in OSBIC automatically.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeIntegrations.length > 0 && (
              <button
                onClick={() => syncMetaNow.mutate(undefined)}
                disabled={syncMetaNow.isPending}
                className="px-3.5 py-2 rounded-xl bg-muted hover:bg-muted/80 border border-border text-xs font-bold text-foreground flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={13} className={syncMetaNow.isPending ? 'animate-spin text-primary' : ''} />
                <span>{syncMetaNow.isPending ? 'Syncing...' : 'Sync Leads & Spend'}</span>
              </button>
            )}

            <button
              onClick={handleConnectMeta}
              disabled={isConnectingMeta}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-pink-600 hover:from-indigo-500 hover:to-pink-500 text-white text-xs font-bold flex items-center gap-2 shadow-md transition-all cursor-pointer disabled:opacity-50"
            >
              {isConnectingMeta ? (
                <RefreshCw size={14} className="animate-spin" />
              ) : (
                <Link2 size={14} />
              )}
              <span>{isConnectingMeta ? 'Connecting...' : '+ Connect Meta / Instagram'}</span>
            </button>
          </div>
        </div>

        {/* Helpful Backend Config Notice (Only shown if secrets aren't configured yet) */}
        {oauthSetupHint && (
          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-2">
            <div className="flex items-center gap-2 font-bold text-amber-300">
              <AlertTriangle size={15} />
              <span>Meta App Configuration Required</span>
            </div>
            <p className="text-muted-foreground leading-relaxed">{oauthSetupHint}</p>
            <p className="text-[11px] text-amber-200/80 font-mono">
              Deploy Edge Functions (`meta-oauth`, `meta-sync`, `meta-lead-webhook`) and set Supabase Secrets:
              META_APP_ID, META_APP_SECRET, META_WEBHOOK_VERIFY_TOKEN, TOKEN_ENCRYPTION_KEY.
            </p>
          </div>
        )}

        {/* Integrations List */}
        {isLoadingIntegrations ? (
          <div className="py-10 text-center text-xs text-muted-foreground">Loading connected channels...</div>
        ) : activeIntegrations.length === 0 ? (
          <div className="p-8 rounded-2xl bg-muted/20 border border-dashed border-border text-center space-y-3">
            <div className="flex items-center justify-center gap-2 text-muted-foreground">
              <FacebookIcon size={20} className="text-indigo-400" />
              <InstagramIcon size={20} className="text-pink-400" />
            </div>
            <h4 className="text-sm font-bold text-foreground">No Meta or Instagram Accounts Connected Yet</h4>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Click <strong>+ Connect Meta / Instagram</strong> above, sign in with your Business Facebook account, and choose which OSBIC Pages & Instagram profiles to activate.
            </p>
          </div>
        ) : (
          <div className={`grid grid-cols-1 gap-4 ${activeIntegrations.length > 1 ? 'xl:grid-cols-2' : ''}`}>
            {activeIntegrations.map((integ) => {
              const linkedLeadsCount = countLeadsForIntegration(integ);
              const isExpired = integ.status === 'expired' || (integ.token_expires_at && new Date(integ.token_expires_at) < new Date());

              return (
                <div
                  key={integ.id}
                  className={`p-5 rounded-2xl border transition-all space-y-5 ${
                    selectedIntegrationId === integ.id
                      ? 'bg-primary/5 border-primary/50 ring-1 ring-primary/30'
                      : isExpired
                      ? 'bg-amber-500/5 border-amber-500/30'
                      : 'bg-muted/15 border-border/80'
                  }`}
                >
                  {/* 1. Header: Logo, Account Name, Clear Status Badges */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <IntegrationAvatar
                        url={integ.instagram_avatar_url}
                        name={integ.account_name}
                        hasInstagram={Boolean(integ.instagram_username)}
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-base font-bold text-foreground truncate">{integ.account_name}</h4>
                          {integ.instagram_username && (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-pink-500/15 text-pink-400 border border-pink-500/25">
                              @{integ.instagram_username}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap text-[11px]">
                          <span
                            className={`px-2 py-0.5 rounded-full font-bold border ${
                              isExpired
                                ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                                : integ.webhook_subscribed
                                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                : 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                            }`}
                          >
                            {isExpired ? 'Reconnect Needed' : integ.webhook_subscribed ? '● Live Sync ON' : 'Sync Off'}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-card border border-border text-foreground font-semibold">
                            {linkedLeadsCount} {linkedLeadsCount === 1 ? 'Lead' : 'Leads'} Captured
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full border font-semibold ${
                              integ.ad_account_id
                                ? 'bg-amber-500/10 text-amber-300 border-amber-500/20'
                                : 'bg-card text-muted-foreground border-border'
                            }`}
                          >
                            {integ.ad_account_id ? 'Ad Spend Connected' : 'Ad Account Not Linked'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {onSelectIntegration && (
                      <button
                        type="button"
                        onClick={() => onSelectIntegration(selectedIntegrationId === integ.id ? null : integ.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors self-start sm:self-center shrink-0 ${
                          selectedIntegrationId === integ.id
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-card text-foreground border-border hover:border-primary/40'
                        }`}
                      >
                        {selectedIntegrationId === integ.id ? 'Showing Leads Below' : 'View Leads'}
                      </button>
                    )}
                  </div>

                  {/* 2. Two-Column Structured Settings */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Left Box: Where New Leads Go */}
                    <div className="p-3.5 rounded-xl bg-card/70 border border-border/70 space-y-3">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        Where New Leads Go
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                        <div>
                          <label className="text-[11px] font-semibold text-foreground block mb-1">
                            Branch
                          </label>
                          <select
                            value={integ.branch_id || ''}
                            onChange={(e) =>
                              updateIntegration.mutate({
                                id: integ.id,
                                updates: { branch_id: e.target.value || null },
                              })
                            }
                            className="w-full bg-card border border-border rounded-xl px-2.5 py-2 text-xs text-foreground"
                          >
                            <option value="">All / Main Office</option>
                            {branches.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-foreground block mb-1">
                            Assign Leads To
                          </label>
                          <select
                            value={integ.auto_assign_strategy}
                            onChange={(e) =>
                              updateIntegration.mutate({
                                id: integ.id,
                                updates: { auto_assign_strategy: e.target.value as any },
                              })
                            }
                            className="w-full bg-card border border-border rounded-xl px-2.5 py-2 text-xs text-foreground"
                          >
                            <option value="unassigned">Keep Unassigned (Manual)</option>
                            <option value="round_robin">Auto-Share Evenly (Sales Team)</option>
                            <option value="specific_rep">Always Assign to One Person</option>
                          </select>
                        </div>
                      </div>

                      {integ.auto_assign_strategy === 'specific_rep' && (
                        <div>
                          <label className="text-[11px] font-semibold text-foreground block mb-1">
                            Select Salesperson
                          </label>
                          <select
                            value={integ.default_assignee_id || ''}
                            onChange={(e) =>
                              updateIntegration.mutate({
                                id: integ.id,
                                updates: { default_assignee_id: e.target.value || null },
                              })
                            }
                            className="w-full bg-card border border-border rounded-xl px-2.5 py-2 text-xs text-foreground"
                          >
                            <option value="">-- Choose Salesperson --</option>
                            {salesStaff.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.full_name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    {/* Right Box: What to Capture Automatically */}
                    <div className="p-3.5 rounded-xl bg-card/70 border border-border/70 space-y-2.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        What to Capture Automatically
                      </div>

                      <label
                        className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                          integ.capture_lead_forms
                            ? 'bg-emerald-500/10 border-emerald-500/30'
                            : 'bg-muted/20 border-border/60 hover:border-border'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={Boolean(integ.capture_lead_forms)}
                            onChange={(e) =>
                              updateIntegration.mutate({
                                id: integ.id,
                                updates: { capture_lead_forms: e.target.checked },
                              })
                            }
                            className="mt-0.5 rounded border-border accent-emerald-500 cursor-pointer"
                          />
                          <div>
                            <div className="text-xs font-bold text-foreground">Facebook & Instagram Ad Forms</div>
                            <div className="text-[10.5px] text-muted-foreground">
                              Save leads when customers submit Instant Forms
                            </div>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                            integ.capture_lead_forms ? 'bg-emerald-500/20 text-emerald-400' : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {integ.capture_lead_forms ? 'ON' : 'OFF'}
                        </span>
                      </label>

                      <label
                        className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                          integ.capture_ig_messages
                            ? 'bg-pink-500/10 border-pink-500/30'
                            : 'bg-muted/20 border-border/60 hover:border-border'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={Boolean(integ.capture_ig_messages)}
                            onChange={(e) =>
                              updateIntegration.mutate({
                                id: integ.id,
                                updates: { capture_ig_messages: e.target.checked },
                              })
                            }
                            className="mt-0.5 rounded border-border accent-pink-500 cursor-pointer"
                          />
                          <div>
                            <div className="text-xs font-bold text-foreground">Instagram Direct Messages (DMs)</div>
                            <div className="text-[10.5px] text-muted-foreground">
                              Save customer DMs sent to @{integ.instagram_username || 'Instagram'}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                            integ.capture_ig_messages ? 'bg-pink-500/20 text-pink-400' : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {integ.capture_ig_messages ? 'ON' : 'OFF'}
                        </span>
                      </label>
                    </div>
                  </div>

                  {/* 3. Footer: Last Synced, Advanced Info & Actions */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-border/50 text-[11px]">
                    <div className="space-y-1">
                      <span className="text-muted-foreground font-mono block">
                        {integ.last_synced_at
                          ? `Last synced ${format(new Date(integ.last_synced_at), 'dd MMM, HH:mm')}`
                          : 'Not synced yet'}
                      </span>
                      <details className="text-[10.5px] text-muted-foreground">
                        <summary className="cursor-pointer select-none hover:text-foreground font-medium">
                          Account IDs & Pixel Settings
                        </summary>
                        <div className="mt-2 space-y-1.5 pl-2.5 border-l border-border/60 font-mono">
                          <div>
                            Page ID: {integ.external_account_id}
                            {integ.ad_account_id ? ` · Ad Account: ${integ.ad_account_id}${integ.currency ? ` (${integ.currency})` : ''}` : ''}
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                            <span>Meta Pixel ID:</span>
                            <input
                              type="text"
                              defaultValue={integ.meta_pixel_id || ''}
                              placeholder="Paste Pixel ID"
                              onBlur={(e) => {
                                const nextVal = e.target.value.trim() || null;
                                if (nextVal !== (integ.meta_pixel_id || null)) {
                                  updateIntegration.mutate({ id: integ.id, updates: { meta_pixel_id: nextVal } });
                                }
                              }}
                              className="bg-card border border-border rounded px-2 py-0.5 text-[10px] font-mono text-foreground w-36 outline-none focus:border-primary"
                            />
                          </div>
                          {integ.token_expires_at && (
                            <div>Connection valid until: {format(new Date(integ.token_expires_at), 'dd MMM yyyy')}</div>
                          )}
                        </div>
                      </details>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center">
                      {!integ.webhook_subscribed && (
                        <button
                          onClick={() => resubscribeWebhook.mutate(integ.id)}
                          className="px-3 py-1.5 rounded-xl bg-primary/15 text-primary font-bold hover:bg-primary/25 cursor-pointer"
                        >
                          Enable Auto-Sync
                        </button>
                      )}
                      <button
                        onClick={() => syncMetaNow.mutate(integ.id)}
                        className="px-3 py-1.5 rounded-xl bg-card border border-border hover:bg-muted text-foreground font-bold cursor-pointer"
                      >
                        Sync Now
                      </button>
                      <button
                        onClick={() => {
                          if (window.confirm(`Disconnect "${integ.account_name}" from OSBIC Connect?`)) {
                            disconnectIntegration.mutate(integ.id);
                          }
                        }}
                        className="px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Unlink size={12} /> Disconnect
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ─── 2. Campaign Phone & WhatsApp Tracking Numbers ─────────────────── */}
      <div className="bg-card border border-border/80 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center text-emerald-400 shrink-0">
              <MessageCircle size={20} />
            </div>
            <div>
              <h3 className="text-sm font-bold font-syne text-foreground">
                Ad Phone & WhatsApp Numbers
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Track any phone or WhatsApp number shown in Instagram, Google, or print ads. Click <strong>View Leads</strong> to see all inquiries on that number.
              </p>
            </div>
          </div>

          <button
            onClick={() => setShowAddNumber((prev) => !prev)}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer self-start sm:self-auto"
          >
            <Plus size={14} /> Add Campaign Number
          </button>
        </div>

        {showAddNumber && (
          <form onSubmit={handleCreateNumber} className="p-4 rounded-2xl bg-muted/30 border border-border space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1">
                  Advertised Phone / WhatsApp *
                </label>
                <input
                  type="text"
                  required
                  placeholder="+968 7259 6531"
                  value={numForm.phone_number}
                  onChange={(e) => setNumForm({ ...numForm, phone_number: e.target.value })}
                  className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs font-mono text-foreground"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1">
                  Label / Placement *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Instagram Bio & Reels"
                  value={numForm.label}
                  onChange={(e) => setNumForm({ ...numForm, label: e.target.value })}
                  className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs text-foreground"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1">
                  Campaign Name (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Investor Visa Q4"
                  value={numForm.campaign_name}
                  onChange={(e) => setNumForm({ ...numForm, campaign_name: e.target.value })}
                  className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs text-foreground"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1">Channel Type</label>
                <select
                  value={numForm.channel_type}
                  onChange={(e) => setNumForm({ ...numForm, channel_type: e.target.value as any })}
                  className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs text-foreground"
                >
                  <option value="whatsapp">WhatsApp</option>
                  <option value="phone_call">Phone Call</option>
                  <option value="both">Both Call & WhatsApp</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1">Ad Platform</label>
                <select
                  value={numForm.platform}
                  onChange={(e) => setNumForm({ ...numForm, platform: e.target.value as any })}
                  className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs text-foreground"
                >
                  <option value="instagram">Instagram</option>
                  <option value="facebook">Facebook</option>
                  <option value="google">Google Ads</option>
                  <option value="whatsapp">WhatsApp Direct</option>
                  <option value="website">Website</option>
                  <option value="offline">Offline / Billboard</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1">Branch</label>
                <select
                  value={numForm.branch_id}
                  onChange={(e) => setNumForm({ ...numForm, branch_id: e.target.value })}
                  className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs text-foreground"
                >
                  <option value="">All / HQ</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowAddNumber(false)}
                className="px-3 py-1.5 rounded-xl border border-border text-xs text-muted-foreground hover:text-foreground"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={addTrackingNumber.isPending}
                className="px-4 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-500 disabled:opacity-50"
              >
                Save Number
              </button>
            </div>
          </form>
        )}

        {trackingNumbers.length === 0 ? (
          <p className="text-xs text-muted-foreground py-3">
            No tracking numbers added yet. Once added, both WhatsApp Cloud API webhooks and manual sales intake (`Add Lead`) can tag inquiries to the exact ad number.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/40 border-b border-border text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="py-2.5 px-3">Phone / WhatsApp</th>
                  <th className="py-2.5 px-3">Where Shown</th>
                  <th className="py-2.5 px-3">Channel</th>
                  <th className="py-2.5 px-3">Campaign</th>
                  <th className="py-2.5 px-3 text-center">Leads</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {trackingNumbers.map((tn) => {
                  const isSelected = Boolean(
                    selectedPhoneNumber && normalizeDigits(selectedPhoneNumber) === normalizeDigits(tn.phone_number)
                  );
                  const count = countLeadsForNumber(tn.phone_number);
                  return (
                    <tr key={tn.id} className={isSelected ? 'bg-emerald-500/10' : 'hover:bg-muted/20'}>
                      <td className="py-2.5 px-3 font-mono font-bold text-foreground">{tn.phone_number}</td>
                      <td className="py-2.5 px-3 font-semibold text-foreground">{tn.label}</td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-muted text-muted-foreground">
                          {tn.platform} · {tn.channel_type}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-muted-foreground">{tn.campaign_name || '—'}</td>
                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => onSelectPhoneNumber?.(isSelected ? null : tn.phone_number)}
                          className="px-2.5 py-0.5 rounded-full font-mono font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 hover:bg-emerald-500/20 cursor-pointer"
                          title="View all leads received on this number"
                        >
                          {count} lead{count === 1 ? '' : 's'}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {onSelectPhoneNumber && (
                            <button
                              type="button"
                              onClick={() => onSelectPhoneNumber(isSelected ? null : tn.phone_number)}
                              className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold cursor-pointer border ${
                                isSelected
                                  ? 'bg-emerald-600 text-white border-emerald-500'
                                  : 'bg-card text-foreground border-border hover:border-emerald-500/40'
                              }`}
                            >
                              {isSelected ? 'Viewing' : 'View Leads'}
                            </button>
                          )}
                          <button
                            onClick={() => deleteTrackingNumber.mutate(tn.id)}
                            className="p-1.5 rounded-lg text-muted-foreground hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                            title="Remove tracking number"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ─── 3. Recent Webhook Delivery Log ────────────────────────────────── */}
      {showWebhookLog && (
        <div className="bg-card border border-border/80 rounded-2xl p-6 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold font-syne text-foreground flex items-center gap-2">
              <Activity size={16} className="text-primary" /> Live Webhook Delivery Audit Log
            </h3>
            <span className="text-[11px] text-muted-foreground font-mono">Last {webhookLogs.length} events</span>
          </div>

          {webhookLogs.length === 0 ? (
            <p className="text-xs text-muted-foreground py-2">No webhook events logged yet.</p>
          ) : (
            <div className="overflow-x-auto max-h-56">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/40 border-b border-border text-[10px] font-bold uppercase text-muted-foreground sticky top-0">
                  <tr>
                    <th className="py-2 px-3">Time</th>
                    <th className="py-2 px-3">Provider</th>
                    <th className="py-2 px-3">Event</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3">Note / Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40 font-mono text-[11px]">
                  {webhookLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2 px-3 text-muted-foreground">
                        {format(new Date(log.created_at), 'dd MMM HH:mm:ss')}
                      </td>
                      <td className="py-2 px-3 font-bold text-foreground uppercase">{log.provider}</td>
                      <td className="py-2 px-3 text-muted-foreground">{log.event_type}</td>
                      <td className="py-2 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            log.status === 'processed'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : log.status === 'failed'
                              ? 'bg-rose-500/15 text-rose-400'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {log.status}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-muted-foreground truncate max-w-[260px]">
                        {log.error_message || log.external_event_id || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
