import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { decryptSecret, getSupabaseAdmin, verifyMetaSignature } from "../_shared/crypto.ts";
import { normalizePhone, notifyInboundLead, pickAssignee, resolveLeadSourceId } from "../_shared/leadIngestion.ts";

const GRAPH_VERSION = "v20.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-hub-signature-256",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function parseFieldData(fieldData: any[] = []) {
  let fullName = "";
  let email = "";
  let phone = "";
  let company = "";
  const extraNotes: string[] = [];

  for (const f of fieldData) {
    const name = (f.name || "").toLowerCase();
    const val = (f.values && f.values[0]) || "";
    if (!val) continue;
    if (name.includes("full_name") || name === "name" || name.includes("first_name")) {
      fullName = fullName ? `${fullName} ${val}`.trim() : val;
    } else if (name.includes("last_name")) {
      fullName = `${fullName} ${val}`.trim();
    } else if (name.includes("email")) {
      email = val;
    } else if (name.includes("phone") || name.includes("mobile") || name.includes("whatsapp")) {
      phone = val;
    } else if (name.includes("company") || name.includes("business")) {
      company = val;
    } else {
      extraNotes.push(`${f.name}: ${val}`);
    }
  }

  return { fullName, email, phone, company, extraNotes };
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const url = new URL(req.url);

  // ─── 1. Meta Webhook Handshake (GET) ─────────────────────────────────────
  if (req.method === "GET") {
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge");
    const expectedToken = Deno.env.get("META_WEBHOOK_VERIFY_TOKEN") || "";

    if (!expectedToken) {
      console.error("META_WEBHOOK_VERIFY_TOKEN is not configured");
      return new Response("Webhook verify token not configured", { status: 500 });
    }

    if (mode === "subscribe" && token === expectedToken) {
      return new Response(challenge || "ok", { status: 200 });
    }
    return new Response("Forbidden", { status: 403 });
  }

  // ─── 2. Meta Webhook Event Ingestion (POST) ──────────────────────────────
  if (req.method === "POST") {
    const rawBody = await req.text();
    const appSecret = Deno.env.get("META_APP_SECRET") || "";

    if (appSecret) {
      const sigHeader = req.headers.get("x-hub-signature-256");
      const valid = await verifyMetaSignature(rawBody, sigHeader, appSecret);
      if (!valid) {
        return new Response(JSON.stringify({ error: "Invalid webhook signature" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    let body: any = null;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return new Response(JSON.stringify({ error: "Invalid JSON payload" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    try {
      const supabase = getSupabaseAdmin();
      const entries = Array.isArray(body?.entry) ? body.entry : [];

      const { data: eventRow } = await supabase
        .from("webhook_events_log")
        .insert({
          provider: body?.object || "meta",
          event_type: body?.object || "unknown",
          external_event_id: entries[0]?.id ? String(entries[0].id) : null,
          payload: body,
          status: "pending",
          attempts: 1,
        })
        .select("id")
        .maybeSingle();

      const igSourceId = await resolveLeadSourceId(supabase, ["Instagram Ads", "Meta Ads"]);
      const fbSourceId = await resolveLeadSourceId(supabase, ["Meta Ads", "Facebook"]);
      const waSourceId = await resolveLeadSourceId(supabase, ["WhatsApp Direct", "WhatsApp"]);

      let processedCount = 0;

      // ─── A. Facebook / Instagram Lead Form Ads (object === 'page') ────────
      if (body?.object === "page") {
        for (const entry of entries) {
          const pageId = entry?.id ? String(entry.id) : null;
          const { data: integ } = pageId
            ? await supabase
                .from("marketing_integrations")
                .select("*")
                .eq("provider", "meta")
                .eq("external_account_id", pageId)
                .eq("status", "active")
                .maybeSingle()
            : { data: null };

          const pageToken =
            (integ?.encrypted_access_token ? await decryptSecret(integ.encrypted_access_token) : null) ||
            Deno.env.get("META_PAGE_ACCESS_TOKEN") ||
            null;

          if (integ && !integ.capture_lead_forms) continue;

          for (const change of entry?.changes || []) {
            if (change?.field !== "leadgen") continue;
            const leadgenId = change.value?.leadgen_id ? String(change.value.leadgen_id) : "";
            const formId = change.value?.form_id ? String(change.value.form_id) : "";
            if (!leadgenId || !pageToken) continue;

            // Idempotency guard
            const { data: existingLead } = await supabase
              .from("leads")
              .select("id")
              .eq("leadgen_id", leadgenId)
              .maybeSingle();
            if (existingLead) continue;

            const graphUrl = `https://graph.facebook.com/${GRAPH_VERSION}/${leadgenId}?fields=created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,form_id,platform&access_token=${encodeURIComponent(pageToken)}`;
            const graphRes = await fetch(graphUrl, { signal: AbortSignal.timeout(8000) });
            const graphData = await graphRes.json();

            if (!graphRes.ok || !graphData?.field_data) {
              console.error("Graph lead lookup failed:", graphData?.error || graphRes.status);
              continue;
            }

            const { fullName, email, phone, company, extraNotes } = parseFieldData(graphData.field_data);
            const cleanPhone = normalizePhone(phone);
            const isIg = String(graphData.platform || "").toLowerCase() === "ig";
            const channelPlatform = isIg ? "instagram" : "facebook";
            const sourceAccount = isIg && integ?.instagram_username
              ? `@${integ.instagram_username}`
              : (integ?.account_name || (pageId ? `Page ${pageId}` : "Meta Ads"));

            const assignedTo = integ
              ? await pickAssignee(supabase, integ.auto_assign_strategy || "unassigned", integ.default_assignee_id, integ.branch_id)
              : null;

            const { data: insertedLead, error: insErr } = await supabase
              .from("leads")
              .insert([
                {
                  contact_name: fullName || `${isIg ? "Instagram" : "Meta"} Lead`,
                  contact_phone: cleanPhone,
                  contact_whatsapp: cleanPhone,
                  contact_email: email || null,
                  company_name: company || `Company Setup (${isIg ? "Instagram" : "Meta"} Lead Ad)`,
                  source_id: isIg ? (igSourceId || fbSourceId) : fbSourceId,
                  integration_id: integ?.id || null,
                  branch_id: integ?.branch_id || null,
                  assigned_to: assignedTo,
                  status: "new",
                  channel_platform: channelPlatform,
                  source_account: sourceAccount,
                  utm_source: channelPlatform,
                  utm_medium: "paid_social",
                  utm_campaign: graphData.campaign_name || null,
                  utm_content: graphData.ad_name || null,
                  campaign_id: graphData.campaign_id ? String(graphData.campaign_id) : null,
                  adset_id: graphData.adset_id ? String(graphData.adset_id) : null,
                  adset_name: graphData.adset_name || null,
                  ad_id: graphData.ad_id ? String(graphData.ad_id) : null,
                  ad_name: graphData.ad_name || null,
                  leadgen_id: leadgenId,
                  form_id: String(graphData.form_id || formId || ""),
                  notes: [
                    `${isIg ? "Instagram" : "Facebook"} Lead Ad`,
                    graphData.ad_name ? `Ad: ${graphData.ad_name}` : "",
                    ...extraNotes,
                  ].filter(Boolean).join(" | "),
                  interested_services: [{ type: "service", name: "Company Registration in Oman", price: 0 }],
                  created_at: graphData.created_time || new Date().toISOString(),
                  updated_at: new Date().toISOString(),
                },
              ])
              .select("id")
              .maybeSingle();

            if (!insErr && insertedLead?.id) {
              processedCount++;
              await notifyInboundLead(supabase, {
                leadId: insertedLead.id,
                contactName: fullName || "Prospect",
                contactSummary: cleanPhone || email || sourceAccount,
                platformLabel: isIg ? "Instagram Ad" : "Facebook Ad",
                assignedTo,
                branchId: integ?.branch_id,
              });
            }
          }
        }
      }

      // ─── B. Instagram DMs / Ad Messaging Referrals (object === 'instagram') ─
      if (body?.object === "instagram") {
        for (const entry of entries) {
          const igAccountId = entry?.id ? String(entry.id) : null;
          const { data: integ } = igAccountId
            ? await supabase
                .from("marketing_integrations")
                .select("*")
                .eq("instagram_account_id", igAccountId)
                .eq("status", "active")
                .maybeSingle()
            : { data: null };

          if (!integ || !integ.capture_ig_messages) continue;
          const pageToken = await decryptSecret(integ.encrypted_access_token);

          for (const msgEvent of entry?.messaging || []) {
            const senderId = msgEvent?.sender?.id ? String(msgEvent.sender.id) : "";
            if (!senderId || senderId === igAccountId || msgEvent?.message?.is_echo) continue;

            const textBody = msgEvent?.message?.text || "[Attachment / Media]";
            const referral = msgEvent?.referral || msgEvent?.postback?.referral || null;
            const adId = referral?.ad_id ? String(referral.ad_id) : null;

            const { data: existingThread } = await supabase
              .from("leads")
              .select("id")
              .eq("external_thread_id", `ig:${senderId}`)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();

            if (existingThread?.id) {
              await supabase.from("lead_interactions").insert({
                lead_id: existingThread.id,
                type: "note",
                direction: "inbound",
                notes: `Instagram DM: ${textBody}`,
              });
              processedCount++;
              continue;
            }

            let igDisplayName = `Instagram User (${senderId.slice(-6)})`;
            if (pageToken) {
              try {
                const profileRes = await fetch(
                  `https://graph.facebook.com/${GRAPH_VERSION}/${senderId}?fields=name,username&access_token=${encodeURIComponent(pageToken)}`,
                  { signal: AbortSignal.timeout(5000) }
                );
                const prof = await profileRes.json();
                if (prof?.name || prof?.username) {
                  igDisplayName = prof.name ? `${prof.name}${prof.username ? ` (@${prof.username})` : ""}` : `@${prof.username}`;
                }
              } catch {
                // fallback to IG ID
              }
            }

            const assignedTo = await pickAssignee(
              supabase,
              integ.auto_assign_strategy || "unassigned",
              integ.default_assignee_id,
              integ.branch_id
            );

            const { data: created } = await supabase
              .from("leads")
              .insert([
                {
                  contact_name: igDisplayName,
                  source_id: igSourceId || fbSourceId,
                  integration_id: integ.id,
                  branch_id: integ.branch_id || null,
                  assigned_to: assignedTo,
                  status: "new",
                  channel_platform: "instagram",
                  source_account: integ.instagram_username ? `@${integ.instagram_username}` : integ.account_name,
                  utm_source: "instagram",
                  utm_medium: adId ? "paid_social_dm" : "organic_dm",
                  ad_id: adId,
                  external_thread_id: `ig:${senderId}`,
                  notes: `Inbound Instagram DM: ${textBody}`,
                  updated_at: new Date().toISOString(),
                },
              ])
              .select("id")
              .maybeSingle();

            if (created?.id) {
              processedCount++;
              await supabase.from("lead_interactions").insert({
                lead_id: created.id,
                type: "note",
                direction: "inbound",
                notes: `Initial Instagram DM: ${textBody}`,
              });
              await notifyInboundLead(supabase, {
                leadId: created.id,
                contactName: igDisplayName,
                contactSummary: "Instagram DM",
                platformLabel: "Instagram DM",
                assignedTo,
                branchId: integ.branch_id,
              });
            }
          }
        }
      }

      // ─── C. WhatsApp Cloud API & Click-to-WhatsApp Ads ─────────────────────
      if (body?.object === "whatsapp_business_account") {
        for (const entry of entries) {
          for (const change of entry?.changes || []) {
            if (change?.field !== "messages") continue;
            const val = change.value || {};
            const displayPhone = normalizePhone(val?.metadata?.display_phone_number);
            const phoneNumId = val?.metadata?.phone_number_id ? String(val.metadata.phone_number_id) : null;
            const contactsMap = new Map<string, string>();
            for (const c of val?.contacts || []) {
              if (c.wa_id) contactsMap.set(String(c.wa_id), c.profile?.name || "");
            }

            const { data: trackRow } = displayPhone
              ? await supabase
                  .from("marketing_tracking_numbers")
                  .select("*")
                  .eq("phone_number", displayPhone)
                  .eq("is_active", true)
                  .maybeSingle()
              : { data: null };

            const { data: integ } = phoneNumId
              ? await supabase
                  .from("marketing_integrations")
                  .select("*")
                  .eq("phone_number_id", phoneNumId)
                  .eq("status", "active")
                  .maybeSingle()
              : { data: null };

            for (const msg of val?.messages || []) {
              const fromPhone = normalizePhone(msg.from);
              if (!fromPhone) continue;

              const msgText = msg?.text?.body || `[${msg.type || "WhatsApp"} message]`;
              const referral = msg?.referral || null;
              const ctwaClid = referral?.ctwa_clid ? String(referral.ctwa_clid) : null;
              const adId = referral?.source_id ? String(referral.source_id) : null;
              const senderName = contactsMap.get(String(msg.from)) || `WhatsApp ${fromPhone}`;

              const { data: existingWa } = await supabase
                .from("leads")
                .select("id")
                .or(`contact_whatsapp.eq.${fromPhone},contact_phone.eq.${fromPhone}`)
                .order("created_at", { ascending: false })
                .limit(1)
                .maybeSingle();

              if (existingWa?.id) {
                await supabase.from("lead_interactions").insert({
                  lead_id: existingWa.id,
                  type: "whatsapp",
                  direction: "inbound",
                  notes: `WhatsApp (${displayPhone || "Cloud"}): ${msgText}`,
                });
                processedCount++;
                continue;
              }

              const branchId = trackRow?.branch_id || integ?.branch_id || null;
              const platform = ctwaClid || adId ? (trackRow?.platform || "instagram") : (trackRow?.platform || "whatsapp");
              const assignedTo = integ
                ? await pickAssignee(supabase, integ.auto_assign_strategy || "unassigned", integ.default_assignee_id, branchId)
                : null;

              const { data: createdWa } = await supabase
                .from("leads")
                .insert([
                  {
                    contact_name: senderName,
                    contact_phone: fromPhone,
                    contact_whatsapp: fromPhone,
                    source_id: waSourceId,
                    integration_id: integ?.id || null,
                    branch_id: branchId,
                    assigned_to: assignedTo,
                    status: "new",
                    channel_platform: platform,
                    source_account: trackRow?.label || displayPhone || "WhatsApp Cloud",
                    utm_source: platform,
                    utm_medium: ctwaClid ? "click_to_whatsapp_ad" : "whatsapp_direct",
                    utm_campaign: trackRow?.campaign_name || referral?.headline || null,
                    ad_id: adId,
                    receiving_phone_number: displayPhone,
                    external_thread_id: `wa:${msg.from}`,
                    ctwa_clid: ctwaClid,
                    notes: `WhatsApp Inquiry on ${displayPhone || "Business Number"}: ${msgText}`,
                    updated_at: new Date().toISOString(),
                  },
                ])
                .select("id")
                .maybeSingle();

              if (createdWa?.id) {
                processedCount++;
                await supabase.from("lead_interactions").insert({
                  lead_id: createdWa.id,
                  type: "whatsapp",
                  direction: "inbound",
                  notes: msgText,
                });
                await notifyInboundLead(supabase, {
                  leadId: createdWa.id,
                  contactName: senderName,
                  contactSummary: `${fromPhone} -> ${displayPhone || "WA"}`,
                  platformLabel: ctwaClid ? "Click-to-WhatsApp Ad" : "WhatsApp",
                  assignedTo,
                  branchId,
                });
              }
            }
          }
        }
      }

      if (eventRow?.id) {
        await supabase
          .from("webhook_events_log")
          .update({
            status: processedCount > 0 ? "processed" : "skipped",
            processed_at: new Date().toISOString(),
          })
          .eq("id", eventRow.id);
      }

      return new Response(JSON.stringify({ received: true, processed: processedCount }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    } catch (err: any) {
      console.error("Meta webhook error:", err);
      return new Response(JSON.stringify({ error: "Webhook processing failed" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  }

  return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
});
