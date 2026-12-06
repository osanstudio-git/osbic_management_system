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

    const contactName = typeof payload?.contact_name === "string" ? payload.contact_name.trim() : "";
    const contactPhone = typeof payload?.contact_phone === "string" ? payload.contact_phone.trim() : "";
    const contactEmail = typeof payload?.contact_email === "string" ? payload.contact_email.trim() : "";

    if (!contactName || (!contactPhone && !contactEmail)) {
      return new Response(
        JSON.stringify({ error: "Missing required contact details (name and phone/email required)" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (contactName.length > 150 || contactPhone.length > 40 || contactEmail.length > 150) {
      return new Response(
        JSON.stringify({ error: "Invalid input length" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabase = getSupabaseAdmin();
    const cleanPhone = normalizePhone(contactPhone);

    const utmSource = typeof payload.utm_source === "string" ? payload.utm_source.trim().slice(0, 100) : null;
    const utmMedium = typeof payload.utm_medium === "string" ? payload.utm_medium.trim().slice(0, 100) : null;
    const utmCampaign = typeof payload.utm_campaign === "string" ? payload.utm_campaign.trim().slice(0, 200) : null;
    const gclid = typeof payload.gclid === "string" ? payload.gclid.trim().slice(0, 200) : null;
    const fbclid = typeof payload.fbclid === "string" ? payload.fbclid.trim().slice(0, 200) : null;

    let sourceName = "Website (setup.osbic.net)";
    let channelPlatform = "website";
    const srcLower = (utmSource || "").toLowerCase();

    if (gclid || srcLower.includes("google")) {
      sourceName = "Google Ads";
      channelPlatform = "google";
    } else if (srcLower.includes("instagram") || srcLower === "ig") {
      sourceName = "Instagram Ads";
      channelPlatform = "instagram";
    } else if (fbclid || srcLower.includes("meta") || srcLower.includes("facebook")) {
      sourceName = "Meta Ads (FB/IG)";
      channelPlatform = "facebook";
    } else if (srcLower.includes("whatsapp")) {
      sourceName = "WhatsApp Direct";
      channelPlatform = "whatsapp";
    }

    const matchedSourceId = await resolveLeadSourceId(supabase, [sourceName, "Website"]);
    const receivingNumber = normalizePhone(payload.receiving_phone_number);

    const { data: insertedLead, error: insertError } = await supabase
      .from("leads")
      .insert([
        {
          contact_name: contactName,
          contact_phone: cleanPhone,
          contact_whatsapp: cleanPhone,
          contact_email: contactEmail || null,
          company_name: typeof payload.company_name === "string" && payload.company_name.trim()
            ? payload.company_name.trim().slice(0, 200)
            : "Company Formation in Oman",
          source_id: matchedSourceId,
          status: "new",
          channel_platform: channelPlatform,
          source_account: typeof payload.landing_page_url === "string" ? "setup.osbic.net" : sourceName,
          utm_source: utmSource,
          utm_medium: utmMedium,
          utm_campaign: utmCampaign,
          utm_term: typeof payload.utm_term === "string" ? payload.utm_term.trim().slice(0, 200) : null,
          utm_content: typeof payload.utm_content === "string" ? payload.utm_content.trim().slice(0, 200) : null,
          gclid,
          fbclid,
          receiving_phone_number: receivingNumber,
          landing_page_url: typeof payload.landing_page_url === "string" && /^https?:\/\//i.test(payload.landing_page_url)
            ? payload.landing_page_url.slice(0, 500)
            : "https://setup.osbic.net",
          notes: typeof payload.notes === "string"
            ? payload.notes.slice(0, 1000)
            : "Direct Inbound Lead from setup.osbic.net",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ])
      .select("id, lead_code")
      .single();

    if (insertError) {
      console.error("Database lead insert error:", insertError.message);
      return new Response(
        JSON.stringify({ error: "Failed to record lead" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    try {
      await supabase.from("lead_interactions").insert([
        {
          lead_id: insertedLead.id,
          type: "note",
          direction: "inbound",
          notes: `Inbound form submission via ${sourceName}. Campaign: ${utmCampaign || "Direct"}.`,
        },
      ]);
    } catch (intErr) {
      console.warn("Interaction log non-fatal error:", intErr);
    }

    await notifyInboundLead(supabase, {
      leadId: insertedLead.id,
      contactName,
      contactSummary: cleanPhone || contactEmail,
      platformLabel: sourceName,
    });

    return new Response(
      JSON.stringify({
        success: true,
        message: "Lead received successfully",
        lead_id: insertedLead.id,
        lead_code: insertedLead.lead_code || null,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: any) {
    console.error("Website lead error:", err);
    return new Response(
      JSON.stringify({ error: "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
