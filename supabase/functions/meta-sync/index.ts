import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { decryptSecret, getSupabaseAdmin, requireMarketingOrAdmin } from "../_shared/crypto.ts";
import { normalizePhone, pickAssignee, resolveLeadSourceId } from "../_shared/leadIngestion.ts";

const GRAPH_VERSION = "v20.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function extractLeadFields(fieldData: any[] = []) {
  let fullName = "";
  let email = "";
  let phone = "";
  let company = "";
  const extraParts: string[] = [];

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
      extraParts.push(`${f.name}: ${val}`);
    }
  }

  return { fullName, email, phone, company, extraParts };
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
  }

  try {
    const supabase = getSupabaseAdmin();

    // Allow either scheduled Cron secret OR authenticated Marketing/Admin user
    const cronSecret = Deno.env.get("CRON_SECRET");
    const reqCronSecret = req.headers.get("x-cron-secret");
    const isCron = Boolean(cronSecret && reqCronSecret && reqCronSecret === cronSecret);

    if (!isCron) {
      await requireMarketingOrAdmin(req, supabase);
    }

    const body = await req.json().catch(() => ({}));
    const targetIntegrationId: string | undefined = body?.integration_id;

    let integQuery = supabase
      .from("marketing_integrations")
      .select("*")
      .eq("provider", "meta")
      .eq("status", "active");

    if (targetIntegrationId) {
      integQuery = integQuery.eq("id", targetIntegrationId);
    }

    const { data: integrations, error: integErr } = await integQuery;
    if (integErr) throw integErr;

    if (!integrations || integrations.length === 0) {
      return new Response(
        JSON.stringify({ success: true, synced_leads: 0, synced_insights: 0, message: "No active Meta integrations found" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const igSourceId = await resolveLeadSourceId(supabase, ["Instagram Ads", "Meta Ads"]);
    const fbSourceId = await resolveLeadSourceId(supabase, ["Meta Ads", "Facebook"]);

    let syncedLeadsTotal = 0;
    let syncedInsightsTotal = 0;
    const errors: string[] = [];

    for (const integ of integrations) {
      const pageToken = await decryptSecret(integ.encrypted_access_token);
      const userToken = (await decryptSecret(integ.encrypted_user_token)) || pageToken;

      if (!pageToken) continue;

      // ─── 1. Backfill Recent Lead Form Submissions (Safety Net) ────────────
      if (integ.capture_lead_forms) {
        try {
          const formsRes = await fetch(
            `https://graph.facebook.com/${GRAPH_VERSION}/${integ.external_account_id}/leadgen_forms?fields=id,name,status&limit=25&access_token=${encodeURIComponent(pageToken)}`,
            { signal: AbortSignal.timeout(10000) }
          );
          const formsData = await formsRes.json();

          if (formsData?.error?.code === 190) {
            await supabase
              .from("marketing_integrations")
              .update({ status: "expired", last_error: formsData.error.message, updated_at: new Date().toISOString() })
              .eq("id", integ.id);
            errors.push(`${integ.account_name}: Token expired`);
            continue;
          }

          for (const form of formsData?.data || []) {
            const leadsRes = await fetch(
              `https://graph.facebook.com/${GRAPH_VERSION}/${form.id}/leads?fields=id,created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,platform&limit=50&access_token=${encodeURIComponent(pageToken)}`,
              { signal: AbortSignal.timeout(10000) }
            );
            const leadsData = await leadsRes.json();

            for (const item of leadsData?.data || []) {
              const leadgenId = String(item.id || "");
              if (!leadgenId) continue;

              const { data: existing } = await supabase
                .from("leads")
                .select("id")
                .eq("leadgen_id", leadgenId)
                .maybeSingle();

              if (existing) continue;

              const { fullName, email, phone, company, extraParts } = extractLeadFields(item.field_data || []);
              const cleanPhone = normalizePhone(phone);
              const isIg = String(item.platform || "").toLowerCase() === "ig";
              const channelPlatform = isIg ? "instagram" : "facebook";
              const sourceAccount = isIg && integ.instagram_username
                ? `@${integ.instagram_username}`
                : integ.account_name;

              const assignedTo = await pickAssignee(
                supabase,
                integ.auto_assign_strategy || "unassigned",
                integ.default_assignee_id,
                integ.branch_id
              );

              const { error: insErr } = await supabase.from("leads").insert([
                {
                  contact_name: fullName || `${isIg ? "Instagram" : "Meta"} Lead`,
                  contact_phone: cleanPhone,
                  contact_whatsapp: cleanPhone,
                  contact_email: email || null,
                  company_name: company || `Company Setup (${isIg ? "Instagram" : "Meta"} Lead)`,
                  source_id: isIg ? (igSourceId || fbSourceId) : fbSourceId,
                  integration_id: integ.id,
                  branch_id: integ.branch_id || null,
                  assigned_to: assignedTo,
                  status: "new",
                  channel_platform: channelPlatform,
                  source_account: sourceAccount,
                  utm_source: channelPlatform,
                  utm_medium: "paid_social",
                  utm_campaign: item.campaign_name || form.name || null,
                  utm_content: item.ad_name || null,
                  campaign_id: item.campaign_id ? String(item.campaign_id) : null,
                  adset_id: item.adset_id ? String(item.adset_id) : null,
                  adset_name: item.adset_name || null,
                  ad_id: item.ad_id ? String(item.ad_id) : null,
                  ad_name: item.ad_name || null,
                  leadgen_id: leadgenId,
                  form_id: String(form.id),
                  notes: [
                    `Synced via Meta Form: ${form.name || form.id}`,
                    item.ad_name ? `Ad: ${item.ad_name}` : "",
                    ...extraParts,
                  ].filter(Boolean).join(" | "),
                  created_at: item.created_time || new Date().toISOString(),
                  updated_at: new Date().toISOString(),
                },
              ]);

              if (!insErr) syncedLeadsTotal++;
            }
          }
        } catch (leadSyncErr: any) {
          errors.push(`${integ.account_name} lead backfill: ${leadSyncErr?.message || "error"}`);
        }
      }

      // ─── 2. Sync Ad Spend & Daily Insights by Platform (FB vs IG) ────────
      if (integ.ad_account_id && userToken) {
        try {
          const insightsUrl = `https://graph.facebook.com/${GRAPH_VERSION}/act_${integ.ad_account_id}/insights?level=ad&date_preset=last_30d&time_increment=1&breakdowns=publisher_platform&fields=campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,spend,impressions,clicks,actions&limit=200&access_token=${encodeURIComponent(userToken)}`;
          const insRes = await fetch(insightsUrl, { signal: AbortSignal.timeout(12000) });
          const insData = await insRes.json();

          if (insRes.ok && Array.isArray(insData?.data)) {
            const rowsToUpsert = insData.data.map((row: any) => {
              const rawPlatform = String(row.publisher_platform || "facebook").toLowerCase();
              const validPlatform = ["facebook", "instagram", "audience_network", "messenger"].includes(rawPlatform)
                ? rawPlatform
                : "facebook";

              const leadAction = (row.actions || []).find(
                (a: any) => a.action_type === "lead" || a.action_type === "onsite_conversion.lead_grouped"
              );

              return {
                integration_id: integ.id,
                platform: validPlatform,
                campaign_id: String(row.campaign_id || ""),
                campaign_name: row.campaign_name || null,
                adset_id: String(row.adset_id || ""),
                adset_name: row.adset_name || null,
                ad_id: String(row.ad_id || ""),
                ad_name: row.ad_name || null,
                date_start: row.date_start,
                spend: Number(row.spend || 0),
                impressions: parseInt(row.impressions || "0", 10) || 0,
                clicks: parseInt(row.clicks || "0", 10) || 0,
                leads_reported: parseInt(leadAction?.value || "0", 10) || 0,
                currency: integ.currency || "OMR",
                synced_at: new Date().toISOString(),
              };
            }).filter((r: any) => r.campaign_id && r.date_start);

            if (rowsToUpsert.length > 0) {
              const { error: upErr } = await supabase
                .from("ad_insights_daily")
                .upsert(rowsToUpsert, { onConflict: "integration_id,platform,campaign_id,adset_id,ad_id,date_start" });
              if (!upErr) syncedInsightsTotal += rowsToUpsert.length;
            }
          }
        } catch (insErr: any) {
          errors.push(`${integ.account_name} insights: ${insErr?.message || "error"}`);
        }
      }

      await supabase
        .from("marketing_integrations")
        .update({
          last_synced_at: new Date().toISOString(),
          last_error: errors.length > 0 ? errors[errors.length - 1] : null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", integ.id);
    }

    return new Response(
      JSON.stringify({
        success: true,
        synced_leads: syncedLeadsTotal,
        synced_insights: syncedInsightsTotal,
        warnings: errors,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: any) {
    const msg = err?.message || "Sync error";
    const status = msg.includes("Forbidden") ? 403 : msg.includes("Missing") || msg.includes("Invalid") ? 401 : 500;
    return new Response(
      JSON.stringify({ error: msg }),
      { status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
