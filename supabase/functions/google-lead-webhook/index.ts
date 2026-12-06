import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { getSupabaseAdmin } from "../_shared/crypto.ts";
import { normalizePhone, notifyInboundLead, resolveLeadSourceId } from "../_shared/leadIngestion.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
  }

  try {
    const payload = await req.json();

    // Enforce Google Ads Webhook Key strictly (no bypass when google_key is omitted)
    const expectedKey = Deno.env.get("GOOGLE_ADS_WEBHOOK_KEY") || "";
    if (!expectedKey) {
      console.error("GOOGLE_ADS_WEBHOOK_KEY is not configured");
      return new Response(JSON.stringify({ error: "Webhook key not configured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!payload?.google_key || payload.google_key !== expectedKey) {
      return new Response(JSON.stringify({ error: "Unauthorized Google webhook key" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let fullName = "";
    let email = "";
    let phone = "";
    let company = "";

    if (Array.isArray(payload.user_column_data)) {
      for (const col of payload.user_column_data) {
        const id = (col.column_id || "").toUpperCase();
        const val = col.string_value || "";
        if (!val) continue;
        if (id.includes("FULL_NAME") || id.includes("NAME")) fullName = val;
        else if (id.includes("EMAIL")) email = val;
        else if (id.includes("PHONE") || id.includes("NUMBER")) phone = val;
        else if (id.includes("COMPANY") || id.includes("BUSINESS")) company = val;
      }
    }

    fullName = (fullName || payload.full_name || payload.name || "Google Ads Prospect").trim();
    email = (email || payload.email || "").trim();
    phone = phone || payload.phone_number || payload.phone || "";

    const supabase = getSupabaseAdmin();
    const cleanPhone = normalizePhone(phone);
    const matchedSourceId = await resolveLeadSourceId(supabase, ["Google Ads"]);

    const googleLeadId = payload.lead_id ? String(payload.lead_id) : null;
    if (googleLeadId) {
      const { data: existing } = await supabase
        .from("leads")
        .select("id")
        .eq("leadgen_id", `gads_${googleLeadId}`)
        .maybeSingle();
      if (existing) {
        return new Response(JSON.stringify({ success: true, lead_id: existing.id, deduplicated: true }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    const campaignId = payload.campaign_id ? String(payload.campaign_id) : null;
    const adgroupId = payload.adgroup_id ? String(payload.adgroup_id) : null;
    const creativeId = payload.creative_id ? String(payload.creative_id) : null;

    const { data: insertedLead, error: insertError } = await supabase
      .from("leads")
      .insert([
        {
          contact_name: fullName,
          contact_phone: cleanPhone,
          contact_whatsapp: cleanPhone,
          contact_email: email || null,
          company_name: company || "Company Setup (Google Ads Lead Form)",
          source_id: matchedSourceId,
          status: "new",
          channel_platform: "google",
          source_account: "Google Ads",
          utm_source: "google",
          utm_medium: "cpc",
          utm_campaign: campaignId ? `Campaign_${campaignId}` : "Google Ads Form Asset",
          campaign_id: campaignId,
          adset_id: adgroupId,
          ad_id: creativeId,
          gclid: payload.gclid || null,
          leadgen_id: googleLeadId ? `gads_${googleLeadId}` : null,
          form_id: payload.form_id ? String(payload.form_id) : null,
          notes: `Google Ads Lead Form Submission. Campaign ID: ${campaignId || "N/A"}. Form ID: ${payload.form_id || "N/A"}`,
          interested_services: [{ type: "service", name: "Company Registration in Oman", price: 0 }],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ])
      .select("id")
      .single();

    if (insertError) throw insertError;

    await supabase.from("webhook_events_log").insert({
      provider: "google_ads",
      event_type: "lead_form",
      external_event_id: googleLeadId || campaignId,
      payload: { campaign_id: campaignId, form_id: payload.form_id, gclid: payload.gclid },
      status: "processed",
      processed_at: new Date().toISOString(),
    });

    await notifyInboundLead(supabase, {
      leadId: insertedLead.id,
      contactName: fullName,
      contactSummary: cleanPhone || email || "Google Ads Form",
      platformLabel: "Google Ads",
    });

    return new Response(JSON.stringify({ success: true, lead_id: insertedLead.id }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err: any) {
    console.error("Error processing Google lead:", err);
    return new Response(JSON.stringify({ error: "Failed to process Google Ads lead" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
