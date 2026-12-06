import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import {
  decryptSecret,
  getSupabaseAdmin,
  requireEmployeeOrAdmin,
  requireMarketingOrAdmin,
} from "../_shared/crypto.ts";

const GRAPH_VERSION = "v20.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

async function sha256Hex(value: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function isCronAuthorized(req: Request): boolean {
  const cronSecret = Deno.env.get("CRON_SECRET") || "";
  const reqCron = req.headers.get("x-cron-secret") || "";
  return Boolean(cronSecret && reqCron && reqCron === cronSecret);
}

async function runSlaEscalation(supabase: ReturnType<typeof getSupabaseAdmin>) {
  const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  // Only escalate genuine inbound leads created 15+ mins ago that are still 'new' and uncalled
  const { data: candidates, error: fetchErr } = await supabase
    .from("leads")
    .select(
      "id, contact_name, contact_phone, channel_platform, utm_source, source_account, branch_id, assigned_to, created_at, integration_id, leadgen_id, landing_page_url, gclid, external_thread_id, call_status"
    )
    .eq("status", "new")
    .is("sla_escalated_at", null)
    .lte("created_at", fifteenMinsAgo)
    .gte("created_at", sevenDaysAgo)
    .limit(100);

  if (fetchErr) throw fetchErr;

  const overdueLeads = (candidates || []).filter((l: any) => {
    const callPending = !l.call_status || l.call_status === "pending";
    const isInboundChannel = Boolean(
      l.integration_id ||
        l.leadgen_id ||
        l.landing_page_url ||
        l.gclid ||
        String(l.external_thread_id || "").startsWith("ig:") ||
        String(l.external_thread_id || "").startsWith("wa:")
    );
    return callPending && isInboundChannel;
  });

  if (overdueLeads.length === 0) {
    return { checked: candidates?.length || 0, escalated: 0 };
  }

  // Fetch Sales Heads, Branch Managers & Admins to alert
  const { data: leaders } = await supabase
    .from("profiles")
    .select("id, branch_id, role, is_manager, is_sales_head")
    .eq("is_active", true)
    .or("role.eq.admin,is_manager.eq.true,is_sales_head.eq.true");

  const nowIso = new Date().toISOString();
  const escalatedIds: string[] = [];
  const notificationsToInsert: any[] = [];

  for (const lead of overdueLeads) {
    const recipientIds = new Set<string>();
    for (const mgr of leaders || []) {
      if (mgr.role === "admin" || !lead.branch_id || mgr.branch_id === lead.branch_id) {
        recipientIds.add(mgr.id);
      }
    }
    if (lead.assigned_to) recipientIds.add(lead.assigned_to);

    if (recipientIds.size > 0) {
      const channelName = lead.channel_platform || lead.utm_source || "Inbound Ad";
      const contactInfo = lead.contact_phone || lead.source_account || "No phone";
      for (const recipientId of recipientIds) {
        notificationsToInsert.push({
          recipient_id: recipientId,
          type: "alert",
          title_en: `⏰ 15-Min SLA Alert: Uncalled Lead (${lead.contact_name})`,
          title_ar: `⏰ تنبيه تأخر 15 دقيقة: عميل بدون اتصال (${lead.contact_name})`,
          body_en: `${channelName} lead (${contactInfo}) has been waiting 15+ mins with no call logged.`,
          body_ar: `عميل وارد من ${channelName} (${contactInfo}) ينتظر منذ أكثر من 15 دقيقة بدون تسجيل مكالمة.`,
          action_url: "/employee/marketing/channels?view=data&tab=meta_forms",
          action_required: true,
          is_read: false,
          created_at: nowIso,
        });
      }
    }
    escalatedIds.push(lead.id);
  }

  if (notificationsToInsert.length > 0) {
    await supabase.from("notifications").insert(notificationsToInsert);
  }

  if (escalatedIds.length > 0) {
    await supabase
      .from("leads")
      .update({ sla_escalated_at: nowIso })
      .in("id", escalatedIds);

    await supabase.from("webhook_events_log").insert({
      provider: "sla_monitor",
      event_type: "uncalled_15m_alert",
      external_event_id: `${escalatedIds.length}_leads`,
      payload: { escalated_lead_ids: escalatedIds },
      status: "processed",
      processed_at: nowIso,
    });
  }

  return { checked: candidates?.length || 0, escalated: escalatedIds.length };
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const supabase = getSupabaseAdmin();

  try {
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const action = body?.action || (isCronAuthorized(req) ? "run_scheduled_automations" : "");

    // ─── 1. Two-Way Instagram DM Reply (FREE) ──────────────────────────────
    if (action === "send_ig_reply") {
      const { user } = await requireEmployeeOrAdmin(req, supabase);
      const leadId = typeof body?.lead_id === "string" ? body.lead_id.trim() : "";
      const messageText = typeof body?.message === "string" ? body.message.trim() : "";

      if (!leadId || !messageText) {
        return new Response(
          JSON.stringify({ error: "lead_id and non-empty message are required" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (messageText.length > 1000) {
        return new Response(
          JSON.stringify({ error: "Message exceeds 1000 character limit" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const { data: lead, error: leadErr } = await supabase
        .from("leads")
        .select("id, external_thread_id, integration_id, status, call_status, created_at")
        .eq("id", leadId)
        .single();

      if (leadErr || !lead) {
        throw new Error("Lead not found");
      }

      const threadId = String(lead.external_thread_id || "");
      if (!threadId.startsWith("ig:")) {
        throw new Error("This lead does not have an Instagram DM thread");
      }
      const recipientIgsid = threadId.slice(3);

      let integQuery = supabase
        .from("marketing_integrations")
        .select("id, external_account_id, encrypted_access_token")
        .eq("provider", "meta")
        .eq("status", "active");

      integQuery = lead.integration_id
        ? integQuery.eq("id", lead.integration_id)
        : integQuery.not("instagram_account_id", "is", null).limit(1);

      const { data: integ } = await integQuery.maybeSingle();
      if (!integ?.encrypted_access_token) {
        throw new Error("No active Meta/Instagram connection found to send reply");
      }

      const pageToken = await decryptSecret(integ.encrypted_access_token);
      if (!pageToken) {
        throw new Error("Stored Meta token could not be decrypted — please reconnect Meta");
      }

      const graphRes = await fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/${integ.external_account_id}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            recipient: { id: recipientIgsid },
            message: { text: messageText },
            messaging_type: "RESPONSE",
            access_token: pageToken,
          }),
          signal: AbortSignal.timeout(10000),
        }
      );

      const graphData = await graphRes.json();
      if (!graphRes.ok) {
        throw new Error(graphData?.error?.message || "Instagram failed to deliver message");
      }

      const nowIso = new Date().toISOString();
      await supabase.from("lead_interactions").insert({
        lead_id: lead.id,
        employee_id: user.id,
        type: "note",
        direction: "outbound",
        notes: `Instagram DM Reply: ${messageText}`,
      });

      const leadUpdate: Record<string, unknown> = { updated_at: nowIso };
      if (lead.status === "new") {
        leadUpdate.status = "contacted";
        if (lead.created_at) {
          leadUpdate.speed_to_lead_mins = Math.max(
            0,
            Math.round((Date.now() - new Date(lead.created_at).getTime()) / 60000)
          );
        }
      }
      if (!lead.call_status || lead.call_status === "pending") {
        leadUpdate.call_status = "connected";
      }
      await supabase.from("leads").update(leadUpdate).eq("id", lead.id);

      return new Response(
        JSON.stringify({ success: true, message_id: graphData?.message_id || null }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ─── 2. Meta Conversions API (CAPI) on Converted Lead (FREE) ───────────
    if (action === "send_capi_conversion") {
      await requireEmployeeOrAdmin(req, supabase);
      const leadId = typeof body?.lead_id === "string" ? body.lead_id.trim() : "";
      if (!leadId) {
        return new Response(JSON.stringify({ error: "lead_id is required" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: lead, error: leadErr } = await supabase
        .from("leads")
        .select(
          "id, integration_id, leadgen_id, fbclid, ctwa_clid, contact_name, contact_email, contact_phone, quoted_amount, total_amount, landing_page_url, meta_capi_sent_at"
        )
        .eq("id", leadId)
        .single();

      if (leadErr || !lead) {
        return new Response(JSON.stringify({ skipped: true, reason: "Lead not found" }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (lead.meta_capi_sent_at) {
        return new Response(JSON.stringify({ skipped: true, reason: "Already sent to Meta CAPI" }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const leadgenId = String(lead.leadgen_id || "");
      const isMetaLead = Boolean(
        lead.integration_id ||
          (leadgenId && !leadgenId.startsWith("gads_")) ||
          lead.fbclid ||
          lead.ctwa_clid
      );

      if (!isMetaLead) {
        return new Response(JSON.stringify({ skipped: true, reason: "Not a Meta-attributed lead" }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      let integQuery = supabase
        .from("marketing_integrations")
        .select("id, meta_pixel_id, encrypted_user_token, encrypted_access_token")
        .eq("provider", "meta")
        .eq("status", "active");

      integQuery = lead.integration_id
        ? integQuery.eq("id", lead.integration_id)
        : integQuery.not("meta_pixel_id", "is", null).limit(1);

      const { data: integ } = await integQuery.maybeSingle();
      if (!integ?.meta_pixel_id) {
        return new Response(
          JSON.stringify({ skipped: true, reason: "No Meta Pixel / Dataset ID configured on integration" }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const token =
        (await decryptSecret(integ.encrypted_user_token)) ||
        (await decryptSecret(integ.encrypted_access_token));
      if (!token) {
        return new Response(
          JSON.stringify({ skipped: true, reason: "Missing Meta access token" }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const userData: Record<string, unknown> = {};
      if (lead.contact_email) {
        userData.em = [await sha256Hex(String(lead.contact_email).trim().toLowerCase())];
      }
      if (lead.contact_phone) {
        const digits = String(lead.contact_phone).replace(/\D/g, "");
        if (digits) userData.ph = [await sha256Hex(digits)];
      }
      if (lead.contact_name) {
        const parts = String(lead.contact_name).trim().toLowerCase().split(/\s+/);
        if (parts[0]) userData.fn = [await sha256Hex(parts[0])];
        if (parts.length > 1) userData.ln = [await sha256Hex(parts[parts.length - 1])];
      }
      if (lead.fbclid) {
        userData.fbc = `fb.1.${Date.now()}.${lead.fbclid}`;
      }
      const numericLeadId = /^\d+$/.test(leadgenId) ? leadgenId : null;
      if (numericLeadId) {
        userData.lead_id = Number(numericLeadId);
      }

      const eventValue = Number(body?.value_omr ?? lead.total_amount ?? lead.quoted_amount ?? 0);
      const eventPayload: Record<string, unknown> = {
        event_name: eventValue > 0 ? "Purchase" : "Lead",
        event_time: Math.floor(Date.now() / 1000),
        event_id: `osbic_conv_${lead.id}`,
        action_source: numericLeadId ? "system_generated" : "website",
        user_data: userData,
        custom_data: {
          currency: "OMR",
          value: eventValue > 0 ? eventValue : 0,
          ...(numericLeadId ? { lead_event_source: "OSBIC Connect CRM", event_source: "crm" } : {}),
        },
      };
      if (lead.landing_page_url && !numericLeadId) {
        eventPayload.event_source_url = lead.landing_page_url;
      }

      const capiRes = await fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/${integ.meta_pixel_id}/events?access_token=${encodeURIComponent(token)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ data: [eventPayload] }),
          signal: AbortSignal.timeout(10000),
        }
      );
      const capiData = await capiRes.json();
      const nowIso = new Date().toISOString();

      await supabase.from("webhook_events_log").insert({
        provider: "meta_capi",
        event_type: String(eventPayload.event_name),
        external_event_id: lead.id,
        payload: { pixel_id: integ.meta_pixel_id, events_received: capiData?.events_received ?? 0 },
        status: capiRes.ok ? "processed" : "failed",
        error_message: capiRes.ok ? null : capiData?.error?.message || "Meta CAPI failed",
        processed_at: nowIso,
      });

      if (!capiRes.ok) {
        throw new Error(capiData?.error?.message || "Meta CAPI request failed");
      }

      await supabase.from("leads").update({ meta_capi_sent_at: nowIso }).eq("id", lead.id);

      return new Response(
        JSON.stringify({ success: true, events_received: capiData?.events_received ?? 1 }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ─── 3. 15-Minute SLA Uncalled Lead Alert Check (FREE) ────────────────
    if (action === "run_sla_check") {
      if (!isCronAuthorized(req)) {
        await requireMarketingOrAdmin(req, supabase);
      }
      const slaRes = await runSlaEscalation(supabase);
      return new Response(JSON.stringify({ success: true, ...slaRes }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ─── 4. Background Scheduled Automations (Cron: SLA + Meta Sync) ───────
    if (action === "run_scheduled_automations") {
      if (!isCronAuthorized(req)) {
        return new Response(JSON.stringify({ error: "Unauthorized cron secret" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const slaRes = await runSlaEscalation(supabase);
      let syncRes: any = null;

      try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
        const cronSecret = Deno.env.get("CRON_SECRET") || "";
        if (supabaseUrl && cronSecret) {
          const r = await fetch(`${supabaseUrl}/functions/v1/meta-sync`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-cron-secret": cronSecret,
            },
            body: JSON.stringify({}),
            signal: AbortSignal.timeout(25000),
          });
          syncRes = await r.json().catch(() => ({ status: r.status }));
        }
      } catch (err: any) {
        syncRes = { error: err?.message || "meta-sync call failed" };
      }

      return new Response(
        JSON.stringify({ success: true, sla: slaRes, meta_sync: syncRes }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(JSON.stringify({ error: "Unsupported action" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err: any) {
    const msg = err?.message || "Automation error";
    const status = msg.includes("Forbidden") ? 403 : msg.includes("Missing") || msg.includes("Invalid") ? 401 : 400;
    return new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
