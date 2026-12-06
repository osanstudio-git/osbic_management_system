import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import toast from 'react-hot-toast';

export interface MarketingIntegration {
  id: string;
  branch_id: string | null;
  provider: 'meta' | 'instagram' | 'whatsapp' | 'google_ads';
  external_account_id: string;
  account_name: string;
  instagram_account_id: string | null;
  instagram_username: string | null;
  instagram_avatar_url: string | null;
  ad_account_id: string | null;
  ad_account_name: string | null;
  meta_pixel_id: string | null;
  currency: string | null;
  phone_number_id: string | null;
  display_phone_number: string | null;
  token_expires_at: string | null;
  scopes: string[] | null;
  webhook_subscribed: boolean;
  capture_lead_forms: boolean;
  capture_ig_messages: boolean;
  capture_whatsapp: boolean;
  auto_assign_strategy: 'unassigned' | 'round_robin' | 'specific_rep';
  default_assignee_id: string | null;
  status: 'active' | 'expired' | 'error' | 'disconnected';
  last_error: string | null;
  last_synced_at: string | null;
  connected_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface TrackingNumber {
  id: string;
  phone_number: string;
  label: string;
  channel_type: 'whatsapp' | 'phone_call' | 'both';
  platform: 'instagram' | 'facebook' | 'google' | 'website' | 'whatsapp' | 'offline';
  campaign_name: string | null;
  branch_id: string | null;
  integration_id: string | null;
  is_active: boolean;
  created_at: string;
}

export interface AdInsightDaily {
  id: string;
  integration_id: string | null;
  platform: 'facebook' | 'instagram' | 'google' | 'audience_network' | 'messenger';
  campaign_id: string;
  campaign_name: string | null;
  adset_id: string;
  adset_name: string | null;
  ad_id: string;
  ad_name: string | null;
  date_start: string;
  spend: number;
  impressions: number;
  clicks: number;
  leads_reported: number;
  currency: string;
  synced_at: string;
}

export interface WebhookEventLog {
  id: string;
  provider: string;
  event_type: string;
  external_event_id: string | null;
  status: 'pending' | 'processed' | 'skipped' | 'failed';
  error_message: string | null;
  attempts: number;
  created_at: string;
  processed_at: string | null;
}

export function useMarketingIntegrations(branchId?: string | null) {
  const queryClient = useQueryClient();
  const { profile } = useAuth();

  // 1. Connected Integrations (Fetched via secure RPC that strips encrypted tokens)
  const integrationsQuery = useQuery({
    queryKey: ['marketing', 'integrations', branchId],
    queryFn: async (): Promise<MarketingIntegration[]> => {
      try {
        const { data, error } = await (supabase.rpc as any)('get_marketing_integrations');
        if (error) {
          console.warn('Marketing integrations query notice (migration may be pending):', error.message);
          return [];
        }
        const list = (data || []) as MarketingIntegration[];
        return branchId ? list.filter((i) => !i.branch_id || i.branch_id === branchId) : list;
      } catch (err) {
        console.warn('Marketing integrations unavailable:', err);
        return [];
      }
    },
  });

  // 2. Tracking Phone & WhatsApp Numbers
  const trackingNumbersQuery = useQuery({
    queryKey: ['marketing', 'tracking_numbers', branchId],
    queryFn: async (): Promise<TrackingNumber[]> => {
      try {
        let q = supabase
          .from('marketing_tracking_numbers')
          .select('*')
          .order('created_at', { ascending: false });
        if (branchId) {
          q = q.or(`branch_id.eq.${branchId},branch_id.is.null`);
        }
        const { data, error } = await q;
        if (error) return [];
        return (data || []) as TrackingNumber[];
      } catch {
        return [];
      }
    },
  });

  // 3. Ad Insights Daily (Spend / Impressions / Clicks)
  const insightsQuery = useQuery({
    queryKey: ['marketing', 'ad_insights'],
    queryFn: async (): Promise<AdInsightDaily[]> => {
      try {
        const { data, error } = await supabase
          .from('ad_insights_daily')
          .select('*')
          .order('date_start', { ascending: false });
        if (error) return [];
        return (data || []) as AdInsightDaily[];
      } catch {
        return [];
      }
    },
    staleTime: 5 * 60 * 1000,
  });

  // 4. Recent Webhook Events Log
  const webhookLogsQuery = useQuery({
    queryKey: ['marketing', 'webhook_logs'],
    queryFn: async (): Promise<WebhookEventLog[]> => {
      try {
        const { data, error } = await supabase
          .from('webhook_events_log')
          .select('id, provider, event_type, external_event_id, status, error_message, attempts, created_at, processed_at')
          .order('created_at', { ascending: false })
          .limit(25);
        if (error) return [];
        return (data || []) as WebhookEventLog[];
      } catch {
        return [];
      }
    },
  });

  // 5. Start Meta/Instagram OAuth Popup
  const startMetaOAuth = async (targetBranchId?: string | null) => {
    const { data, error } = await supabase.functions.invoke('meta-oauth', {
      body: {
        action: 'get_auth_url',
        branch_id: targetBranchId ?? branchId ?? profile?.branch_id ?? null,
        origin: window.location.origin,
      },
    });

    if (error) {
      throw new Error(error.message || 'Could not initialize Meta OAuth. Verify Edge Function deployment.');
    }
    if (!data?.authUrl) {
      const missing = Array.isArray(data?.missing_secrets) ? ` (${data.missing_secrets.join(', ')})` : '';
      throw new Error((data?.error || 'Meta OAuth URL missing') + missing);
    }

    const width = 620;
    const height = 720;
    const left = Math.round(window.screenX + (window.outerWidth - width) / 2);
    const top = Math.round(window.screenY + (window.outerHeight - height) / 2);

    const popup = window.open(
      data.authUrl,
      'osbic_meta_oauth',
      `width=${width},height=${height},left=${left},top=${top},scrollbars=yes,resizable=yes`
    );

    if (!popup) {
      throw new Error('Popup blocked by browser. Please allow popups for OSBIC Connect and try again.');
    }

    return new Promise<number>((resolve, reject) => {
      let settled = false;

      const handlePayload = (payload: any) => {
        if (settled || !payload || typeof payload !== 'object') return;
        if (payload.type === 'OSBIC_META_OAUTH_SUCCESS') {
          settled = true;
          cleanup();
          queryClient.invalidateQueries({ queryKey: ['marketing', 'integrations'] });
          resolve(Number(payload.count || 0));
        } else if (payload.type === 'OSBIC_META_OAUTH_ERROR') {
          settled = true;
          cleanup();
          reject(new Error(payload.message || 'Meta authorization failed'));
        }
      };

      const onMessage = (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return;
        handlePayload(event.data);
      };

      const onStorage = (event: StorageEvent) => {
        if (event.key !== 'osbic_meta_oauth_result' || !event.newValue) return;
        try {
          handlePayload(JSON.parse(event.newValue));
        } catch {
          // ignore
        }
      };

      let bc: BroadcastChannel | null = null;
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          bc = new BroadcastChannel('osbic_meta_oauth');
          bc.onmessage = (event) => handlePayload(event.data);
        }
      } catch {
        bc = null;
      }

      const checkClosed = setInterval(() => {
        if (popup.closed && !settled) {
          cleanup();
          queryClient.invalidateQueries({ queryKey: ['marketing', 'integrations'] });
          resolve(0);
        }
      }, 600);

      const cleanup = () => {
        window.removeEventListener('message', onMessage);
        window.removeEventListener('storage', onStorage);
        if (bc) {
          try { bc.close(); } catch {}
        }
        clearInterval(checkClosed);
      };

      window.addEventListener('message', onMessage);
      window.addEventListener('storage', onStorage);
    });
  };

  // 6. Update Integration Routing / Capture Settings
  const updateIntegration = useMutation({
    mutationFn: async (params: {
      id: string;
      updates: Partial<Pick<
        MarketingIntegration,
        'branch_id' | 'capture_lead_forms' | 'capture_ig_messages' | 'capture_whatsapp' | 'auto_assign_strategy' | 'default_assignee_id' | 'meta_pixel_id'
      >>;
    }) => {
      const u = params.updates;
      const { data, error } = await (supabase.rpc as any)('update_marketing_integration_settings', {
        p_id: params.id,
        p_branch_id: u.branch_id ?? null,
        p_has_branch_id: 'branch_id' in u,
        p_capture_lead_forms: u.capture_lead_forms ?? null,
        p_capture_ig_messages: u.capture_ig_messages ?? null,
        p_capture_whatsapp: u.capture_whatsapp ?? null,
        p_auto_assign_strategy: u.auto_assign_strategy ?? null,
        p_default_assignee_id: u.default_assignee_id ?? null,
        p_has_default_assignee_id: 'default_assignee_id' in u,
        p_meta_pixel_id: u.meta_pixel_id ?? null,
        p_has_meta_pixel_id: 'meta_pixel_id' in u,
      });
      if (error) throw error;
      if (!data || (Array.isArray(data) && data.length === 0)) {
        throw new Error('Could not save channel setting. Please run the latest database migration.');
      }
      return Array.isArray(data) ? data[0] : data;
    },
    onMutate: async (params) => {
      await queryClient.cancelQueries({ queryKey: ['marketing', 'integrations'] });
      const previous = queryClient.getQueryData<MarketingIntegration[]>(['marketing', 'integrations']);
      if (previous) {
        queryClient.setQueryData<MarketingIntegration[]>(
          ['marketing', 'integrations'],
          previous.map((item) => (item.id === params.id ? { ...item, ...params.updates } : item))
        );
      }
      return { previous };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['marketing', 'integrations'] });
      toast.success('Channel settings saved');
    },
    onError: (err: any, _params, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['marketing', 'integrations'], context.previous);
      }
      toast.error(err.message || 'Failed to save channel settings');
    },
  });

  // 7. Re-subscribe Page Webhook
  const resubscribeWebhook = useMutation({
    mutationFn: async (integrationId: string) => {
      const { data, error } = await supabase.functions.invoke('meta-oauth', {
        body: { action: 'resubscribe', integration_id: integrationId },
      });
      if (error || !data?.success) {
        throw new Error(data?.error || error?.message || 'Webhook subscription failed');
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['marketing', 'integrations'] });
      toast.success('Webhook subscription verified!');
    },
    onError: (err: any) => toast.error(err.message),
  });

  // 8. Disconnect Account
  const disconnectIntegration = useMutation({
    mutationFn: async (integrationId: string) => {
      const { data, error } = await supabase.functions.invoke('meta-oauth', {
        body: { action: 'disconnect', integration_id: integrationId },
      });
      if (error || !data?.success) {
        throw new Error(data?.error || error?.message || 'Failed to disconnect account');
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['marketing', 'integrations'] });
      toast.success('Account disconnected');
    },
    onError: (err: any) => toast.error(err.message),
  });

  // 9. Sync Leads & Ad Spend Now
  const syncMetaNow = useMutation({
    mutationFn: async (integrationId?: string) => {
      const { data, error } = await supabase.functions.invoke('meta-sync', {
        body: integrationId ? { integration_id: integrationId } : {},
      });
      if (error) throw new Error(error.message || 'Sync request failed');
      return data as { synced_leads: number; synced_insights: number; warnings?: string[] };
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['marketing'] });
      toast.success(`Synced ${res.synced_leads || 0} missed leads & ${res.synced_insights || 0} ad spend rows`);
    },
    onError: (err: any) => toast.error(err.message || 'Sync failed'),
  });

  // 10. Create / Delete Campaign Phone / WhatsApp Tracking Number
  const addTrackingNumber = useMutation({
    mutationFn: async (input: {
      phone_number: string;
      label: string;
      channel_type: 'whatsapp' | 'phone_call' | 'both';
      platform: 'instagram' | 'facebook' | 'google' | 'website' | 'whatsapp' | 'offline';
      campaign_name?: string;
      branch_id?: string | null;
    }) => {
      let clean = input.phone_number.trim().replace(/\s+/g, '').replace(/[()-]/g, '');
      if (clean && !clean.startsWith('+')) {
        clean = clean.length === 8 && (clean.startsWith('7') || clean.startsWith('9')) ? `+968${clean}` : `+${clean}`;
      }
      const { error } = await (supabase.from('marketing_tracking_numbers') as any).insert({
        phone_number: clean,
        label: input.label.trim(),
        channel_type: input.channel_type,
        platform: input.platform,
        campaign_name: input.campaign_name?.trim() || null,
        branch_id: input.branch_id ?? branchId ?? profile?.branch_id ?? null,
        created_by: profile?.id || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['marketing', 'tracking_numbers'] });
      toast.success('Campaign tracking number added');
    },
    onError: (err: any) => toast.error(err.message || 'Failed to add tracking number'),
  });

  const deleteTrackingNumber = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('marketing_tracking_numbers').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['marketing', 'tracking_numbers'] });
      toast.success('Tracking number removed');
    },
  });

  // 11. Free Automation: Two-Way Instagram DM Reply
  const sendIgReply = useMutation({
    mutationFn: async (input: { leadId: string; message: string }) => {
      const { data, error } = await supabase.functions.invoke('marketing-automations', {
        body: { action: 'send_ig_reply', lead_id: input.leadId, message: input.message },
      });
      if (error || data?.error) {
        throw new Error(data?.error || error?.message || 'Failed to send Instagram reply');
      }
      return data;
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ['lead_interactions', vars.leadId] });
      queryClient.invalidateQueries({ queryKey: ['marketing'] });
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      toast.success('Reply sent on Instagram!');
    },
    onError: (err: any) => toast.error(err.message || 'Instagram reply failed'),
  });

  // 12. Free Automation: 15-Minute Uncalled Lead SLA Escalation Check
  const runSlaCheck = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke('marketing-automations', {
        body: { action: 'run_sla_check' },
      });
      if (error || data?.error) {
        throw new Error(data?.error || error?.message || 'SLA check failed');
      }
      return data as { checked: number; escalated: number };
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['marketing'] });
      toast.success(`Checked ${res.checked || 0} lead(s) · ${res.escalated || 0} SLA alert(s) sent`);
    },
    onError: (err: any) => toast.error(err.message || 'SLA check failed'),
  });

  // 13. Free Automation: Meta Conversions API Feedback
  const sendCapiConversion = useMutation({
    mutationFn: async (input: { leadId: string; valueOmr?: number }) => {
      const { data, error } = await supabase.functions.invoke('marketing-automations', {
        body: { action: 'send_capi_conversion', lead_id: input.leadId, value_omr: input.valueOmr },
      });
      if (error || data?.error) {
        throw new Error(data?.error || error?.message || 'CAPI conversion failed');
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['marketing'] });
      toast.success('Conversion sent to Meta Ads');
    },
    onError: (err: any) => toast.error(err.message || 'Failed to send Meta conversion'),
  });

  return {
    integrations: integrationsQuery.data || [],
    isLoadingIntegrations: integrationsQuery.isLoading,
    trackingNumbers: trackingNumbersQuery.data || [],
    adInsights: insightsQuery.data || [],
    webhookLogs: webhookLogsQuery.data || [],
    startMetaOAuth,
    updateIntegration,
    resubscribeWebhook,
    disconnectIntegration,
    syncMetaNow,
    addTrackingNumber,
    deleteTrackingNumber,
    sendIgReply,
    runSlaCheck,
    sendCapiConversion,
  };
}
